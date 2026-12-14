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
  isEstimated?: boolean;
}

export type LyricSource = 'qq-portato' | 'better-lyrics' | 'youtube-music' | 'kugou-krc-synced' | 'lrclib-synced' | 'netease-synced' | 'lrclib-plain-estimated' | 'none';

export interface FetchLyricsResult {
  synced: LyricLine[];
  plain?: string;
  source: LyricSource;
  isInstrumental?: boolean;
  durationMs?: number;
  introOffsetMs?: number;
}

export interface LyricChoice extends FetchLyricsResult {
  label: string;
  timing: 'Word synced' | 'Line synced' | 'Not synced';
  studioDurationMs?: number;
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
 * Strips leading/trailing punctuation (brackets, parentheses, commas, quotes, dashes)
 * from a word token, and discards tokens that consist solely of punctuation.
 * Prevents visualizers from treating commas, parentheses, or brackets as sung words.
 */
export function cleanWordPunctuation(token: string): string {
  if (!token) return '';
  const cleaned = cleanLyricText(token);
  const stripped = cleaned
    .replace(/^[\s()[\]{}<>«»"“”'‘’.,;:!?~–—/\\]+/, '')
    .replace(/[\s()[\]{}<>«»"“”'‘’.,;:!?~–—/\\]+$/, '')
    .trim();
  if (!stripped || /^[\p{P}\p{S}\s]+$/u.test(stripped)) {
    return '';
  }
  return stripped;
}

/**
 * Detects and filters out non-lyric metadata, creator/publisher credits,
 * and promotional distributor lines (e.g. "Lyrics by:", "Composed by:", "Produced by:", "作词 :", etc.).
 */
export function isCreditOrMetadataLine(text: string): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;

  // 1. Common English and international credit line prefixes (with or without colon/hyphen)
  // e.g. "Lyrics by: ...", "Lyrics by ...", "Written by: ...", "Composed by ...", "Distributed by: ..."
  if (/^(?:lyrics\s*by|composed\s*by|written\s*by|produced\s*by|arranged\s*by|mixed\s*by|mastered\s*by|recorded\s*by|published\s*by|vocals\s*by|music\s*by|words\s*by|performed\s*by|lyrics\s*provided\s*by|synced\s*by|subtitles\s*by|translated\s*by|distributed\s*by|distribution\s*by|engineered\s*by)\b[:：\-\s]?/i.test(trimmed)) {
    return true;
  }

  // 2. Specific role labels followed by colon or hyphen (e.g. "Composer: ...", "Lyricist: ...", "Songwriter: ...")
  const rolePattern = /^(?:lyrics|music|words|credits|composer|composers|lyricist|lyricists|songwriter|songwriters|arranger|arrangers|producer|producers|co-producer|production|studio\s*production|vocals|lead\s*vocals|backing\s*vocals|instruments|mixing|mixed\s*at|mastering|mastered\s*at|recording|recorded\s*at|sound\s*engineer|audio\s*engineer|publisher|record\s*label|distributor|distribution|release\s*date|source|label)\s*[:：\-]/i;
  if (rolePattern.test(trimmed)) {
    return true;
  }

  // 3. Asian / CJK music credit patterns & distributor compound tags
  // Matches "音乐发行: ...", "出品发行: ...", "联合出品: ...", "作词: ...", "作曲: ...", "词: ...", "曲: ...", etc.
  const cjkCreditPattern = /^(?:(?:音乐|出品|联合|代理|原|翻)?(?:作词|作曲|编曲|制作|监制|混音|母带|录音|发行|出品|统筹|企划|吉他|贝斯|鼓|键盘|和声|弦乐|合声|伴奏|配唱|录音室|混音室|母带室|录音师|混音师|母带师|音乐总监|总策划|文案|设计|封面|OP|SP|词|曲|唱|编)(?:人|方|公司|室|师)?|(?:出品发行|音乐发行|联合出品|联合发行|制作公司|发行公司|唱片公司|版权提供|版权所有|词曲版权|录音版权|海外发行|全球发行|出品人|发行人|制作人|发行方|出品方|总发行|总出品))\s*[:：\-\s]/i;
  if (cjkCreditPattern.test(trimmed)) {
    return true;
  }

  // Direct check for standalone or prominent credit combinations
  if (/^(?:音乐发行|出品发行|联合发行|联合出品|版权所有|录音版权|唱片发行|词曲发行|发行公司|出品公司)\s*[:：]/i.test(trimmed)) {
    return true;
  }

  // 4. Distributor / Studio / Promo / Copyright tags
  if (/(QQ音乐|酷狗音乐|网易云音乐|酷我音乐|虾米音乐|Musixmatch|享受优质音乐生活|未经许可|不得翻唱|All rights reserved|Provided to YouTube by)/i.test(trimmed)) {
    return true;
  }

  // Also check if line mentions prominent label/studio production credits with punctuation
  if (/(?:T-Series|Jio Studios|Studio production|Zee Music|Tips Official|YRF|Saregama|Sony Music|Universal Music|Warner Music)/i.test(trimmed) && /[:：\-\/,，]/.test(trimmed)) {
    return true;
  }

  // 5. Raw bracket metadata tags like [ti:], [ar:], [al:], [by:], [offset:]
  if (/^\[(ti|ar|al|by|offset|hash|total|language|id|kana|length|re|ve):/i.test(trimmed)) {
    return true;
  }

  return false;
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
    if (!trimmed || /^\[[a-zA-Z]+:/.test(trimmed) || isCreditOrMetadataLine(trimmed)) continue;

    const matches = Array.from(trimmed.matchAll(tagRegex));
    if (matches.length === 0) continue;

    const rawLineContent = trimmed.replace(tagRegex, '').trim();
    if (!rawLineContent || isCreditOrMetadataLine(rawLineContent)) continue;

    const cleanText = cleanLyricText(rawLineContent);
    if (!cleanText || isCreditOrMetadataLine(cleanText)) continue;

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


export function restoreContractions(text: string): string {
  if (!text) return '';
  return text
    .replace(/\b(don|won|can|didn|isn|aren|wasn|weren|hasn|haven|hadn|doesn|wouldn|couldn|shouldn)\s+t\b/gi, "$1't")
    .replace(/\b(you|we|they)\s+re\b/gi, "$1're")
    .replace(/\b(i)\s+m\b/gi, "$1'm")
    .replace(/\b(i|you|he|she|we|they|it)\s+ll\b/gi, "$1'll")
    .replace(/\b(i|you|we|they|would|could|should)\s+ve\b/gi, "$1've")
    .replace(/\b(it|that|there|what|who|he|she|let|here)\s+s\b/gi, "$1's");
}

/**
 * Cleans track titles from Spotify/YouTube/Drive filename noise:
 * removes "(feat. ...)", "(Official Visualizer)", "- Song Video ...", etc.
 */
export function cleanTrackTitle(title: string): string {
  if (!title) return '';
  let out = title
    // If a YouTube upload puts a generic video label before the first pipe ("Full Video | Song Name | ..."), keep the song segment
    .replace(/^(?:official\s*(?:music\s*|lyric\s*)?(?:video|audio)|full\s*(?:song|video|audio)|lyrical(?:\s*video)?|video\s*song)\s*\|\s*/i, '')
    .replace(/\s*(\(|\[)\s*(feat\.?|ft\.?|prod\.?)\s+[^)\]]+(\)|\])/gi, '')
    .replace(/\s+(feat\.?|ft\.?)\s+.+$/gi, '')
    .replace(/\s*-\s*(remaster(ed)?(\s*\d+)?|bonus\s*track|radio\s*edit|acoustic|unplugged|reprise|lofi(?:\s*(?:mix|flip|version))?|deluxe(\s*edition)?|live(\s*(?:at|from)\s*[^)]+)?|single\s*version|album\s*version|mono|stereo|reimagined.*|slowed\s*(?:\+|&|and)?\s*reverb|sped\s*up).*/gi, '')
    .replace(/\s*-\s*[^|]*(?:official\s*(?:music\s*|lyric\s*)?(?:video|audio|visualizer)|song\s*video|video\s*song|full\s*(?:song|video|audio)|title\s*track|new\s*song(?:\s*\d{4})?|promo|amazon\s*prime|netflix|t-?series|zee\s*music|tips|saregama|sony\s*music|yrf|\d{2,3}\s*kbps|mp3).*/gi, '')
    .replace(/\s*\|\s*.*$/g, '')
    .replace(/\s*(\(|\[)\s*(remaster(ed)?(\s*\d+)?|bonus\s*track|radio\s*edit|acoustic|unplugged|reprise|promo|deluxe(\s*edition)?|live(\s*(?:at|from)\s*[^)\]]+)?|from\s+[^)\]]+|movie\s*:\s*[^)\]]+|soundtrack\s*version|official\s*(?:music\s*|lyric\s*)?(?:video|audio|visualizer)|lyric\s*video|lyrics|full\s*(?:song|video|audio)|slowed\s*(?:\+|&|and)?\s*reverb|sped\s*up|\d{2,3}\s*kbps|v\d+|og|leak|snippet|unreleased|demo)(\)|\])/gi, '');

  // Handle "Main Song + Encore Live at ..." combos before stripping trailing live/event suffixes
  out = out
    .replace(/\s*\+\s*[^+]+$/i, (m) => (/live|reimagined|medley|mashup|awards/i.test(m) ? '' : m))
    .replace(/\s+(?:(?:latest\s+)?(?:punjabi|hindi|bollywood|english|desi|haryanvi|tamil|telugu|new)\s+songs?(?:\s+\d{4})?.*|official\s*(?:music\s*|lyric\s*)?(?:video|audio|visualizer)|lyric\s*video|full\s*(?:music\s*)?(?:video|audio|song)|title\s*track|reimagined(?:\s+live\s+from.*)?|live\s+(?:from|at)\s+.+|slowed\s*(?:\+|&|and)?\s*reverb|sped\s*up|amazon\s*prime\s*video|\d{2,3}\s*kbps)\s*$/gi, '')
    .replace(/[*]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return restoreContractions(out).trim();
}

