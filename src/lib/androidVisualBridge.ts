import {
  getCachedTrackAudioCues,
  getSharedAnalysisProfileCache,
  resolveTrackBpm,
  resolveTrackSourceVersion,
} from '@/engine/flow';
import type { GatekeepTrack, RepeatMode } from '@/engine/types';
import type { LyricLine } from '@/lib/lrclib';
import type { CurrentTrack, PlaybackMode, VisualizerMode } from '@/stores/usePlayerStore';

const FALLBACK_PALETTE: [string, string, string, string] = [
  '#05050A',
  '#1E1B4B',
  '#50578C',
  '#E6D6BA',
];

const MAX_SNAPSHOT_CHARS = 60_000;
const MAX_LYRIC_LINES = 260;

export interface AndroidVisualSnapshotInput {
  currentTrack: CurrentTrack;
  mode: PlaybackMode;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  syncOffsetMs: number;
  visualizerMode: VisualizerMode;
  liteMode: boolean;
  isFavourite: boolean;
  lyrics: LyricLine[];
  videoId?: string;
  queue: GatekeepTrack[];
  queueIndex: number;
  repeatMode: RepeatMode;
}

export interface CompactAndroidLyricLine {
  t: number;
  text: string;
  words?: Array<[number, number, string]>;
}

