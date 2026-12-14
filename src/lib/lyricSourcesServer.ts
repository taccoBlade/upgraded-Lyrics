import { parseQRC, parseTTMLContent, type Lyric } from '@braccato/parsers';
import {
  cleanArtistName, cleanTrackTitle, fetchFromLrclib, fetchFromNetease,
  hasUsableLyrics, isCreditOrMetadataLine, type LyricChoice, type LyricLine,
} from './lrclib';
import { musicPlainLyrics } from './youtubeMusicServer';

interface Song { title: string; artist: string; album: string; duration?: number; videoId?: string }
export interface CaptionEvent { startMs: number; durationMs?: number; text: string }

const YT_WEB_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_IOS_AGENT = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const YT_ANDROID_AGENT = 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip';

export function shiftLyricsTimestamps(lines: LyricLine[], shiftMs: number): LyricLine[] {
  if (!lines.length || !Number.isFinite(shiftMs) || Math.round(shiftMs) === 0) return lines;
  const delta = Math.round(shiftMs);
  return lines.map(line => ({
    ...line,
    timeMs: Math.max(0, Math.round(line.timeMs + delta)),
    ...(line.words?.length ? {
      words: line.words.map(w => ({
        ...w,
        startMs: Math.max(0, Math.round(w.startMs + delta)),
        endMs: Math.max(0, Math.round(w.endMs + delta)),
      })),
    } : {}),
  }));
}

// Phonetic transliteration from Devanagari & Gurmukhi scripts into Latin so YouTube Indic ASR matches Hinglish lyrics.
const DEVA_VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0f: 'e', 0x10: 'ai', 0x13: 'o', 0x14: 'au',
};
const DEVA_MATRAS: Record<number, string> = {
  0x3e: 'a', 0x3f: 'i', 0x40: 'i', 0x41: 'u', 0x42: 'u', 0x47: 'e', 0x48: 'ai', 0x4b: 'o', 0x4c: 'au',
};
const DEVA_CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x58: 'k', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};

export function transliterateIndicToLatin(text: string): string {
  if (!/[\u0900-\u097F\u0A00-\u0A7F]/.test(text)) return text;
  let out = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].codePointAt(0) ?? 0;
    const block = code >= 0x0900 && code <= 0x097F ? 0x0900 : code >= 0x0A00 && code <= 0x0A7F ? 0x0A00 : 0;
    if (!block) {
      out += chars[i];
      continue;
    }
    const off = code - block;
    const nextOff = (chars[i + 1]?.codePointAt(0) ?? 0) - block;
    if (off in DEVA_VOWELS) {
      out += DEVA_VOWELS[off];
    } else if (off in DEVA_CONSONANTS) {
      const hasMatra = nextOff in DEVA_MATRAS || nextOff === 0x4d;
      const nextIsWordBody = nextOff >= 0x15 && nextOff <= 0x39;
      out += DEVA_CONSONANTS[off] + (!hasMatra && nextIsWordBody ? 'a' : '');
    } else if (off in DEVA_MATRAS) {
      out += DEVA_MATRAS[off];
    } else if (off === 0x02 || off === 0x01 || off === 0x70) {
      out += 'n';
    } else if (off === 0x71) {
      // Gurmukhi addak geminate marker
    }
  }
  return out;
}

const normalizeWords = (value: string): string[] =>
  transliterateIndicToLatin(value)
    .toLocaleLowerCase()
    .normalize('NFKC')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 2);

function phoneticSkeleton(word: string): string {
  const clean = word
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/[w]/g, 'v')
    .replace(/(.)\1+/g, '$1')
    .replace(/h$/, '');
  if (clean.length <= 2) return clean;
  const skel = clean[0] + clean.slice(1).replace(/[aeiou]+/g, '');
  return skel.length >= 2 ? skel : clean.slice(0, 2);
}

/**
 * Matches initial synced lyric lines against YouTube timed captions (and Indic voice ASR)
 * to detect intro/ad/music-video offsets autonomously.
 */