/**
 * Extracts primary artist name (e.g., "The Weeknd, Daft Punk" -> "The Weeknd")
 */
export function cleanArtistName(artist: string): string {
  if (!artist) return '';
  return artist.split(/[,;/]|(\s+feat\.?\s+)|(\s+ft\.?\s+)/i)[0].trim();
}

function collapseContractionSpaces(value: string): string {
  return value.replace(/\b(don|won|can|didn|isn|aren|wasn|weren|hasn|haven|hadn|doesn|wouldn|couldn|shouldn|you|we|they|it|that|there|what|who|he|she|let|here|would|could|should|i)\s+(t|re|m|ll|ve|s)\b/g, '$1$2');
}

/** Reject ambiguous search hits instead of treating the first result as the song. */
export function isLikelyTrackMatch(title: string, artist: string, candidateTitle: string, candidateArtist: string, duration?: number, candidateDuration?: number): boolean {
  const normalize = (value: string) =>
    collapseContractionSpaces(
      value.toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    );
  const expectedArtists = (artist || '')
    .split(/[,;/|&]+|\s+(?:feat\.?|ft\.?|x)\s+/i)
    .map((a) => normalize(a))
    .filter((a) => a.length >= 2 && a !== 'unknown artist' && a !== 'various artists' && a !== 'vault');
  const expectedArtist = expectedArtists[0] || normalize(cleanArtistName(artist));
  const actualArtist = normalize(candidateArtist);

  // Strip leading "Artist - " prefix some catalog entries include in trackName (e.g. "sombr - 12 to 12")
  let trimmedCandidateTitle = candidateTitle;
  if (expectedArtist && candidateTitle.includes(' - ')) {
    const dashIdx = candidateTitle.indexOf(' - ');
    const prefixNorm = normalize(candidateTitle.slice(0, dashIdx));
    if (prefixNorm && (expectedArtists.includes(prefixNorm) || actualArtist.includes(prefixNorm))) {
      trimmedCandidateTitle = candidateTitle.slice(dashIdx + 3).trim();
    }
  }

  const expectedTitle = normalize(cleanTrackTitle(title));
  const actualTitle = normalize(cleanTrackTitle(trimmedCandidateTitle));
  const isGenericArtist = expectedArtists.length === 0;
  const artistMatches = expectedArtists.some(
    (exp) => actualArtist.includes(exp) || (actualArtist.length >= 4 && exp.includes(actualArtist))
  );
  if (!isGenericArtist && (!actualArtist || !artistMatches)) return false;
  if (!expectedTitle || !actualTitle) return false;
  if (expectedTitle !== actualTitle) {
    // Allow matching the core song title when a Vault/YouTube filename appends album/collab/year words, provided artist matches.
    const actualWords = actualTitle.split(' ').filter(Boolean);
    const strongCandidatePrefix =
      !isGenericArtist &&
      (actualWords.length >= 2 || actualTitle.length >= 7) &&
      expectedTitle.startsWith(`${actualTitle} `);
    if (!strongCandidatePrefix) return false;
  }
  if (duration && candidateDuration && Math.abs(duration - candidateDuration) > Math.max(12, duration * 0.08)) return false;
  return true;
}

