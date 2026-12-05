import type { LyricLine } from '@/lib/lrclib';
import { analyzeLyricLine, HIGH_ENERGY_PUNCH_TERMS } from '@/components/visualizer/keywordPuncher';

export type UnsentSide = 'incoming' | 'outgoing';
export type UnsentReceipt = 'Sent' | 'Delivered' | 'Read';

export interface UnsentTurnMessage {
  id: string;
  lineIndex: number;
  timeMs: number;
  approxEndMs: number;
  paceMs: number;
  silenceBeforeMs: number;
  text: string;
  side: UnsentSide;
  isGroupStart: boolean;
  isGroupEnd: boolean;
  isTimeSeparatorBefore: boolean;
  emotionalIntensity: number; // 0.0 to 1.0
  hasWordTimings: boolean;
  defaultReceipt?: UnsentReceipt;
}

export interface UnsentTimelineState {
  activeIndex: number;
  visibleStartIndex: number;
  visibleMessages: UnsentTurnMessage[];
  typingSide: UnsentSide | null;
  activeReceipt: { lineIndex: number; label: UnsentReceipt } | null;
}

const MAX_VISIBLE_HISTORY = 16;
const TURN_GAP_MS = 1250;
const SAME_SPEAKER_BURST_CAP = 3;
const LONG_INSTRUMENTAL_GAP_MS = 4400;
const SECTION_TIMESTAMP_GAP_MS = 18000;

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function estimateLineDurationMs(
  line: LyricLine,
  nextLineTimeMs: number | undefined,
  trackDurationMs: number
): number {
  const lineWords = (line as { words?: Array<{ endMs?: number }> }).words;
  if (Array.isArray(lineWords) && lineWords.length > 0) {
    const lastEnd = lineWords[lineWords.length - 1]?.endMs;
    if (typeof lastEnd === 'number' && Number.isFinite(lastEnd) && lastEnd > line.timeMs) {
      return Math.max(700, lastEnd - line.timeMs);
    }
  }
  const cleanLen = (line.text || '').trim().length;
  // Estimate sung phrase length cleanly without swallowing the pre-next-line anticipation window
  const readingEstimate = Math.max(750, Math.min(2600, 580 + cleanLen * 38));
  if (typeof nextLineTimeMs === 'number' && nextLineTimeMs > line.timeMs) {
    const gap = nextLineTimeMs - line.timeMs;
    return Math.min(readingEstimate, Math.max(450, Math.floor(gap * 0.56)));
  }
  if (trackDurationMs > line.timeMs) {
    return Math.min(readingEstimate, Math.max(900, trackDurationMs - line.timeMs));
  }
  return readingEstimate;
}

function computeEmotionalIntensity(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  const analyzed = analyzeLyricLine(clean);
  const words = clean.toLowerCase().split(/\s+/);
  let highCount = 0;
  for (const w of words) {
    const stripped = w.replace(/[^\p{L}\p{N}-]/gu, '');
    if (HIGH_ENERGY_PUNCH_TERMS.has(stripped)) highCount += 1;
  }
  const punctuationBoost = /[!?]{1,}/.test(clean) ? 0.18 : 0;
  const punchBoost = analyzed.hasPunchedKeyword ? 0.25 : 0;
  return clamp01(highCount * 0.28 + punctuationBoost + punchBoost);
}

/**
 * Returns pacing-calibrated entrance timing: rapid verses snap cleanly without bounce,
 * while relaxed ballad phrases glide smoothly in.
 */
export function resolveUnsentEntranceTiming(paceMs: number): {
  stiffness: number;
  damping: number;
  mass: number;
  durationHintSec: number;
} {
  if (paceMs > 0 && paceMs < 550) {
    return { stiffness: 460, damping: 36, mass: 0.65, durationHintSec: 0.14 };
  }
  if (paceMs > 0 && paceMs < 1100) {
    return { stiffness: 360, damping: 32, mass: 0.78, durationHintSec: 0.2 };
  }
  return { stiffness: 280, damping: 29, mass: 0.9, durationHintSec: 0.28 };
}

/**
 * Deterministic speaker assignment that groups consecutive lines into natural
 * late-night message bursts instead of naively alternating every single lyric.
 */
