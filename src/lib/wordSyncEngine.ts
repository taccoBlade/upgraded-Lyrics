/**
 * High-Precision Human Vocal Word Synchronization Engine
 * Calibrates human vocal onset attack, phonetic syllable weighting,
 * and punctuation cadence so lyrics align precisely when the singer articulates.
 */

import { LyricLine, cleanLyricText, parseEnhancedWordTimings } from '@/lib/lrclib';

export interface SyncedWord {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  charCount: number;
  isPunch?: boolean;
  isEstimated: boolean;
}

export interface WordSyncState {
  words: SyncedWord[];
  activeWordIndex: number;
  activeWord: SyncedWord | null;
  progress: number; // 0.0 to 1.0 across the line
  wordProgress: number; // 0.0 to 1.0 within the active word
  isWaitingForVocal: boolean;
  leadInProgress: number; // 0.0 to 1.0 during intro before first word
  inTransitToNext: boolean;
  transitProgress: number; // 0.0 to 1.0 during transition to next word
  nextWord: SyncedWord | null;
}

/**
 * Segment phrase text into words or semantic units.
 * Supports CJK (Chinese, Japanese, Korean) scripts via Intl.Segmenter where available.
 * Automatically cleans any residual metadata tags, voice tags (v1:), or enhanced LRC timestamps (<mm:ss.xxx>).
 */
export function segmentWords(text: string): string[] {
  if (!text) return [];

  const clean = cleanLyricText(text);
  if (!clean) return [];

  const hasCJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(clean);

  if (hasCJK && typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new (Intl as any).Segmenter(['ja', 'zh'], { granularity: 'word' });
      const segments = Array.from(segmenter.segment(clean));
      return segments
        .map((s: any) => s.segment.trim())
        .filter(Boolean);
    } catch {
      // Fallback below
    }
  }

  return clean.trim().split(/\s+/).filter(Boolean);
}

/**
 * Estimate accurate word-level vocal timings for a lyric line.
 * Calibrated against real singing vocal attack envelopes.
 */