export function hasUsableLyrics(lines: LyricLine[]): boolean {
  const meaningful = lines.filter((line) => line.text && !isCreditOrMetadataLine(line.text) && !/^(?:纯音乐[，,\s]*请欣赏|此歌曲为没有填词的纯音乐|instrumental|纯音乐)$/i.test(line.text.trim()));
  return meaningful.length >= 2;
}

// In-memory LRU Cache with 50-entry max and 60s TTL for misses, 30m TTL for hits
interface CacheEntry {
  data: FetchLyricsResult | null;
  expiresAt: number;
}
const lyricsCache = new Map<string, CacheEntry>();
const MAX_CACHE_SIZE = 50;

function getCachedLyrics(key: string): FetchLyricsResult | null | undefined {
  const entry = lyricsCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    lyricsCache.delete(key);
    return undefined;
  }
  // LRU bump
  lyricsCache.delete(key);
  lyricsCache.set(key, entry);
  return entry.data;
}

function setCachedLyrics(key: string, data: FetchLyricsResult | null) {
  if (lyricsCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = lyricsCache.keys().next().value;
    if (oldestKey) lyricsCache.delete(oldestKey);
  }
  const ttl = data ? 1000 * 60 * 30 : 1000 * 60;
  lyricsCache.set(key, { data, expiresAt: Date.now() + ttl });
}