export function matchCaptionOffsetMs(synced: LyricLine[], captions: readonly CaptionEvent[]): number | null {
  if (!synced.length || !captions.length) return null;
  const candidateLines = synced.filter(l => normalizeWords(l.text).length >= 3).slice(0, 8);
  if (!candidateLines.length) return null;

  const capEntries = captions
    .map(c => {
      const words = normalizeWords(c.text);
      return { startMs: c.startMs, words, skeletons: words.map(phoneticSkeleton) };
    })
    .filter(c => c.words.length > 0 && c.startMs >= 0 && c.startMs <= 240_000);
  if (!capEntries.length) return null;

  const offsets: number[] = [];
  for (const line of candidateLines) {
    const lineWords = normalizeWords(line.text);
    const lineSet = new Set(lineWords);
    const lineSkels = new Set(lineWords.map(phoneticSkeleton).filter(s => s.length >= 2));
    let bestScore = 0;
    let bestStartMs = -1;
    for (let i = 0; i < capEntries.length; i++) {
      const nextClose = i + 1 < capEntries.length && capEntries[i + 1].startMs - capEntries[i].startMs < 5000;
      const windowWords = [...capEntries[i].words, ...(nextClose ? capEntries[i + 1].words : [])];
      const windowSkels = [...capEntries[i].skeletons, ...(nextClose ? capEntries[i + 1].skeletons : [])];

      let exactHits = 0;
      for (const word of new Set(windowWords)) {
        if (lineSet.has(word)) exactHits++;
      }
      const exactRatio = exactHits / lineWords.length;

      let skelHits = 0;
      for (const sk of new Set(windowSkels)) {
        if (sk.length >= 2 && lineSkels.has(sk)) skelHits++;
      }
      const skelRatio = skelHits / lineWords.length;

      const accepted = (exactHits >= 3 && exactRatio >= 0.48) || (skelHits >= 3 && skelRatio >= 0.52);
      const score = Math.max(exactRatio, skelRatio * 0.95);
      if (accepted && score > bestScore) {
        bestScore = score;
        bestStartMs = capEntries[i].startMs;
      }
    }
    if (bestStartMs >= 0) {
      const delta = Math.round(bestStartMs - line.timeMs);
      if (delta >= -60_000 && delta <= 180_000) offsets.push(delta);
    }
  }
  if (!offsets.length) return null;
  offsets.sort((a, b) => a - b);
  return offsets[Math.floor(offsets.length / 2)];
}

const PROMO_PHRASES = /\b(subscribe|download|app|sponsored?|promo|presented|channel|listen|stream|teacher|tutorial|saregama|padhanisa|t-?series|zee\s*music|tips|yrf|ai\s+powered)\b|पादानी|सारे\s*गामा|ऐप|डाउनलोड|सब्सक्राइब/i;

export function detectCaptionPromoIntroEndMs(captions: readonly CaptionEvent[]): number {
  const early = captions.filter(c => c.startMs >= 0 && c.startMs <= 60_000 && c.text.trim());
  if (!early.length) return 0;

  let promoEndMs = 0;
  for (const ev of early) {
    const clean = ev.text.trim();
    if (/^(?:♪+|\[(?:music|संगीत|applause)\])$/i.test(clean)) {
      if (promoEndMs > 500 && ev.startMs >= promoEndMs) return Math.min(60_000, ev.startMs);
      continue;
    }
    if (ev.startMs < 35_000 && PROMO_PHRASES.test(clean)) {
      promoEndMs = Math.max(promoEndMs, ev.startMs + Math.min(2400, ev.durationMs ?? 1100));
    } else if (promoEndMs > 0) {
      break;
    }
  }
  return promoEndMs >= 1500 && promoEndMs <= 60_000 ? Math.round(promoEndMs) : 0;
}

export function parseDescriptionIntroMs(description: string | undefined, trackTitle: string): number {
  if (!description) return 0;
  const markers: Array<{ ms: number; label: string }> = [];
  for (const line of description.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:[-•*\d.)\s]*)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/);
    if (!m) continue;
    const ms = m[3]
      ? (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000
      : (Number(m[1]) * 60 + Number(m[2])) * 1000;
    markers.push({ ms, label: m[4].trim() });
  }
  if (markers.length < 2 || markers[0].ms > 5000) return 0;
  const firstLabel = markers[0].label.toLowerCase();
  const second = markers[1];
  const titleWords = normalizeWords(cleanTrackTitle(trackTitle));
  const secondLower = second.label.toLowerCase();
  const isFirstIntro = /\b(intro|ad|promo|dialogue|scene|skit|story|prologue|disclaimer|sponsor)\b/.test(firstLabel);
  const isSecondSong = /\b(song|music|track|start|lyrics?|full\s+song|chorus)\b/.test(secondLower)
    || (titleWords.length > 0 && titleWords.some(w => secondLower.includes(w)));
  if (second.ms >= 3000 && second.ms <= 120_000 && (isFirstIntro || isSecondSong)) {
    return second.ms;
  }
  return 0;
}

