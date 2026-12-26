import { create } from 'zustand';
import { DEMO_TRACKS, ALL_DEMO_TRACKS, DemoTrack } from '@/data/demoTracks';
import { LyricLine, cleanLyricText, parseEnhancedWordTimings, isCreditOrMetadataLine, fetchLyrics } from '@/lib/lrclib';
import { isOfficialCoverUrl, queryItunesCover } from '@/lib/officialArtwork';
import type { LyricsStatus } from '@/engine/hiddenWorlds';
import { QueueManager, type AutoplayRerankResult, type QueueEntryAnalysisStatus, type QueueEntryMeta, type QueueOrigin } from '@/engine/queue';
import { LyricsService } from '@/engine/sync';
import type { GatekeepTrack, RepeatMode, DegradationReason, EqualizerPreset } from '@/engine/types';
import { mapGatekeepTrackToCurrentTrack, mapCurrentTrackToGatekeepTrack } from '@/engine/adapters';
import {
  SOUND_LAB_PRESETS,
  EQUALIZER_PRESETS,
  MIN_BAND_GAIN_DB,
  MAX_BAND_GAIN_DB,
  MIN_PREAMP_GAIN_DB,
  MAX_PREAMP_GAIN_DB,
  MIN_STEREO_BALANCE,
  MAX_STEREO_BALANCE,
  computePeakCombinedGain,
  computePreAttenuationGain,
  DEFAULT_SOUND_LAB_SETTINGS,
  SOUND_LAB_STORAGE_KEY,
  saveSoundLabSettings,
  getSharedSoundCore,
} from '@/engine/sound';
import {
  buildTrackAnalysisProfile,
  extractUncommittedAutoplaySuffix,
  getCachedTrackAudioCues,
  getSharedAnalysisProfileCache,
  rankAutoplayCandidates,
  recordContextRankingSnapshot,
  registerSessionProfileAnalyzedUpdater,
  resolveTrackSourceVersion,
  type DjMixIntensity,
  type DjMixPresetId,
  type DjTransitionBars,
  type DjTransitionSummary,
  type DjLiveFrame,
} from '@/engine/flow';
import type { OpenBpmResult } from '@/lib/openBpmLookup';

export type PlaybackMode = 'demo' | 'spotify';
export type PreferredPlaybackSource = 'auto' | 'gatekeep' | 'spotify';
export type VisualizerMode =
  | 'overworld'
  | 'constellation'
  | 'spotify-card-3d'
  | 'swiss-editorial'
  | 'js-terminal'
  | 'thermal-flir'
  | 'void'
  | 'xerox-89'
  | 'type-garden'
  | 'depth-flow'
  | 'unsent'
  | 'vandal'
  | 'atlas';

export const THEME_MODES: VisualizerMode[] = [
  'constellation',
  'js-terminal',
  'thermal-flir',
  'swiss-editorial',
  'void',
  'spotify-card-3d',
  'xerox-89',
  'overworld',
  'type-garden',
  'depth-flow',
  'unsent',
  'vandal',
  'atlas',
];

export const TESTING_THEME_MODES: VisualizerMode[] = [];

export const ALL_THEME_MODES: VisualizerMode[] = [
  ...THEME_MODES,
];

export interface CurrentTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  audioSrc?: string;
  durationMs: number;
  palette: [string, string, string, string];
  vibeTag?: string;
  storyQuote?: string;
  spotifyUri?: string;
}

