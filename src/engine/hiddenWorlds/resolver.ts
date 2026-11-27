import { findActiveLyricIndex, type LyricLine } from '@/lib/lrclib';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import type {
  HiddenWorldInput,
  HiddenWorldMode,
  HiddenWorldPhase,
  HiddenWorldQualityTier,
  HiddenWorldSceneState,
  HiddenWorldShotTier,
} from './types';

export const MIN_HIDDEN_WORLD_GAP_MS = 1500;
export const MICRO_SHOT_MAX_MS = 4000;
export const DEVELOPED_SHOT_MAX_MS = 12000;
export const LINE_VOCAL_TAIL_HOLD_MS = 420;
export const UNKNOWN_CYCLE_DURATION_MS = 96_000;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutSine(t: number): number {
  const c = clamp01(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

export function hashString(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
}

export function createSeededRng(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure explicit instrumental line detector (for synced LRC tags that explicitly mark silence/breaks,
 * without ever falsely dropping real lyrical parentheticals).
 */
export function isExplicitInstrumentalLine(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return true;
  if (/^[♪♫🎵♬\s.\-–—*~·]+$/.test(trimmed)) return true;
  return /^[\[({]?\s*(?:instrumental(?:\s+(?:break|interlude|intro|outro|solo))?|music\s+only|no\s+vocals)\s*[\])}]?$/i.test(
    trimmed
  );
}

export function resolveLineVocalEndMs(
  line: LyricLine,
  nextLineTimeMs: number | undefined,
  trackDurationMs: number | undefined
): number {
  if (line.words && line.words.length > 0) {
    const lastWord = line.words[line.words.length - 1];
    const explicitEnd = lastWord.endMs ?? lastWord.startMs ?? line.timeMs;
    if (Number.isFinite(explicitEnd) && explicitEnd >= line.timeMs) {
      return explicitEnd;
    }
  }
  const estimated = computeLineWordTimings(line, nextLineTimeMs, trackDurationMs);
  if (estimated.length > 0) {
    return Math.max(line.timeMs, estimated[estimated.length - 1].endMs);
  }
  const baseSpan = Math.min(4200, Math.max(1200, line.text.length * 65));
  if (nextLineTimeMs !== undefined && nextLineTimeMs > line.timeMs) {
    return Math.min(nextLineTimeMs, line.timeMs + baseSpan);
  }
  if (trackDurationMs !== undefined && trackDurationMs > line.timeMs) {
    return Math.min(trackDurationMs, line.timeMs + baseSpan);
  }
  return line.timeMs + baseSpan;
}

interface CachedTimelineBounds {
  durationKey: number;
  vocalEnds: number[];
  nonEmptyIndices: number[];
}

const timelineBoundsCache = new WeakMap<readonly LyricLine[], CachedTimelineBounds>();

function getLineBounds(lyrics: readonly LyricLine[], durationMs: number | null): number[] {
  const durationKey = durationMs ?? 0;
  const cached = timelineBoundsCache.get(lyrics);
  if (cached && cached.durationKey === durationKey && cached.vocalEnds.length === lyrics.length) {
    return cached.vocalEnds;
  }
  const vocalEnds = new Array<number>(lyrics.length);
  const nonEmptyIndices: number[] = [];
  for (let i = 0; i < lyrics.length; i++) {
    const line = lyrics[i];
    const next = i + 1 < lyrics.length ? lyrics[i + 1] : undefined;
    vocalEnds[i] = isExplicitInstrumentalLine(line.text)
      ? line.timeMs
      : resolveLineVocalEndMs(line, next?.timeMs, durationKey > 0 ? durationKey : undefined);
    if (!isExplicitInstrumentalLine(line.text)) {
      nonEmptyIndices.push(i);
    }
  }
  timelineBoundsCache.set(lyrics, { durationKey, vocalEnds, nonEmptyIndices });
  return vocalEnds;
}

export function resolveHiddenWorldQualityTier(input: {
  width?: number;
  height?: number;
  reducedMotion?: boolean;
  hardwareConcurrency?: number;
  saveData?: boolean;
  webglAvailable?: boolean;
}): HiddenWorldQualityTier {
  if (input.reducedMotion) return 'reduced';
  if (input.saveData || input.webglAvailable === false) return 'low';
  if ((input.hardwareConcurrency ?? 8) <= 4) return 'low';
  const width = input.width ?? 1280;
  const height = input.height ?? 800;
  if (width < 640 || height < 560) return 'low';
  if (width < 1100) return 'medium';
  return 'high';
}

function resolveShotTier(durationMs: number | null): HiddenWorldShotTier {
  if (durationMs === null) return 'extended';
  if (durationMs < MICRO_SHOT_MAX_MS) return 'micro';
  if (durationMs < DEVELOPED_SHOT_MAX_MS) return 'developed';
  return 'extended';
}

function resolveChapter(trackProgress: number): 0 | 1 | 2 | 3 {
  if (trackProgress < 0.2) return 0;
  if (trackProgress < 0.5) return 1;
  if (trackProgress < 0.8) return 2;
  return 3;
}

function resolvePhaseAndHandoff(
  elapsedMs: number,
  remainingMs: number | null,
  gapDurationMs: number | null,
  shotTier: HiddenWorldShotTier,
  allowHandoff: boolean
): { phase: HiddenWorldPhase; handoffProgress: number } {
  let handoffMs = 0;
  if (allowHandoff && gapDurationMs !== null) {
    handoffMs = Math.min(760, Math.max(380, gapDurationMs * 0.22));
    if (gapDurationMs < 1800) {
      handoffMs = Math.min(420, gapDurationMs * 0.25);
    }
  }

  if (allowHandoff && remainingMs !== null && handoffMs > 0 && remainingMs <= handoffMs) {
    const handoffProgress = clamp01(1 - remainingMs / handoffMs);
    return { phase: 'handoff', handoffProgress };
  }

  const entrySpanMs =
    gapDurationMs !== null ? Math.min(2000, Math.max(550, gapDurationMs * 0.28)) : 2000;
  if (elapsedMs < entrySpanMs) {
    return { phase: 'entry', handoffProgress: 0 };
  }

  if (shotTier === 'extended' && (elapsedMs >= DEVELOPED_SHOT_MAX_MS || (gapDurationMs !== null && gapDurationMs >= DEVELOPED_SHOT_MAX_MS && elapsedMs >= entrySpanMs + 4500))) {
    return { phase: 'extended', handoffProgress: 0 };
  }

  return { phase: 'development', handoffProgress: 0 };
}

function collectRecentHistory(lyrics: readonly LyricLine[], upToIndex: number): string[] {
  const history: string[] = [];
  for (let i = Math.min(lyrics.length - 1, upToIndex); i >= 0 && history.length < 4; i--) {
    const text = lyrics[i]?.text?.trim();
    if (text && !isExplicitInstrumentalLine(text)) {
      history.unshift(text);
    }
  }
  return history;
}

/**
 * Pure deterministic Hidden Worlds scene contract resolver.
 * Never invents lyrics, never equates missing lyrics with instrumental audio,
 * and reconstructs exact state synchronously after pause, seek, speed change, or track switch.
 */
export function resolveHiddenWorldScene(input: HiddenWorldInput): HiddenWorldSceneState {
  const trackKey = input.trackKey || 'unselected';
  const rawTimeMs = Number.isFinite(input.playbackPositionMs) ? Math.max(0, input.playbackPositionMs) : 0;
  const durationMs =
    typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs > 0
      ? input.durationMs
      : null;
  const syncOffsetMs = Number.isFinite(input.syncOffsetMs) ? (input.syncOffsetMs as number) : 0;
  const effectiveTimeMs = Math.max(0, rawTimeMs + syncOffsetMs);
  const lyrics = input.lyrics || [];
  const width = input.viewport?.width ?? 1280;
  const height = input.viewport?.height ?? 800;
  const isMobile = input.viewport?.isMobile ?? width < 640;
  const reducedMotion = Boolean(input.reducedMotion);
  const isPlaying = Boolean(input.isPlaying);
  const qualityTier = resolveHiddenWorldQualityTier({
    width,
    height,
    reducedMotion,
    hardwareConcurrency: input.hardwareConcurrency,
    saveData: input.saveData,
    webglAvailable: input.webglAvailable,
  });

  const trackProgress =
    durationMs !== null
      ? clamp01(effectiveTimeMs / durationMs)
      : clamp01((effectiveTimeMs % UNKNOWN_CYCLE_DURATION_MS) / UNKNOWN_CYCLE_DURATION_MS);
  const chapter = resolveChapter(trackProgress);
  const dailyOffset = input.dailySeedOffset ?? 0;

  // 1. Track without usable lyric lines -> LOADING, ERROR, INSTRUMENTAL, or NO_TIMED_LYRICS
  if (lyrics.length === 0) {
    let mode: HiddenWorldMode = 'NO_TIMED_LYRICS';
    if (input.lyricsStatus === 'loading') mode = 'LOADING';
    else if (input.lyricsStatus === 'error') mode = 'ERROR';
    else if (input.lyricsStatus === 'instrumental') mode = 'INSTRUMENTAL';

    const intervalId = `${trackKey}:full:${mode}`;
    const intervalEndMs = durationMs;
    const elapsedMs = effectiveTimeMs;
    const remainingMs = durationMs !== null ? Math.max(0, durationMs - effectiveTimeMs) : null;
    const normalizedProgress =
      durationMs !== null
        ? clamp01(effectiveTimeMs / durationMs)
        : clamp01((effectiveTimeMs % UNKNOWN_CYCLE_DURATION_MS) / UNKNOWN_CYCLE_DURATION_MS);
    const shotTier: HiddenWorldShotTier = 'extended';
    const { phase, handoffProgress } = resolvePhaseAndHandoff(
      elapsedMs,
      remainingMs,
      durationMs,
      shotTier,
      false
    );

    return {
      trackKey,
      playbackPositionMs: rawTimeMs,
      effectiveTimeMs,
      durationMs,
      mode,
      lyricsStatus: input.lyricsStatus,
      intervalId,
      intervalKind: 'full-track',
      intervalStartMs: 0,
      intervalEndMs,
      elapsedMs,
      remainingMs,
      gapDurationMs: durationMs,
      normalizedProgress,
      trackProgress,
      chapter,
      shotTier,
      phase,
      handoffProgress,
      seed: (hashString(intervalId) + dailyOffset) | 0,
      previousLyric: null,
      nextLyric: null,
      recentHistory: [],
      hasPrecedingLyric: false,
      viewport: { width, height, isMobile },
      qualityTier,
      reducedMotion,
      isPlaying,
    };
  }

  // 2. Track WITH timed lyrics -> find active line and inspect intervals cleanly
  const vocalEnds = getLineBounds(lyrics, durationMs);
  const activeIdx = findActiveLyricIndex(lyrics as LyricLine[], rawTimeMs, syncOffsetMs);

  // 2a. Intro before first lyric line
  if (activeIdx < 0) {
    const firstLine = lyrics[0];
    const introSpanMs = Math.max(0, firstLine.timeMs);

    if (introSpanMs < MIN_HIDDEN_WORLD_GAP_MS) {
      const intervalId = `${trackKey}:active:intro`;
      return {
        trackKey,
        playbackPositionMs: rawTimeMs,
        effectiveTimeMs,
        durationMs,
        mode: 'LYRICS_ACTIVE',
        lyricsStatus: input.lyricsStatus,
        intervalId,
        intervalKind: 'intro',
        intervalStartMs: 0,
        intervalEndMs: introSpanMs,
        elapsedMs: effectiveTimeMs,
        remainingMs: Math.max(0, introSpanMs - effectiveTimeMs),
        gapDurationMs: introSpanMs,
        normalizedProgress: introSpanMs > 0 ? clamp01(effectiveTimeMs / introSpanMs) : 0,
        trackProgress,
        chapter,
        shotTier: 'micro',
        phase: 'handoff',
        handoffProgress: introSpanMs > 0 ? clamp01(effectiveTimeMs / introSpanMs) : 1,
        seed: (hashString(intervalId) + dailyOffset) | 0,
        previousLyric: null,
        nextLyric: firstLine,
        recentHistory: [],
        hasPrecedingLyric: false,
        viewport: { width, height, isMobile },
        qualityTier,
        reducedMotion,
        isPlaying,
      };
    }

    const intervalId = `${trackKey}:intro:0-${firstLine.timeMs}`;
    const elapsedMs = effectiveTimeMs;
    const remainingMs = Math.max(0, firstLine.timeMs - effectiveTimeMs);
    const shotTier = resolveShotTier(introSpanMs);
    const { phase, handoffProgress } = resolvePhaseAndHandoff(
      elapsedMs,
      remainingMs,
      introSpanMs,
      shotTier,
      true
    );

    return {
      trackKey,
      playbackPositionMs: rawTimeMs,
      effectiveTimeMs,
      durationMs,
      mode: 'GAP',
      lyricsStatus: input.lyricsStatus,
      intervalId,
      intervalKind: 'intro',
      intervalStartMs: 0,
      intervalEndMs: firstLine.timeMs,
      elapsedMs,
      remainingMs,
      gapDurationMs: introSpanMs,
      normalizedProgress: clamp01(elapsedMs / Math.max(1, introSpanMs)),
      trackProgress,
      chapter,
      shotTier,
      phase,
      handoffProgress,
      seed: (hashString(intervalId) + dailyOffset) | 0,
      previousLyric: null,
      nextLyric: firstLine,
      recentHistory: [],
      hasPrecedingLyric: false,
      viewport: { width, height, isMobile },
      qualityTier,
      reducedMotion,
      isPlaying,
    };
  }

  // 2b. During or following line `activeIdx`
  const currentLine = lyrics[activeIdx];
  const nextLine = activeIdx + 1 < lyrics.length ? lyrics[activeIdx + 1] : null;
  const lineIsPureInstrumentalTag = isExplicitInstrumentalLine(currentLine.text);
  const vocalEndMs = vocalEnds[activeIdx] ?? currentLine.timeMs;

  // Tail hold gives the final active word time to settle naturally before entering a GAP
  const gapStartMs = lineIsPureInstrumentalTag
    ? currentLine.timeMs
    : vocalEndMs + LINE_VOCAL_TAIL_HOLD_MS;

  const intervalEndMs = nextLine ? nextLine.timeMs : durationMs;
  const gapDurationMs =
    intervalEndMs !== null ? Math.max(0, intervalEndMs - gapStartMs) : null;

  const isConfirmedGap =
    effectiveTimeMs >= gapStartMs &&
    (gapDurationMs === null || gapDurationMs >= MIN_HIDDEN_WORLD_GAP_MS);

  if (isConfirmedGap) {
    const prevLyric = lineIsPureInstrumentalTag
      ? (activeIdx > 0 ? lyrics[activeIdx - 1] : null)
      : currentLine;
    const historyIdx = lineIsPureInstrumentalTag ? activeIdx - 1 : activeIdx;
    const intervalKind = nextLine ? 'interlude' : 'outro';
    const intervalId = `${trackKey}:${intervalKind}:${activeIdx}:${Math.round(gapStartMs)}`;
    const elapsedMs = Math.max(0, effectiveTimeMs - gapStartMs);
    const remainingMs = intervalEndMs !== null ? Math.max(0, intervalEndMs - effectiveTimeMs) : null;
    const shotTier = resolveShotTier(gapDurationMs);
    const { phase, handoffProgress } = resolvePhaseAndHandoff(
      elapsedMs,
      remainingMs,
      gapDurationMs,
      shotTier,
      Boolean(nextLine)
    );
    const normalizedProgress =
      gapDurationMs !== null && gapDurationMs > 0
        ? clamp01(elapsedMs / gapDurationMs)
        : clamp01((elapsedMs % UNKNOWN_CYCLE_DURATION_MS) / UNKNOWN_CYCLE_DURATION_MS);

    return {
      trackKey,
      playbackPositionMs: rawTimeMs,
      effectiveTimeMs,
      durationMs,
      mode: 'GAP',
      lyricsStatus: input.lyricsStatus,
      intervalId,
      intervalKind,
      intervalStartMs: gapStartMs,
      intervalEndMs,
      elapsedMs,
      remainingMs,
      gapDurationMs,
      normalizedProgress,
      trackProgress,
      chapter,
      shotTier,
      phase,
      handoffProgress,
      seed: (hashString(intervalId) + dailyOffset) | 0,
      previousLyric: prevLyric,
      nextLyric: nextLine,
      recentHistory: collectRecentHistory(lyrics, historyIdx),
      hasPrecedingLyric: Boolean(prevLyric),
      viewport: { width, height, isMobile },
      qualityTier,
      reducedMotion,
      isPlaying,
    };
  }

  // Active lyric singing (including micro-pauses < 1.5s)
  const intervalId = `${trackKey}:line:${activeIdx}:${currentLine.timeMs}`;
  const lineEnd = nextLine ? nextLine.timeMs : durationMs ?? vocalEndMs;
  const lineElapsed = Math.max(0, effectiveTimeMs - currentLine.timeMs);
  const lineSpan = Math.max(1, lineEnd - currentLine.timeMs);

  return {
    trackKey,
    playbackPositionMs: rawTimeMs,
    effectiveTimeMs,
    durationMs,
    mode: 'LYRICS_ACTIVE',
    lyricsStatus: input.lyricsStatus,
    intervalId,
    intervalKind: nextLine ? 'interlude' : 'outro',
    intervalStartMs: currentLine.timeMs,
    intervalEndMs: lineEnd,
    elapsedMs: lineElapsed,
    remainingMs: Math.max(0, lineEnd - effectiveTimeMs),
    gapDurationMs: lineSpan,
    normalizedProgress: clamp01(lineElapsed / lineSpan),
    trackProgress,
    chapter,
    shotTier: 'micro',
    phase: 'entry',
    handoffProgress: 0,
    seed: (hashString(intervalId) + dailyOffset) | 0,
    previousLyric: activeIdx > 0 ? lyrics[activeIdx - 1] : null,
    nextLyric: nextLine,
    recentHistory: collectRecentHistory(lyrics, activeIdx),
    hasPrecedingLyric: activeIdx > 0,
    viewport: { width, height, isMobile },
    qualityTier,
    reducedMotion,
    isPlaying,
  };
}
