/**
 * Word Timing Engine for Constellation Theme V3
 * Perfect audio-lyric synchronization, seamless word transitions,
 * verse/section constellation accumulation, and authoritative clock derivation.
 */

import { LyricLine } from '@/lib/lrclib';

export interface LyricWord {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  charCount: number;
  isPunctuation?: boolean;
  isEstimated: boolean; // TRUE when estimated procedurally, FALSE when from genuine word sync
  lineIndex?: number;
}

export interface VerseSection {
  verseId: string;
  verseIndex: number;
  startLineIndex: number;
  endLineIndex: number;
  lines: LyricLine[];
  words: LyricWord[];
  startMs: number;
  endMs: number;
}

/**
 * Segment phrase text into words or semantic units.
 * Supports CJK (Chinese, Japanese, Korean) scripts via Intl.Segmenter where available.
 */
export function segmentWords(text: string): string[] {
  if (!text) return [];

  const hasCJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(text);

  if (hasCJK && typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new (Intl as any).Segmenter(['ja', 'zh'], { granularity: 'word' });
      const segments = Array.from(segmenter.segment(text));
      return segments
        .map((s: any) => s.segment.trim())
        .filter(Boolean);
    } catch {
      // Fallback below
    }
  }

  // Standard whitespace tokenization for space-separated languages
  return text.trim().split(/\s+/).filter(Boolean);
}

/**
 * Estimate word timings for a lyric line using character-length weighting and punctuation pauses.
 * Calibrated with real singing vocal attack onset margin.
 */
export function estimateWordTimings(
  line: LyricLine | undefined | null,
  nextLineTimeMs?: number,
  trackDurationMs?: number,
  lineIndex = 0
): LyricWord[] {
  if (!line || !line.text) return [];

  // If genuine word timestamps exist, preserve them
  const lineAny = line as any;
  if (lineAny.words && Array.isArray(lineAny.words) && lineAny.words.length > 0) {
    return lineAny.words.map((w: any, idx: number) => ({
      id: w.id || `${line.timeMs}-${idx}-${w.text}`,
      text: w.text,
      startMs: w.startMs ?? w.timeMs ?? line.timeMs,
      endMs: w.endMs ?? (w.startMs ? w.startMs + 400 : line.timeMs + 500),
      charCount: w.charCount ?? w.text.length,
      isEstimated: w.isEstimated ?? false,
      lineIndex,
    }));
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

  // Vocal onset lead-in margin:
  // Calibrated between 260ms and 380ms so words do not fire prematurely before vocal articulation.
  const onsetMarginMs = Math.min(380, Math.max(260, Math.round(lineGap * 0.075)));
  const vocalStart = lineStart + onsetMarginMs;

  // Vocal span calculation: singing covers the duration after onset margin with natural breath trailing
  let vocalSpan: number;
  if (lineGap <= 7500) {
    vocalSpan = Math.max(900, lineGap - onsetMarginMs - 320);
  } else {
    vocalSpan = Math.min(lineGap - onsetMarginMs - 700, Math.min(3200, Math.max(1500, rawWords.length * 520)));
  }

  // Weight words by clean character length + phonetic weighting + trailing punctuation cadence
  const weights = rawWords.map((word) => {
    const cleanWord = word.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    let weight = Math.max(1, cleanWord.length);

    // Fast monosyllabic function words receive lighter weight
    if (['i', 'a', 'an', 'the', 'to', 'in', 'it', 'at', 'on', 'my', 'me', 'of', 'so', 'we', 'he', 'as', 'and', 'is', 'be'].includes(cleanWord)) {
      weight = Math.min(weight, 1.6);
    } else if (cleanWord.length >= 7) {
      weight = weight * 1.25;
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
    const result: LyricWord = {
      id: `${line.timeMs}-${idx}-${word}`,
      text: word,
      startMs: Math.round(currentStart),
      endMs: Math.round(end),
      charCount: word.length,
      isEstimated: true,
      lineIndex,
    };
    currentStart = end;
    return result;
  });
}

/**
 * Group lyric lines into a coherent verse/section so constellation star trails accumulate
 * across the entire verse and only dissolve when the section completes.
 */
export function getVerseForLineIndex(
  lyrics: LyricLine[],
  activeLineIndex: number,
  trackDurationMs?: number
): VerseSection | null {
  if (!lyrics || lyrics.length === 0 || activeLineIndex < 0 || activeLineIndex >= lyrics.length) {
    return null;
  }

  // Find start of this verse (scan backward while line gap < 4800ms, max 4 lines back)
  let startIdx = activeLineIndex;
  while (startIdx > 0 && activeLineIndex - startIdx < 3) {
    const prevLine = lyrics[startIdx - 1];
    const currLine = lyrics[startIdx];
    const gap = currLine.timeMs - prevLine.timeMs;
    if (gap > 4800) break;
    startIdx--;
  }

  // Find end of this verse (scan forward while line gap < 4800ms, max 4 lines ahead)
  let endIdx = activeLineIndex;
  while (endIdx < lyrics.length - 1 && endIdx - startIdx < 3) {
    const currLine = lyrics[endIdx];
    const nextLine = lyrics[endIdx + 1];
    const gap = nextLine.timeMs - currLine.timeMs;
    if (gap > 4800) break;
    endIdx++;
  }

  const verseLines = lyrics.slice(startIdx, endIdx + 1);
  const verseWords: LyricWord[] = [];

  for (let i = 0; i < verseLines.length; i++) {
    const actualLineIdx = startIdx + i;
    const line = verseLines[i];
    const nextLine = actualLineIdx + 1 < lyrics.length ? lyrics[actualLineIdx + 1] : undefined;
    const lineWords = estimateWordTimings(
      line,
      nextLine ? nextLine.timeMs : undefined,
      trackDurationMs,
      actualLineIdx
    );
    verseWords.push(...lineWords);
  }

  if (verseWords.length === 0) return null;

  // Compute sequential verse index in song (0-based) based on natural section boundaries
  let verseIndex = 0;
  for (let i = 1; i <= startIdx; i++) {
    const prev = lyrics[i - 1];
    const curr = lyrics[i];
    if (curr.timeMs - prev.timeMs > 4800 || (i % 4 === 0)) {
      verseIndex++;
    }
  }

  return {
    verseId: `verse-${verseLines[0].timeMs}-${startIdx}-${endIdx}`,
    verseIndex,
    startLineIndex: startIdx,
    endLineIndex: endIdx,
    lines: verseLines,
    words: verseWords,
    startMs: verseWords[0].startMs,
    endMs: verseWords[verseWords.length - 1].endMs,
  };
}

/**
 * Find the active word index at currentTimeMs.
 * Returns -1 if before line or detached after phrase.
 * Holds the final word active for up to 1400ms post-vocal end.
 */
export function findActiveWordIndex(words: LyricWord[], currentTimeMs: number): number {
  if (!words || words.length === 0) return -1;
  const firstWord = words[0];
  const lastWord = words[words.length - 1];

  if (currentTimeMs < firstWord.startMs) return -1;
  if (currentTimeMs >= lastWord.endMs) {
    if (currentTimeMs <= lastWord.endMs + 1400) {
      return words.length - 1;
    }
    return -1;
  }

  let low = 0;
  let high = words.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const w = words[mid];
    if (currentTimeMs >= w.startMs && currentTimeMs < w.endMs) {
      return mid;
    }
    if (currentTimeMs < w.startMs) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return Math.max(0, Math.min(words.length - 1, low));
}