async function fetchYouTubeIntroSegments(videoId: string, signal: AbortSignal): Promise<{ hasEntry: boolean; introEndMs: number; nonMusicSec: number }> {
  try {
    const cats = encodeURIComponent(JSON.stringify(['music_offtopic', 'intro', 'sponsor', 'selfpromo', 'interaction']));
    const res = await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(1800)]),
      cache: 'no-store',
    });
    if (!res.ok) return { hasEntry: false, introEndMs: 0, nonMusicSec: 0 };
    const segments: Array<{ segment?: [number, number] }> = await res.json();
    if (!Array.isArray(segments) || !segments.length) return { hasEntry: false, introEndMs: 0, nonMusicSec: 0 };
    let introEndMs = 0;
    let nonMusicSec = 0;
    for (const item of segments) {
      const [start, end] = item.segment ?? [];
      if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      nonMusicSec += end - start;
      if (start <= 5 && end > 0.5 && end <= 180) {
        introEndMs = Math.max(introEndMs, Math.round(end * 1000));
      }
    }
    return { hasEntry: true, introEndMs, nonMusicSec };
  } catch {
    return { hasEntry: false, introEndMs: 0, nonMusicSec: 0 };
  }
}

function parseXmlCaptions(xml: string): CaptionEvent[] {
  const events: CaptionEvent[] = [];
  const regex = /<p\b[^>]*\bt="(\d+)"(?:[^>]*\bd="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    const text = m[3]
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ').trim();
    if (text) events.push({ startMs: Number(m[1]), durationMs: m[2] ? Number(m[2]) : undefined, text });
  }
  return events;
}

async function fetchCaptionTrackEvents(baseUrl: string, signal: AbortSignal): Promise<CaptionEvent[]> {
  const jsonUrl = baseUrl.includes('fmt=') ? baseUrl : `${baseUrl}&fmt=json3`;
  const res = await fetch(jsonUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(1800)]), cache: 'no-store' }).catch(() => null);
  if (res?.ok) {
    const raw = await res.text().catch(() => '');
    if (raw.trim().startsWith('{')) {
      try {
        const capJson = JSON.parse(raw);
        const events: Array<{ tStartMs?: number; dDurationMs?: number; segs?: Array<{ utf8?: string }> }> = capJson?.events ?? [];
        const parsed = events
          .filter(e => Number.isFinite(e.tStartMs) && e.segs?.some(s => s.utf8?.trim()))
          .map(e => ({
            startMs: Math.round(e.tStartMs!),
            durationMs: Number.isFinite(e.dDurationMs) ? Math.round(e.dDurationMs!) : undefined,
            text: e.segs!.map(s => s.utf8 ?? '').join('').trim(),
          }));
        if (parsed.length) return parsed;
      } catch {}
    } else if (raw.includes('<p')) {
      const parsed = parseXmlCaptions(raw);
      if (parsed.length) return parsed;
    }
  }
  const xmlRes = await fetch(baseUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(1800)]), cache: 'no-store' }).catch(() => null);
  if (!xmlRes?.ok) return [];
  return parseXmlCaptions(await xmlRes.text().catch(() => ''));
}

