import { useEffect, useRef, useState } from 'react';
import { BATHROOM_VIBES_TRACKS } from '@/data/demoTracks';
import { MonochromeProvider, type MonochromeRelease } from '@/engine/catalog/MonochromeProvider';
import { getNexusRuntime } from '@/engine/nexus';
import type { GatekeepTrack } from '@/engine/types';

export const catalog = new MonochromeProvider();
export const presets = [
  { name: 'Trending Global', queries: ['the weeknd', 'billie eilish', 'sabrina carpenter', 'bruno mars'] },
  { name: 'Trending India', queries: ['arijit singh', 'karan aujla', 'diljit dosanjh', 'anirudh ravichander'] },
  { name: 'Heavy Rotation', queries: ['the weeknd', 'sabrina carpenter', 'kendrick lamar'] },
  { name: 'The Essentials', queries: ['frank ocean', 'kanye west', 'daft punk'] },
  { name: 'Desi Frequencies', queries: ['arijit singh', 'kk', 'a.r. rahman'] },
  { name: 'Urban Desi', queries: ['barbaad', 'anuv jain', 'karan aujla'] },
  { name: 'After Dark', queries: ['joji', 'cigarettes after sex', 'lana del rey'] },
];

// The local files are excerpts. The catalog metadata describes the full releases.
const excerptLengths: Record<string, number> = {
  'cry-baby': 17791, 'daddy-issues': 22583, 'redbone': 24008,
  'earned-it-fifty-shades-of-grey': 29713, 'slow-dancing-in-the-dark': 29713,
  'somebody-else': 29713, 'sweater-weather': 29713, 'the-less-i-know-the-better': 29713,
};
export const localTracks: GatekeepTrack[] = BATHROOM_VIBES_TRACKS.map(
  ({ id, title, artist, album, albumArt, audioSrc, palette }) => ({
    id, title, artist, album, albumArt, audioSrc, palette, provider: 'demo',
    durationMs: excerptLengths[audioSrc.split('/').pop()!.replace(/\.mp3$/, '')] ?? 0,
  })
);

const UNWANTED_VARIANT_RE =
  /\b(remix|sped\s*up|slowed|reverb|nightcore|karaoke|tribute|cover|instrumental|8-bit|lofi|bootleg|mashup|edit)\b/i;

function filterCleanTracks(tracks: readonly GatekeepTrack[], query: string): readonly GatekeepTrack[] {
  if (!query || UNWANTED_VARIANT_RE.test(query)) return tracks;
  return tracks.filter(
    (t) => !UNWANTED_VARIANT_RE.test(t.title) && !UNWANTED_VARIANT_RE.test(t.album || '')
  );
}

interface Selection {
  tracks: readonly GatekeepTrack[];
  albums: MonochromeRelease[];
  total: number;
  local: boolean;
}

const empty: Selection = { tracks: [], albums: [], total: 0, local: false };

export function useCatalogSelection(open: boolean, query: string, presetIndex: number) {
  const [selection, setSelection] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useRef<AbortController | null>(null);
  const pageBusy = useRef(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    request.current = controller;
    pageBusy.current = false;
    setPaging(false);
    setPageError(false);
    setLoading(true);
    setSelection(empty);
    async function search() {
      const { signal } = controller;
      const runtime = getNexusRuntime();
      const terms = query ? [query] : presets[presetIndex].queries;
      const monoResults = await Promise.allSettled(
        terms.map((term) => catalog.search({ query: term, limit: query ? 24 : 8, signal }, true))
      );
      if (signal.aborted) return;
      let found: Array<{ tracks: readonly GatekeepTrack[]; total: number; availabilityStatus?: string }> =
        monoResults.flatMap((r) => (r.status === 'fulfilled' && r.value.tracks.length > 0 ? [r.value] : []));
      let usedNexusFallback = false;
      let hasOfflineBanner = false;
      if (!found.length) {
        const nexusResults = await Promise.allSettled(
          terms.map((term) => runtime.discovery.search(term, { limit: query ? 24 : 8, signal }))
        );
        if (signal.aborted) return;
        found = nexusResults.flatMap((r) => {
          if (r.status !== 'fulfilled') return [];
          const clean = filterCleanTracks(r.value.tracks, query);
          return clean.length > 0 ? [{ ...r.value, tracks: clean, total: clean.length }] : [];
        });
        usedNexusFallback = true;
        hasOfflineBanner = nexusResults.some(
          (r) => r.status === 'fulfilled' && r.value.availabilityStatus === 'provider_unavailable'
        );
      }
      if (!found.length) {
        const key = query.toLowerCase();
        const tracks = localTracks.filter((t) =>
          [t.title, t.album, t.artist].some((v) => v.toLowerCase().includes(key))
        );
        setSelection({ tracks, albums: [], total: tracks.length, local: true });
      } else {
        const mixed = new Map<string, GatekeepTrack>();
        const longest = Math.max(...found.map((r) => r.tracks.length));
        for (let index = 0; index < longest; index++) {
          for (const result of found) {
            const track = result.tracks[index];
            if (track && !mixed.has(track.id)) mixed.set(track.id, track);
          }
        }
        const sortedReleases = usedNexusFallback
          ? []
          : terms
              .flatMap((term) => catalog.getCachedReleases(term))
              .sort((a, b) => {
                const da = a.releaseDate ? Date.parse(a.releaseDate) || 0 : 0;
                const db = b.releaseDate ? Date.parse(b.releaseDate) || 0 : 0;
                return db - da;
              });
        const albums = new Map<string, MonochromeRelease>();
        for (const rel of sortedReleases) {
          if (!albums.has(rel.id)) albums.set(rel.id, rel);
          if (!query && albums.size >= 16) break;
        }
        const onlyDemoHits = [...mixed.values()].every((t) => t.provider === 'demo');
        setSelection({
          tracks: query ? found[0].tracks : [...mixed.values()],
          albums: [...albums.values()],
          total: query ? found[0].total : mixed.size,
          local: onlyDemoHits && hasOfflineBanner,
        });
      }
      setLoading(false);
    }
    const timer = window.setTimeout(search, query ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query, presetIndex, revision]);

  async function loadMore() {
    const signal = request.current?.signal;
    if (!signal || signal.aborted || pageBusy.current || !query || selection.tracks.length >= selection.total) return;
    pageBusy.current = true;
    setPaging(true);
    setPageError(false);
    try {
      let result = await catalog.search({
        query,
        offset: selection.tracks.length,
        limit: 24,
        signal,
      }, true);
      if (!result.tracks.length) {
        const nexusResult = await getNexusRuntime().discovery.search(query, {
          offset: selection.tracks.length,
          limit: 24,
          signal,
        });
        result = {
          ...nexusResult,
          offset: selection.tracks.length,
          limit: 24,
          providerId: 'nexus',
          latencyMs: 0,
        };
      }
      if (!signal.aborted) {
        setSelection((prev) => ({
          ...prev,
          tracks: [...prev.tracks, ...result.tracks],
          total: result.tracks.length ? result.total : prev.tracks.length,
        }));
      }
    } catch {
      if (!signal.aborted) setPageError(true);
    } finally {
      if (!signal.aborted) { pageBusy.current = false; setPaging(false); }
    }
  }
  return { ...selection, loading, paging, pageError, loadMore, retry: () => setRevision(n => n + 1) };
}