export function computeLineWordTimings(
  line: LyricLine | undefined | null,
  nextLineTimeMs?: number,
  trackDurationMs?: number
): SyncedWord[] {
  if (!line || !line.text) return [];

  // If explicit word timestamps are already present on the line, preserve them
  const lineAny = line as any;
  if (lineAny.words && Array.isArray(lineAny.words) && lineAny.words.length > 0) {
    return lineAny.words.map((w: any, idx: number) => {
      const cleanText = cleanLyricText(w.text);
      return {
        id: w.id || `${line.timeMs}-${idx}-${cleanText}`,
        text: cleanText,
        startMs: w.startMs ?? w.timeMs ?? line.timeMs,
        endMs: w.endMs ?? (w.startMs ? w.startMs + 400 : line.timeMs + 500),
        charCount: w.charCount ?? cleanText.length,
        isPunch: w.isPunch ?? false,
        isEstimated: false,
      };
    }).filter((w: SyncedWord) => Boolean(w.text));
  }

  // If line.text contains raw enhanced word timestamps (<mm:ss.xxx>), parse them directly
  if (/<\s*\d{1,3}:\d{2}/.test(line.text)) {
    const parsed = parseEnhancedWordTimings(line.text, line.timeMs);
    if (parsed.length > 0) {
      return parsed.map((w, idx) => ({
        id: `${line.timeMs}-${idx}-${w.text}`,
        text: w.text,
        startMs: w.startMs,
        endMs: w.endMs ?? (w.startMs + 400),
        charCount: w.charCount ?? w.text.length,
        isPunch: false,
        isEstimated: false,
      }));
    }
  }

  const rawWords = segmentWords(line.text);
  if (rawWords.length === 0) return [];

  const lineStart = line.timeMs;

  // Determine line duration
  let lineGap = 4200;
  if (nextLineTimeMs !== undefined && nextLineTimeMs > lineStart) {
    lineGap = nextLineTimeMs - lineStart;
  } else if (trackDurationMs !== undefined && trackDurationMs > lineStart) {
    lineGap = Math.min(6000, trackDurationMs - lineStart);
  }

  // Vocal Onset Margin:
  // In LRC synchronized lyrics, timestamps mark the musical measure downbeat.
  // Human vocal articulation occurs ~260ms to 380ms into the measure.
  // Clamping to a natural vocal attack margin prevents early pop-in before the voice articulates.
  const onsetMarginMs = Math.min(380, Math.max(260, Math.round(lineGap * 0.075)));
  const vocalStart = lineStart + onsetMarginMs;

  // Vocal span: singing covers the duration after onset margin with natural breath trailing
  let vocalSpan: number;
  if (lineGap <= 7500) {
    vocalSpan = Math.max(900, lineGap - onsetMarginMs - 320);
  } else {
    vocalSpan = Math.min(lineGap - onsetMarginMs - 700, Math.min(3200, Math.max(1500, rawWords.length * 520)));
  }

  // Weight words by clean syllable length + phonetic weighting + trailing punctuation cadence
  const weights = rawWords.map((word) => {
    const cleanWord = word.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    let weight = Math.max(1, cleanWord.length);

    // Fast monosyllabic function words are sung quickly
    if (['i', 'a', 'an', 'the', 'to', 'in', 'it', 'at', 'on', 'my', 'me', 'of', 'so', 'we', 'he', 'as', 'and', 'is', 'be'].includes(cleanWord)) {
      weight = Math.min(weight, 1.6);
    } else if (cleanWord.length >= 7) {
      weight = weight * 1.25; // Sustained multi-syllable word
    }

    const isSentenceEnd = /[.!?]["'\)\]}]*$/.test(word);
    const isComma = /[,;:]["'\)\]}]*$/.test(word);
    const punctuationBonus = isSentenceEnd ? 2.4 : isComma ? 1.6 : 0;
    return weight + punctuationBonus;
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let currentStart = vocalStart;
  return rawWords.map((word, idx) => {
    const duration = (weights[idx] / totalWeight) * vocalSpan;
    const end = currentStart + duration;
    const isPunch = weights[idx] > (totalWeight / rawWords.length) * 1.3 || /^[A-Z]{2,}$/.test(word);

    const result: SyncedWord = {
      id: `${line.timeMs}-${idx}-${word}`,
      text: word,
      startMs: Math.round(currentStart),
      endMs: Math.round(end),
      charCount: word.length,
      isPunch,
      isEstimated: true,
    };
    currentStart = end;
    return result;
  });
}

/**
 * Resolve full real-time word sync state for an active line at effectiveTimeMs.
 */
export function resolveWordSyncState(
  words: SyncedWord[],
  effectiveTimeMs: number
): WordSyncState {
  if (!words || words.length === 0) {
    return {
      words: [],
      activeWordIndex: -1,
      activeWord: null,
      progress: 0,
      wordProgress: 0,
      isWaitingForVocal: false,
      leadInProgress: 0,
      inTransitToNext: false,
      transitProgress: 0,
      nextWord: null,
    };
  }

  const firstWord = words[0];
  const lastWord = words[words.length - 1];

  // 1. Before vocal articulation has started (Waiting for singer's voice)
  if (effectiveTimeMs < firstWord.startMs) {
    const leadInSpan = Math.max(100, firstWord.startMs - (firstWord.startMs - 350));
    const leadInProgress = Math.max(0, Math.min(1, 1 - (firstWord.startMs - effectiveTimeMs) / leadInSpan));

    return {
      words,
      activeWordIndex: -1,
      activeWord: null,
      progress: 0,
      wordProgress: 0,
      isWaitingForVocal: true,
      leadInProgress,
      inTransitToNext: effectiveTimeMs >= firstWord.startMs - 320,
      transitProgress: leadInProgress,
      nextWord: firstWord,
    };
  }

  // 2. After last word has ended (hold completion grace period)
  if (effectiveTimeMs >= lastWord.endMs) {
    return {
      words,
      activeWordIndex: words.length - 1,
      activeWord: lastWord,
      progress: 1.0,
      wordProgress: 1.0,
      isWaitingForVocal: false,
      leadInProgress: 1.0,
      inTransitToNext: false,
      transitProgress: 1.0,
      nextWord: null,
    };
  }

  // 3. Binary search for active word
  let low = 0;
  let high = words.length - 1;
  let activeIdx = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const w = words[mid];
    if (effectiveTimeMs >= w.startMs && effectiveTimeMs < w.endMs) {
      activeIdx = mid;
      break;
    } else if (effectiveTimeMs < w.startMs) {
      high = mid - 1;
    } else {
      activeIdx = mid;
      low = mid + 1;
    }
  }

  const activeWord = words[activeIdx];
  const wordSpan = Math.max(50, activeWord.endMs - activeWord.startMs);
  const wordProgress = Math.max(0, Math.min(1, (effectiveTimeMs - activeWord.startMs) / wordSpan));

  const totalSpan = Math.max(100, lastWord.endMs - firstWord.startMs);
  const progress = Math.max(0, Math.min(1, (effectiveTimeMs - firstWord.startMs) / totalSpan));

  // Check in-transit transition to next word
  const nextWord = activeIdx + 1 < words.length ? words[activeIdx + 1] : null;
  let inTransitToNext = false;
  let transitProgress = 0;

  if (nextWord) {
    const gap = Math.max(120, nextWord.startMs - activeWord.startMs);
    const transitSpan = Math.min(360, Math.max(160, Math.round(gap * 0.42)));
    const transitStart = nextWord.startMs - transitSpan;

    if (effectiveTimeMs >= transitStart && effectiveTimeMs < nextWord.startMs) {
      inTransitToNext = true;
      transitProgress = Math.max(0, Math.min(1, (effectiveTimeMs - transitStart) / transitSpan));
    }
  }

  return {
    words,
    activeWordIndex: activeIdx,
    activeWord,
    progress,
    wordProgress,
    isWaitingForVocal: false,
    leadInProgress: 1.0,
    inTransitToNext,
    transitProgress,
    nextWord,
  };
}
