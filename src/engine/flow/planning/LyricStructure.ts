import { isCreditOrMetadataLine, type LyricLine } from '../../../lib/lrclib';

export interface TimeRangeMs {
  readonly startMs: number;
  readonly endMs: number;
}

export interface OutgoingLyricStructure {
  readonly hookWindows: readonly TimeRangeMs[];
  /** Exit blockers covering pre-hook buildup/anticipation through hook end. */
  readonly protectedZones: readonly TimeRangeMs[];
  /** Clean instrumental pauses right after a finished hook/chorus. */
  readonly postHookBreaksMs: readonly number[];
  /** Other clean vocal stanza pauses not interrupting an approaching hook. */
  readonly phraseBreaksMs: readonly number[];
}

export interface WordBridgeMatch {
  readonly word: string;
  readonly cueOutMs: number;
  readonly cueInMs: number;
  readonly score: number;
}

const STOPWORDS = new Set([
  // English high-frequency filler
  'about', 'after', 'again', 'against', 'almost', 'alone', 'along', 'already', 'also', 'always',
  'around', 'because', 'been', 'before', 'being', 'between', 'both', 'came', 'come', 'could',
  'does', 'doing', 'done', 'down', 'during', 'each', 'even', 'ever', 'every', 'feel', 'from',
  'give', 'going', 'gonna', 'gotta', 'have', 'having', 'here', 'herself', 'himself', 'into',
  'just', 'keep', 'know', 'like', 'little', 'look', 'made', 'make', 'many', 'more', 'most',
  'much', 'must', 'myself', 'need', 'never', 'only', 'other', 'over', 'right', 'said', 'same',
  'should', 'since', 'some', 'something', 'still', 'such', 'take', 'tell', 'than', 'that',
  'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'think', 'this', 'those', 'through',
  'till', 'until', 'very', 'wanna', 'want', 'were', 'what', 'when', 'where', 'which', 'while',
  'will', 'with', 'without', 'would', 'yeah', 'your', 'yours', 'yourself',
  // Hindi / Hinglish / Punjabi high-frequency function words
  'aaj', 'aaya', 'aaye', 'abhi', 'apna', 'apne', 'apni', 'arre', 'baat', 'bina', 'chale',
  'chalo', 'dekha', 'dekho', 'hoga', 'hogi', 'hona', 'hone', 'hota', 'hoti', 'humne', 'isko',
  'isme', 'itna', 'itne', 'itni', 'jaise', 'jaye', 'jisko', 'jo', 'kabhie', 'kabhi', 'kaha',
  'kahe', 'kahi', 'kahin', 'kaise', 'kare', 'karke', 'karna', 'karne', 'karni', 'karo', 'karta',
  'karte', 'karti', 'kaun', 'kuch', 'kuchh', 'kya', 'kyun', 'lage', 'lagta', 'leke', 'lekin',
  'liye', 'maine', 'mein', 'mera', 'mere', 'meri', 'mile', 'mili', 'mujhe', 'mujhko', 'naa',
  'nahi', 'nahin', 'nazar', 'paas', 'pehle', 'phir', 'raha', 'rahe', 'rahi', 'raho', 'saath',
  'sabh', 'sabhi', 'sake', 'samajh', 'si', 'tere', 'teri', 'tera', 'tujhe', 'tujhko', 'tumhe',
  'tumhara', 'tumhare', 'tumhari', 'uska', 'uske', 'uski', 'usko', 'waqt', 'waha', 'wahan',
  'woh', 'yaar', 'yaha', 'yahan', 'yahi', 'yeh',
]);

/** Returns true for genuine sung lyric lines (ignoring estimated fills and credit lines). */
export function isSungLyricLine(line: LyricLine): boolean {
  return (
    !line.isEstimated &&
    Number.isFinite(line.timeMs) &&
    line.timeMs >= 0 &&
    !isCreditOrMetadataLine(line.text) &&
    /[\p{L}\p{N}]/u.test(line.text)
  );
}