export function buildUnsentConversation(
  lyrics: readonly LyricLine[],
  trackDurationMs = 0,
  trackSeed = ''
): UnsentTurnMessage[] {
  if (!Array.isArray(lyrics) || lyrics.length === 0) return [];

  let seedHash = 0;
  for (let i = 0; i < trackSeed.length; i++) {
    seedHash = (Math.imul(seedHash, 31) + trackSeed.charCodeAt(i)) | 0;
  }

  let currentSide: UnsentSide = Math.abs(seedHash) % 2 === 0 ? 'incoming' : 'outgoing';
  let burstCount = 0;
  const messages: UnsentTurnMessage[] = [];

  for (let i = 0; i < lyrics.length; i++) {
    const line = lyrics[i];
    const nextLine = i + 1 < lyrics.length ? lyrics[i + 1] : undefined;
    const prevLine = i > 0 ? lyrics[i - 1] : undefined;
    const prevEndMs = i > 0 ? messages[i - 1].approxEndMs : 0;
    const silenceBeforeMs = i > 0 ? Math.max(0, line.timeMs - prevEndMs) : line.timeMs;
    const paceMs = i > 0 && prevLine ? Math.max(0, line.timeMs - prevLine.timeMs) : 1600;

    if (i > 0 && prevLine) {
      const prevWasQuestion = /\?\s*$/.test((prevLine.text || '').trim());
      const startsAddress = /^(you|but|why|how|wait|no|yeah|well)\b/i.test((line.text || '').trim());

      const shouldSwitch =
        silenceBeforeMs >= TURN_GAP_MS ||
        prevWasQuestion ||
        (burstCount >= SAME_SPEAKER_BURST_CAP && paceMs >= 550) ||
        (burstCount >= 2 && startsAddress && silenceBeforeMs >= 480);

      if (shouldSwitch) {
        currentSide = currentSide === 'incoming' ? 'outgoing' : 'incoming';
        burstCount = 0;
      }
    }

    const duration = estimateLineDurationMs(line, nextLine?.timeMs, trackDurationMs);
    const approxEndMs = line.timeMs + duration;
    const lineWords = (line as { words?: unknown[] }).words;
    const hasWordTimings =
      (Array.isArray(lineWords) && lineWords.length > 0) ||
      /<\s*\d{1,3}:\d{2}/.test(line.text || '');

    messages.push({
      id: `${i}-${line.timeMs}`,
      lineIndex: i,
      timeMs: line.timeMs,
      approxEndMs,
      paceMs,
      silenceBeforeMs,
      text: line.text || '',
      side: currentSide,
      isGroupStart: burstCount === 0,
      isGroupEnd: true,
      isTimeSeparatorBefore: i > 0 && silenceBeforeMs >= SECTION_TIMESTAMP_GAP_MS,
      emotionalIntensity: computeEmotionalIntensity(line.text || ''),
      hasWordTimings,
    });

    burstCount += 1;
  }

  for (let i = 0; i < messages.length; i++) {
    const curr = messages[i];
    const next = i + 1 < messages.length ? messages[i + 1] : undefined;
    curr.isGroupEnd = !next || next.side !== curr.side || next.isTimeSeparatorBefore;

    if (i === messages.length - 1) {
      curr.defaultReceipt = 'Read';
    } else if (curr.side === 'outgoing' && curr.isGroupEnd && next) {
      const silenceGap = next.timeMs - curr.approxEndMs;
      if (silenceGap >= 2400) {
        curr.defaultReceipt = 'Read';
      } else if (silenceGap >= 950 && i % 2 === 0) {
        curr.defaultReceipt = 'Delivered';
      }
    }
  }

  return messages;
}

/**
 * Pure playback-driven conversation solver: handles forward/backward seeking,
 * pre-line typing indicators, instrumental "drafted & deleted" pauses, and final Read receipt.
 */
