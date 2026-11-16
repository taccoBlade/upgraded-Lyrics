export interface LyricWordTiming {
  text: string;
  startMs: number;
  endMs: number;
  id?: string;
  charCount?: number;
  isEstimated?: boolean;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  words?: LyricWordTiming[];
}

export interface LrcResponse {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string;
  syncedLyrics: string | null;
}

/**
 * Strip raw metadata tags, voice/singer prefixes like "v1:", "[v1]:", "<v1>",
 * and enhanced LRC sub-second word timestamp tags like "<00:30.835>" from lyric text.
 */
export function cleanLyricText(text: string): string {
  if (!text) return '';
  return text
    // Remove voice / speaker prefix tags: v1:, V1:, [v1], <v1>, (v1), v1 :, [voice 1]:, etc.
    .replace(/(?:^|\s)(?:\[?\b(?:[vV]\d+|voice\s*\d+|singer\s*\d+)\b\]?\s*:?|<\b(?:[vV]\d+|voice\s*\d+)\b>\s*:?|\(\b(?:[vV]\d+|voice\s*\d+)\b\)\s*:?|[vV]\d+\s*:)\s*/gi, ' ')
    // Remove enhanced LRC word timestamps like <00:30.835>, <00:30.83>, <00:30>, <0:30.835>, <00:30.8354>
    .replace(/<\s*\d{1,3}:\d{2}(?:\.\d+)?\s*>/g, ' ')
    // Remove standalone bracket tags like [00:10.00], [00:10.000] if any leaked into the line text
    .replace(/\[\s*\d{1,3}:\d{2}(?:\.\d+)?\s*\]/g, ' ')
    // Remove unclosed or truncated timestamp tags at line endings (e.g. <00:33.785)
    .replace(/<\s*\d{1,3}:\d{2}(?:\.\d+)?.*$/g, ' ')
    // Normalize and collapse extra spaces
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse word-level timestamps from enhanced LRC lines containing tags like:
 * `<00:30.835>कि <00:31.166>अब <00:31.504>आदत <00:32.220>ना <00:32.640>बने <00:33.785>`
 */
export function parseEnhancedWordTimings(rawText: string, lineTimeMs: number): LyricWordTiming[] {
  if (!rawText) return [];

  // Strip voice prefixes first
  const textWithoutVoice = rawText
    .replace(/(?:^|\s)(?:\[?\b(?:[vV]\d+|voice\s*\d+|singer\s*\d+)\b\]?\s*:?|<\b(?:[vV]\d+|voice\s*\d+)\b>\s*:?|\(\b(?:[vV]\d+|voice\s*\d+)\b\)\s*:?|[vV]\d+\s*:)\s*/gi, ' ')
    .trim();

  // Find all <mm:ss.xxx> timestamp tags (supports any decimal precision)
  const tagRegex = /<\s*(\d{1,3}):(\d{2})(?:\.(\d+))?\s*>/g;
  const matches: { timeMs: number; index: number; length: number }[] = [];
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(textWithoutVoice)) !== null) {
    const min = parseInt(m[1], 10);
    const sec = parseInt(m[2], 10);
    const sub = m[3] ? m[3].padEnd(3, '0').slice(0, 3) : '000';
    const timeMs = min * 60000 + sec * 1000 + parseInt(sub, 10);
    matches.push({
      timeMs,
      index: m.index,
      length: m[0].length,
    });
  }

  if (matches.length === 0) {
    return [];
  }

  const result: LyricWordTiming[] = [];

  // 1. Text before the first tag (if any)
  if (matches[0].index > 0) {
    const preChunk = textWithoutVoice.slice(0, matches[0].index).trim();
    if (preChunk) {
      const words = preChunk.split(/\s+/).filter(Boolean);
      const startMs = lineTimeMs;
      const endMs = matches[0].timeMs > startMs ? matches[0].timeMs : startMs + 400;
      const span = Math.max(50, endMs - startMs);
      const perWord = span / words.length;
      for (let i = 0; i < words.length; i++) {
        const wStart = Math.round(startMs + i * perWord);
        const wEnd = Math.round(startMs + (i + 1) * perWord);
        result.push({
          text: words[i],
          startMs: wStart,
          endMs: wEnd,
          charCount: words[i].length,
          isEstimated: false,
        });
      }
    }
  }

  // 2. Chunks between tags
  for (let i = 0; i < matches.length; i++) {
    const currTag = matches[i];
    const nextTag = i + 1 < matches.length ? matches[i + 1] : null;
    const startIndex = currTag.index + currTag.length;
    const endIndex = nextTag ? nextTag.index : textWithoutVoice.length;
    const chunk = textWithoutVoice.slice(startIndex, endIndex).trim();

    if (!chunk) {
      // Trailing timestamp tag like <00:33.785> with no text after it:
      // It specifies the exact end time of the preceding word!
      if (result.length > 0 && currTag.timeMs > result[result.length - 1].startMs) {
        result[result.length - 1].endMs = currTag.timeMs;
      }
      continue;
    }

    const words = chunk.split(/\s+/).filter(Boolean);
    const startMs = currTag.timeMs;
    const endMs = nextTag && nextTag.timeMs > startMs
      ? nextTag.timeMs
      : startMs + Math.max(350, words.length * 300);
    const span = Math.max(50, endMs - startMs);
    const perWord = span / words.length;

    for (let w = 0; w < words.length; w++) {
      const wStart = Math.round(startMs + w * perWord);
      const wEnd = Math.round(startMs + (w + 1) * perWord);
      result.push({
        text: words[w],
        startMs: wStart,
        endMs: wEnd,
        charCount: words[w].length,
        isEstimated: false,
      });
    }
  }

  return result;
}

