import { parseQRC, parseTTMLContent, type Lyric } from '@braccato/parsers';
import { fetchFromLrclib, hasUsableLyrics, isCreditOrMetadataLine, type LyricChoice, type LyricLine } from './lrclib';
import { musicPlainLyrics } from './youtubeMusicServer';

interface Song { title: string; artist: string; album: string; duration?: number; videoId?: string }

function timed(lines: Lyric[]): LyricLine[] {
  return lines.filter(l => !l.isInstrumental && l.words?.trim() && Number.isFinite(l.startTimeMs) && !isCreditOrMetadataLine(l.words))
    .map(l => ({
      timeMs: Math.round(l.startTimeMs), text: l.words,
      words: l.parts?.filter(p => !p.isBackground && p.words.trim() && Number.isFinite(p.startTimeMs) && p.durationMs > 0)
        .map(p => ({ text: p.words, startMs: p.startTimeMs, endMs: p.startTimeMs + p.durationMs })),
    })).sort((a, b) => a.timeMs - b.timeMs);
}

async function betterLyrics(song: Song, qq: boolean, signal: AbortSignal): Promise<LyricChoice[]> {
  const params = new URLSearchParams({ a: song.artist, s: song.title });
  if (song.album) params.set('al', song.album);
  if (song.duration) params.set('d', String(Math.round(song.duration)));
  const response = await fetch('https://api.betterlyrics.org/' + (qq ? 'qq/getLyrics?' : 'getLyrics?') + params, {
    signal, headers: !qq && process.env.BETTER_LYRICS_API_KEY ? { 'X-API-Key': process.env.BETTER_LYRICS_API_KEY } : {},
  });
  if (!response.ok) return [];
  const data = await response.json();
  const raw = qq ? data.lyrics : data.ttml;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const durationMs = (song.duration || 0) * 1000;
  const lines = timed(qq ? parseQRC(raw, durationMs, song) : parseTTMLContent(raw, { songDurationMs: durationMs }).lyrics);
  if (!hasUsableLyrics(lines)) return [];
  const word = lines.some(l => l.words?.length);
  return [{ source: qq ? 'qq-portato' : 'better-lyrics', label: qq ? 'QQ Music (Portato)' : 'Better Lyrics',
    timing: word ? 'Word synced' : 'Line synced', synced: lines }];
}

export async function loadLyricChoices(song: Song, requestSignal: AbortSignal) {
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(7500)]);
  const lrclib = async (): Promise<LyricChoice[]> => {
    let plain = '';
    const result = await fetchFromLrclib(song.title, song.artist, song.duration, text => { plain = text; }, signal).catch(() => null);
    const choices: LyricChoice[] = [];
    if (result && hasUsableLyrics(result.synced)) choices.push({
      source: 'lrclib-synced', label: 'LRCLIB', timing: result.synced.some(l => l.words?.length) ? 'Word synced' : 'Line synced', synced: result.synced,
    });
    if (plain.trim()) choices.push({ source: 'lrclib-plain-estimated', label: 'LRCLIB', timing: 'Not synced', plain, synced: [] });
    return choices;
  };
  const youtube = async (): Promise<LyricChoice[]> => {
    if (!song.videoId) return [];
    const plain = await musicPlainLyrics(song.videoId, signal);
    return plain ? [{ source: 'youtube-music', label: 'YouTube Music', timing: 'Not synced', plain, synced: [] }] : [];
  };
  const results = await Promise.allSettled([betterLyrics(song, true, signal), betterLyrics(song, false, signal), lrclib(), youtube()]);
  const rank = { 'Word synced': 0, 'Line synced': 1, 'Not synced': 2 };
  return results.flatMap(r => r.status === 'fulfilled' ? r.value : []).sort((a, b) => rank[a.timing] - rank[b.timing]);
}