export function findActiveLineIndex(lyrics: LyricLine[], effectiveTimeMs: number): number {
  if (!lyrics || lyrics.length === 0) return -1;
  let low = 0;
  let high = lyrics.length - 1;
  let bestIdx = -1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (lyrics[mid].timeMs <= effectiveTimeMs) {
      bestIdx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return bestIdx;
}

function demoTrackToCurrentTrack(demo: DemoTrack): CurrentTrack {
  return {
    id: demo.id,
    title: demo.title,
    artist: demo.artist,
    album: demo.album,
    albumArt: demo.albumArt,
    audioSrc: demo.audioSrc,
    durationMs: demo.durationMs,
    palette: demo.palette,
    vibeTag: demo.vibeTag,
    storyQuote: demo.storyQuote,
  };
}

export function demoTrackToGatekeepTrack(demo: DemoTrack): GatekeepTrack {
  return {
    id: demo.id,
    title: demo.title,
    artist: demo.artist,
    album: demo.album,
    albumArt: demo.albumArt,
    durationMs: demo.durationMs,
    palette: (demo.palette as any) || ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
    audioSrc: demo.audioSrc,
    vibeTag: demo.vibeTag,
    storyQuote: demo.storyQuote,
    provider: 'demo',
    stream: {
      streamUrl: demo.audioSrc,
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: 'demo',
      bitrateKbps: 320,
    },
  };
}

function getTrackLyrics(trackId: string): LyricLine[] {
  const match = ALL_DEMO_TRACKS.find((d) => d.id === trackId);
  return match?.lyrics || [];
}

let activeLyricsAbortController: AbortController | null = null;

function shiftLineTimestamps(lines: LyricLine[], shiftMs: number): LyricLine[] {
  if (!lines.length || !Number.isFinite(shiftMs) || Math.round(shiftMs) === 0) return lines;
  const delta = Math.round(shiftMs);
  return lines.map((line) => ({
    ...line,
    timeMs: Math.max(0, Math.round(line.timeMs + delta)),
    ...(line.words?.length
      ? {
          words: line.words.map((w) => ({
            ...w,
            startMs: Math.max(0, Math.round(w.startMs + delta)),
            endMs: Math.max(0, Math.round(w.endMs + delta)),
          })),
        }
      : {}),
  }));
}

function shiftVaultLyricsForIntro(
  synced: LyricLine[],
  actualDurationMs: number
): { lyrics: LyricLine[]; shiftMs: number } {
  if (synced.length === 0 || actualDurationMs <= 0) return { lyrics: synced, shiftMs: 0 };
  const lastMs = synced[synced.length - 1].timeMs;
  const estimatedStudioMs = lastMs + 14_000;
  const extraMs = actualDurationMs - estimatedStudioMs;
  if (extraMs >= 4_000 && extraMs <= 75_000) {
    const shiftMs = Math.min(45_000, Math.round(extraMs * 0.65));
    return { lyrics: shiftLineTimestamps(synced, shiftMs), shiftMs };
  }
  return { lyrics: synced, shiftMs: 0 };
}

const officialArtworkClientCache = new Map<string, string | null>();
let activeArtworkAbortController: AbortController | null = null;

function triggerOfficialArtworkFetch(trackId: string, title: string, artist: string, currentArt?: string) {
  if (typeof window === 'undefined' || !title || !trackId || trackId.startsWith('vault:')) return;
  if (currentArt?.startsWith('/demo/covers/') || isOfficialCoverUrl(currentArt)) return;

  const key = `${title.toLowerCase().trim()}::${artist.toLowerCase().trim()}`;
  const applyArtwork = (artwork: string) => {
    const patchTrack = (t: GatekeepTrack) => (t.id === trackId ? { ...t, albumArt: artwork } : t);
    if (queueManager.state.queue.some((t) => t.id === trackId)) {
      queueManager.setQueue(queueManager.state.queue.map(patchTrack), Math.max(0, queueManager.state.currentIndex));
    }
    usePlayerStore.setState((state) => ({
      currentTrack: state.currentTrack.id === trackId ? { ...state.currentTrack, albumArt: artwork } : state.currentTrack,
      queue: state.queue.map(patchTrack),
    }));
  };

  if (officialArtworkClientCache.has(key)) {
    const cached = officialArtworkClientCache.get(key);
    if (cached) applyArtwork(cached);
    return;
  }

  activeArtworkAbortController?.abort();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  activeArtworkAbortController = controller;

  void (async () => {
    try {
      const { musicRequestHeaders } = await import('@/lib/account/client');
      const headers = await musicRequestHeaders();
      const params = new URLSearchParams({ title, artist });
      const res = await fetch(`/api/catalog/artwork?${params.toString()}`, {
        headers,
        signal: controller?.signal,
        cache: 'no-store',
      });
      if (!res.ok || controller?.signal.aborted) return;
      const json = (await res.json()) as { artwork?: string | null };
      let artwork = typeof json.artwork === 'string' && json.artwork ? json.artwork : null;
      if (!artwork && !controller?.signal.aborted) {
        artwork = await queryItunesCover(title, artist, controller?.signal).catch(() => null);
      }
      officialArtworkClientCache.set(key, artwork);
      if (artwork && usePlayerStore.getState().currentTrack.id === trackId) {
        applyArtwork(artwork);
      }
    } catch {
      // Retain original cover on abort/network miss
    }
  })();
}

const bpmLookupClientCache = new Map<string, OpenBpmResult | null>();
const inFlightBpmTrackIds = new Set<string>();

function applyPlaylistFlowOrderSnapshot(syncQueueSnapshot: () => Partial<{ queue: GatekeepTrack[]; queueEntries: QueueEntryMeta[]; queueIndex: number; queueRevision: number; originalQueue: GatekeepTrack[]; history: GatekeepTrack[] }>) {
  const res = queueManager.optimizePlaylistForDjFlow(queueManager.state.queueRevision);
  if (res.applied) {
    usePlayerStore.setState(syncQueueSnapshot());
  }
  return res;
}

async function decodePreviewUrlBpmMetadata(
  track: GatekeepTrack,
  previewUrl: string
): Promise<{ bpm?: number; musicalKey?: string; energy?: number } | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(previewUrl, {
      mode: 'cors',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 8192) return null;

    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const ch0 = decoded.getChannelData(0);
    const profile = buildTrackAnalysisProfile({
      track,
      sourceVersion: 'preview',
      samples: ch0,
      sampleRate: decoded.sampleRate,
    });
    const bpm = profile.globalBpm.value && profile.globalBpm.value >= 45 ? Math.round(profile.globalBpm.value) : undefined;
    if (!bpm) return null;
    return {
      bpm,
      musicalKey: profile.musicalKey.value ?? undefined,
      energy: profile.energy.value ?? undefined,
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

function triggerPlaylistOpenBpmLookup(
  syncQueueSnapshot: () => Partial<{ queue: GatekeepTrack[]; queueEntries: QueueEntryMeta[]; queueIndex: number; queueRevision: number; originalQueue: GatekeepTrack[]; history: GatekeepTrack[] }>
) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  if (queueManager.state.isShuffled) return;

  const startIdx = Math.max(0, queueManager.state.currentIndex);
  const slice = queueManager.state.queue.slice(startIdx);
  if (slice.length < 2) return;

  const cache = getSharedAnalysisProfileCache();
  const cachedPatches: Record<string, NonNullable<GatekeepTrack['flowAnalysis']> & { durationMs?: number }> = {};
  const toFetch: GatekeepTrack[] = [];

  for (const track of slice) {
    if (track.flowAnalysis?.bpm) continue;
    if (getCachedTrackAudioCues(track.id)?.detectedBpm) continue;
    if (cache.getSync(track.id, resolveTrackSourceVersion(track))?.globalBpm?.value) continue;

    if (bpmLookupClientCache.has(track.id)) {
      const hit = bpmLookupClientCache.get(track.id);
      if (hit?.bpm) {
        cachedPatches[track.id] = {
          bpm: hit.bpm,
          musicalKey: hit.musicalKey,
          energy: hit.energy,
          durationMs: hit.matchedDurationMs,
        };
      }
      continue;
    }

    if (!inFlightBpmTrackIds.has(track.id) && toFetch.length < 24) {
      toFetch.push(track);
    }
  }

  if (Object.keys(cachedPatches).length > 0) {
    if (queueManager.patchTrackFlowMetadata(cachedPatches)) {
      applyPlaylistFlowOrderSnapshot(syncQueueSnapshot);
    }
  }

  if (!toFetch.length) return;
  for (const t of toFetch) inFlightBpmTrackIds.add(t.id);

  void (async () => {
    try {
      const { musicRequestHeaders } = await import('@/lib/account/client');
      const headers = await musicRequestHeaders();

      // Chunk into batches of 8 so Vercel serverless calls always finish in ~2-4s without hitting 10s timeouts
      for (let offset = 0; offset < toFetch.length; offset += 8) {
        const chunk = toFetch.slice(offset, offset + 8);
        let results: Record<string, OpenBpmResult> = {};
        try {
          const res = await fetch('/api/flow/bpm', {
            method: 'POST',
            headers: {
              ...headers,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              tracks: chunk.map((t) => ({
                id: t.id,
                title: t.title,
                artist: t.artist,
                durationMs: t.durationMs,
                spotifyUri: t.spotifyUri,
                externalUrl: t.externalUrl,
              })),
            }),
            signal: AbortSignal.timeout(9000),
            cache: 'no-store',
          });
          if (res.ok) {
            const json = (await res.json()) as { results?: Record<string, OpenBpmResult> };
            results = json.results ?? {};
          }
        } catch {
          // Server unavailable or timed out: continue cleanly with direct client iTunes preview fallback below
        }

        const directPatches: Record<string, NonNullable<GatekeepTrack['flowAnalysis']> & { durationMs?: number }> = {};
        const previewQueue: Array<{ track: GatekeepTrack; result: OpenBpmResult }> = [];
        const unresolvedForClientItunes: GatekeepTrack[] = [];

        for (const track of chunk) {
          const hit = results[track.id] ?? null;
          if (hit) {
            bpmLookupClientCache.set(track.id, hit);
            if (hit.bpm) {
              directPatches[track.id] = {
                bpm: hit.bpm,
                musicalKey: hit.musicalKey,
                energy: hit.energy,
                durationMs: hit.matchedDurationMs,
              };
              queueManager.setEntryAnalysisStatus(track.id, 'ready');
            } else if (hit.previewUrl && previewQueue.length < 6) {
              if (hit.matchedDurationMs && !track.durationMs) {
                directPatches[track.id] = { durationMs: hit.matchedDurationMs };
              }
              previewQueue.push({ track, result: hit });
            }
          } else {
            unresolvedForClientItunes.push(track);
          }
        }

        // Direct browser fallback (CORS: *) when signed out or ReccoBeats missed
        if (unresolvedForClientItunes.length > 0 && previewQueue.length < 6) {
          const { searchItunesPreviewWithDurationMatch } = await import('@/lib/openBpmLookup');
          const clientMatches = await Promise.all(
            unresolvedForClientItunes.slice(0, 6 - previewQueue.length).map(async (track) => ({
              track,
              hit: await searchItunesPreviewWithDurationMatch(track.title, track.artist, track.durationMs),
            }))
          );
          for (const { track, hit } of clientMatches) {
            bpmLookupClientCache.set(track.id, hit);
            if (hit?.previewUrl) {
              previewQueue.push({ track, result: hit });
            }
          }
        }

        if (Object.keys(directPatches).length > 0 && queueManager.patchTrackFlowMetadata(directPatches)) {
          if (!queueManager.state.isShuffled) {
            applyPlaylistFlowOrderSnapshot(syncQueueSnapshot);
          } else {
            usePlayerStore.setState(syncQueueSnapshot());
          }
        }

        for (const item of previewQueue) {
          if (!queueManager.state.queue.some((q) => q.id === item.track.id)) continue;
          const decodedMeta = await decodePreviewUrlBpmMetadata(item.track, item.result.previewUrl!);
          if (!decodedMeta?.bpm) continue;

          bpmLookupClientCache.set(item.track.id, { ...item.result, ...decodedMeta });
          if (queueManager.patchTrackFlowMetadata({ [item.track.id]: decodedMeta })) {
            queueManager.setEntryAnalysisStatus(item.track.id, 'ready');
            if (!queueManager.state.isShuffled) {
              applyPlaylistFlowOrderSnapshot(syncQueueSnapshot);
            } else {
              usePlayerStore.setState(syncQueueSnapshot());
            }
          }
        }
      }
    } catch {
      // Non-fatal: fallback heuristics remain active when offline
    } finally {
      for (const t of toFetch) inFlightBpmTrackIds.delete(t.id);
    }
  })();
}

function triggerDynamicLyricsFetch(trackId: string, title: string, artist: string, durationMs: number) {
  if (!title || typeof window === 'undefined') {
    usePlayerStore.getState().setLyricsStatus('unavailable');
    return;
  }
  if (activeLyricsAbortController) {
    activeLyricsAbortController.abort();
    activeLyricsAbortController = null;
  }
  usePlayerStore.getState().setLyricsStatus('loading');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  activeLyricsAbortController = controller;
  const isVault = trackId.startsWith('vault:');
  const isYouTube = trackId.startsWith('ytmusic:');
  const durationSec = durationMs > 0 && !(isVault && durationMs === 180_000) ? durationMs / 1000 : undefined;
  const runFetch = async () => {
    const primary = await fetchLyrics(title, artist, durationSec, controller?.signal);
    if (primary || (!isVault && !isYouTube) || durationSec === undefined || controller?.signal.aborted) return primary;
    // Retry without duration constraint for VAULT or YouTube music videos whose length differs from studio recordings
    return fetchLyrics(title, artist, undefined, controller?.signal);
  };
  void runFetch()
    .then(async (res) => {
      if (controller?.signal.aborted) return;
      if (usePlayerStore.getState().currentTrack.id !== trackId) return;
      if (res && res.synced && res.synced.length > 0) {
        const stateSnap = usePlayerStore.getState();
        const liveDur = stateSnap.durationMs || durationMs;
        if (isVault && !res.introOffsetMs) {
          const shifted = shiftVaultLyricsForIntro(res.synced, liveDur);
          usePlayerStore.getState().setLyrics(shifted.lyrics, 'loaded', shifted.shiftMs);
        } else {
          const ytShift = res.introOffsetMs ?? 0;
          const studioLyrics = ytShift !== 0 ? shiftLineTimestamps(res.synced, -ytShift) : res.synced;
          usePlayerStore.setState({ youtubeIntroOffsetMs: ytShift });
          const useShift = stateSnap.activeAudioOrigin === 'studio' ? 0 : ytShift;
          usePlayerStore.getState().setLyrics(
            useShift === ytShift ? res.synced : studioLyrics,
            'loaded',
            useShift
          );
        }
        return;
      }
      if (res && res.plain) {
        const rawLines = res.plain.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (rawLines.length > 0) {
          const stateSnap = usePlayerStore.getState();
          const liveDur = stateSnap.durationMs || durationMs;
          const introShift = Math.max(0, res.introOffsetMs ?? 0);
          usePlayerStore.setState({ youtubeIntroOffsetMs: introShift });
          const effShift = stateSnap.activeAudioOrigin === 'studio' ? 0 : introShift;
          const startAt = effShift > 0 ? effShift + 800 : 1500;
          const eff = liveDur > startAt + 10000 ? liveDur : startAt + rawLines.length * 4000;
          const span = Math.max(rawLines.length * 1500, eff - startAt - 3000);
          const step = Math.floor(span / rawLines.length);
          usePlayerStore.getState().setLyrics(
            rawLines.map((text, idx) => ({ timeMs: Math.max(0, startAt + idx * step), text, isEstimated: true })),
            'loaded',
            effShift
          );
          return;
        }
      }
      if (res?.isInstrumental) {
        usePlayerStore.getState().setLyricsStatus('instrumental');
        return;
      }
      usePlayerStore.getState().setLyricsStatus('unavailable');
    })
    .catch((err) => {
      if (err?.name === 'AbortError') return;
      console.warn('[usePlayerStore] Lyrics fetch error:', err);
      if (usePlayerStore.getState().currentTrack.id === trackId) {
        usePlayerStore.getState().setLyricsStatus('error');
      }
    });
}

function activateTrackInQueue(track: GatekeepTrack, origin?: QueueOrigin) {
  const existing = queueManager.state.queue.findIndex((t) => t.id === track.id);
  if (existing >= 0) {
    queueManager.jumpTo(existing);
    return;
  }
  queueManager.enqueue(track, true, origin ?? 'user_queue');
  const inserted = queueManager.state.queue.findIndex((t) => t.id === track.id);
  if (inserted >= 0) {
    queueManager.jumpTo(inserted);
  }
}

function syncQueueSnapshot() {
  return {
    queue: [...queueManager.state.queue],
    queueEntries: [...queueManager.state.entries],
    queueIndex: queueManager.state.currentIndex,
    queueRevision: queueManager.state.queueRevision,
  };
}

export const queueManager = new QueueManager([], -1);

export interface PlayerState {
  sleepTimer: import('@/lib/sleepTimer').SleepTimer | null;
  sleepGain: number;
  mode: PlaybackMode;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTimeMs: number;
  durationMs: number;
  volume: number; // 0 to 1
  isMuted: boolean;
  syncOffsetMs: number; // -2000 to +2000 ms
  isAutoplayBlocked: boolean;
  playbackError: string | null;
  youtubeFallbackTrackId: string | null;
  seekTarget: number | null; // Trigger for audio controller

  // Track & Lyrics
  currentTrack: CurrentTrack;
  demoTrackIndex: number;
  lyrics: LyricLine[];
  baseLyrics: LyricLine[];
  trackLyricShiftMs: number;
  youtubeIntroOffsetMs: number;
  activeAudioOrigin: 'youtube' | 'studio';
  manualSyncTouched: boolean;
  lyricsStatus: LyricsStatus;
  activeLineIndex: number;
  isHiddenWorldsEnabled: boolean;

  // Queue Subsystem
  queue: GatekeepTrack[];
  queueEntries: QueueEntryMeta[];
  queueIndex: number;
  queueRevision: number;
  repeatMode: RepeatMode;
  isShuffled: boolean;

  // Drawer Modals
  isSearchDrawerOpen: boolean;
  setIsSearchDrawerOpen: (open: boolean) => void;
  toggleSearchDrawer: () => void;
  isQueueDrawerOpen: boolean;
  setIsQueueDrawerOpen: (open: boolean) => void;
  toggleQueueDrawer: () => void;
  isSoundLabOpen: boolean;
  setIsSoundLabOpen: (open: boolean) => void;
  toggleSoundLab: () => void;

  // Sound Lab & Advanced Audio DSP
  eqBandsDb: number[];
  activeEqPresetId: string;
  customEqBandsDb: number[];
  savedCustomPresets: EqualizerPreset[];
  preampGainDb: number;
  stereoBalance: number;
  isMono: boolean;
  peakCombinedGainDb: number;
  preAttenuationGainDb: number;
  analysisAvailable: boolean;
  degradationReason?: DegradationReason;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  applyEqPreset: (presetId: string) => void;
  saveCustomPreset: (name: string) => EqualizerPreset | null;
  deleteCustomPreset: (presetId: string) => void;
  resetEq: () => void;
  setPreampGainDb: (gainDb: number) => void;
  setStereoBalance: (pan: number) => void;
  setIsMono: (isMono: boolean) => void;
  toggleMono: () => void;
  setAudioAnalysisStatus: (available: boolean, reason?: DegradationReason) => void;

  // Visualizer Mode
  visualizerMode: VisualizerMode;
  auditionOriginMode: VisualizerMode | null;
  isHudVisible: boolean;
  isHudDimmed: boolean;
  preferredPlaybackSource: PreferredPlaybackSource;
  visualIntensity: 'low' | 'medium' | 'high';
  isThermalAlbumArtMode: boolean;
  isSnowVisible: boolean;
  flowPreset: DjMixPresetId;
  flowBars: DjTransitionBars;
  flowSmartSkip: boolean;
  djMixEnabled: boolean;
  djMixIntensity: DjMixIntensity;
  isFlowDrawerOpen: boolean;
  flowLiveTelemetry: {
    frame?: DjLiveFrame;
    status: 'IDLE' | 'ARMED' | 'EXECUTING';
    progress: number;
    plan: DjTransitionSummary | null;
  };
  lastTransitionKind: 'flow_mix' | 'manual_skip' | 'direct';
  lastTransitionSeq: number;
  isVaultLibraryEnabled: boolean;
  isMomentsDrawerOpen: boolean;
  activeMomentLoop: { id: string; startMs: number; endMs: number } | null;
  isMiniOpen: boolean;

  // Actions
  setMode: (mode: PlaybackMode) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setIsBuffering: (isBuffering: boolean) => void;
  togglePlay: () => void;
  setCurrentTimeMs: (ms: number) => void;
  setDurationMs: (ms: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setSyncOffsetMs: (offset: number) => void;
  setIsAutoplayBlocked: (blocked: boolean) => void;
  setPlaybackError: (error: string | null) => void;
  setTrack: (track: CurrentTrack) => void;
  playingPlaylistId: string | null;
  playGatekeepTrack: (track: GatekeepTrack, playlistId?: string, origin?: QueueOrigin) => void;
  addToQueue: (track: GatekeepTrack | CurrentTrack, origin?: QueueOrigin) => void;
  enqueueAutoplayTail: (tracks: readonly GatekeepTrack[], seedTrack?: GatekeepTrack) => void;
  optimizePlaylistQueueForFlow: () => AutoplayRerankResult;
  commitNextQueueTrack: (expectedRevision?: number) => boolean;
  setQueueEntryAnalysisStatus: (trackId: string, status: QueueEntryAnalysisStatus) => void;
  playNext: (track: GatekeepTrack | CurrentTrack) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  cycleRepeatMode: () => RepeatMode;
  toggleShuffle: () => boolean;
  jumpToQueueIndex: (index: number) => void;
  setLyrics: (lyrics: LyricLine[], status?: LyricsStatus, initialShiftMs?: number) => void;
  shiftTrackLyrics: (deltaMs: number) => void;
  alignLyricLineToCurrentTime: (lineIndex: number) => void;
  resetTrackLyricShift: () => void;
  applyAutonomousAudioAlignment: (origin: 'youtube' | 'studio', detectedYouTubeShiftMs?: number) => void;
  setLyricsStatus: (status: LyricsStatus) => void;
  setHiddenWorldsEnabled: (enabled: boolean) => void;
  selectDemoTrack: (index: number) => void;
  loadCustomTrack: (track: DemoTrack) => void;
  nextTrack: (options?: { seamlessHandover?: boolean; incomingTimeMs?: number }) => void;
  prevTrack: () => void;
  seekTo: (timeMs: number) => void;
  clearSeekTarget: () => void;
  setVisualizerMode: (mode: VisualizerMode) => void;
  startAuditionTheme: (mode: VisualizerMode) => void;
  commitAuditionTheme: () => void;
  cancelAuditionTheme: () => void;
  cycleVisualizerMode: () => void;
  cycleTheme: () => void;
  setIsHudVisible: (visible: boolean) => void;
  toggleHud: () => void;
  setIsHudDimmed: (dimmed: boolean) => void;
  setPreferredPlaybackSource: (source: PreferredPlaybackSource) => void;
  setVisualIntensity: (intensity: 'low' | 'medium' | 'high') => void;
  toggleThermalAlbumArt: () => void;
  setIsSnowVisible: (visible: boolean) => void;
  toggleSnow: () => void;
  setFlowPreset: (preset: DjMixPresetId) => void;
  setFlowBars: (bars: DjTransitionBars) => void;
  setFlowSmartSkip: (enabled: boolean) => void;
  setDjMixEnabled: (enabled: boolean) => void;
  setDjMixIntensity: (intensity: DjMixIntensity) => void;
  toggleDjMixEnabled: () => void;
  setIsFlowDrawerOpen: (open: boolean) => void;
  toggleFlowDrawer: () => void;
  setFlowLiveTelemetry: (telemetry: {
    frame?: DjLiveFrame;
    status: 'IDLE' | 'ARMED' | 'EXECUTING';
    progress: number;
    plan: DjTransitionSummary | null;
  }) => void;
  setIsVaultLibraryEnabled: (enabled: boolean) => void;
  toggleVaultLibrary: () => void;
  setIsMomentsDrawerOpen: (open: boolean) => void;
  toggleMomentsDrawer: () => void;
  setActiveMomentLoop: (loop: { id: string; startMs: number; endMs: number } | null) => void;
  setIsMiniOpen: (open: boolean) => void;
}

export const EMPTY_TRACK: CurrentTrack = {
  id: '',
  title: '',
  artist: '',
  album: '',
  albumArt: '',
  durationMs: 0,
  palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
  vibeTag: '',
  storyQuote: '',
};

export const DEFAULT_SYNC_OFFSET_MS = 0;

function getInitialPreferredPlaybackSource(): PreferredPlaybackSource {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = localStorage.getItem('gatekeep_preferred_playback_source_v1');
    if (stored === 'gatekeep' || stored === 'spotify' || stored === 'auto') {
      return stored;
    }
  } catch {
    // Ignore localStorage access failures
  }
  return 'auto';
}

function getInitialSyncOffset(): number {
  if (typeof window === 'undefined') return DEFAULT_SYNC_OFFSET_MS;
  try {
    const stored = localStorage.getItem('gatekeep_sync_offset_ms');
    if (stored !== null) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed)) {
        // Reset obsolete legacy override defaults to calibrated 0ms
        if (parsed === -700 || parsed === -900 || parsed === -1600) return DEFAULT_SYNC_OFFSET_MS;
        return Math.max(-2000, Math.min(2000, parsed));
      }
    }
  } catch {
    // Ignore localStorage access failures
  }
  return DEFAULT_SYNC_OFFSET_MS;
}