async function fetchYouTubeCaptionMetadata(
  videoId: string,
  trackTitle: string,
  signal: AbortSignal,
): Promise<{ captionSets: CaptionEvent[][]; promoEndMs: number; chapterIntroEndMs: number; actualDurationSec?: number }> {
  const clients: Array<{ client: Record<string, unknown>; ua: string; headers: Record<string, string> }> = [
    { client: { clientName: 'IOS', clientVersion: '20.10.4', hl: 'en', gl: 'IN' }, ua: YT_IOS_AGENT, headers: { 'X-YouTube-Client-Name': '5', 'X-YouTube-Client-Version': '20.10.4' } },
    { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 35, hl: 'en', gl: 'IN' }, ua: YT_ANDROID_AGENT, headers: { 'X-YouTube-Client-Name': '3', 'X-YouTube-Client-Version': '20.10.38' } },
    { client: { clientName: 'WEB', clientVersion: '2.20261209.01.00', hl: 'en', gl: 'US' }, ua: YT_WEB_AGENT, headers: { Origin: 'https://www.youtube.com' } },
  ];

  let tracks: Array<{ baseUrl?: string; languageCode?: string; kind?: string }> = [];
  let description = '';
  let actualDurationSec: number | undefined;

  for (const cfg of clients) {
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': cfg.ua, ...cfg.headers },
        body: JSON.stringify({ context: { client: cfg.client }, videoId, contentCheckOk: true, racyCheckOk: true }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(2200)]),
        cache: 'no-store',
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (!description && typeof data?.videoDetails?.shortDescription === 'string') {
        description = data.videoDetails.shortDescription;
      }
      if (!actualDurationSec && Number(data?.videoDetails?.lengthSeconds) > 0) {
        actualDurationSec = Number(data.videoDetails.lengthSeconds);
      }
      const found: Array<{ baseUrl?: string; languageCode?: string; kind?: string }> =
        data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      if (found.length) {
        tracks = found;
        break;
      }
    } catch {
      // Try next innertube client
    }
  }

  const chapterIntroEndMs = parseDescriptionIntroMs(description, trackTitle);
  if (!tracks.length) return { captionSets: [], promoEndMs: 0, chapterIntroEndMs, actualDurationSec };

  const manual = tracks.find(t => t.kind !== 'asr' && t.languageCode?.startsWith('en')) || tracks.find(t => t.kind !== 'asr');
  const asr = tracks.find(t => t.kind === 'asr' && t.languageCode?.startsWith('hi'))
    || tracks.find(t => t.kind === 'asr' && t.languageCode?.startsWith('en'))
    || tracks.find(t => t.kind === 'asr');
  const chosen = [manual, asr].filter((t, i, arr): t is NonNullable<typeof t> => Boolean(t?.baseUrl) && arr.indexOf(t) === i);

  const captionSets = (await Promise.all(chosen.map(t => fetchCaptionTrackEvents(t.baseUrl!, signal))))
    .filter(set => set.length > 0);
  const promoEndMs = captionSets.reduce((max, set) => Math.max(max, detectCaptionPromoIntroEndMs(set)), 0);
  return { captionSets, promoEndMs, chapterIntroEndMs, actualDurationSec };
}

function timed(lines: Lyric[]): LyricLine[] {
  return lines.filter(l => !l.isInstrumental && l.words?.trim() && Number.isFinite(l.startTimeMs) && !isCreditOrMetadataLine(l.words))
    .map(l => ({
      timeMs: Math.round(l.startTimeMs), text: l.words,
      words: l.parts?.filter(p => !p.isBackground && p.words.trim() && Number.isFinite(p.startTimeMs) && p.durationMs > 0)
        .map(p => ({ text: p.words, startMs: p.startTimeMs, endMs: p.startTimeMs + p.durationMs })),
    })).sort((a, b) => a.timeMs - b.timeMs);
}

async function queryBetterLyrics(title: string, artist: string, album: string, duration: number | undefined, qq: boolean, signal: AbortSignal): Promise<LyricChoice[]> {
  if (!title || !artist) return [];
  const params = new URLSearchParams({ a: artist, s: title });
  if (album) params.set('al', album);
  if (duration) params.set('d', String(Math.round(duration)));
  const response = await fetch('https://api.betterlyrics.org/' + (qq ? 'qq/getLyrics?' : 'getLyrics?') + params, {
    signal, headers: !qq && process.env.BETTER_LYRICS_API_KEY ? { 'X-API-Key': process.env.BETTER_LYRICS_API_KEY } : {},
  });
  if (!response.ok) return [];
  const data = await response.json();
  const raw = qq ? data.lyrics : data.ttml;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const durationMs = (duration || 0) * 1000;
  const parsedDurationMs = typeof data.duration === 'number' && data.duration > 0 ? Math.round(data.duration * 1000) : undefined;
  const lines = timed(qq ? parseQRC(raw, durationMs, { title, artist }) : parseTTMLContent(raw, { songDurationMs: durationMs }).lyrics);
  if (!hasUsableLyrics(lines)) return [];
  const word = lines.some(l => l.words?.length);
  return [{
    source: qq ? 'qq-portato' : 'better-lyrics',
    label: qq ? 'QQ Music (Portato)' : 'Better Lyrics',
    timing: word ? 'Word synced' : 'Line synced',
    synced: lines,
    ...(parsedDurationMs ? { studioDurationMs: parsedDurationMs } : {}),
  }];
}