export function resolveUnsentTimelineState(
  messages: readonly UnsentTurnMessage[],
  timeMs: number,
  trackDurationMs = 0
): UnsentTimelineState {
  // Instrumental track (no lyrics): rest quietly after brief opening anticipation
  if (!messages.length) {
    const introTyping =
      timeMs >= 750 && timeMs <= 2650 && (trackDurationMs === 0 || trackDurationMs > 4500);
    return {
      activeIndex: -1,
      visibleStartIndex: 0,
      visibleMessages: [],
      typingSide: introTyping ? 'incoming' : null,
      activeReceipt: null,
    };
  }

  // Binary search latest message with timeMs <= current playback position
  let low = 0;
  let high = messages.length - 1;
  let activeIndex = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (messages[mid].timeMs <= timeMs) {
      activeIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const visibleStartIndex =
    activeIndex < 0 ? 0 : Math.max(0, activeIndex - (MAX_VISIBLE_HISTORY - 1));
  const visibleMessages =
    activeIndex < 0 ? [] : messages.slice(visibleStartIndex, activeIndex + 1);

  // Determine playback-synchronized typing indicator before next message or during instrumental gap
  let typingSide: UnsentSide | null = null;
  const nextIndex = activeIndex + 1;
  if (nextIndex < messages.length) {
    const nextMsg = messages[nextIndex];
    const currMsg = activeIndex >= 0 ? messages[activeIndex] : undefined;
    const gapStartMs = currMsg ? currMsg.approxEndMs : 0;
    const silenceWindowMs = Math.max(0, nextMsg.timeMs - gapStartMs);
    const untilNextMs = nextMsg.timeMs - timeMs;

    // Skip typing dots during rapid verses (< 720ms pace) so delivery feels brisk
    const isRapid = currMsg ? nextMsg.paceMs < 720 : nextMsg.timeMs < 600;
    if (!isRapid) {
      if (silenceWindowMs >= LONG_INSTRUMENTAL_GAP_MS) {
        const elapsedInGap = timeMs - gapStartMs;
        const earlyTease = elapsedInGap >= 950 && elapsedInGap <= 2650;
        const entryAnticipation = untilNextMs >= 60 && untilNextMs <= 1650;
        if (earlyTease || entryAnticipation) {
          typingSide = nextMsg.side;
        }
      } else {
        const paceSpan = currMsg ? nextMsg.timeMs - currMsg.timeMs : nextMsg.timeMs;
        const maxLead = currMsg?.side !== nextMsg.side ? 1350 : 950;
        const leadWindowMs = Math.min(maxLead, Math.max(420, paceSpan * 0.46));
        const shouldTypeForNext =
          !currMsg || currMsg.side !== nextMsg.side || paceSpan >= 1150;
        if (shouldTypeForNext && untilNextMs >= 50 && untilNextMs <= leadWindowMs) {
          typingSide = nextMsg.side;
        }
      }
    }
  }

  // Contextual receipt shown beneath the active message when appropriate
  let activeReceipt: { lineIndex: number; label: UnsentReceipt } | null = null;
  if (activeIndex >= 0) {
    const activeMsg = messages[activeIndex];
    if (activeIndex === messages.length - 1) {
      if (timeMs >= activeMsg.timeMs + 1350) {
        activeReceipt = { lineIndex: activeIndex, label: 'Read' };
      } else if (activeMsg.side === 'outgoing' && timeMs >= activeMsg.timeMs + 350) {
        activeReceipt = { lineIndex: activeIndex, label: 'Delivered' };
      }
    } else if (activeMsg.defaultReceipt) {
      if (activeMsg.defaultReceipt === 'Read' && timeMs >= activeMsg.approxEndMs + 320) {
        activeReceipt = { lineIndex: activeIndex, label: 'Read' };
      } else if (activeMsg.defaultReceipt === 'Delivered' && timeMs >= activeMsg.timeMs + 420) {
        activeReceipt = { lineIndex: activeIndex, label: 'Delivered' };
      }
    } else if (activeMsg.side === 'outgoing' && activeMsg.isGroupEnd && timeMs >= activeMsg.timeMs + 480) {
      activeReceipt = { lineIndex: activeIndex, label: 'Sent' };
    }
  }

  return {
    activeIndex,
    visibleStartIndex,
    visibleMessages,
    typingSide,
    activeReceipt,
  };
}