// Clear any previously saved EQ/Sound Lab preset so audio always plays flat/original
// now that the Sound Lab UI is disabled.
try {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    window.localStorage.removeItem(SOUND_LAB_STORAGE_KEY);
  }
} catch {
  // Ignore localStorage access failures
}

const initialSoundLab = {
  ...DEFAULT_SOUND_LAB_SETTINGS,
  bandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.bandsDb],
  customBandsDb: [...DEFAULT_SOUND_LAB_SETTINGS.customBandsDb],
  savedCustomPresets: [],
};
const initialPeakCombinedGainDb = computePeakCombinedGain(
  initialSoundLab.bandsDb,
  initialSoundLab.preampGainDb
);
const initialPreAttenuationGainDb = computePreAttenuationGain(
  initialSoundLab.bandsDb,
  initialSoundLab.preampGainDb
);

function syncSoundCoreFromState(state: {
  eqBandsDb: number[];
  preampGainDb: number;
  stereoBalance: number;
  isMono: boolean;
}) {
  const core = getSharedSoundCore();
  for (let i = 0; i < 10; i++) {
    core.setBandGain(i, state.eqBandsDb[i] ?? 0);
  }
  core.setPreampGain(state.preampGainDb);
  core.setStereoBalance(state.stereoBalance);
  core.setMono(state.isMono);
}

