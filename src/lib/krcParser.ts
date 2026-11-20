import zlib from 'node:zlib';
import { LyricLine, LyricWordTiming, cleanLyricText, parseLrc } from './lrclib';

// Standard Kugou KRC XOR decryption key
const KRC_KEY = Buffer.from([
  0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47,
  0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69,
]);

/**
 * Decrypts Kugou KRC encrypted payload (4-byte header 'krc1' + XOR key + zlib inflate)
 */
export function decryptKrc(base64Content: string): string | null {
  if (!base64Content) return null;

  try {
    const rawBuf = Buffer.from(base64Content, 'base64');
    if (rawBuf.length < 5) return null;

    // Check header 'krc1'
    if (rawBuf.slice(0, 4).toString('ascii') !== 'krc1') {
      // If not krc1 header, may be already plaintext LRC or unencrypted
      return rawBuf.toString('utf8');
    }

    const payload = rawBuf.slice(4);
    const decrypted = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) {
      decrypted[i] = payload[i] ^ KRC_KEY[i % KRC_KEY.length];
    }

    const unzipped = zlib.inflateSync(decrypted);
    return unzipped.toString('utf8');
  } catch (error) {
    console.error('[KRC] Decryption error:', error);
    return null;
  }
}

/**
 * Parses decrypted KRC text into an array of LyricLine objects with exact LyricWordTiming
 *
 * Format of a KRC line:
 * [lineStartMs,lineDurationMs]<wordOffsetMs,wordDurationMs,0>word <wordOffsetMs,wordDurationMs,0>word ...
 */
export function parseKrc(krcText: string): LyricLine[] {
  if (!krcText) return [];

  // Extract global [offset:X] if present (standard LRC/KRC global timing offset)
  let fileOffsetMs = 0;
  const offsetMatch = krcText.match(/\[offset:\s*(-?\d+)\s*\]/i);
  if (offsetMatch) {
    fileOffsetMs = parseInt(offsetMatch[1], 10) || 0;
  }

  const lines: LyricLine[] = [];
  const lineRegex = /^\[(\d+),(\d+)\](.*)$/;
  const wordRegex = /<(\d+),(\d+),\d+>([^<]*)/g;

  for (const rawLine of krcText.split(/\r?\n|\r/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Skip metadata headers: [ti:], [ar:], [al:], [by:], [language:], [offset:], etc.
    if (/^\[(ti|ar|al|by|hash|offset|total|language|id):/i.test(trimmed)) continue;

    const lineMatch = trimmed.match(lineRegex);
    if (!lineMatch) continue;

    const rawLineStartMs = parseInt(lineMatch[1], 10);
    const lineStartMs = Math.max(0, rawLineStartMs + fileOffsetMs);
    const content = lineMatch[3];
    if (!content) continue;

    const words: LyricWordTiming[] = [];
    let match: RegExpExecArray | null;
    wordRegex.lastIndex = 0;

    while ((match = wordRegex.exec(content)) !== null) {
      const offsetMs = parseInt(match[1], 10);
      const durationMs = parseInt(match[2], 10);
      const rawWord = match[3];
      const cleaned = cleanLyricText(rawWord);
      if (!cleaned) continue;

      const startMs = lineStartMs + offsetMs;
      const endMs = startMs + Math.max(50, durationMs);

      words.push({
        text: cleaned,
        startMs,
        endMs,
        charCount: cleaned.length,
        isEstimated: false,
      });
    }

    if (words.length > 0) {
      // Natural spacing: CJK characters are joined without spaces, Latin words with single space
      const isCJK = words.some((w) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(w.text));
      const fullLineText = isCJK ? words.map((w) => w.text).join('') : words.map((w) => w.text).join(' ');

      // Filter out non-lyric credit lines (e.g. 作词:, 作曲:, Arranger:, Producer:)
      if (/^(作词|作曲|编曲|制作|监制|混音|母带|录音|发行|出品|统筹|企划|OP|SP|Lyricist|Composer|Arranger|Producer|Written by|Produced by)\s*[:：]/i.test(fullLineText)) {
        continue;
      }

      lines.push({
        timeMs: lineStartMs,
        text: fullLineText,
        words,
        isEstimated: false,
      });
    }
  }

  // Fallback: If no KRC [startMs,durationMs] lines were found, parse as standard LRC lines
  if (lines.length === 0 && /\[\s*\d{1,2}:\d{2}/.test(krcText)) {
    return parseLrc(krcText);
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}