export interface AndroidVisualSnapshot {
  action: 'visual';
  trackId: string;
  metadata: {
    title: string;
    artist: string;
    cover: string;
    video: string;
    palette: [string, string, string, string];
    themeId: VisualizerMode;
    liteMode: boolean;
    favourite: boolean;
  };
  nextTrack: { title: string; artist: string } | null;
  clock: {
    positionMs: number;
    durationMs: number;
    rate: number;
    playing: boolean;
    buffering: boolean;
    active: boolean;
    syncOffsetMs: number;
  };
  beatGrid: {
    bpm: number;
    firstBeatMs: number;
    energy: number;
  };
  lyrics: CompactAndroidLyricLine[];
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function normalizePalette(raw?: readonly string[]): [string, string, string, string] {
  if (!Array.isArray(raw) || raw.length < 4) return [...FALLBACK_PALETTE];
  return [
    typeof raw[0] === 'string' && raw[0] ? raw[0] : FALLBACK_PALETTE[0],
    typeof raw[1] === 'string' && raw[1] ? raw[1] : FALLBACK_PALETTE[1],
    typeof raw[2] === 'string' && raw[2] ? raw[2] : FALLBACK_PALETTE[2],
    typeof raw[3] === 'string' && raw[3] ? raw[3] : FALLBACK_PALETTE[3],
  ];
}

export function resolveNextTrackPreview(
  currentTrack: CurrentTrack,
  queue: readonly GatekeepTrack[],
  queueIndex: number,
  repeatMode: RepeatMode
): { title: string; artist: string } | null {
  if (!currentTrack.title) return null;
  if (repeatMode === 'track') {
    return { title: currentTrack.title, artist: currentTrack.artist || '' };
  }
  if (queueIndex >= 0 && queueIndex + 1 < queue.length) {
    const next = queue[queueIndex + 1];
    return next?.title ? { title: next.title, artist: next.artist || '' } : null;
  }
  if (repeatMode === 'queue' && queue.length > 1) {
    const first = queue[0];
    return first?.title ? { title: first.title, artist: first.artist || '' } : null;
  }
  return null;
}

export function extractTrackBeatGridSummary(
  currentTrack: CurrentTrack,
  durationMs: number,
  queue: readonly GatekeepTrack[],
  queueIndex: number
): { bpm: number; firstBeatMs: number; energy: number } {
  const matchedQueueTrack =
    (queueIndex >= 0 && queue[queueIndex]?.id === currentTrack.id ? queue[queueIndex] : undefined) ??
    queue.find((t) => t.id === currentTrack.id);

  const profile = matchedQueueTrack
    ? getSharedAnalysisProfileCache().getSync(
        currentTrack.id,
        resolveTrackSourceVersion(matchedQueueTrack)
      )
    : null;
  const cues = currentTrack.id ? getCachedTrackAudioCues(currentTrack.id) : undefined;

  const rawBpm =
    profile?.globalBpm?.value ??
    cues?.detectedBpm ??
    matchedQueueTrack?.flowAnalysis?.bpm ??
    resolveTrackBpm({
      id: currentTrack.id || 'unknown',
      title: currentTrack.title || 'Gatekeep',
      artist: currentTrack.artist,
      durationMs: Math.max(0, Math.round(durationMs || currentTrack.durationMs || 0)),
      vibeTag: currentTrack.vibeTag,
      flowAnalysis: matchedQueueTrack?.flowAnalysis,
    });

  const bpm = Math.max(40, Math.min(240, Math.round(rawBpm * 10) / 10));
  const rawFirstBeat =
    profile?.downbeatTimestampsMs?.[0] ??
    profile?.beatTimestampsMs?.[0] ??
    cues?.introBeatMs ??
    0;
  const firstBeatMs = Number.isFinite(rawFirstBeat) ? Math.max(0, Math.round(rawFirstBeat)) : 0;
  const rawEnergy =
    profile?.energy?.value ??
    matchedQueueTrack?.flowAnalysis?.energy ??
    0.55;
  const energy = Number(clampUnit(rawEnergy, 0.55).toFixed(3));

  return { bpm, firstBeatMs, energy };
}

function packLyrics(lyrics: readonly LyricLine[], includeWords: boolean): CompactAndroidLyricLine[] {
  const out: CompactAndroidLyricLine[] = [];
  for (let i = 0; i < lyrics.length && out.length < MAX_LYRIC_LINES; i++) {
    const line = lyrics[i];
    if (!line || !line.text || !line.text.trim()) continue;
    const item: CompactAndroidLyricLine = {
      t: Math.max(0, Math.round(line.timeMs || 0)),
      text: line.text.trim(),
    };
    if (includeWords && Array.isArray(line.words) && line.words.length > 0) {
      const words: Array<[number, number, string]> = [];
      for (const w of line.words) {
        if (!w || !w.text || !w.text.trim()) continue;
        const startMs = Math.max(0, Math.round(w.startMs ?? item.t));
        const endMs = Math.max(startMs + 40, Math.round(w.endMs ?? startMs + 300));
        words.push([startMs, endMs, w.text.trim()]);
      }
      if (words.length > 0) item.words = words;
    }
    out.push(item);
  }
  return out;
}

export function buildAndroidVisualSnapshot(input: AndroidVisualSnapshotInput): AndroidVisualSnapshot {
  const {
    currentTrack,
    mode,
    isPlaying,
    isBuffering,
    positionMs,
    durationMs,
    syncOffsetMs,
    visualizerMode,
    liteMode,
    isFavourite,
    lyrics,
    videoId,
    queue,
    queueIndex,
    repeatMode,
  } = input;

  const cover = currentTrack.albumArt || '';
  const safeCover = cover.startsWith('https://') && cover.length <= 2048 ? cover : '';
  const safeDuration = Math.max(0, Math.round(durationMs || currentTrack.durationMs || 0));
  const safePos = Math.max(0, Math.round(positionMs || 0));
  const active = mode === 'demo' && Boolean(currentTrack.title);
  const playing = active && isPlaying;

  return {
    action: 'visual',
    trackId: currentTrack.id || '',
    metadata: {
      title: currentTrack.title || '',
      artist: currentTrack.artist || '',
      cover: safeCover,
      video: videoId || '',
      palette: normalizePalette(currentTrack.palette),
      themeId: visualizerMode,
      liteMode: Boolean(liteMode),
      favourite: Boolean(isFavourite),
    },
    nextTrack: resolveNextTrackPreview(currentTrack, queue, queueIndex, repeatMode),
    clock: {
      positionMs: safeDuration > 0 ? Math.min(safeDuration, safePos) : safePos,
      durationMs: safeDuration,
      rate: 1,
      playing,
      buffering: Boolean(isBuffering),
      active,
      syncOffsetMs: Math.max(-2000, Math.min(2000, Math.round(syncOffsetMs || 0))),
    },
    beatGrid: extractTrackBeatGridSummary(currentTrack, safeDuration, queue, queueIndex),
    lyrics: packLyrics(lyrics || [], true),
  };
}

export function serializeAndroidVisualSnapshot(input: AndroidVisualSnapshotInput): string {
  const full = buildAndroidVisualSnapshot(input);
  let json = JSON.stringify(full);
  if (json.length <= MAX_SNAPSHOT_CHARS) return json;

  // Fallback 1: drop per-word timings and let native weighted character sweep handle word highlight.
  const lineOnly: AndroidVisualSnapshot = {
    ...full,
    lyrics: packLyrics(input.lyrics || [], false),
  };
  json = JSON.stringify(lineOnly);
  if (json.length <= MAX_SNAPSHOT_CHARS) return json;

  // Fallback 2: truncate tail lines cleanly so bridge bounds are always respected.
  let lines = lineOnly.lyrics;
  while (lines.length > 0 && json.length > MAX_SNAPSHOT_CHARS) {
    lines = lines.slice(0, Math.floor(lines.length * 0.75));
    json = JSON.stringify({ ...lineOnly, lyrics: lines });
  }
  return json;
}

export function buildAndroidClockUpdate(input: {
  trackId: string;
  mode: PlaybackMode;
  title: string;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  syncOffsetMs: number;
}): string {
  const safeDuration = Math.max(0, Math.round(input.durationMs || 0));
  const safePos = Math.max(0, Math.round(input.positionMs || 0));
  const active = input.mode === 'demo' && Boolean(input.title);
  return JSON.stringify({
    action: 'clock',
    trackId: input.trackId || '',
    positionMs: safeDuration > 0 ? Math.min(safeDuration, safePos) : safePos,
    durationMs: safeDuration,
    rate: 1,
    playing: active && input.isPlaying,
    buffering: Boolean(input.isBuffering),
    active,
    syncOffsetMs: Math.max(-2000, Math.min(2000, Math.round(input.syncOffsetMs || 0))),
  });
}
