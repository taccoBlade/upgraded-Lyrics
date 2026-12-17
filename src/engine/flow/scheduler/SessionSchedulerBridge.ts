import type { GatekeepTrack, QueueEntryAnalysisStatus } from '../../types';
import { buildTrackAnalysisProfile } from '../analysis/TrackAnalysisProfile';
import { getSharedAnalysisProfileCache, resolveTrackSourceVersion } from '../cache/AnalysisProfileCache';
import { extractTrackContextProfile } from '../context/ContextRanker';
import { getCachedTrackAudioCues, probeTrackAudioCues } from '../djMixEngine';
import { SequentialLookaheadScheduler, type SchedulerTaskItem } from './SequentialScheduler';

const resolvedStreamUrlMap = new Map<string, string>();
let sharedScheduler: SequentialLookaheadScheduler | null = null;
let pressureListenerBound = false;
let statusUpdater: ((trackId: string, status: QueueEntryAnalysisStatus) => void) | null = null;
let profileAnalyzedUpdater: ((trackId: string) => void) | null = null;

export function registerSessionAnalysisStatusUpdater(
  fn: ((trackId: string, status: QueueEntryAnalysisStatus) => void) | null
): void {
  statusUpdater = fn;
}

export function registerSessionProfileAnalyzedUpdater(
  fn: ((trackId: string) => void) | null
): void {
  profileAnalyzedUpdater = fn;
}

export function registerSessionStreamUrl(trackId: string, streamUrl?: string): void {
  if (!trackId || !streamUrl) return;
  if (resolvedStreamUrlMap.size > 120) {
    const oldest = resolvedStreamUrlMap.keys().next().value;
    if (oldest) resolvedStreamUrlMap.delete(oldest);
  }
  resolvedStreamUrlMap.set(trackId, streamUrl);
}

async function analyzeTaskSequentially(item: SchedulerTaskItem, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false;
  // Speculative slots 3 & 4 compute lightweight context profile metadata only (zero extra PCM decode/decks).
  if (item.lookaheadOffset >= 2) {
    extractTrackContextProfile(item.track);
    return true;
  }

  const cache = getSharedAnalysisProfileCache();
  const cachedProfile = await cache.get(item.track.id, item.sourceVersion);
  if (cachedProfile || signal.aborted) {
    return !signal.aborted;
  }

  const streamUrl =
    resolvedStreamUrlMap.get(item.track.id) ||
    item.track.audioSrc ||
    item.track.stream?.streamUrl;

  extractTrackContextProfile(item.track);

  if (streamUrl && (item.track.stream?.requiresCORS !== false || streamUrl.startsWith('/'))) {
    let profile: ReturnType<typeof buildTrackAnalysisProfile> | undefined;
    const cues = await probeTrackAudioCues(
      {
        id: item.track.id,
        title: item.track.title,
        artist: item.track.artist,
        durationMs: item.track.durationMs,
      },
      streamUrl,
      signal,
      (samples, sampleRate, _duration, beatGrid) => {
        if (signal.aborted) return;
        profile = buildTrackAnalysisProfile({
          track: item.track,
          sourceVersion: item.sourceVersion,
          beatGrid,
          samples,
          sampleRate,
        });
      }
    );
    if (profile && !signal.aborted) {
      await cache.set(cues ? { ...profile, mixCues: cues } : profile);
      if (!signal.aborted) profileAnalyzedUpdater?.(item.track.id);
    }
  }
  return !signal.aborted;
}

export function getSharedFlowScheduler(): SequentialLookaheadScheduler {
  if (!sharedScheduler) {
    sharedScheduler = new SequentialLookaheadScheduler({
      isCached: (trackId, sourceVersion) =>
        getSharedAnalysisProfileCache().hasValidSync(trackId, sourceVersion) ||
        getCachedTrackAudioCues(trackId)?.source === 'decoded',
      onStatusChange: (trackId, status) => statusUpdater?.(trackId, status),
      analyze: analyzeTaskSequentially,
    });
  }
  if (!pressureListenerBound && typeof document !== 'undefined') {
    pressureListenerBound = true;
    const syncPressure = () => {
      sharedScheduler?.setResourcePressure({ hiddenTab: document.hidden });
    };
    document.addEventListener('visibilitychange', syncPressure);
    syncPressure();
  }
  return sharedScheduler;
}

export function scheduleSessionLookahead(
  queue: readonly GatekeepTrack[],
  currentIndex: number,
  queueRevision: number,
  outgoingRemainingMs?: number
): Promise<void> {
  return getSharedFlowScheduler().scheduleFromQueue(queue, currentIndex, queueRevision, {
    sourceVersionResolver: resolveTrackSourceVersion,
    outgoingRemainingMs,
  });
}

export function resetSharedFlowSchedulerForTest(): void {
  sharedScheduler?.dispose();
  sharedScheduler = null;
  resolvedStreamUrlMap.clear();
  statusUpdater = null;
}
