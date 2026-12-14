import { parseQRC, parseTTMLContent, type Lyric } from '@braccato/parsers';
import {
  cleanArtistName, cleanTrackTitle, fetchFromLrclib, fetchFromNetease,
  hasUsableLyrics, isCreditOrMetadataLine, type LyricChoice, type LyricLine,
} from './lrclib';
import { musicPlainLyrics } from './youtubeMusicServer';

interface Song { title: string; artist: string; album: string; duration?: number; videoId?: string }
export interface CaptionEvent { startMs: number; text: string }

const YT_WEB_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

const normalizeWords = (value: string): string[] =>
  value.toLocaleLowerCase().normalize('NFKC')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 2);

/**
 * Matches initial synced lyric lines against YouTube timed captions to detect intro/ad shifts.
 */
export function matchCaptionOffsetMs(synced: LyricLine[], captions: readonly CaptionEvent[]): number | null {
  if (!synced.length || !captions.length) return null;
  const candidateLines = synced.filter(l => normalizeWords(l.text).length >= 3).slice(0, 6);
  if (!candidateLines.length) return null;

  const capEntries = captions
    .map(c => ({ startMs: c.startMs, words: normalizeWords(c.text) }))
    .filter(c => c.words.length > 0 && c.startMs >= 0 && c.startMs <= 240_000);
  if (!capEntries.length) return null;

  const offsets: number[] = [];
  for (const line of candidateLines) {
    const lineWords = normalizeWords(line.text);
    const lineSet = new Set(lineWords);
    let bestScore = 0;
    let bestStartMs = -1;
    for (let i = 0; i < capEntries.length; i++) {
      const windowWords = [
        ...capEntries[i].words,
        ...(i + 1 < capEntries.length && capEntries[i + 1].startMs - capEntries[i].startMs < 5000 ? capEntries[i + 1].words : []),
      ];
      let hits = 0;
      for (const word of new Set(windowWords)) {
        if (lineSet.has(word)) hits++;
      }
      const ratio = hits / lineWords.length;
      if (hits >= 3 && ratio >= 0.6 && ratio > bestScore) {
        bestScore = ratio;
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

async function fetchYouTubeIntroSegments(videoId: string, signal: AbortSignal): Promise<{ hasEntry: boolean; introEndMs: number; nonMusicSec: number }> {
  try {
    const cats = encodeURIComponent(JSON.stringify(['music_offtopic', 'intro', 'sponsor', 'selfpromo']));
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

async function fetchYouTubeCaptions(videoId: string, signal: AbortSignal): Promise<CaptionEvent[]> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': YT_WEB_AGENT, Origin: 'https://www.youtube.com' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20261209.01.00', hl: 'en', gl: 'US' } },
        videoId,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(2200)]),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    const tracks: Array<{ baseUrl?: string; languageCode?: string; kind?: string }> =
      data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    if (!tracks.length) return [];
    const pick = tracks.find(t => t.languageCode?.startsWith('en') && t.kind !== 'asr')
      || tracks.find(t => t.kind !== 'asr')
      || tracks[0];
    if (!pick?.baseUrl) return [];
    const capRes = await fetch(`${pick.baseUrl}&fmt=json3`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(1800)]),
      cache: 'no-store',
    });
    if (!capRes.ok) return [];
    const capJson = await capRes.json();
    const events: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }> = capJson?.events ?? [];
    return events
      .filter(e => Number.isFinite(e.tStartMs) && e.segs?.some(s => s.utf8?.trim()))
      .map(e => ({
        startMs: Math.round(e.tStartMs!),
        text: e.segs!.map(s => s.utf8 ?? '').join('').trim(),
      }));
  } catch {
    return [];
  }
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
  captions: readonly CaptionEvent[],
  sharedStudioDurationMs?: number,
): LyricChoice {
  if (!choice.synced.length) {
    return intro.introEndMs > 500 && choice.plain ? { ...choice, introOffsetMs: intro.introEndMs } : choice;
  }
  const captionShift = matchCaptionOffsetMs(choice.synced, captions);
  if (captionShift !== null && Math.abs(captionShift) >= 800) {
    return {
      ...choice,
      synced: shiftLyricsTimestamps(choice.synced, captionShift),
      introOffsetMs: captionShift,
    };
  }
  if (intro.introEndMs > 500) {
    return {
      ...choice,
      synced: shiftLyricsTimestamps(choice.synced, intro.introEndMs),
      introOffsetMs: intro.introEndMs,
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
  const captionsPromise = song.videoId ? fetchYouTubeCaptions(song.videoId, signal) : Promise.resolve([] as CaptionEvent[]);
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

  const [results, captions] = await Promise.all([
    Promise.allSettled([
      betterLyrics(searchSong, true, signal),
      betterLyrics(searchSong, false, signal),
      lrclib(),
      netease(),
      youtube(),
      lyricsOvh(),
    ]),
    captionsPromise,
  ]);
  const rawChoices = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  const sharedStudioDurationMs = rawChoices.find(c => typeof c.studioDurationMs === 'number' && c.studioDurationMs > 20_000)?.studioDurationMs;
  const rank = { 'Word synced': 0, 'Line synced': 1, 'Not synced': 2 };
  return rawChoices
    .map(choice => song.videoId ? alignChoiceToYouTube(choice, song.duration, intro, captions, sharedStudioDurationMs) : choice)
    .sort((a, b) => rank[a.timing] - rank[b.timing]);
}
