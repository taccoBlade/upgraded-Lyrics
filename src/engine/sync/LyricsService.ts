/**
 * GATEKEEPENGINE V2 - Layer 1: Sync Subsystem
 * Synchronized Lyrics Service.
 * Fetches, normalizes, and caches real-time line- and word-level lyrics
 * from LRCLIB with high-res timestamp fidelity.
 */

import type { LyricLine } from '../types/sync';
import { parseLrc } from './lrcParser';

export class LyricsService {
  private static instance: LyricsService | null = null;
  private readonly cache = new Map<string, { lines: LyricLine[]; expiresAt: number }>();
  private readonly pendingRequests = new Map<string, Promise<LyricLine[]>>();
  private readonly CACHE_TTL_MS = 600_000; // 10 minutes cache

  private constructor() {}

  public static getInstance(): LyricsService {
    if (!LyricsService.instance) {
      LyricsService.instance = new LyricsService();
    }
    return LyricsService.instance;
  }

  /**
   * Cleans title strings for optimal search matching:
   * e.g. "BAND4BAND (feat. Lil Baby)" -> "BAND4BAND"
   */
  public cleanTitle(title: string): string {
    if (!title) return '';
    return title
      .replace(/\s*[\(\[](feat\.|ft\.|with|prod\.).*?[\)\]]/gi, '')
      .replace(/\s*-\s*.*?(remix|deluxe|version|edit|single|live).*$/gi, '')
      .trim();
  }

  /**
   * Cleans artist string (first primary artist for multi-artist strings)
   */
  public cleanArtist(artist: string): string {
    if (!artist) return '';
    const first = artist.split(/[,&/]/)[0];
    return first.trim();
  }

  /**
   * Fetches synchronized lyrics for a track, parsing timestamps into LyricLine[]
   */
  public async fetchLyrics(title: string, artist: string, durationMs = 0): Promise<LyricLine[]> {
    const cTitle = this.cleanTitle(title);
    const cArtist = this.cleanArtist(artist);
    if (!cTitle) return [];

    const cacheKey = `${cTitle.toLowerCase()}:${cArtist.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.lines;
    }

    if (this.pendingRequests.has(cacheKey)) {
      return this.pendingRequests.get(cacheKey)!;
    }

    const fetchPromise = (async () => {
      try {
        // 1. Try direct exact match on LRCLIB
        const exactUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cTitle)}&artist_name=${encodeURIComponent(cArtist)}`;
        let res = await fetch(exactUrl);

        let data: any = null;
        if (res.ok) {
          data = await res.json();
        } else if (res.status === 404) {
          // 2. Try search endpoint fallback
          const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cTitle} ${cArtist}`)}`;
          const searchRes = await fetch(searchUrl);
          if (searchRes.ok) {
            const list = await searchRes.json();
            if (Array.isArray(list) && list.length > 0) {
              data = list.find((item: any) => Boolean(item.syncedLyrics)) || list[0];
            }
          }
        }

        if (data && data.syncedLyrics) {
          const lines = parseLrc(data.syncedLyrics, durationMs);
          this.cache.set(cacheKey, { lines, expiresAt: Date.now() + this.CACHE_TTL_MS });
          return lines;
        }

        // 3. Fallback: plain lyrics evenly distributed across track duration
        if (data && data.plainLyrics) {
          const rawLines = data.plainLyrics
            .split(/\r?\n/)
            .map((s: string) => s.trim())
            .filter((s: string) => Boolean(s) && !s.startsWith('['));
          if (rawLines.length > 0) {
            const effectiveDuration = durationMs > 10000 ? durationMs : rawLines.length * 4000;
            const step = Math.floor(effectiveDuration / (rawLines.length + 1));
            const lines: LyricLine[] = rawLines.map((text: string, idx: number) => ({
              timeMs: Math.max(0, idx * step + 1500),
              text,
            }));
            this.cache.set(cacheKey, { lines, expiresAt: Date.now() + this.CACHE_TTL_MS });
            return lines;
          }
        }

        // Return empty if no lyrics available
        return [];
      } catch (err) {
        console.warn('[LyricsService] Error fetching lyrics:', err);
        return [];
      } finally {
        this.pendingRequests.delete(cacheKey);
      }
    })();

    this.pendingRequests.set(cacheKey, fetchPromise);
    return fetchPromise;
  }

  public clearCache(): void {
    this.cache.clear();
    this.pendingRequests.clear();
  }
}