/**
 * 1. Fetch synced lyrics from LRCLIB.net
 */
export async function fetchFromLrclib(
  trackName: string,
  artistName: string,
  durationSeconds?: number,
  onPlainLyrics?: (plain: string) => void,
  callerSignal?: AbortSignal
): Promise<{ synced: LyricLine[]; plain?: string; instrumental?: boolean; durationMs?: number } | null> {
  const cleanTitle = cleanTrackTitle(trackName);
  const primaryArtist = cleanArtistName(artistName);

  const getFetchOpts = () => ({
    headers: {
      'User-Agent': 'VibeSync/1.0 (https://github.com/vibesync)',
    },
    signal: callerSignal
      ? (typeof AbortSignal.any === 'function'
          ? AbortSignal.any([AbortSignal.timeout(3500), callerSignal])
          : callerSignal)
      : AbortSignal.timeout(3500),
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

  // 2. If exact match with duration failed, try without duration parameter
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

  let instrumentalFlag = false;
  if (res.ok) {
    const data: LrcResponse = await res.json();
    const matches = isLikelyTrackMatch(trackName, artistName, data.trackName || '', data.artistName || '', durationSeconds, data.duration);
    if (matches && data.instrumental) {
      instrumentalFlag = true;
    }
    if (matches && data.plainLyrics) {
      onPlainLyrics?.(data.plainLyrics);
    }
    if (matches && data.syncedLyrics) {
      return {
        synced: parseLrc(data.syncedLyrics),
        plain: data.plainLyrics,
        instrumental: Boolean(data.instrumental),
        durationMs: data.duration > 0 ? Math.round(data.duration * 1000) : undefined,
      };
    }
  }

  // 3. Fallback: Query search endpoint with ranked filtering (deduplicated clean queries)
  const cleanWords = cleanTitle.split(/\s+/).filter(Boolean);
  const plusHead = cleanTitle.includes('+') ? cleanTitle.split(/\s*\+\s*/)[0].trim() : '';
  const prefix3 = cleanWords.length > 3 ? cleanWords.slice(0, 3).join(' ') : '';
  const prefix2 = cleanWords.length > 2 ? cleanWords.slice(0, 2).join(' ') : '';
  const isGenericArtist = !primaryArtist || /^(?:unknown artist|various artists|vault)$/i.test(primaryArtist);
  const artistPrefix = isGenericArtist ? '' : primaryArtist;

  const searchQueries = [
    `${artistPrefix} ${cleanTitle}`.trim(),
    cleanTitle.trim(),
    plusHead ? `${artistPrefix} ${plusHead}`.trim() : '',
    plusHead,
    prefix3 ? `${artistPrefix} ${prefix3}`.trim() : '',
    prefix2 && prefix2.length >= 4 ? `${artistPrefix} ${prefix2}`.trim() : '',
    prefix3 && isGenericArtist ? prefix3 : '',
    `${artistName} ${trackName}`.trim(),
  ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

  for (const query of searchQueries) {
    const searchRes = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
      getFetchOpts()
    );

    if (searchRes.ok) {
      const results: LrcResponse[] = await searchRes.json();
      const matching = results.filter((r) => isLikelyTrackMatch(trackName, artistName, r.trackName || '', r.artistName || '', durationSeconds, r.duration));
      if (matching.some((r) => r.instrumental) && !matching.some((r) => r.syncedLyrics || r.plainLyrics)) {
        instrumentalFlag = true;
      }
      const firstWithPlain = matching.find((r) => r.plainLyrics);
      if (firstWithPlain?.plainLyrics) {
        onPlainLyrics?.(firstWithPlain.plainLyrics);
      }

      const syncedResults = matching.filter((r) => r.syncedLyrics);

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
            instrumental: Boolean(best.instrumental),
            durationMs: best.duration > 0 ? Math.round(best.duration * 1000) : undefined,
          };
        }
      }
    }
  }

  return instrumentalFlag ? { synced: [], instrumental: true } : null;
}

