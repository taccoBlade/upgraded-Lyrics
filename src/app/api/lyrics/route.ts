import { requireAccount } from '@/lib/account/requireAccount';
import { NextRequest, NextResponse } from 'next/server';
import { decryptKrc, parseKrc } from '@/lib/krcParser';
import { cleanTrackTitle, cleanArtistName, isCreditOrMetadataLine, isLikelyTrackMatch, hasUsableLyrics } from '@/lib/lrclib';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface KugouSong {
  hash?: string;
  FileHash?: string;
  songname?: string;
  SongName?: string;
  singername?: string;
  SingerName?: string;
  duration?: number;
  Duration?: number;
}

/**
 * In-memory cache for Kugou KRC lyrics to prevent redundant network lookups
 */
const krcCache = new Map<string, { synced: any[]; timestamp: number }>();
const MAX_CACHE_SIZE = 100;

function getCached(key: string) {
  const item = krcCache.get(key);
  if (!item) return undefined;
  if (Date.now() - item.timestamp > 24 * 60 * 60 * 1000) {
    krcCache.delete(key);
    return undefined;
  }
  return item.synced;
}

function setCached(key: string, synced: any[]) {
  if (krcCache.size >= MAX_CACHE_SIZE) {
    const firstKey = krcCache.keys().next().value;
    if (firstKey) krcCache.delete(firstKey);
  }
  krcCache.set(key, { synced, timestamp: Date.now() });
}

export async function GET(req: NextRequest) {
  const denied = await requireAccount(req);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const trackName = searchParams.get('track_name') || searchParams.get('title') || '';
  const artistName = searchParams.get('artist_name') || searchParams.get('artist') || '';
  const durationParam = searchParams.get('duration');
  const durationSeconds = durationParam ? parseInt(durationParam, 10) : undefined;

  if (trackName.length > 512 || artistName.length > 512 ||
      (durationParam && (!Number.isFinite(Number(durationParam)) || Number(durationParam) < 0))) {
    return NextResponse.json({ error: 'Invalid track metadata' }, { status: 400 });
  }
  if (!trackName.trim()) {
    return NextResponse.json({ error: 'Missing track_name parameter' }, { status: 400 });
  }

  const cleanTitle = cleanTrackTitle(trackName);
  const cleanArtist = cleanArtistName(artistName);
  const cacheKey = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}::${durationSeconds || 0}`;

  const cachedSynced = getCached(cacheKey);
  if (cachedSynced) {
    return NextResponse.json({
      synced: cachedSynced,
      source: 'kugou-krc-synced',
      cached: true,
    });
  }

  // Simplified title without punctuation for better CJK/Asian search engine match
  const strippedTitle = cleanTitle.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const strippedArtist = cleanArtist.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  const queries = [
    `${cleanArtist} ${cleanTitle}`.trim(),
    `${strippedArtist} ${strippedTitle}`.trim(),
    cleanTitle.trim(),
    strippedTitle.trim(),
  ].filter((q, idx, arr) => q && arr.indexOf(q) === idx);

  for (const query of queries) {
    try {
      // 1. Search song via Kugou Mobile Search
      let songList: KugouSong[] = [];
      const mobileSearchUrl = `https://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=${encodeURIComponent(query)}&page=1&pagesize=5`;
      const sRes = await fetch(mobileSearchUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3500),
      });

      if (sRes.ok) {
        const sData = await sRes.json();
        if (Array.isArray(sData?.data?.info) && sData.data.info.length > 0) {
          songList = sData.data.info;
        }
      }

      // Fallback search endpoint if mobile returned nothing
      if (songList.length === 0) {
        const pcSearchUrl = `https://songsearch.kugou.com/song_search_v2?keyword=${encodeURIComponent(query)}&page=1&pagesize=5`;
        const pcRes = await fetch(pcSearchUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(3500),
        });
        if (pcRes.ok) {
          const pcData = await pcRes.json();
          if (Array.isArray(pcData?.data?.lists) && pcData.data.lists.length > 0) {
            songList = pcData.data.lists;
          }
        }
      }

      if (songList.length === 0) continue;

      // Rank candidate songs by duration delta
      if (durationSeconds && durationSeconds > 0) {
        songList.sort((a, b) => {
          const durA = a.duration || a.Duration || 0;
          const durB = b.duration || b.Duration || 0;
          return Math.abs(durA - durationSeconds) - Math.abs(durB - durationSeconds);
        });
      }

      // 2. Iterate through top matching songs (up to 3) to find the best word-synced lyrics
      const candidateSongs = songList.filter((song) => isLikelyTrackMatch(trackName, artistName, song.songname || song.SongName || '', song.singername || song.SingerName || '', durationSeconds, song.duration || song.Duration)).slice(0, 3);
      for (const song of candidateSongs) {
        const songHash = song.hash || song.FileHash;
        if (!songHash) continue;

        const lyricSearchUrl = `http://lyrics.kugou.com/search?ver=1&man=yes&client=pc&hash=${songHash}`;
        const lRes = await fetch(lyricSearchUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(3500),
        });
        if (!lRes.ok) continue;

        const lData = await lRes.json();
        const candidates = lData?.candidates;
        if (!Array.isArray(candidates) || candidates.length === 0) continue;

        // Sort candidates: prioritize krctype === 1 (karaoke word-by-word) and highest score
        candidates.sort((a, b) => {
          const typeA = a.krctype === 1 ? 1 : 0;
          const typeB = b.krctype === 1 ? 1 : 0;
          if (typeA !== typeB) return typeB - typeA;
          return (b.score || 0) - (a.score || 0);
        });

        // Try top candidates (up to 2 per song)
        for (const cand of candidates.slice(0, 2)) {
          if (!cand?.id || !cand?.accesskey) continue;

          // 3. Download encrypted KRC format
          const downloadUrl = `http://lyrics.kugou.com/download?ver=1&client=pc&id=${cand.id}&accesskey=${cand.accesskey}&fmt=krc&charset=utf8`;
          const dRes = await fetch(downloadUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(3500),
          });
          if (!dRes.ok) continue;

          const dData = await dRes.json();
          if (!dData?.content) continue;

          // 4. Decrypt & parse KRC
          const decryptedText = decryptKrc(dData.content);
          if (!decryptedText) continue;

          const rawParsedLines = parseKrc(decryptedText);
          const parsedLines = rawParsedLines.filter((l) => l && l.text && !isCreditOrMetadataLine(l.text));
          // Ensure we parsed valid word-level lines
          if (hasUsableLyrics(parsedLines) && parsedLines.some((l) => Boolean(l.words && l.words.length > 0))) {
            setCached(cacheKey, parsedLines);
            return NextResponse.json(
              {
                synced: parsedLines,
                source: 'kugou-krc-synced',
              },
              {
                headers: {
                  'Cache-Control': 'private, no-store',
                },
              }
            );
          }
        }
      }
    } catch (err: any) {
      console.warn(`[API /lyrics] Attempt failed for query "${query}":`, err?.message || err);
    }
  }

  return NextResponse.json({ error: 'No word-synced lyrics found on Kugou' }, { status: 404 });
}