async function betterLyrics(song: Song, qq: boolean, signal: AbortSignal): Promise<LyricChoice[]> {
  const cleanedTitle = cleanTrackTitle(song.title);
  const primaryArtist = cleanArtistName(song.artist);
  const first = await queryBetterLyrics(cleanedTitle || song.title, primaryArtist || song.artist, song.album, song.duration, qq, signal);
  if (first.length || (cleanedTitle === song.title && primaryArtist === song.artist)) return first;
  return queryBetterLyrics(song.title, song.artist, song.album, song.duration, qq, signal);
}

export function alignChoiceToYouTube(
  choice: LyricChoice,
  youtubeDurationSec: number | undefined,
  intro: { hasEntry: boolean; introEndMs: number },
  captions: readonly CaptionEvent[] | readonly CaptionEvent[][],
  sharedStudioDurationMs?: number,
  extraIntroMs = 0,
): LyricChoice {
  const captionSets: ReadonlyArray<readonly CaptionEvent[]> = Array.isArray(captions[0])
    ? (captions as ReadonlyArray<readonly CaptionEvent[]>)
    : [captions as readonly CaptionEvent[]];
  const explicitIntroMs = Math.max(intro.introEndMs, extraIntroMs);

  if (!choice.synced.length) {
    return explicitIntroMs > 500 && choice.plain ? { ...choice, introOffsetMs: explicitIntroMs } : choice;
  }

  for (const capSet of captionSets) {
    const captionShift = matchCaptionOffsetMs(choice.synced, capSet);
    if (captionShift !== null && Math.abs(captionShift) >= 800) {
      return {
        ...choice,
        synced: shiftLyricsTimestamps(choice.synced, captionShift),
        introOffsetMs: captionShift,
      };
    }
  }

  if (explicitIntroMs > 500) {
    return {
      ...choice,
      synced: shiftLyricsTimestamps(choice.synced, explicitIntroMs),
      introOffsetMs: explicitIntroMs,
    };
  }

  // Only infer intro offset from YouTube-vs-studio duration when a real studio duration is known
  // (never guess from lastLineMs, which misclassifies songs with long instrumental outros like Lakshya).
  const studioMs = choice.studioDurationMs ?? sharedStudioDurationMs;
  if (!intro.hasEntry && studioMs && studioMs > 20_000 && youtubeDurationSec && youtubeDurationSec > 20) {
    const youtubeMs = Math.round(youtubeDurationSec * 1000);
    const extraMs = youtubeMs - studioMs;
    if (extraMs >= 10_000 && extraMs <= 120_000) {
      const estShiftMs = Math.min(45_000, Math.round(extraMs * 0.6));
      return {
        ...choice,
        synced: shiftLyricsTimestamps(choice.synced, estShiftMs),
        introOffsetMs: estShiftMs,
      };
    }
  }
  return choice;
}

