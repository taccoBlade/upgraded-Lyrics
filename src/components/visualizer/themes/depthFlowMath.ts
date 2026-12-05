import type { LyricLine } from '@/lib/lrclib';
import { computeLineWordTimings } from '@/lib/wordSyncEngine';
import {
  analyzeLyricLine,
  HIGH_ENERGY_PUNCH_TERMS,
  STOP_WORDS,
} from '@/components/visualizer/keywordPuncher';

export interface DepthFlowWordNode {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  nextWordStartMs: number;
  lineIndex: number;
  wordIndex: number;
  isKeyword: boolean;
  xDriftPx: number;
}

export interface DepthFlowTargetState {
  word: DepthFlowWordNode;
  role: 'despawning' | 'active' | 'incoming';
  xPx: number;
  yPx: number;
  zPx: number;
  scale: number;
  opacity: number;
  blurPx: number;
  glowStrength: number;
  wordProgress: number;
}

const MAX_DESPAWN_WORDS = 1;
const MAX_INCOMING_WORDS = 3;
const DESPAWN_MS = 260;
const INCOMING_HORIZON_MS = 1850;

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/**
 * Flattens lyric lines into a sorted word timeline annotated with keyword emphasis
 * and subtle centered alignment offsets.
 */
export function buildDepthFlowWordTimeline(
  lyrics: LyricLine[],
  durationMs = 0
): DepthFlowWordNode[] {
  if (!Array.isArray(lyrics) || lyrics.length === 0) return [];

  const nodes: DepthFlowWordNode[] = [];
  for (let lineIdx = 0; lineIdx < lyrics.length; lineIdx++) {
    const line = lyrics[lineIdx];
    const nextLineTimeMs = lineIdx + 1 < lyrics.length ? lyrics[lineIdx + 1].timeMs : undefined;
    const words = computeLineWordTimings(line, nextLineTimeMs, durationMs);
    const analyzed = analyzeLyricLine(line.text || '');
    const punchText = analyzed.punchWord?.cleaned?.toLowerCase() ?? '';

    for (let wordIdx = 0; wordIdx < words.length; wordIdx++) {
      const w = words[wordIdx];
      const normalized = w.text.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, '');
      const duration = Math.max(80, w.endMs - w.startMs);
      const isNonStopContent = normalized.length >= 4 && !STOP_WORDS.has(normalized);
      const matchesLinePunch = Boolean(punchText && normalized === punchText && !STOP_WORDS.has(normalized));
      const isKeyword =
        Boolean(w.isPunch) ||
        HIGH_ENERGY_PUNCH_TERMS.has(normalized) ||
        matchesLinePunch ||
        (isNonStopContent && duration >= 460);

      // Gentle centered variation (no dizzying horizontal swings)
      const sign = (lineIdx + wordIdx) % 2 === 0 ? 1 : -1;
      const xDriftPx = sign * (((lineIdx * 7 + wordIdx * 5) % 3) * 4);

      nodes.push({
        id: w.id || `${lineIdx}-${wordIdx}-${w.startMs}`,
        text: w.text,
        startMs: w.startMs,
        endMs: Math.max(w.startMs + 120, w.endMs),
        nextWordStartMs: Number.POSITIVE_INFINITY,
        lineIndex: lineIdx,
        wordIndex: wordIdx,
        isKeyword,
        xDriftPx,
      });
    }
  }

  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].nextWordStartMs = Math.max(nodes[i].startMs + 60, nodes[i + 1].startMs);
  }
  return nodes;
}

/**
 * Binary-searches the latest word index whose startMs <= timeMs (-1 if before first word).
 */
