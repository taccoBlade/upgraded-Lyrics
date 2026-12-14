import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import { QueueManager } from '../../src/engine/queue/index.ts';
import {
  DEFAULT_FLOW_PRESET,
  SequentialLookaheadScheduler,
  extractTrackContextProfile,
  rankAutoplayCandidates,
  shouldBypassAdvancedPlanning,
} from '../../src/engine/flow/index.ts';
import { usePlayerStore, queueManager } from '../../src/stores/usePlayerStore.ts';

function makeTrack(id, overrides = {}) {
  return {
    id,
    title: overrides.title || `Track ${id}`,
    artist: overrides.artist || `Artist ${id}`,
    album: overrides.album || 'Album',
    albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg',
    durationMs: overrides.durationMs ?? 210_000,
    palette: ['#000000', '#111111', '#222222', '#ffffff'],
    provider: overrides.provider || 'youtube-music',
    vibeTag: overrides.vibeTag,
    flowAnalysis: overrides.flowAnalysis,
    stream: overrides.stream,
  };
}

suite('Tier 1 (F102): FLOW Phase 2 Queue Ownership, ContextRanker & Sequential Scheduler', () => {
  test('QueueManager enforces 100% ownership contract: user-locked & committed items stay immutable across reranks', () => {
    const t0 = makeTrack('t0', { title: 'Seed Track' });
    const t1 = makeTrack('t1', { title: 'Playlist Track 2' });
    const t2 = makeTrack('t2', { title: 'Explicit Next' });
    const a1 = makeTrack('a1', { title: 'Autoplay 1' });
    const a2 = makeTrack('a2', { title: 'Autoplay 2' });
    const a3 = makeTrack('a3', { title: 'Autoplay 3' });

    const qm = new QueueManager([t0, t1], 0, { origin: 'saved_playlist' });
    const revInitial = qm.state.queueRevision;
    qm.enqueue(t2, true, 'explicit_next');
    expect(qm.state.queue.map((t) => t.id)).toEqual(['t0', 't2', 't1']);
    expect(qm.state.queueRevision).toBeGreaterThan(revInitial);

    const { added, queueRevision } = qm.enqueueAutoplayTail([a1, a2, a3]);
    expect(added).toBe(3);
    expect(qm.state.entries.slice(0, 3).every((e) => e.userLocked)).toBe(true);
    expect(qm.state.entries.slice(3).every((e) => !e.userLocked && e.origin === 'autoplay_tail')).toBe(true);

    // Attempt stale revision rerank -> rejected cleanly
    const staleRes = qm.rerankAutoplayTail(['a3', 'a2', 'a1'], queueRevision - 1);
    expect(staleRes.applied).toBe(false);
    expect(staleRes.reason).toBe('stale_revision');

    // Valid rerank moves ONLY uncommitted autoplay tail (`a1..a3`), never touching `[t0, t2, t1]`!
    const rerankRes = qm.rerankAutoplayTail(['a3', 'a1', 'a2'], queueRevision);
    expect(rerankRes.applied).toBe(true);
    expect(rerankRes.protectedPrefixCount).toBe(3);
    expect(qm.state.queue.map((t) => t.id)).toEqual(['t0', 't2', 't1', 'a3', 'a1', 'a2']);

    // Committed next track freezes position even when it is next after current
    const qmAuto = new QueueManager([t0], 0, { origin: 'user_queue' });
    qmAuto.enqueueAutoplayTail([a1, a2, a3]);
    expect(qmAuto.commitNextTrack(qmAuto.state.queueRevision)).toBe(true);
    const lockRes = qmAuto.rerankAutoplayTail(['a3', 'a2', 'a1'], qmAuto.state.queueRevision);
    expect(lockRes.protectedPrefixCount).toBe(2); // t0 + committed a1
    expect(qmAuto.state.queue.map((t) => t.id)).toEqual(['t0', 'a1', 'a3', 'a2']);
  });

  test('ContextRanker critical corpus: AP Dhillon seed rejects 100% exact-BPM English distractor and ranks Punjabi R&B first', () => {
    const seed = makeTrack('ap-excuses', {
      title: 'Excuses',
      artist: 'AP Dhillon, Intense',
      vibeTag: 'Punjabi R&B',
      flowAnalysis: { bpm: 96, musicalKey: '8A', energy: 0.66, genre: 'Punjabi R&B', language: 'punjabi' },
    });

    const englishExactBpmDistractor = makeTrack('en-distractor', {
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      vibeTag: 'Synthpop',
      flowAnalysis: { bpm: 96, musicalKey: '8A', energy: 0.66, genre: 'Pop', language: 'english' },
    });

    const punjabiRnbImperfectBpm = makeTrack('pa-rnb', {
      title: 'Softly',
      artist: 'Karan Aujla, Ikky',
      vibeTag: 'Punjabi R&B',
      flowAnalysis: { bpm: 103, musicalKey: '9A', energy: 0.68, genre: 'Punjabi R&B', language: 'punjabi' },
    });

    const apSameArtist = makeTrack('pa-desires', {
      title: 'Desires',
      artist: 'AP Dhillon, Gurinder Gill',
      vibeTag: 'Punjabi R&B',
      flowAnalysis: { bpm: 99, musicalKey: '8A', energy: 0.65, genre: 'Punjabi R&B', language: 'punjabi' },
    });

    const unavailableTrack = makeTrack('unavail', {
      title: 'Brown Munde',
      artist: 'AP Dhillon',
      stream: { streamUrl: '', format: 'audio/mp4', requiresCORS: true, isPermitted: false, providerId: 'test' },
    });

    const unknownTrack = makeTrack('unk-1', {
      title: 'Horizon Echoes',
      artist: 'Midnight Collective',
      vibeTag: 'Electronic Club',
    });

    // Explicitly try to bias mix score M=1.00 toward the English distractor — must NEVER override context veto!
    const t0 = performance.now();
    const plan = rankAutoplayCandidates(
      seed,
      [englishExactBpmDistractor, unavailableTrack, unknownTrack, punjabiRnbImperfectBpm, apSameArtist],
      {
        recentHistory: [seed],
        mixScoreByTrackId: {
          'en-distractor': 1.0,
          'pa-rnb': 0.72,
          'pa-desires': 0.86,
        },
      }
    );
    const rankElapsedMs = performance.now() - t0;
    expect(rankElapsedMs).toBeLessThan(50);

    const distractorEval = plan.evaluated.find((e) => e.track.id === 'en-distractor');
    const unavailEval = plan.evaluated.find((e) => e.track.id === 'unavail');
    const unknownEval = plan.evaluated.find((e) => e.track.id === 'unk-1');

    expect(distractorEval?.eligible).toBe(false);
    expect(distractorEval?.exclusionReason).toBe('HARD_LANGUAGE_CONFLICT');
    expect(distractorEval?.combinedScore).toBe(0);
    expect(unavailEval?.exclusionReason).toBe('UNAVAILABLE_STREAM');
    expect(unknownEval?.profile.primaryLanguage).toBe('unknown');
    expect(unknownEval?.profile.languageConfidence).toBeLessThanOrEqual(0.45);
    expect(unknownEval?.eligible).toBe(false);

    expect(plan.fallbackToOriginal).toBe(false);
    expect(plan.shortlisted.length).toBeLessThanOrEqual(DEFAULT_FLOW_PRESET.maxContextShortlistSize);
    expect(plan.shortlisted.map((s) => s.track.id)).toEqual(['pa-desires', 'pa-rnb']);
    expect(plan.orderedTracks[0].id).toBe('pa-desires');
  });

  test('ContextRanker fallback keeps original suggestion with energy_reset when zero candidates meet C >= 0.70', () => {
    const ghazalSeed = makeTrack('ghazal-1', {
      title: 'Hoshwalon Ko Khabar Kya',
      artist: 'Jagjit Singh',
      vibeTag: 'Ghazal',
      flowAnalysis: { genre: 'ghazal', mood: 'calm', energy: 0.25, language: 'hindi' },
    });
    const hardDistractor = makeTrack('edm-1', {
      title: 'Bangarang',
      artist: 'Skrillex',
      vibeTag: 'EDM Dubstep Club',
      flowAnalysis: { genre: 'electronic', energy: 0.95, language: 'english' },
    });
    const sameArtistRadicallyDifferent = makeTrack('ghazal-club', {
      title: 'Club Trap Remix',
      artist: 'Jagjit Singh',
      vibeTag: 'Trap Club Remix',
      flowAnalysis: { genre: 'hiphop trap', energy: 0.92, language: 'hindi' },
    });

    const plan = rankAutoplayCandidates(ghazalSeed, [hardDistractor, sameArtistRadicallyDifferent]);
    expect(plan.eligibleCount).toBe(0);
    expect(plan.fallbackToOriginal).toBe(true);
    expect(plan.recommendedStrategy).toBe('energy_reset');
    expect(plan.orderedTracks[0].id).toBe('edm-1');
  });

  test('SequentialLookaheadScheduler enforces strict 1->2->3->4 order, maxConcurrency === 1, cache-hit skip, cancellation & timeouts', async () => {
    const startOrder = [];
    const finishOrder = [];
    const cache = new Set(['t2']); // Track 2 is a pre-warmed cache hit!

    let scheduler;
    scheduler = new SequentialLookaheadScheduler({
      isCached: (id) => cache.has(id),
      analyze: async (item, signal) => {
        expect(scheduler.getMetrics().activeConcurrency).toBe(1);
        startOrder.push(`${item.track.id}@${item.lookaheadOffset}`);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 12);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve();
          }, { once: true });
        });
        if (signal.aborted) return false;
        cache.add(item.track.id);
        finishOrder.push(`${item.track.id}@${item.lookaheadOffset}`);
        return true;
      },
      maxJobTimeoutMs: 500,
    });

    const queue = [makeTrack('t1'), makeTrack('t2'), makeTrack('t3'), makeTrack('t4'), makeTrack('t5')];
    await scheduler.scheduleFromQueue(queue, 0, 1);

    const metrics = scheduler.getMetrics();
    expect(metrics.maxObservedConcurrency).toBe(1);
    expect(metrics.totalCacheHits).toBe(1); // t2 hit cache immediately!
    // Track 5 must NOT be analyzed (lookahead capped at 1..4)
    expect(startOrder).toEqual(['t1@0', 't3@2', 't4@3']);
    expect(finishOrder).toEqual(['t1@0', 't3@2', 't4@3']);

    // Queue revision change cancels active job immediately & rejects late resolution
    const rev2Finished = [];
    const slowScheduler = new SequentialLookaheadScheduler({
      analyze: async (item, signal) => {
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (signal.aborted) return false;
        rev2Finished.push(`${item.track.id}:rev${item.queueRevision}`);
        return true;
      },
      maxJobTimeoutMs: 40,
    });

    const qA = [makeTrack('x1'), makeTrack('x2')];
    const p1 = slowScheduler.scheduleFromQueue(qA, 0, 10);
    await new Promise((r) => setTimeout(r, 10));
    slowScheduler.invalidate(11, 'manual_skip');
    await p1;

    expect(rev2Finished.length).toBe(0);
    expect(slowScheduler.getMetrics().totalCancelled).toBeGreaterThanOrEqual(1);

    // Timeout enforcement stops stalled workers rather than retrying forever
    const stalledScheduler = new SequentialLookaheadScheduler({
      analyze: () => new Promise(() => {}), // Never resolves on its own
      maxJobTimeoutMs: 30,
    });
    await stalledScheduler.scheduleFromQueue([makeTrack('hung')], 0, 1);
    expect(stalledScheduler.getMetrics().totalTimedOut).toBe(1);
    expect(stalledScheduler.getMetrics().activeConcurrency).toBe(0);

    // Resource pressure pauses speculative track 3/4 work and short tracks bypass advanced planning
    expect(shouldBypassAdvancedPlanning(18_000, 15_000).bypass).toBe(true);
    expect(shouldBypassAdvancedPlanning(180_000, 10_000).bypass).toBe(true);
    expect(shouldBypassAdvancedPlanning(180_000, 30_000).bypass).toBe(false);

    let ranOffset3DuringPressure = false;
    const pressureScheduler = new SequentialLookaheadScheduler({
      analyze: async (item) => {
        if (item.lookaheadOffset >= 2) ranOffset3DuringPressure = true;
        return true;
      },
    });
    pressureScheduler.setResourcePressure({ hiddenTab: true });
    await pressureScheduler.scheduleFromQueue([makeTrack('p1'), makeTrack('p2'), makeTrack('p3')], 0, 1);
    expect(ranOffset3DuringPressure).toBe(false);
    pressureScheduler.setResourcePressure({ hiddenTab: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(ranOffset3DuringPressure).toBe(true);

    scheduler.dispose();
    slowScheduler.dispose();
    stalledScheduler.dispose();
    pressureScheduler.dispose();
  });

  test('usePlayerStore & player engines wire real queueRevision and origin-preserving enqueueAutoplayTail', () => {
    const store = usePlayerStore.getState();
    const prevMode = store.mode;
    const prevPlaying = store.isPlaying;
    try {
      store.clearQueue();
      const seed = makeTrack('ap-1', {
        title: 'With You',
        artist: 'AP Dhillon',
        vibeTag: 'Punjabi R&B',
        flowAnalysis: { language: 'punjabi', genre: 'Punjabi R&B', energy: 0.65, bpm: 98 },
      });
      const nextManual = makeTrack('manual-1', { title: 'Pinned User Track', artist: 'Someone' });
      const tailBad = makeTrack('en-bad', {
        title: 'Starboy',
        artist: 'The Weeknd',
        flowAnalysis: { language: 'english', genre: 'Pop', bpm: 98, energy: 0.65 },
      });
      const tailGood = makeTrack('pa-good', {
        title: 'Softly',
        artist: 'Karan Aujla',
        vibeTag: 'Punjabi R&B',
        flowAnalysis: { language: 'punjabi', genre: 'Punjabi R&B', bpm: 102, energy: 0.68 },
      });

      store.playGatekeepTrack(seed);
      store.playNext(nextManual);
      store.enqueueAutoplayTail([tailBad, tailGood], seed);

      const snap = usePlayerStore.getState();
      expect(snap.queue.map((t) => t.id)).toEqual(['ap-1', 'manual-1', 'pa-good', 'en-bad']);
      expect(snap.queueRevision).toBe(queueManager.state.queueRevision);
      expect(snap.queueEntries[1].origin).toBe('explicit_next');
      expect(snap.queueEntries[1].userLocked).toBe(true);
      expect(snap.queueEntries[2].origin).toBe('autoplay_tail');
    } finally {
      store.setIsPlaying(prevPlaying);
      store.setMode(prevMode);
      store.clearQueue();
    }

    const root = process.cwd();
    const audioCtrlSrc = fs.readFileSync(path.join(root, 'src/components/player/AudioController.tsx'), 'utf8');
    const ytPlayerSrc = fs.readFileSync(path.join(root, 'src/components/player/YouTubeMusicPlayer.tsx'), 'utf8');
    expect(audioCtrlSrc).toContain('playerState.queueRevision');
    expect(audioCtrlSrc).toContain('scheduleSessionLookahead');
    expect(ytPlayerSrc).toContain('store.queueRevision');
    expect(ytPlayerSrc).toContain('scheduleSessionLookahead');
    expect(ytPlayerSrc.includes('const queueRev = store.queue.length')).toBe(false);
    expect(audioCtrlSrc.includes('const queueRev = playerState.queue.length')).toBe(false);
  });
});