export async function loadLyricChoices(song: Song, requestSignal: AbortSignal) {
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(7500)]);
  const capMetaPromise = song.videoId
    ? fetchYouTubeCaptionMetadata(song.videoId, song.title, signal)
    : Promise.resolve({ captionSets: [], promoEndMs: 0, chapterIntroEndMs: 0, actualDurationSec: undefined });
  const intro = song.videoId
    ? await fetchYouTubeIntroSegments(song.videoId, signal)
    : { hasEntry: false, introEndMs: 0, nonMusicSec: 0 };

  const effectiveDuration = song.duration && intro.nonMusicSec > 2
    ? Math.max(30, Math.round(song.duration - intro.nonMusicSec))
    : song.duration;
  const searchSong: Song = { ...song, ...(effectiveDuration ? { duration: effectiveDuration } : {}) };

  const lrclib = async (): Promise<LyricChoice[]> => {
    let plain = '';
    let result = await fetchFromLrclib(song.title, song.artist, effectiveDuration, text => { plain = text; }, signal).catch(() => null);
    if ((!result || !hasUsableLyrics(result.synced)) && song.videoId && effectiveDuration) {
      const fallback = await fetchFromLrclib(song.title, song.artist, undefined, text => { if (!plain) plain = text; }, signal).catch(() => null);
      if (fallback && hasUsableLyrics(fallback.synced)) result = fallback;
    }
    const choices: LyricChoice[] = [];
    if (result && hasUsableLyrics(result.synced)) choices.push({
      source: 'lrclib-synced',
      label: 'LRCLIB',
      timing: result.synced.some(l => l.words?.length) ? 'Word synced' : 'Line synced',
      synced: result.synced,
      ...(result.durationMs ? { studioDurationMs: result.durationMs } : {}),
    });
    if (plain.trim()) choices.push({ source: 'lrclib-plain-estimated', label: 'LRCLIB', timing: 'Not synced', plain, synced: [] });
    return choices;
  };
  const netease = async (): Promise<LyricChoice[]> => {
    let result = await fetchFromNetease(song.title, song.artist, effectiveDuration, signal).catch(() => null);
    if ((!result || !hasUsableLyrics(result.synced)) && song.videoId && effectiveDuration) {
      const fallback = await fetchFromNetease(song.title, song.artist, undefined, signal).catch(() => null);
      if (fallback && hasUsableLyrics(fallback.synced)) result = fallback;
    }
    if (!result || !hasUsableLyrics(result.synced)) return [];
    return [{
      source: 'netease-synced',
      label: 'Netease',
      timing: result.synced.some(l => l.words?.length) ? 'Word synced' : 'Line synced',
      synced: result.synced,
      ...(result.durationMs ? { studioDurationMs: result.durationMs } : {}),
    }];
  };
  const youtube = async (): Promise<LyricChoice[]> => {
    if (!song.videoId) return [];
    const plain = await musicPlainLyrics(song.videoId, signal);
    return plain ? [{ source: 'youtube-music', label: 'YouTube Music', timing: 'Not synced', plain, synced: [] }] : [];
  };
  const lyricsOvh = async (): Promise<LyricChoice[]> => {
    const ovhArtist = cleanArtistName(song.artist);
    const ovhTitle = cleanTrackTitle(song.title);
    if (!ovhArtist || !ovhTitle) return [];
    try {
      const res = await fetch(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(ovhArtist)}/${encodeURIComponent(ovhTitle)}`,
        { signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]), cache: 'no-store' },
      );
      if (!res.ok) return [];
      const data = await res.json();
      const plain = typeof data?.lyrics === 'string' ? data.lyrics.trim() : '';
      return plain ? [{ source: 'lrclib-plain-estimated', label: 'Lyrics.ovh', timing: 'Not synced', plain, synced: [] }] : [];
    } catch {
      return [];
    }
  };

  const [results, capMeta] = await Promise.all([
    Promise.allSettled([
      betterLyrics(searchSong, true, signal),
      betterLyrics(searchSong, false, signal),
      lrclib(),
      netease(),
      youtube(),
      lyricsOvh(),
    ]),
    capMetaPromise,
  ]);
  const rawChoices = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  const sharedStudioDurationMs = rawChoices.find(c => typeof c.studioDurationMs === 'number' && c.studioDurationMs > 20_000)?.studioDurationMs;
  const extraIntroMs = Math.max(capMeta.promoEndMs, capMeta.chapterIntroEndMs);
  const ytDur = capMeta.actualDurationSec || song.duration;
  const rank = { 'Word synced': 0, 'Line synced': 1, 'Not synced': 2 };
  return rawChoices
    .map(choice => song.videoId ? alignChoiceToYouTube(choice, ytDur, intro, capMeta.captionSets, sharedStudioDurationMs, extraIntroMs) : choice)
    .sort((a, b) => rank[a.timing] - rank[b.timing]);
}
