/**
 * Word Timing Engine for Constellation Theme V3
 * Perfect audio-lyric synchronization, seamless word transitions,
 * verse/section constellation accumulation, and authoritative clock derivation.
 */

import { LyricLine, cleanLyricText, cleanWordPunctuation, parseEnhancedWordTimings } from '@/lib/lrclib';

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
        .map((s: any) => cleanWordPunctuation(s.segment.trim()))
        .filter(Boolean);
    } catch {
      // Fallback below
    }
  }

  // Standard whitespace tokenization for space-separated languages with punctuation stripping
  return clean.trim().split(/\s+/).map(cleanWordPunctuation).filter(Boolean);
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

  // If genuine word timestamps exist, preserve them with cleaned punctuation-stripped text
  const lineAny = line as any;
  if (lineAny.words && Array.isArray(lineAny.words) && lineAny.words.length > 0) {
    return lineAny.words.map((w: any, idx: number) => {
      const cleanWord = cleanWordPunctuation(w.text);
      return {
        id: w.id || `${line.timeMs}-${idx}-${cleanWord}`,
        text: cleanWord,
        startMs: w.startMs ?? w.timeMs ?? line.timeMs,
        endMs: w.endMs ?? (w.startMs ? w.startMs + 400 : line.timeMs + 500),
        charCount: w.charCount ?? cleanWord.length,
        isEstimated: w.isEstimated ?? false,
        lineIndex,
      };
    }).filter((w: LyricWord) => Boolean(w.text));
  }

  // If line.text contains raw enhanced word timestamps (<mm:ss.xxx>), parse them directly
  if (/<\s*\d{1,3}:\d{2}/.test(line.text)) {
    const parsed = parseEnhancedWordTimings(line.text, line.timeMs);
    if (parsed.length > 0) {
      return parsed.map((w, idx) => {
        const cleanWord = cleanWordPunctuation(w.text);
        return {
          id: `${line.timeMs}-${idx}-${cleanWord}`,
          text: cleanWord,
          startMs: w.startMs,
          endMs: w.endMs ?? (w.startMs + 400),
          charCount: w.charCount ?? cleanWord.length,
          isEstimated: false,
          lineIndex,
        };
      }).filter((w) => Boolean(w.text));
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

  // Zero-onset delay: Vocal starts singing immediately at line.timeMs (LRC timestamp = vocal start)
  const vocalStart = lineStart;

  // Vocal span calculation: singing covers the duration with natural breath trailing before next line
  let vocalSpan: number;
  if (lineGap <= 6500) {
    vocalSpan = Math.max(800, lineGap - 180);
  } else {
    vocalSpan = Math.min(lineGap - 300, Math.max(2200, rawWords.length * 480));
  }

  // Weight words by clean character length + phonetic syllables + punctuation cadence
  const weights = rawWords.map((word) => {
    const cleanWord = word.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    const vowelCount = (cleanWord.match(/[aeiouy]/gi) || []).length;
    let weight = Math.max(1.2, cleanWord.length * 0.7 + vowelCount * 0.8);

    // Fast monosyllabic function words receive lighter weight
    if (['i', 'a', 'an', 'the', 'to', 'in', 'it', 'at', 'on', 'my', 'me', 'of', 'so', 'we', 'he', 'as', 'and', 'is', 'be'].includes(cleanWord)) {
      weight = Math.min(weight, 1.4);
    } else if (cleanWord.length >= 7) {
      weight = weight * 1.3;
    }

    const isSentenceEnd = /[.!?]["'\)\]}]*$/.test(word);
    const isComma = /[,;:]["'\)\]}]*$/.test(word);
    const punctuationBonus = isSentenceEnd ? 2.0 : isComma ? 1.2 : 0;
    return weight + punctuationBonus;
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let currentStart = vocalStart;
  return rawWords.map((word, idx) => {
    const isLast = idx === rawWords.length - 1;
    const duration = (weights[idx] / totalWeight) * vocalSpan;
    const end = isLast ? vocalStart + vocalSpan : currentStart + duration;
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
    return words.length - 1;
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

  // During an inter-word gap, the previous word (high) remains active until the next word articulates
  return Math.max(0, Math.min(words.length - 1, high));
}