/**
 * Robust LRC timestamp parser.
 * Handles both 2-digit [mm:ss.xx] and 3-digit [mm:ss.xxx] sub-seconds,
 * multi-timestamp lines, ignores metadata tags like [ar:...],
 * strips voice prefixes like v1:, parses enhanced word timestamps into line.words,
 * and returns chronologically sorted lyrics.
 */
export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText) return [];

  const lines: LyricLine[] = [];
  const tagRegex = /\[(\d{2,}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrcText.split(/\r?\n|\r/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\[[a-zA-Z]+:/.test(trimmed)) continue;

    const matches = Array.from(trimmed.matchAll(tagRegex));
    if (matches.length === 0) continue;

    const rawLineContent = trimmed.replace(tagRegex, '').trim();
    if (!rawLineContent) continue;

    const cleanText = cleanLyricText(rawLineContent);
    if (!cleanText) continue;

    for (const match of matches) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const sub = match[3] ? match[3].padEnd(3, '0').slice(0, 3) : '000';
      const timeMs = min * 60000 + sec * 1000 + parseInt(sub, 10);

      const words = parseEnhancedWordTimings(rawLineContent, timeMs);

      const lineItem: LyricLine = {
        timeMs,
        text: cleanText,
      };

      if (words.length > 0) {
        lineItem.words = words;
      }

      lines.push(lineItem);
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Binary search active line detector with O(log N) lookup.
 * Applies optional manual sync offset [-500ms, +500ms].
 * When duplicate timestamps exist, returns the latest occurrence.
 */
export function findActiveLyricIndex(
  lyrics: LyricLine[],
  currentTimeMs: number,
  syncOffsetMs: number = 0
): number {
  if (!lyrics || lyrics.length === 0) return -1;
  const effectiveTime = currentTimeMs + syncOffsetMs;

  if (effectiveTime < lyrics[0].timeMs) return -1;

  let low = 0;
  let high = lyrics.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (lyrics[mid].timeMs <= effectiveTime) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}


/**
 * Cleans track titles from Spotify/streaming noise:
 * removes "(feat. ...)", "[feat. ...]", "- Remastered...", "- Radio Edit", etc.
 */
export function cleanTrackTitle(title: string): string {
  if (!title) return '';
  return title
    .replace(/\s*(\(|\[)\s*(feat\.?|ft\.?)\s+[^)\]]+(\)|\])/gi, '')
    .replace(/\s+(feat\.?|ft\.?)\s+.+$/gi, '')
    .replace(/\s*-\s*(remaster(ed)?(\s*\d+)?|bonus\s*track|radio\s*edit|acoustic|deluxe(\s*edition)?|live(\s*at\s*[^)]+)?|single\s*version|album\s*version|mono|stereo).*/gi, '')
    .replace(/\s*(\(|\[)\s*(remaster(ed)?(\s*\d+)?|bonus\s*track|radio\s*edit|acoustic|deluxe(\s*edition)?|live(\s*at\s*[^)]+)?|from\s+[^)\]]+|soundtrack\s*version)(\)|\])/gi, '')
    .trim();
}