/**
 * 2. Fetch lyrics from Netease Cloud Music API (public API, great for CJK tracks)
 */
export async function fetchFromNetease(
  trackName: string,
  artistName: string,
  durationSeconds?: number,
  callerSignal?: AbortSignal
): Promise<{ synced: LyricLine[]; plain?: string; durationMs?: number } | null> {
  const cleanTitle = cleanTrackTitle(trackName);
  const primaryArtist = cleanArtistName(artistName);
  const query = `${primaryArtist} ${cleanTitle}`.trim();
  if (!query) return null;

  const sig = callerSignal
    ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([AbortSignal.timeout(3500), callerSignal]) : callerSignal)
    : AbortSignal.timeout(3500);
  const searchRes = await fetch(
    `https://music.163.com/api/search/get/web?type=1&s=${encodeURIComponent(query)}`,
    { signal: sig }
  );

  if (!searchRes.ok) return null;
  const searchData = await searchRes.json();
  const song = searchData?.result?.songs?.find((candidate: any) => isLikelyTrackMatch(trackName, artistName, candidate.name || '', (candidate.artists || []).map((a: any) => a.name).join(', '), durationSeconds, candidate.duration ? candidate.duration / 1000 : undefined));
  const songId = song?.id;
  if (!songId) return null;

  const lyricRes = await fetch(
    `https://music.163.com/api/song/lyric?id=${songId}&lv=1`,
    { signal: sig }
  );

  if (!lyricRes.ok) return null;
  const lyricData = await lyricRes.json();
  const rawLrc = lyricData?.lrc?.lyric;
  if (!rawLrc || typeof rawLrc !== 'string') return null;

  const parsed = parseLrc(rawLrc);
  if (parsed.length === 0) return null;

  return {
    synced: parsed,
    ...(typeof song?.duration === 'number' && song.duration > 0 ? { durationMs: Math.round(song.duration) } : {}),
  };
}

/**
 * 3. Fetch plain lyrics from LRCLIB and distribute timestamps evenly across track duration
 */