function normalizeLyricLine(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function estimateLineEndMs(line: LyricLine, nextTimeMs?: number): number {
  const lastWord = line.words?.at(-1);
  if (lastWord && !lastWord.isEstimated && Number.isFinite(lastWord.endMs) && lastWord.endMs > line.timeMs) {
    return nextTimeMs !== undefined ? Math.min(nextTimeMs, lastWord.endMs) : lastWord.endMs;
  }
  const fallbackEnd = line.timeMs + 2800;
  return nextTimeMs !== undefined ? Math.min(nextTimeMs, fallbackEnd) : fallbackEnd;
}

function isInsideRanges(ms: number, ranges: readonly TimeRangeMs[]): boolean {
  for (const r of ranges) {
    if (ms >= r.startMs && ms <= r.endMs) return true;
  }
  return false;
}

/**
 * Analyzes synced lyric repetitions to locate repeated chorus/hook windows so
 * transitions never chop right before or inside a hook, favoring post-hook exits.
 */
export function analyzeOutgoingLyricStructure(
  lyrics: readonly LyricLine[],
  durationMs: number
): OutgoingLyricStructure {
  const sung = lyrics.filter(isSungLyricLine);
  if (sung.length === 0) {
    return {
      hookWindows: [],
      protectedZones: [],
      postHookBreaksMs: [],
      phraseBreaksMs: [],
    };
  }

  const normalized = sung.map((line) => normalizeLyricLine(line.text));
  const counts = new Map<string, number>();
  for (const norm of normalized) {
    if (norm.length < 8) continue;
    counts.set(norm, (counts.get(norm) ?? 0) + 1);
  }

  const hookLineFlags = normalized.map((norm) => (norm.length >= 8 ? (counts.get(norm) ?? 0) >= 2 : false));
  const hookWindows: TimeRangeMs[] = [];
  for (let i = 0; i < sung.length; i++) {
    if (!hookLineFlags[i]) continue;
    const startMs = sung[i].timeMs;
    let endIdx = i;
    let lastEndMs = estimateLineEndMs(sung[i], sung[i + 1]?.timeMs);
    // Merge lines inside the same chorus block (allowing up to 1 non-repeated bridge line or <=12s span).
    for (let j = i + 1; j < sung.length; j++) {
      const gap = sung[j].timeMs - lastEndMs;
      if (gap > 12_000) break;
      if (hookLineFlags[j]) {
        endIdx = j;
        lastEndMs = estimateLineEndMs(sung[j], sung[j + 1]?.timeMs);
      } else if (j + 1 < sung.length && hookLineFlags[j + 1] && sung[j + 1].timeMs - lastEndMs <= 12_000) {
        lastEndMs = estimateLineEndMs(sung[j], sung[j + 1]?.timeMs);
      } else {
        break;
      }
    }
    const clampedEnd = Math.min(durationMs, lastEndMs);
    if (clampedEnd > startMs + 2000) {
      const prev = hookWindows.at(-1);
      if (prev && startMs - prev.endMs <= 4_000) {
        hookWindows[hookWindows.length - 1] = { startMs: prev.startMs, endMs: clampedEnd };
      } else {
        hookWindows.push({ startMs, endMs: clampedEnd });
      }
    }
    i = endIdx;
  }

  // Never exit right before an approaching hook (<9s out) or while a hook is actively peaking.
  const protectedZones: TimeRangeMs[] = hookWindows.map((h) => ({
    startMs: Math.max(0, h.startMs - 9_000),
    endMs: Math.max(h.startMs, h.endMs - 1_500),
  }));

  const postHookBreaksMs: number[] = [];
  const phraseBreaksMs: number[] = [];
  for (let i = 0; i < sung.length - 1; i++) {
    const curr = sung[i];
    const next = sung[i + 1];
    const currEnd = estimateLineEndMs(curr, next.timeMs);
    const gapMs = next.timeMs - currEnd;
    if (gapMs < 1_600) continue;

    const exitMs = Math.round(currEnd + 250);
    if (isInsideRanges(exitMs, protectedZones)) continue;

    const rightAfterHook = hookWindows.some((h) => exitMs >= h.endMs - 1_500 && exitMs <= h.endMs + 10_000);
    if (rightAfterHook) {
      postHookBreaksMs.push(exitMs);
    } else if (gapMs >= 1_800) {
      phraseBreaksMs.push(exitMs);
    }
  }

  return {
    hookWindows,
    protectedZones,
    postHookBreaksMs,
    phraseBreaksMs,
  };
}

interface TokenEntry {
  word: string;
  startMs: number;
  endMs: number;
  isTailWord: boolean;
}

function tokenizeLineWords(line: LyricLine, nextTimeMs?: number): TokenEntry[] {
  const lineEnd = estimateLineEndMs(line, nextTimeMs);
  if (line.words && line.words.length > 0) {
    const valid = line.words.filter((w) => !w.isEstimated && Number.isFinite(w.startMs));
    if (valid.length > 0) {
      const out: TokenEntry[] = [];
      for (let i = 0; i < valid.length; i++) {
        const clean = valid[i].text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        if (clean.length >= 4 && !STOPWORDS.has(clean)) {
          out.push({
            word: clean,
            startMs: valid[i].startMs,
            endMs: valid[i].endMs > valid[i].startMs ? valid[i].endMs : valid[i].startMs + 380,
            isTailWord: i >= valid.length - 2,
          });
        }
      }
      if (out.length > 0) return out;
    }
  }

  const rawWords = normalizeLyricLine(line.text).split(' ').filter(Boolean);
  if (rawWords.length === 0) return [];
  const span = Math.max(400, lineEnd - line.timeMs);
  const out: TokenEntry[] = [];
  for (let i = 0; i < rawWords.length; i++) {
    const clean = rawWords[i];
    if (clean.length >= 4 && !STOPWORDS.has(clean)) {
      const wStart = line.timeMs + (span * i) / rawWords.length;
      const wEnd = line.timeMs + (span * (i + 1)) / rawWords.length;
      out.push({
        word: clean,
        startMs: wStart,
        endMs: wEnd,
        isTailWord: i >= rawWords.length - 2,
      });
    }
  }
  return out;
}

/**
 * Finds a meaningful lyric word-match bridge (same distinctive anchor word or shared multi-word
 * imagery between an outgoing exit phrase and an incoming entry phrase) without interrupting hooks.
 */
export function findMeaningfulWordBridge(input: {
  outgoingLyrics?: readonly LyricLine[];
  incomingLyrics?: readonly LyricLine[];
  minOutMs: number;
  maxOutMs: number;
  maxInMs: number;
  protectedZones?: readonly TimeRangeMs[];
  preferredOutMs?: number;
}): WordBridgeMatch | null {
  const { outgoingLyrics, incomingLyrics, minOutMs, maxOutMs, maxInMs, protectedZones = [], preferredOutMs } = input;
  if (!outgoingLyrics?.length || !incomingLyrics?.length || maxOutMs <= minOutMs) return null;

  const outLines = outgoingLyrics.filter(isSungLyricLine);
  const inLines = incomingLyrics.filter(isSungLyricLine);
  if (outLines.length < 3 || inLines.length === 0) return null;

  const targetOut = preferredOutMs ?? (minOutMs + maxOutMs) * 0.5;
  const inEntryTokens: Array<{ line: LyricLine; tokens: TokenEntry[]; map: Map<string, TokenEntry> }> = [];
  for (let j = 0; j < inLines.length; j++) {
    const line = inLines[j];
    if (line.timeMs > maxInMs) break;
    const tokens = tokenizeLineWords(line, inLines[j + 1]?.timeMs);
    if (tokens.length === 0) continue;
    const map = new Map<string, TokenEntry>();
    for (const t of tokens) {
      if (!map.has(t.word)) map.set(t.word, t);
    }
    inEntryTokens.push({ line, tokens, map });
  }
  if (inEntryTokens.length === 0) return null;

  let best: WordBridgeMatch | null = null;
  for (let i = 0; i < outLines.length; i++) {
    const outLine = outLines[i];
    if (outLine.timeMs < minOutMs || outLine.timeMs > maxOutMs) continue;
    const outEnd = estimateLineEndMs(outLine, outLines[i + 1]?.timeMs);
    if (isInsideRanges(outEnd, protectedZones)) continue;

    const outTokens = tokenizeLineWords(outLine, outLines[i + 1]?.timeMs);
    if (outTokens.length === 0) continue;

    for (const entry of inEntryTokens) {
      const shared: Array<{ outTok: TokenEntry; inTok: TokenEntry }> = [];
      for (const outTok of outTokens) {
        const inTok = entry.map.get(outTok.word);
        if (inTok) shared.push({ outTok, inTok });
      }
      if (shared.length === 0) continue;

      const tailLongMatch = shared.find((s) => s.outTok.isTailWord && s.outTok.word.length >= 5);
      const multiWordMatch = shared.length >= 2;
      if (!tailLongMatch && !multiWordMatch) continue;

      const anchor = tailLongMatch ?? shared[shared.length - 1];
      const distPenalty = Math.abs(outEnd - targetOut) / 45_000 + entry.line.timeMs / 50_000;
      const score = (multiWordMatch ? 2.2 : 1.35) + (anchor.outTok.word.length >= 6 ? 0.25 : 0) - distPenalty;

      if (!best || score > best.score) {
        best = {
          word: anchor.outTok.word,
          cueOutMs: Math.round(anchor.outTok.endMs + 140),
          cueInMs: Math.max(0, Math.round(entry.line.timeMs - 450)),
          score,
        };
      }
    }
  }

  return best && best.score >= 0.75 ? best : null;
}