/**
 * Extracts primary artist name (e.g., "The Weeknd, Daft Punk" -> "The Weeknd")
 */
export function cleanArtistName(artist: string): string {
  if (!artist) return '';
  return artist.split(/[,;/]|(\s+feat\.?\s+)|(\s+ft\.?\s+)/i)[0].trim();
}

/**
 * Query LRCLIB for synced lyrics with intelligent title sanitization,
 * duration proximity ranking, and studio version filtering.
 */
export async function fetchLyricsFromLrclib(
  trackName: string,
  artistName: string,
  durationSeconds?: number
): Promise<{ synced: LyricLine[]; plain?: string } | null> {
  try {
    const cleanTitle = cleanTrackTitle(trackName);
    const primaryArtist = cleanArtistName(artistName);

    const getFetchOpts = () => ({
      headers: {
        'User-Agent': 'VibeSync/1.0 (https://github.com/vibesync)',
      },
      signal: AbortSignal.timeout(3500),
    });

    // 1. Try exact match with duration
    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: primaryArtist,
    });
    if (durationSeconds && durationSeconds > 0) {
      params.set('duration', Math.round(durationSeconds).toString());
    }

    let res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, getFetchOpts());

    // 2. If exact match with duration failed (due to album/single duration delta), try without duration parameter
    if (!res.ok && durationSeconds) {
      params.delete('duration');
      res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, getFetchOpts());
    }

    // Also try with original trackName if cleanTitle differed
    if (!res.ok && cleanTitle !== trackName) {
      const origParams = new URLSearchParams({
        track_name: trackName,
        artist_name: primaryArtist,
      });
      res = await fetch(`https://lrclib.net/api/get?${origParams.toString()}`, getFetchOpts());
    }

    if (res.ok) {
      const data: LrcResponse = await res.json();
      if (data.syncedLyrics) {
        return {
          synced: parseLrc(data.syncedLyrics),
          plain: data.plainLyrics,
        };
      }
    }

    // 3. Fallback: Query search endpoint with ranked filtering
    const searchQueries = [
      `${primaryArtist} ${cleanTitle}`,
      cleanTitle,
      `${artistName} ${trackName}`,
    ];

    for (const query of searchQueries) {
      const searchRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        getFetchOpts()
      );

      if (searchRes.ok) {
        const results: LrcResponse[] = await searchRes.json();
        const syncedResults = results.filter((r) => r.syncedLyrics);

        if (syncedResults.length > 0) {
          // Rank candidates: closest duration, clean title match, penalize video/live
          syncedResults.sort((a, b) => {
            const diffA = durationSeconds ? Math.abs(a.duration - durationSeconds) : 0;
            const diffB = durationSeconds ? Math.abs(b.duration - durationSeconds) : 0;

            const badA = /video|official\s*video|live|acoustic|remix|slowed/i.test(a.trackName) ? 80 : 0;
            const badB = /video|official\s*video|live|acoustic|remix|slowed/i.test(b.trackName) ? 80 : 0;

            const titleMatchA = a.trackName.toLowerCase() === cleanTitle.toLowerCase() ? -30 : 0;
            const titleMatchB = b.trackName.toLowerCase() === cleanTitle.toLowerCase() ? -30 : 0;

            return (diffA + badA + titleMatchA) - (diffB + badB + titleMatchB);
          });

          const best = syncedResults[0];
          if (best && best.syncedLyrics) {
            return {
              synced: parseLrc(best.syncedLyrics),
              plain: best.plainLyrics,
            };
          }
        }
      }
    }

    return null;
  } catch (error) {
    console.error('Failed to fetch from LRCLIB:', error);
    return null;
  }
}