async function fetchPlainLyrics(
  trackName: string,
  artistName: string,
  durationSeconds?: number,
  existingPlain?: string
): Promise<{ synced: LyricLine[]; plain?: string } | null> {
  const cleanTitle = cleanTrackTitle(trackName);
  const primaryArtist = cleanArtistName(artistName);

  let plainLyricsText = existingPlain || '';

  if (!plainLyricsText) {
    if (!cleanTitle && !primaryArtist) return null;

    const getFetchOpts = () => ({
      headers: {
        'User-Agent': 'VibeSync/1.0 (https://github.com/vibesync)',
      },
      signal: AbortSignal.timeout(3500),
    });

    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: primaryArtist,
    });

    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, getFetchOpts());
    if (res.ok) {
      const data: LrcResponse = await res.json();
      if (data.plainLyrics && isLikelyTrackMatch(trackName, artistName, data.trackName || '', data.artistName || '', durationSeconds, data.duration)) plainLyricsText = data.plainLyrics;
    }

    if (!plainLyricsText) {
      const searchRes = await fetch(
        `https://lrclib.net/api/search?q=${encodeURIComponent(`${primaryArtist} ${cleanTitle}`)}`,
        getFetchOpts()
      );
      if (searchRes.ok) {
        const results: LrcResponse[] = await searchRes.json();
        const withPlain = results.find((r) => r.plainLyrics && isLikelyTrackMatch(trackName, artistName, r.trackName || '', r.artistName || '', durationSeconds, r.duration));
        if (withPlain) plainLyricsText = withPlain.plainLyrics;
      }
    }
  }

  if (!plainLyricsText) return null;

  const lines = plainLyricsText
    .split(/\r?\n/)
    .map((l) => cleanLyricText(l.trim()))
    .filter((l) => l.length > 0 && !/^\[[a-z]+:/i.test(l) && !isCreditOrMetadataLine(l));

  if (lines.length === 0) return null;

  const totalDurationMs = (durationSeconds && durationSeconds > 0 ? durationSeconds : 180) * 1000;
  const stepMs = totalDurationMs / lines.length;

  const estimatedLines: LyricLine[] = lines.map((text, i) => ({
    timeMs: Math.round(i * stepMs),
    text,
    isEstimated: true,
  }));

  return {
    synced: estimatedLines,
    plain: plainLyricsText,
  };
}

/**
 * Query internal Next.js /api/lyrics route for Kugou KRC word-level synced lyrics.
 * Returns millisecond-exact word timing boundaries.
 */
export async function fetchFromKugou(
  trackName: string,
  artistName: string,
  durationSeconds?: number
): Promise<{ synced: LyricLine[]; source: LyricSource } | null> {
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: artistName,
    });
    if (durationSeconds && durationSeconds > 0) {
      params.set('duration', Math.round(durationSeconds).toString());
    }

    const res = await fetch(`${origin}/api/lyrics?${params.toString()}`, {
      headers: await (await import('./account/client')).musicRequestHeaders(),
      signal: AbortSignal.timeout(4000),
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.synced) && data.synced.length > 0) {
        return {
          synced: data.synced,
          source: 'kugou-krc-synced',
        };
      }
    }
  } catch {}
  return null;
}

/**
 * Master public API with waterfall fallback:
 * 0. Kugou KRC (Millisecond Word-Level Synced)
 * 1. LRCLIB Synced
 * 2. Netease Synced
 * 3. LRCLIB Plain (with estimated timing)
 * 4. null
 */