syncSoundCoreFromState({
  eqBandsDb: [...initialSoundLab.bandsDb],
  preampGainDb: initialSoundLab.preampGainDb,
  stereoBalance: initialSoundLab.stereoBalance,
  isMono: initialSoundLab.isMono,
});

function persistSoundLabFromState(state: PlayerState) {
  saveSoundLabSettings({
    activePresetId: state.activeEqPresetId,
    bandsDb: state.eqBandsDb,
    customBandsDb: state.customEqBandsDb,
    preampGainDb: state.preampGainDb,
    stereoBalance: state.stereoBalance,
    isMono: state.isMono,
    savedCustomPresets: state.savedCustomPresets,
  });
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  mode: 'demo',
  isPlaying: false,
  isBuffering: false,
  currentTimeMs: 0,
  durationMs: 0,
  sleepTimer: null,
  sleepGain: 1,
  volume: 0.8,
  isMuted: false,
  syncOffsetMs: getInitialSyncOffset(),
  isAutoplayBlocked: false,
  playbackError: null,
  youtubeFallbackTrackId: null,
  seekTarget: null,

  currentTrack: EMPTY_TRACK,
  demoTrackIndex: 0,
  lyrics: [],
  baseLyrics: [],
  trackLyricShiftMs: 0,
  youtubeIntroOffsetMs: 0,
  activeAudioOrigin: 'youtube',
  manualSyncTouched: false,
  lyricsStatus: 'idle',
  activeLineIndex: -1,
  isHiddenWorldsEnabled: true,
  queue: [...queueManager.state.queue],
  queueEntries: [...queueManager.state.entries],
  queueIndex: queueManager.state.currentIndex,
  queueRevision: queueManager.state.queueRevision,
  repeatMode: queueManager.state.repeatMode,
  isShuffled: queueManager.state.isShuffled,
  isSearchDrawerOpen: false,
  isQueueDrawerOpen: false,
  isSoundLabOpen: false,
  eqBandsDb: [...initialSoundLab.bandsDb],
  activeEqPresetId: initialSoundLab.activePresetId,
  customEqBandsDb: [...initialSoundLab.customBandsDb],
  savedCustomPresets: [...(initialSoundLab.savedCustomPresets ?? [])],
  preampGainDb: initialSoundLab.preampGainDb,
  stereoBalance: initialSoundLab.stereoBalance,
  isMono: initialSoundLab.isMono,
  peakCombinedGainDb: initialPeakCombinedGainDb,
  preAttenuationGainDb: initialPreAttenuationGainDb,
  analysisAvailable: true,
  degradationReason: undefined,
  visualizerMode: 'constellation',
  auditionOriginMode: null,
  isHudVisible: true,
  isHudDimmed: false,
  preferredPlaybackSource: getInitialPreferredPlaybackSource(),
  visualIntensity: 'medium',
  isThermalAlbumArtMode: true,
  isSnowVisible: true,
  flowPreset: 'auto',
  flowBars: 'auto',
  flowSmartSkip: true,
  djMixEnabled: false,
  djMixIntensity: 'heavy',
  isFlowDrawerOpen: false,
  flowLiveTelemetry: { status: 'IDLE', progress: 0, plan: null },
  lastTransitionKind: 'direct',
  lastTransitionSeq: 0,
  isVaultLibraryEnabled: false,
  isMomentsDrawerOpen: false,
  activeMomentLoop: null,
  isMiniOpen: false,

  setIsSearchDrawerOpen: (isSearchDrawerOpen) => set({ isSearchDrawerOpen }),
  toggleSearchDrawer: () => set((state) => ({ isSearchDrawerOpen: !state.isSearchDrawerOpen })),
  setIsQueueDrawerOpen: (isQueueDrawerOpen) => set({ isQueueDrawerOpen }),
  toggleQueueDrawer: () => set((state) => ({ isQueueDrawerOpen: !state.isQueueDrawerOpen })),
  setIsSoundLabOpen: (isSoundLabOpen) => set({ isSoundLabOpen }),
  toggleSoundLab: () => set((state) => ({ isSoundLabOpen: !state.isSoundLabOpen })),

  setEqBandGain: (bandIndex, gainDb) => {
    if (!Number.isInteger(bandIndex) || bandIndex < 0 || bandIndex >= 10 || !Number.isFinite(gainDb)) {
      return;
    }
    const clamped = Math.max(MIN_BAND_GAIN_DB, Math.min(MAX_BAND_GAIN_DB, gainDb));
    const current = get();
    const nextBands = [...current.eqBandsDb];
    nextBands[bandIndex] = clamped;
    const nextCustomBands = [...nextBands];
    const peakCombinedGainDb = computePeakCombinedGain(nextBands, current.preampGainDb);
    const preAttenuationGainDb = computePreAttenuationGain(nextBands, current.preampGainDb);

    getSharedSoundCore().setBandGain(bandIndex, clamped);

    set({
      eqBandsDb: nextBands,
      customEqBandsDb: nextCustomBands,
      activeEqPresetId: 'custom',
      peakCombinedGainDb,
      preAttenuationGainDb,
    });
    persistSoundLabFromState(get());
  },

  applyEqPreset: (presetId) => {
    const current = get();
    let targetBands: number[] | null = null;
    let resolvedId = presetId;

    if (presetId === 'custom') {
      targetBands = [...current.customEqBandsDb];
    } else {
      const match =
        SOUND_LAB_PRESETS.find((p) => p.id === presetId) ??
        current.savedCustomPresets.find((p) => p.id === presetId) ??
        EQUALIZER_PRESETS.find((p) => p.id === presetId);
      if (!match) return;
      targetBands = [...match.gainsDb];
      resolvedId = match.id;
    }

    const peakCombinedGainDb = computePeakCombinedGain(targetBands, current.preampGainDb);
    const preAttenuationGainDb = computePreAttenuationGain(targetBands, current.preampGainDb);

    const core = getSharedSoundCore();
    for (let i = 0; i < 10; i++) {
      core.setBandGain(i, targetBands[i] ?? 0);
    }

    set({
      eqBandsDb: targetBands,
      activeEqPresetId: resolvedId,
      peakCombinedGainDb,
      preAttenuationGainDb,
    });
    persistSoundLabFromState(get());
  },

  saveCustomPreset: (name) => {
    const current = get();
    const trimmed = typeof name === 'string' ? name.trim() : '';
    const finalName = trimmed || `Custom ${current.savedCustomPresets.length + 1}`;
    const newPreset: EqualizerPreset = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      gainsDb: [...current.eqBandsDb],
    };
    const nextSaved = [...current.savedCustomPresets, newPreset];
    set({
      savedCustomPresets: nextSaved,
      activeEqPresetId: newPreset.id,
      customEqBandsDb: [...current.eqBandsDb],
    });
    persistSoundLabFromState(get());
    return newPreset;
  },

  deleteCustomPreset: (presetId) => {
    const current = get();
    const nextSaved = current.savedCustomPresets.filter((p) => p.id !== presetId);
    const nextActiveId = current.activeEqPresetId === presetId ? 'custom' : current.activeEqPresetId;
    set({
      savedCustomPresets: nextSaved,
      activeEqPresetId: nextActiveId,
    });
    persistSoundLabFromState(get());
  },

  resetEq: () => {
    const flatBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const core = getSharedSoundCore();
    core.resetEqualizer();
    core.setPreampGain(0);
    core.setStereoBalance(0);
    core.setMono(false);

    set({
      eqBandsDb: flatBands,
      activeEqPresetId: 'flat',
      preampGainDb: 0,
      stereoBalance: 0,
      isMono: false,
      peakCombinedGainDb: 0,
      preAttenuationGainDb: 0,
    });
    persistSoundLabFromState(get());
  },

  setPreampGainDb: (gainDb) => {
    if (typeof gainDb !== 'number' || !Number.isFinite(gainDb)) return;
    const clamped = Math.max(MIN_PREAMP_GAIN_DB, Math.min(MAX_PREAMP_GAIN_DB, gainDb));
    const current = get();
    const peakCombinedGainDb = computePeakCombinedGain(current.eqBandsDb, clamped);
    const preAttenuationGainDb = computePreAttenuationGain(current.eqBandsDb, clamped);

    getSharedSoundCore().setPreampGain(clamped);

    set({
      preampGainDb: clamped,
      peakCombinedGainDb,
      preAttenuationGainDb,
    });
    persistSoundLabFromState(get());
  },

  setStereoBalance: (pan) => {
    if (typeof pan !== 'number' || !Number.isFinite(pan)) return;
    const clamped = Math.max(MIN_STEREO_BALANCE, Math.min(MAX_STEREO_BALANCE, pan));
    getSharedSoundCore().setStereoBalance(clamped);
    set({ stereoBalance: clamped });
    persistSoundLabFromState(get());
  },

  setIsMono: (isMono) => {
    const nextMono = Boolean(isMono);
    getSharedSoundCore().setMono(nextMono);
    set({ isMono: nextMono });
    persistSoundLabFromState(get());
  },

  toggleMono: () => {
    const nextMono = !get().isMono;
    getSharedSoundCore().setMono(nextMono);
    set({ isMono: nextMono });
    persistSoundLabFromState(get());
  },

  setAudioAnalysisStatus: (analysisAvailable, degradationReason) =>
    set((state) => {
      if (state.analysisAvailable === analysisAvailable && state.degradationReason === degradationReason) {
        return state;
      }
      return { analysisAvailable, degradationReason };
    }),

  setMode: (mode) => set({ mode }),

  setIsPlaying: (isPlaying) => set((state) => ({ isPlaying, playbackError: isPlaying ? null : state.playbackError })),

  setIsBuffering: (isBuffering) => set({ isBuffering }),

  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying, playbackError: !state.isPlaying ? null : state.playbackError })),

  setCurrentTimeMs: (currentTimeMs) => {
    const { currentTimeMs: prevTime, lyrics, syncOffsetMs, activeLineIndex } = get();
    if (Math.abs(prevTime - currentTimeMs) < 0.5) return;
    const newActiveIndex = findActiveLineIndex(lyrics, currentTimeMs + syncOffsetMs);
    if (newActiveIndex !== activeLineIndex) {
      set({ currentTimeMs, activeLineIndex: newActiveIndex });
    } else {
      set({ currentTimeMs });
    }
  },

  setDurationMs: (durationMs) => set({ durationMs }),

  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), isMuted: false }),

  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),

  setSyncOffsetMs: (syncOffsetMs) => {
    const clampedOffset = Math.max(-2000, Math.min(2000, syncOffsetMs));
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_sync_offset_ms', String(clampedOffset));
      } catch {
        // Safe fallback
      }
    }
    const { lyrics, currentTimeMs } = get();
    const newActiveIndex = findActiveLineIndex(lyrics, currentTimeMs + clampedOffset);
    set({ syncOffsetMs: clampedOffset, activeLineIndex: newActiveIndex });
  },

  setIsAutoplayBlocked: (isAutoplayBlocked) => set({ isAutoplayBlocked }),

  setPlaybackError: (playbackError) => set({ playbackError }),

  setTrack: (track) => {
    const trackChanged = get().currentTrack.id !== track.id;
    activateTrackInQueue(mapCurrentTrackToGatekeepTrack(track));
    set((state) => ({
      currentTrack: track,
      playbackError: null,
      lastTransitionKind: trackChanged ? 'direct' : state.lastTransitionKind,
      lastTransitionSeq: trackChanged ? state.lastTransitionSeq + 1 : state.lastTransitionSeq,
      durationMs: track.durationMs || 0,
      currentTimeMs: 0,
      lyrics: trackChanged ? [] : state.lyrics,
      baseLyrics: trackChanged ? [] : state.baseLyrics,
      trackLyricShiftMs: trackChanged ? 0 : state.trackLyricShiftMs,
      youtubeIntroOffsetMs: trackChanged ? 0 : state.youtubeIntroOffsetMs,
      activeAudioOrigin: trackChanged ? 'youtube' : state.activeAudioOrigin,
      manualSyncTouched: trackChanged ? false : state.manualSyncTouched,
      lyricsStatus: trackChanged ? 'idle' : state.lyricsStatus,
      activeLineIndex: trackChanged ? -1 : state.activeLineIndex,
      seekTarget: null,
      ...syncQueueSnapshot(),
    }));
    triggerOfficialArtworkFetch(track.id, track.title, track.artist, track.albumArt);
  },

  playingPlaylistId: null,
  playGatekeepTrack: (track: GatekeepTrack, playlistId?: string, origin?: QueueOrigin) => {
    activateTrackInQueue(track, origin ?? (playlistId ? 'saved_playlist' : 'user_queue'));
    const current = mapGatekeepTrackToCurrentTrack(track);
    const initialLyrics = getTrackLyrics(track.id);
    set({
      mode: 'demo',
      currentTrack: current,
      playbackError: null,
      playingPlaylistId: playlistId ?? null,
      lyrics: initialLyrics,
      baseLyrics: initialLyrics,
      trackLyricShiftMs: 0,
      youtubeIntroOffsetMs: 0,
      activeAudioOrigin: 'youtube',
      manualSyncTouched: false,
      lyricsStatus: initialLyrics.length > 0 ? 'loaded' : track.title ? 'loading' : 'unavailable',
      durationMs: track.durationMs,
      currentTimeMs: 0,
      activeLineIndex: -1,
      isPlaying: true,
      isBuffering: true,
      seekTarget: 0,
      ...syncQueueSnapshot(),
    });
    if (initialLyrics.length === 0 && track.title) {
      triggerDynamicLyricsFetch(track.id, track.title, track.artist, track.durationMs);
    }
    triggerOfficialArtworkFetch(track.id, track.title, track.artist, track.albumArt);
  },

  addToQueue: (track, origin) => {
    const gkTrack = 'provider' in track ? (track as GatekeepTrack) : mapCurrentTrackToGatekeepTrack(track as CurrentTrack);
    queueManager.enqueue(gkTrack, false, origin);
    set(syncQueueSnapshot());
  },

  enqueueAutoplayTail: (tracks, seedTrack) => {
    if (!tracks.length) return;
    const { added, queueRevision } = queueManager.enqueueAutoplayTail(tracks);
    if (added === 0) return;

    const anchor =
      seedTrack ??
      queueManager.state.currentTrack ??
      mapCurrentTrackToGatekeepTrack(get().currentTrack);
    const { items } = extractUncommittedAutoplaySuffix(
      queueManager.state.queue,
      queueManager.state.entries,
      queueManager.state.currentIndex
    );

    if (anchor && items.length > 1) {
      const plan = rankAutoplayCandidates(
        anchor,
        items.map((entry) => entry.track),
        { recentHistory: [anchor, ...queueManager.state.history.slice(0, 4)] }
      );
      recordContextRankingSnapshot(plan);
      queueManager.rerankAutoplayTail(
        plan.orderedTracks.map((t) => t.id),
        queueRevision,
        { confidenceById: plan.confidenceById }
      );
    }
    set(syncQueueSnapshot());
  },

  optimizePlaylistQueueForFlow: () => {
    const res = queueManager.optimizePlaylistForDjFlow(queueManager.state.queueRevision);
    if (res.applied) {
      set(syncQueueSnapshot());
    }
    triggerPlaylistOpenBpmLookup(syncQueueSnapshot);
    return res;
  },

  commitNextQueueTrack: (expectedRevision) => {
    const ok = queueManager.commitNextTrack(expectedRevision);
    if (ok) set(syncQueueSnapshot());
    return ok;
  },

  setQueueEntryAnalysisStatus: (trackId, status) => {
    queueManager.setEntryAnalysisStatus(trackId, status);
    set({ queueEntries: [...queueManager.state.entries] });
  },

  playNext: (track) => {
    const gkTrack = 'provider' in track ? (track as GatekeepTrack) : mapCurrentTrackToGatekeepTrack(track as CurrentTrack);
    queueManager.enqueue(gkTrack, true, 'explicit_next');
    set(syncQueueSnapshot());
  },

  removeFromQueue: (index) => {
    queueManager.dequeue(index);
    set({
      ...syncQueueSnapshot(),
      currentTrack: queueManager.state.currentTrack ? mapGatekeepTrackToCurrentTrack(queueManager.state.currentTrack) : get().currentTrack,
    });
  },

  reorderQueue: (fromIndex, toIndex) => {
    queueManager.reorder(fromIndex, toIndex);
    set(syncQueueSnapshot());
  },

  clearQueue: () => {
    queueManager.clearQueue();
    set(syncQueueSnapshot());
  },

  cycleRepeatMode: () => {
    const mode = queueManager.cycleRepeatMode();
    set({ repeatMode: mode });
    return mode;
  },

  toggleShuffle: () => {
    const isShuffled = queueManager.toggleShuffle();
    set({
      isShuffled,
      ...syncQueueSnapshot(),
    });
    return isShuffled;
  },

  jumpToQueueIndex: (index) => {
    const track = queueManager.jumpTo(index);
    if (track) {
      const current = mapGatekeepTrackToCurrentTrack(track);
      const initialLyrics = getTrackLyrics(track.id);
      set({
        mode: 'demo',
        currentTrack: current,
        playbackError: null,
        lyrics: initialLyrics,
        baseLyrics: initialLyrics,
        trackLyricShiftMs: 0,
        lyricsStatus: initialLyrics.length > 0 ? 'loaded' : track.title ? 'loading' : 'unavailable',
        durationMs: track.durationMs,
        currentTimeMs: 0,
        activeLineIndex: -1,
        isPlaying: true,
        isBuffering: true,
        seekTarget: 0,
        ...syncQueueSnapshot(),
      });
      if (initialLyrics.length === 0 && track.title) {
        triggerDynamicLyricsFetch(track.id, track.title, track.artist, track.durationMs);
      }
      triggerOfficialArtworkFetch(track.id, track.title, track.artist, track.albumArt);
    }
  },

  setLyricsStatus: (lyricsStatus) => set({ lyricsStatus }),
  setHiddenWorldsEnabled: (isHiddenWorldsEnabled) => set({ isHiddenWorldsEnabled }),

  setLyrics: (lyrics, status, initialShiftMs = 0) => {
    const cleanedLyrics = (lyrics || [])
      .filter((line) => line && line.text && !isCreditOrMetadataLine(line.text))
      .map((line) => {
        const cleanText = cleanLyricText(line.text);
        const enhancedWords = (!line.words || line.words.length === 0) && /<\s*\d{1,3}:\d{2}/.test(line.text)
          ? parseEnhancedWordTimings(line.text, line.timeMs)
          : line.words?.map((w, idx) => {
              const cleanW = cleanLyricText(w.text);
              return {
                ...w,
                text: cleanW,
                charCount: cleanW.length,
              };
            }).filter((w) => Boolean(w.text));
        return {
          ...line,
          text: cleanText,
          ...(enhancedWords && enhancedWords.length > 0 ? { words: enhancedWords } : {}),
        };
      })
      .filter((line) => line && line.text && !isCreditOrMetadataLine(line.text));
    const safeShift = Number.isFinite(initialShiftMs) ? Math.max(-180_000, Math.min(180_000, Math.round(initialShiftMs))) : 0;
    const baseLyrics = safeShift !== 0 ? shiftLineTimestamps(cleanedLyrics, -safeShift) : cleanedLyrics;
    const { currentTimeMs, syncOffsetMs } = get();
    const newActiveIndex = findActiveLineIndex(cleanedLyrics, currentTimeMs + syncOffsetMs);
    const nextStatus: LyricsStatus = status ?? (cleanedLyrics.length > 0 ? 'loaded' : 'unavailable');
    set({
      lyrics: cleanedLyrics,
      baseLyrics,
      trackLyricShiftMs: safeShift,
      ...(safeShift !== 0 ? { youtubeIntroOffsetMs: safeShift } : {}),
      activeLineIndex: newActiveIndex,
      lyricsStatus: nextStatus,
    });
  },

  shiftTrackLyrics: (deltaMs: number) => {
    const { baseLyrics, lyrics, trackLyricShiftMs, currentTimeMs, syncOffsetMs } = get();
    const origin = baseLyrics.length ? baseLyrics : lyrics;
    if (!origin.length || !Number.isFinite(deltaMs)) return;
    const nextShift = Math.max(-180_000, Math.min(180_000, Math.round(trackLyricShiftMs + deltaMs)));
    const shifted = shiftLineTimestamps(origin, nextShift);
    set({
      baseLyrics: origin,
      lyrics: shifted,
      trackLyricShiftMs: nextShift,
      manualSyncTouched: true,
      activeLineIndex: findActiveLineIndex(shifted, currentTimeMs + syncOffsetMs),
    });
  },

  alignLyricLineToCurrentTime: (lineIndex: number) => {
    const { baseLyrics, lyrics, currentTimeMs, syncOffsetMs } = get();
    const origin = baseLyrics.length ? baseLyrics : lyrics;
    if (!origin.length || lineIndex < 0 || lineIndex >= origin.length) return;
    const nextShift = Math.max(-180_000, Math.min(180_000, Math.round(currentTimeMs - origin[lineIndex].timeMs)));
    const shifted = shiftLineTimestamps(origin, nextShift);
    set({
      baseLyrics: origin,
      lyrics: shifted,
      trackLyricShiftMs: nextShift,
      manualSyncTouched: true,
      activeLineIndex: findActiveLineIndex(shifted, currentTimeMs + syncOffsetMs),
    });
  },

  resetTrackLyricShift: () => {
    const { baseLyrics, lyrics, currentTimeMs, syncOffsetMs } = get();
    const origin = baseLyrics.length ? baseLyrics : lyrics;
    if (!origin.length) return;
    set({
      lyrics: origin,
      trackLyricShiftMs: 0,
      manualSyncTouched: false,
      activeLineIndex: findActiveLineIndex(origin, currentTimeMs + syncOffsetMs),
    });
  },

  applyAutonomousAudioAlignment: (originKind, detectedYouTubeShiftMs) => {
    const {
      baseLyrics, lyrics, youtubeIntroOffsetMs, manualSyncTouched,
      trackLyricShiftMs, currentTimeMs, syncOffsetMs,
    } = get();
    const nextYtShift =
      typeof detectedYouTubeShiftMs === 'number' && Number.isFinite(detectedYouTubeShiftMs) && Math.abs(detectedYouTubeShiftMs) >= 800
        ? Math.max(-180_000, Math.min(180_000, Math.round(detectedYouTubeShiftMs)))
        : youtubeIntroOffsetMs;

    if (manualSyncTouched) {
      set({ activeAudioOrigin: originKind, youtubeIntroOffsetMs: nextYtShift });
      return;
    }

    const rawBase = baseLyrics.length ? baseLyrics : lyrics;
    if (!rawBase.length) {
      set({ activeAudioOrigin: originKind, youtubeIntroOffsetMs: nextYtShift });
      return;
    }

    const desiredShift = originKind === 'studio' ? 0 : nextYtShift;
    if (desiredShift === trackLyricShiftMs) {
      set({ activeAudioOrigin: originKind, youtubeIntroOffsetMs: nextYtShift });
      return;
    }

    const aligned = desiredShift === 0 ? rawBase : shiftLineTimestamps(rawBase, desiredShift);
    set({
      activeAudioOrigin: originKind,
      youtubeIntroOffsetMs: nextYtShift,
      baseLyrics: rawBase,
      lyrics: aligned,
      trackLyricShiftMs: desiredShift,
      activeLineIndex: findActiveLineIndex(aligned, currentTimeMs + syncOffsetMs),
    });
  },

  selectDemoTrack: (index: number) => {
    const safeIndex = Math.max(0, Math.min(DEMO_TRACKS.length - 1, index));
    const demo = DEMO_TRACKS[safeIndex];
    const track = demoTrackToCurrentTrack(demo);
    const qIndex = queueManager.state.queue.findIndex((t) => t.id === track.id);
    if (qIndex >= 0) {
      queueManager.jumpTo(qIndex);
    }

    set({
      mode: 'demo',
      demoTrackIndex: safeIndex,
      currentTrack: track,
      playbackError: null,
      lyrics: demo.lyrics,
      baseLyrics: demo.lyrics,
      trackLyricShiftMs: 0,
      youtubeIntroOffsetMs: 0,
      activeAudioOrigin: 'studio',
      manualSyncTouched: false,
      lyricsStatus: demo.lyrics.length > 0 ? 'loaded' : demo.title ? 'loading' : 'unavailable',
      durationMs: demo.durationMs,
      currentTimeMs: 0,
      activeLineIndex: findActiveLineIndex(demo.lyrics, get().syncOffsetMs),
      isPlaying: true,
      isBuffering: true,
      seekTarget: 0,
      ...syncQueueSnapshot(),
    });
    if ((!demo.lyrics || demo.lyrics.length === 0) && demo.title) {
      triggerDynamicLyricsFetch(track.id, track.title, track.artist, demo.durationMs);
    }
  },

  loadCustomTrack: (track: DemoTrack) => {
    const current = demoTrackToCurrentTrack(track);
    activateTrackInQueue(demoTrackToGatekeepTrack(track));
    set({
      mode: 'demo',
      currentTrack: current,
      playbackError: null,
      lyrics: track.lyrics,
      baseLyrics: track.lyrics,
      trackLyricShiftMs: 0,
      youtubeIntroOffsetMs: 0,
      activeAudioOrigin: track.id.startsWith('ytmusic:') ? 'youtube' : 'studio',
      manualSyncTouched: false,
      lyricsStatus: track.lyrics.length > 0 ? 'loaded' : track.title ? 'loading' : 'unavailable',
      durationMs: track.durationMs,
      currentTimeMs: 0,
      activeLineIndex: findActiveLineIndex(track.lyrics, get().syncOffsetMs),
      isPlaying: true,
      isBuffering: true,
      seekTarget: 0,
      ...syncQueueSnapshot(),
    });
    if ((!track.lyrics || track.lyrics.length === 0) && track.title) {
      triggerDynamicLyricsFetch(track.id, track.title, track.artist, track.durationMs);
    }
    triggerOfficialArtworkFetch(track.id, track.title, track.artist, track.albumArt);
  },

  nextTrack: (options) => {
    const seamlessMs =
      options?.seamlessHandover && typeof options.incomingTimeMs === 'number' && Number.isFinite(options.incomingTimeMs)
        ? Math.max(0, options.incomingTimeMs)
        : null;
    const transitionKind: 'flow_mix' | 'manual_skip' = options?.seamlessHandover ? 'flow_mix' : 'manual_skip';
    const nextTransitionSeq = get().lastTransitionSeq + 1;
    const qTrack = queueManager.next();
    if (qTrack) {
      const current = mapGatekeepTrackToCurrentTrack(qTrack);
      const initialLyrics = getTrackLyrics(qTrack.id);
      const nextTimeMs = seamlessMs ?? 0;
      set({
        mode: 'demo',
        currentTrack: current,
        playbackError: null,
        lyrics: initialLyrics,
        baseLyrics: initialLyrics,
        trackLyricShiftMs: 0,
        youtubeIntroOffsetMs: 0,
        activeAudioOrigin: 'youtube',
        manualSyncTouched: false,
        lyricsStatus: initialLyrics.length > 0 ? 'loaded' : qTrack.title ? 'loading' : 'unavailable',
        durationMs: qTrack.durationMs,
        currentTimeMs: nextTimeMs,
        activeLineIndex: findActiveLineIndex(initialLyrics, nextTimeMs + get().syncOffsetMs),
        isPlaying: true,
        isBuffering: seamlessMs !== null ? false : true,
        seekTarget: seamlessMs !== null ? null : 0,
        lastTransitionKind: transitionKind,
        lastTransitionSeq: nextTransitionSeq,
        ...syncQueueSnapshot(),
      });
      if (initialLyrics.length === 0 && qTrack.title) {
        triggerDynamicLyricsFetch(qTrack.id, qTrack.title, qTrack.artist, qTrack.durationMs);
      }
      triggerOfficialArtworkFetch(qTrack.id, qTrack.title, qTrack.artist, qTrack.albumArt);
      return;
    }
    const { currentTrack, loadCustomTrack } = get();
    const allIndex = ALL_DEMO_TRACKS.findIndex((t) => t.id === currentTrack.id);
    if (allIndex !== -1) {
      const nextAllIndex = (allIndex + 1) % ALL_DEMO_TRACKS.length;
      loadCustomTrack(ALL_DEMO_TRACKS[nextAllIndex]);
    } else {
      // A real queue ending must never start the bundled demo catalog.
      set({ isPlaying: false, isBuffering: false, seekTarget: null });
      return;
    }
    if (seamlessMs !== null) {
      set((state) => ({
        currentTimeMs: seamlessMs,
        activeLineIndex: findActiveLineIndex(state.lyrics, seamlessMs + state.syncOffsetMs),
        isBuffering: false,
        seekTarget: null,
        lastTransitionKind: transitionKind,
        lastTransitionSeq: nextTransitionSeq,
      }));
    } else {
      set({ lastTransitionKind: transitionKind, lastTransitionSeq: nextTransitionSeq });
    }
  },

  prevTrack: () => {
    if (get().currentTimeMs > 3000) {
      get().seekTo(0);
      return;
    }
    const nextTransitionSeq = get().lastTransitionSeq + 1;
    const qTrack = queueManager.prev();
    if (qTrack) {
      const current = mapGatekeepTrackToCurrentTrack(qTrack);
      const initialLyrics = getTrackLyrics(qTrack.id);
      set({
        mode: 'demo',
        currentTrack: current,
        playbackError: null,
        lyrics: initialLyrics,
        baseLyrics: initialLyrics,
        trackLyricShiftMs: 0,
        youtubeIntroOffsetMs: 0,
        activeAudioOrigin: 'youtube',
        manualSyncTouched: false,
        lyricsStatus: initialLyrics.length > 0 ? 'loaded' : qTrack.title ? 'loading' : 'unavailable',
        durationMs: qTrack.durationMs,
        currentTimeMs: 0,
        activeLineIndex: findActiveLineIndex(initialLyrics, get().syncOffsetMs),
        isPlaying: true,
        isBuffering: true,
        seekTarget: 0,
        lastTransitionKind: 'manual_skip',
        lastTransitionSeq: nextTransitionSeq,
        ...syncQueueSnapshot(),
      });
      if (initialLyrics.length === 0 && qTrack.title) {
        triggerDynamicLyricsFetch(qTrack.id, qTrack.title, qTrack.artist, qTrack.durationMs);
      }
      triggerOfficialArtworkFetch(qTrack.id, qTrack.title, qTrack.artist, qTrack.albumArt);
      return;
    }
    const { currentTrack, loadCustomTrack } = get();
    const allIndex = ALL_DEMO_TRACKS.findIndex((t) => t.id === currentTrack.id);
    if (allIndex !== -1) {
      const prevAllIndex = (allIndex - 1 + ALL_DEMO_TRACKS.length) % ALL_DEMO_TRACKS.length;
      loadCustomTrack(ALL_DEMO_TRACKS[prevAllIndex]);
      return;
    }
    if (currentTrack.id) get().seekTo(0);
  },

  seekTo: (timeMs: number) => {
    if (!Number.isFinite(timeMs)) return;
    const maxDuration = get().durationMs !== undefined && get().durationMs !== null ? get().durationMs : Infinity;
    const clamped = Math.max(0, Math.min(maxDuration, timeMs));
    const { lyrics, syncOffsetMs } = get();
    const activeLineIndex = findActiveLineIndex(lyrics, clamped + syncOffsetMs);
    set({
      currentTimeMs: clamped,
      activeLineIndex,
      seekTarget: clamped,
    });
  },

  clearSeekTarget: () => set({ seekTarget: null }),

  setVisualizerMode: (mode) => {
    const validMode = ALL_THEME_MODES.includes(mode) ? mode : 'constellation';
    set({ visualizerMode: validMode, auditionOriginMode: null });
  },

  startAuditionTheme: (mode) => {
    const validMode = ALL_THEME_MODES.includes(mode) ? mode : 'constellation';
    set((state) => ({
      auditionOriginMode: state.auditionOriginMode ?? state.visualizerMode,
      visualizerMode: validMode,
    }));
  },

  commitAuditionTheme: () => {
    set({ auditionOriginMode: null });
  },

  cancelAuditionTheme: () => {
    set((state) => {
      if (!state.auditionOriginMode) return state;
      return {
        visualizerMode: state.auditionOriginMode,
        auditionOriginMode: null,
      };
    });
  },

  cycleVisualizerMode: () => {
    get().cycleTheme();
  },

  cycleTheme: () => {
    const current = get().visualizerMode;
    const currentIndex = THEME_MODES.indexOf(current);
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % THEME_MODES.length;
    set({ visualizerMode: THEME_MODES[nextIndex], auditionOriginMode: null });
  },

  setIsHudVisible: (isHudVisible) => set({ isHudVisible, isHudDimmed: false }),
  toggleHud: () => set((state) => ({ isHudVisible: !state.isHudVisible, isHudDimmed: false })),
  setIsHudDimmed: (isHudDimmed) =>
    set((state) => (state.isHudDimmed === isHudDimmed ? state : { isHudDimmed })),
  setPreferredPlaybackSource: (preferredPlaybackSource) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_preferred_playback_source_v1', preferredPlaybackSource);
      } catch {}
    }
    set({ preferredPlaybackSource });
  },
  setVisualIntensity: (visualIntensity) => set({ visualIntensity }),
  toggleThermalAlbumArt: () => set((state) => ({ isThermalAlbumArtMode: !state.isThermalAlbumArtMode })),
  setIsSnowVisible: (isSnowVisible) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_seasonal_snow_v1', isSnowVisible ? '1' : '0');
      } catch {}
    }
    set({ isSnowVisible });
  },
  toggleSnow: () =>
    set((state) => {
      const next = !state.isSnowVisible;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('gatekeep_seasonal_snow_v1', next ? '1' : '0');
        } catch {}
      }
      return { isSnowVisible: next };
    }),
  setFlowPreset: (flowPreset) => set({ flowPreset }),
  setFlowBars: (flowBars) => set({ flowBars }),
  setFlowSmartSkip: (flowSmartSkip) => set({ flowSmartSkip }),
  setDjMixEnabled: (djMixEnabled) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_dj_mix_enabled_v1', djMixEnabled ? '1' : '0');
      } catch {}
    }
    set({ djMixEnabled });
  },
  setDjMixIntensity: (djMixIntensity) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_dj_mix_intensity_v1', djMixIntensity);
      } catch {}
    }
    set({ djMixIntensity });
  },
  toggleDjMixEnabled: () =>
    set((state) => {
      const next = !state.djMixEnabled;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('gatekeep_dj_mix_enabled_v1', next ? '1' : '0');
        } catch {}
      }
      return { djMixEnabled: next };
    }),
  setIsFlowDrawerOpen: (isFlowDrawerOpen) => set({ isFlowDrawerOpen }),
  toggleFlowDrawer: () => set((state) => ({ isFlowDrawerOpen: !state.isFlowDrawerOpen })),
  setFlowLiveTelemetry: (flowLiveTelemetry) => set({ flowLiveTelemetry }),
  setIsVaultLibraryEnabled: (isVaultLibraryEnabled) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_vault_library_v1', isVaultLibraryEnabled ? '1' : '0');
      } catch {}
    }
    set({ isVaultLibraryEnabled });
  },
  toggleVaultLibrary: () =>
    set((state) => {
      const next = !state.isVaultLibraryEnabled;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('gatekeep_vault_library_v1', next ? '1' : '0');
        } catch {}
      }
      return { isVaultLibraryEnabled: next };
    }),
  setIsMomentsDrawerOpen: (isMomentsDrawerOpen) => set({ isMomentsDrawerOpen }),
  toggleMomentsDrawer: () => set((state) => ({ isMomentsDrawerOpen: !state.isMomentsDrawerOpen })),
  setActiveMomentLoop: (activeMomentLoop) => set({ activeMomentLoop }),
  setIsMiniOpen: (isMiniOpen) => set({ isMiniOpen }),
}));

registerSessionProfileAnalyzedUpdater(() => {
  const state = usePlayerStore.getState();
  if (!queueManager.state.isShuffled) {
    state.optimizePlaylistQueueForFlow();
  }
});
