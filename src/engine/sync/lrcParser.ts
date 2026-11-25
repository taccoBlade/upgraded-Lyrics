/**
 * GATEKEEPENGINE V2 - Layer 1: Sync Subsystem
 * High-performance LRC and Enhanced LRC parser.
 * Converts [mm:ss.xx] timestamps and word markers into structured LyricLine[] models.
 */

import type { LyricLine, LyricWordTiming } from '../types/sync';
import { CjkSegmenterCache, calculateWordPhoneticWeight, calculateVocalOnsetMargin } from './phonetics';

/**
 * Parses raw LRC or Enhanced LRC string into sorted, valid LyricLine structures.
 */
export function parseLrc(lrcContent: string, trackDurationMs = 0): LyricLine[] {
  if (!lrcContent || typeof lrcContent !== 'string') {
    return [];
  }

  const lines = lrcContent.split(/\r?\n/);
  const parsedLines: Array<{ timeMs: number; text: string; words?: LyricWordTiming[] }> = [];

  const timeTagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{2,3}))?\]/g;
  const wordTagRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{2,3}))?>([^<]*)/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('[ti:') || trimmed.startsWith('[ar:') || trimmed.startsWith('[al:') || trimmed.startsWith('[by:')) {
      continue;
    }

    // Extract all leading timestamp tags (standard LRC lines can have multiple timestamps)
    timeTagRegex.lastIndex = 0;
    const timestamps: number[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = timeTagRegex.exec(trimmed)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const frac = match[3] ? parseInt(match[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const ms = min * 60_000 + sec * 1000 + frac;
      timestamps.push(ms);
      lastIndex = timeTagRegex.lastIndex;
    }

    if (timestamps.length === 0) continue;

    const lineTextWithWords = trimmed.slice(lastIndex).trim();

    // Check for Enhanced LRC word tags: <mm:ss.xx> word <mm:ss.xx>
    wordTagRegex.lastIndex = 0;
    const wordMatches: Array<{ timeMs: number; text: string }> = [];
    let wMatch: RegExpExecArray | null;

    while ((wMatch = wordTagRegex.exec(lineTextWithWords)) !== null) {
      const wMin = parseInt(wMatch[1], 10);
      const wSec = parseInt(wMatch[2], 10);
      const wFrac = wMatch[3] ? parseInt(wMatch[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const wMs = wMin * 60_000 + wSec * 1000 + wFrac;
      const wText = wMatch[4] || '';
      if (wText.trim()) {
        wordMatches.push({ timeMs: wMs, text: wText });
      }
    }

    for (const ts of timestamps) {
      if (wordMatches.length > 0) {
        // Construct explicit word timings
        const words: LyricWordTiming[] = [];
        for (let i = 0; i < wordMatches.length; i++) {
          const curr = wordMatches[i];
          const next = wordMatches[i + 1];
          const startMs = curr.timeMs;
          const endMs = next ? next.timeMs : startMs + 600;
          words.push({
            id: `w-${ts}-${i}`,
            text: curr.text.trim(),
            startMs,
            endMs,
            charCount: curr.text.trim().length,
            isEstimated: false,
          });
        }
        parsedLines.push({
          timeMs: ts,
          text: words.map((w) => w.text).join(' '),
          words,
        });
      } else {
        // Standard line LRC (plain text after timestamp tags)
        parsedLines.push({
          timeMs: ts,
          text: lineTextWithWords,
        });
      }
    }
  }

  // Sort by start timestamp
  parsedLines.sort((a, b) => a.timeMs - b.timeMs);

  // Synthesize phonetic word timings for lines that do not have explicit word markers
  const segmenter = CjkSegmenterCache.getInstance();
  const finalLines: LyricLine[] = [];

  for (let i = 0; i < parsedLines.length; i++) {
    const curr = parsedLines[i];
    const next = parsedLines[i + 1];
    const lineStartMs = curr.timeMs;
    const lineEndMs = next ? next.timeMs : (trackDurationMs > lineStartMs ? trackDurationMs : lineStartMs + 4000);
    const lineDurationMs = Math.max(300, lineEndMs - lineStartMs);

    if (curr.words && curr.words.length > 0) {
      finalLines.push({
        timeMs: lineStartMs,
        text: curr.text,
        words: curr.words,
        isEstimated: false,
      });
      continue;
    }

    // Synthesize phonetic timings
    const tokens = segmenter.segment(curr.text);
    if (tokens.length === 0) {
      finalLines.push({
        timeMs: lineStartMs,
        text: curr.text,
        isEstimated: true,
      });
      continue;
    }

    // Proportional vocal onset margin (GATEKEEP Rule 3)
    const marginMs = calculateVocalOnsetMargin(lineDurationMs, false);
    const vocalStartMs = lineStartMs + marginMs;
    const vocalDurationMs = Math.max(200, lineDurationMs - marginMs);

    // Calculate phonetic weights
    const weights = tokens.map((t) => calculateWordPhoneticWeight(t));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;

    const synthesizedWords: LyricWordTiming[] = [];
    let currentWordStart = vocalStartMs;

    for (let w = 0; w < tokens.length; w++) {
      const token = tokens[w];
      const fraction = weights[w] / totalWeight;
      const wordDur = Math.max(80, Math.round(fraction * vocalDurationMs));
      const wordEnd = w === tokens.length - 1 ? vocalStartMs + vocalDurationMs : currentWordStart + wordDur;

      synthesizedWords.push({
        id: `synth-${lineStartMs}-${w}`,
        text: token,
        startMs: currentWordStart,
        endMs: wordEnd,
        charCount: token.length,
        isEstimated: true,
      });

      currentWordStart = wordEnd;
    }

    finalLines.push({
      timeMs: lineStartMs,
      text: curr.text,
      words: synthesizedWords,
      isEstimated: true,
    });
  }

  return finalLines;
}