export async function fetchLyrics(
  trackName: string,
  artistName: string,
  durationSeconds?: number,
  signal?: AbortSignal
): Promise<FetchLyricsResult | null> {
  if (signal?.aborted) return null;
  if (!trackName?.trim() && !artistName?.trim()) return null;

  let trialPlainFallback: FetchLyricsResult | null = null;
  if (typeof window !== 'undefined') {
    const { fetchTrialLyrics } = await import('./trialLyricsClient');
    const trial = await fetchTrialLyrics(trackName, artistName, durationSeconds, signal);
    if (signal?.aborted) return null;
    if (trial && hasUsableLyrics(trial.synced)) return trial;
    if (trial?.plain) trialPlainFallback = trial;
  }

  const cacheKey = `${(artistName || '').toLowerCase().trim()}::${(trackName || '').toLowerCase().trim()}::${Math.round(durationSeconds || 0)}`;
  const cached = getCachedLyrics(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  let lrclibPlainLyrics: string | undefined;
  let lrclibInstrumental = false;

  // 1. LRCLIB Synced (Primary: Calibrated directly to Spotify catalog durations and studio recordings)
  try {
    const lrclibRes = await fetchFromLrclib(
      trackName,
      artistName,
      durationSeconds,
      (plain) => {
        lrclibPlainLyrics = plain;
      },
      signal
    );
    if (lrclibRes?.instrumental) {
      lrclibInstrumental = true;
    }
    if (lrclibRes && hasUsableLyrics(lrclibRes.synced)) {
      const result: FetchLyricsResult = {
        synced: lrclibRes.synced,
        plain: lrclibRes.plain,
        source: 'lrclib-synced',
        isInstrumental: false,
      };
      setCachedLyrics(cacheKey, result);
      console.log(`[Lyrics] Found via lrclib-synced for "${trackName}"`);
      return result;
    }
  } catch {}

  // 2. Kugou KRC Word-by-Word Synced Lyrics (Fallback for tracks not in LRCLIB)
  try {
    const kugouRes = await fetchFromKugou(trackName, artistName, durationSeconds);
    if (kugouRes && hasUsableLyrics(kugouRes.synced)) {
      const result: FetchLyricsResult = {
        synced: kugouRes.synced,
        source: 'kugou-krc-synced',
      };
      setCachedLyrics(cacheKey, result);
      console.log(`[Lyrics] Found via kugou-krc-synced (exact word timestamps) for "${trackName}"`);
      return result;
    }
  } catch {}

  // 2. Netease Synced
  try {
    const neteaseRes = await fetchFromNetease(trackName, artistName, durationSeconds);
    if (neteaseRes && hasUsableLyrics(neteaseRes.synced)) {
      const result: FetchLyricsResult = {
        synced: neteaseRes.synced,
        plain: neteaseRes.plain,
        source: 'netease-synced',
      };
      setCachedLyrics(cacheKey, result);
      console.log(`[Lyrics] Found via netease-synced for "${trackName}"`);
      return result;
    }
  } catch {}

  // 3. LRCLIB Plain (Estimated) or trial plain fallback (e.g. YouTube Music lyrics)
  if (trialPlainFallback) {
    setCachedLyrics(cacheKey, trialPlainFallback);
    return trialPlainFallback;
  }
  try {
    const plainRes = await fetchPlainLyrics(trackName, artistName, durationSeconds, lrclibPlainLyrics);
    if (plainRes && plainRes.synced && plainRes.synced.length > 0) {
      const result: FetchLyricsResult = {
        synced: plainRes.synced,
        plain: plainRes.plain,
        source: 'lrclib-plain-estimated',
      };
      setCachedLyrics(cacheKey, result);
      console.log(`[Lyrics] Found via lrclib-plain-estimated for "${trackName}"`);
      return result;
    }
  } catch {}

  // 4. lyrics.ovh Plain Fallback (covers unreleased/leaked tracks absent from LRCLIB/Kugou/Netease)
  try {
    const ovhArtist = cleanArtistName(artistName);
    const ovhTitle = cleanTrackTitle(trackName);
    if (ovhArtist && ovhTitle) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const ovhRes = await fetch(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(ovhArtist)}/${encodeURIComponent(ovhTitle)}`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (ovhRes.ok) {
        const ovhData = await ovhRes.json();
        const rawText = typeof ovhData?.lyrics === 'string' ? ovhData.lyrics.trim() : '';
        if (rawText) {
          const lines = rawText
            .split(/\r?\n/)
            .map((l: string) => l.trim())
            .filter((l: string) => Boolean(l) && !/^\[.*\]$/.test(l));
          if (lines.length > 0) {
            const totalMs = (durationSeconds && durationSeconds > 10 ? durationSeconds : lines.length * 3.5) * 1000;
            const stepMs = totalMs / (lines.length + 1);
            const result: FetchLyricsResult = {
              synced: lines.map((text: string, idx: number) => ({
                timeMs: Math.round(Math.max(0, idx * stepMs + 1200)),
                text,
                isEstimated: true,
              })),
              plain: rawText,
              source: 'lrclib-plain-estimated',
            };
            setCachedLyrics(cacheKey, result);
            console.log(`[Lyrics] Found via lyrics.ovh for "${trackName}"`);
            return result;
          }
        }
      }
    }
  } catch {}

  if (lrclibInstrumental) {
    const instResult: FetchLyricsResult = {
      synced: [],
      source: 'none',
      isInstrumental: true,
    };
    setCachedLyrics(cacheKey, instResult);
    return instResult;
  }

  setCachedLyrics(cacheKey, null);
  return null;
}

/**
 * Query LRCLIB for synced lyrics with intelligent title sanitization,
 * duration proximity ranking, and studio version filtering.
 */
export async function fetchLyricsFromLrclib(
  trackName: string,
  artistName: string,
  durationSeconds?: number
): Promise<{ synced: LyricLine[]; plain?: string; source?: LyricSource } | null> {
  const result = await fetchLyrics(trackName, artistName, durationSeconds);
  if (!result) return null;
  return {
    synced: result.synced,
    plain: result.plain,
    source: result.source,
  };
}
