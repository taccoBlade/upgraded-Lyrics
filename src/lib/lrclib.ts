export interface LyricLine {
  timeMs: number;
  text: string;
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
 * Robust LRC timestamp parser.
 * Handles both 2-digit [mm:ss.xx] and 3-digit [mm:ss.xxx] sub-seconds,
 * multi-timestamp lines, ignores metadata tags like [ar:...],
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

    const text = trimmed.replace(tagRegex, '').trim();
    if (!text) continue;

    for (const match of matches) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const sub = match[3] ? match[3].padEnd(3, '0').slice(0, 3) : '000';
      const timeMs = min * 60000 + sec * 1000 + parseInt(sub, 10);
      lines.push({ timeMs, text });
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
 * Query LRCLIB for synced lyrics by track, artist, and duration
 */
export async function fetchLyricsFromLrclib(
  trackName: string,
  artistName: string,
  durationSeconds?: number
): Promise<{ synced: LyricLine[]; plain?: string } | null> {
  try {
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: artistName,
    });
    if (durationSeconds && durationSeconds > 0) {
      params.set('duration', Math.round(durationSeconds).toString());
    }

    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: {
        'User-Agent': 'VibeSync/1.0 (https://github.com/vibesync)',
      },
    });

    if (res.ok) {
      const data: LrcResponse = await res.json();
      if (data.syncedLyrics) {
        return {
          synced: parseLrc(data.syncedLyrics),
          plain: data.plainLyrics,
        };
      }
    }

    // Fallback: search endpoint if exact match misses
    const searchRes = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(`${artistName} ${trackName}`)}`,
      {
        headers: {
          'User-Agent': 'VibeSync/1.0 (https://github.com/vibesync)',
        },
      }
    );

    if (searchRes.ok) {
      const results: LrcResponse[] = await searchRes.json();
      const matched = results.find((r) => r.syncedLyrics);
      if (matched && matched.syncedLyrics) {
        return {
          synced: parseLrc(matched.syncedLyrics),
          plain: matched.plainLyrics,
        };
      }
    }

    return null;
  } catch (error) {
    console.error('Failed to fetch from LRCLIB:', error);
    return null;
  }
}