export function findDepthFlowActiveIndex(
  timeline: readonly DepthFlowWordNode[],
  timeMs: number
): number {
  let low = 0;
  let high = timeline.length - 1;
  let best = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (timeline[mid].startMs <= timeMs) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

/**
 * Calm, relaxing 3D depth progression without aggressive zoom or bounce:
 * - Incoming words wait in discrete upper-depth planes (`y = -114px, -174px, -224px`, `z = -150px, -290px, -430px`)
 *   and glide gently down into crisp centered focus on vocal onset.
 * - Active word rests serenely in sharp foreground (`y = 0, z = 0`), with keywords styled slightly larger & italic.
 * - Finished words dissolve softly in place (`opacity -> 0`, gentle `blur -> 4.5px`) without lunging past the camera.
 */
export function computeDepthFlowWordTargets(
  timeline: readonly DepthFlowWordNode[],
  timeMs: number,
  viewportHeight = 820,
  reducedMotion = false
): DepthFlowTargetState[] {
  if (!timeline.length) return [];

  const yScale = Math.max(0.74, Math.min(1.25, viewportHeight / 820));
  const currentIdx = findDepthFlowActiveIndex(timeline, timeMs);
  const targets: DepthFlowTargetState[] = [];

  if (currentIdx >= 0) {
    const curr = timeline[currentIdx];
    const handoffBoundary = Math.min(curr.nextWordStartMs, curr.endMs + 220);
    const isActiveNow = timeMs <= handoffBoundary;

    if (isActiveNow) {
      const span = Math.max(130, Math.min(curr.endMs, curr.nextWordStartMs) - curr.startMs);
      const wordProgress = clamp01((timeMs - curr.startMs) / span);
      const settle = easeOutCubic(Math.min(1, wordProgress * 1.9));
      const focusScale = curr.isKeyword ? 1.09 : 0.98;

      targets.push({
        word: curr,
        role: 'active',
        xPx: 0,
        yPx: reducedMotion ? 0 : (1 - settle) * -8 * yScale,
        zPx: 0,
        scale: reducedMotion ? (curr.isKeyword ? 1.06 : 1) : focusScale,
        opacity: 1,
        blurPx: reducedMotion ? 0 : Math.max(0, (1 - settle) * 0.55),
        glowStrength: curr.isKeyword ? 0.95 : 0.65,
        wordProgress,
      });
    }

    // Finished word softens quietly and fades out cleanly in place (never lunges at camera)
    const despawnStart = isActiveNow ? currentIdx - 1 : currentIdx;
    for (
      let i = despawnStart, count = 0;
      i >= 0 && count < MAX_DESPAWN_WORDS;
      i--, count++
    ) {
      const w = timeline[i];
      const wordHandoff = Math.min(w.nextWordStartMs, w.endMs + 220);
      const despawnElapsed = timeMs - wordHandoff;
      if (despawnElapsed < 0 || despawnElapsed > DESPAWN_MS) break;

      const d = easeOutCubic(despawnElapsed / DESPAWN_MS);
      const startScale = w.isKeyword ? 1.09 : 0.98;

      targets.push({
        word: w,
        role: 'despawning',
        xPx: 0,
        yPx: reducedMotion ? 0 : d * 14 * yScale,
        zPx: reducedMotion ? 0 : -d * 24,
        scale: reducedMotion ? 1 : startScale * (1 - d * 0.05),
        opacity: clamp01(1 - d),
        blurPx: reducedMotion ? 0 : d * 4.5,
        glowStrength: Math.max(0, 0.5 * (1 - d)),
        wordProgress: 1,
      });
    }
  }

  // Incoming words step cleanly down from relaxed upper-behind planes
  const incomingStart = currentIdx + 1;
  const laneOffsetsY = [-116, -176, -226];
  const laneOffsetsZ = [-150, -290, -430];
  const laneScales = [0.46, 0.31, 0.21];
  const laneBlurs = [1.6, 4.0, 6.8];
  const laneMaxOpacity = [0.68, 0.38, 0.18];

  for (
    let i = incomingStart, slot = 0;
    i < timeline.length && slot < MAX_INCOMING_WORDS;
    i++, slot++
  ) {
    const w = timeline[i];
    const untilStartMs = w.startMs - timeMs;
    if (untilStartMs <= 0 || untilStartMs > INCOMING_HORIZON_MS) continue;

    const horizonAlpha = clamp01(1 - (untilStartMs - slot * 220) / INCOMING_HORIZON_MS);
    const fadeIn = Math.pow(horizonAlpha, 1.15);

    targets.push({
      word: w,
      role: 'incoming',
      xPx: reducedMotion ? 0 : w.xDriftPx * (slot === 0 ? 0.5 : 1),
      yPx: reducedMotion ? -58 * (slot + 1) : laneOffsetsY[slot] * yScale,
      zPx: reducedMotion ? 0 : laneOffsetsZ[slot],
      scale: reducedMotion ? 0.65 - slot * 0.12 : laneScales[slot],
      opacity: reducedMotion ? fadeIn * 0.45 : clamp01(fadeIn * laneMaxOpacity[slot]),
      blurPx: reducedMotion ? 0 : laneBlurs[slot],
      glowStrength: 0.12 * fadeIn,
      wordProgress: 0,
    });
  }

  return targets;
}
