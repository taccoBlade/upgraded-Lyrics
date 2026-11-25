'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { MonochromeProvider, type MonochromeRelease } from '@/engine/catalog/MonochromeProvider';
import type { GatekeepTrack } from '@/engine/types';
import {
  Search,
  X,
  Play,
  Plus,
  ListPlus,
  Loader2,
  Music,
  Check,
  Disc3,
  Sparkles,
  Flame,
  Radio,
  Compass,
  Mic2,
  ListMusic,
  Clock,
  ArrowRight,
  Heart,
  ArrowRightLeft,
  BookmarkCheck,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { MigrateView } from '@/components/library/MigrateView';
import { LibraryView } from '@/components/library/LibraryView';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { SpotifyParser } from '@/engine/library/importer/SpotifyParser';

interface SearchDiscoveryDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

type LibraryTab = 'discover' | 'search' | 'songs' | 'albums' | 'artists' | 'migrate' | 'library' | 'queue';
type CuratedPresetId = 'trending' | 'all_time_best' | 'all_time_hindi' | 'trending_hindi' | 'after_dark';

interface CuratedPreset {
  id: CuratedPresetId;
  label: string;
  tagline: string;
  queries: readonly string[];
}

const CURATED_PRESETS: readonly CuratedPreset[] = [
  {
    id: 'trending',
    label: 'HEAVY ROTATION',
    tagline: 'High velocity trending catalog',
    queries: ['the weeknd', 'sabrina carpenter', 'kendrick lamar'],
  },
  {
    id: 'all_time_best',
    label: 'THE ESSENTIALS',
    tagline: 'Definitive masterworks & cult favorites',
    queries: ['frank ocean', 'kanye west', 'daft punk'],
  },
  {
    id: 'all_time_hindi',
    label: 'DESI FREQUENCIES',
    tagline: 'Subcontinental melody & acoustic depth',
    queries: ['arijit singh', 'kk', 'a.r. rahman'],
  },
  {
    id: 'trending_hindi',
    label: 'URBAN DESI',
    tagline: 'Contemporary Punjabi & Hindi wave',
    queries: ['barbaad', 'anuv jain', 'karan aujla'],
  },
  {
    id: 'after_dark',
    label: 'AFTER DARK',
    tagline: 'Atmospheric midnight listening',
    queries: ['joji', 'cigarettes after sex', 'lana del rey'],
  },
];

const FEATURED_ARTISTS = [
  { name: 'Frank Ocean', genre: 'Alternative R&B', tag: 'Cult Classic' },
  { name: 'The Weeknd', genre: 'Dark Wave / Pop', tag: 'Heavy Rotation' },
  { name: 'Kendrick Lamar', genre: 'Conscious Hip-Hop', tag: 'Essential' },
  { name: 'Arijit Singh', genre: 'Acoustic / Hindi', tag: 'Melodic Master' },
  { name: 'A.R. Rahman', genre: 'Cinema Symphony', tag: 'Maestro' },
  { name: 'Karan Aujla', genre: 'Punjabi Wave', tag: 'High Velocity' },
  { name: 'Daft Punk', genre: 'French Touch Electro', tag: 'Archive' },
  { name: 'Travis Scott', genre: 'Psychedelic Trap', tag: 'Atmospheric' },
];

// Client-side singleton Monochrome provider
let monochromeProviderInstance: MonochromeProvider | null = null;
function getSharedMonochrome(): MonochromeProvider {
  if (!monochromeProviderInstance) {
    monochromeProviderInstance = new MonochromeProvider();
  }
  return monochromeProviderInstance;
}

export function SearchDiscoveryDrawer({ isOpen, onClose }: SearchDiscoveryDrawerProps) {
  const [activeTab, setActiveTab] = useState<LibraryTab>('discover');
  const [query, setQuery] = useState('');
  const [providerFilter] = useState<'monochrome'>('monochrome');
  const [activePreset, setActivePreset] = useState<CuratedPresetId>('trending');
  const [tracks, setTracks] = useState<GatekeepTrack[]>([]);
  const [releases, setReleases] = useState<MonochromeRelease[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedTrackIds, setAddedTrackIds] = useState<Set<string>>(new Set());

  const abortControllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const playGatekeepTrack = usePlayerStore((s) => s.playGatekeepTrack);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const playNext = usePlayerStore((s) => s.playNext);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const queue = usePlayerStore((s) => s.queue);

  // Focus input on drawer open
  useEffect(() => {
    if (!isOpen || !isHudVisible) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(focusTimer);
  }, [isOpen, isHudVisible]);

  // Keyboard shortcut: Escape to close
  useEffect(() => {
    if (!isOpen || !isHudVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isHudVisible, onClose]);

  // Search execution with 300ms debounce and AbortController
  useEffect(() => {
    if (!isOpen || !isHudVisible) {
      setIsLoading(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const timer = setTimeout(async () => {
      setIsLoading(true);
      setError(null);

      const provider = getSharedMonochrome();
      const trimmed = query.trim();

      try {
        if (!trimmed) {
          const preset = CURATED_PRESETS.find((p) => p.id === activePreset) || CURATED_PRESETS[0];
          const results = await Promise.all(
            preset.queries.map((q) =>
              provider.search({ query: q, limit: 8, offset: 0, signal: controller.signal })
            )
          );
          if (!controller.signal.aborted) {
            const seen = new Set<string>();
            const merged: GatekeepTrack[] = [];
            const maxLen = Math.max(...results.map((r) => r.tracks.length), 0);
            for (let i = 0; i < maxLen; i++) {
              for (const r of results) {
                const t = r.tracks[i] as GatekeepTrack | undefined;
                if (t && !seen.has(t.id)) {
                  seen.add(t.id);
                  merged.push(t);
                }
              }
            }
            const rels = preset.queries.flatMap((q) => provider.getCachedReleases(q).slice(0, 4));
            setTracks(merged);
            setReleases(rels);
            setTotal(merged.length);
            setOffset(merged.length);
            setIsLoading(false);
          }
          return;
        }

        const result = await provider.search({
          query: trimmed,
          limit: 24,
          offset: 0,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setTracks(result.tracks as GatekeepTrack[]);
          setReleases(provider.getCachedReleases(trimmed));
          setTotal(result.total);
          setOffset(result.tracks.length);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }
        console.warn('[Search] Monochrome search error:', err);
        setError('Failed to fetch catalog tracks. Please try again.');
        setIsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, providerFilter, isOpen, isHudVisible]);

  // Reload curated preset immediately when user switches curated pill
  useEffect(() => {
    if (!isOpen || !isHudVisible || query.trim() || !activePreset) return;
    const controller = new AbortController();
    const provider = getSharedMonochrome();
    const preset = CURATED_PRESETS.find((p) => p.id === activePreset) || CURATED_PRESETS[0];
    setIsLoading(true);
    setError(null);
    Promise.all(
      preset.queries.map((q) =>
        provider.search({ query: q, limit: 8, offset: 0, signal: controller.signal })
      )
    )
      .then((results) => {
        if (controller.signal.aborted) return;
        const seen = new Set<string>();
        const merged: GatekeepTrack[] = [];
        const maxLen = Math.max(...results.map((r) => r.tracks.length), 0);
        for (let i = 0; i < maxLen; i++) {
          for (const r of results) {
            const t = r.tracks[i] as GatekeepTrack | undefined;
            if (t && !seen.has(t.id)) {
              seen.add(t.id);
              merged.push(t);
            }
          }
        }
        const rels = preset.queries.flatMap((q) => provider.getCachedReleases(q).slice(0, 4));
        setTracks(merged);
        setReleases(rels);
        setTotal(merged.length);
        setOffset(merged.length);
        setIsLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [activePreset, isOpen, isHudVisible, query]);

  // Infinite scroll / pagination
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || isLoading || tracks.length >= total) return;

    setIsLoadingMore(true);
    const provider = getSharedMonochrome();
    try {
      const result = await provider.search({
        query: query.trim(),
        limit: 24,
        offset,
      });
      setTracks((prev) => [...prev, ...(result.tracks as GatekeepTrack[])]);
      setOffset((prev) => prev + result.tracks.length);
    } catch (err) {
      console.warn('[Search] Load more error:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, isLoading, tracks.length, total, query, offset]);

  const handlePlayTrack = (track: GatekeepTrack) => {
    triggerHaptic('medium');
    playGatekeepTrack(track);
    onClose();
    // Auto-queue similar tracks from the same artist/album in background
    // shortcut: simple artist + album match; no genre graph needed for Monochrome catalog
    const provider = getSharedMonochrome();
    Promise.all([
      provider.search({ query: track.artist, limit: 12, offset: 0 }),
      track.album ? provider.search({ query: track.album, limit: 8, offset: 0 }) : Promise.resolve(null),
    ])
      .then(([artistRes, albumRes]) => {
        const seen = new Set<string>([track.id]);
        const similar: GatekeepTrack[] = [];
        // Interleave artist results first, album results second
        for (const t of [...(artistRes.tracks as GatekeepTrack[]), ...((albumRes?.tracks ?? []) as GatekeepTrack[])]) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            similar.push(t);
          }
        }
        // Add up to 8 similar tracks to queue
        for (const t of similar.slice(0, 8)) {
          addToQueue(t);
        }
      })
      .catch(() => {}); // silent — queue is best-effort
  };

  const handleAddToQueue = (track: GatekeepTrack) => {
    triggerHaptic('light');
    addToQueue(track);
    setAddedTrackIds((prev) => new Set(prev).add(track.id));
    setTimeout(() => {
      setAddedTrackIds((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }, 1500);
  };

  const handlePlayNext = (track: GatekeepTrack) => {
    triggerHaptic('light');
    playNext(track);
    setAddedTrackIds((prev) => new Set(prev).add(track.id));
    setTimeout(() => {
      setAddedTrackIds((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }, 1500);
  };

  const handleSelectAlbum = (albumTitle: string) => {
    triggerHaptic('light');
    setQuery(albumTitle);
    setActiveTab('search');
  };

  const handleSelectArtist = (artistName: string) => {
    triggerHaptic('light');
    setQuery(artistName);
    setActiveTab('search');
  };

  const formatDuration = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Featured Hero Track (picks top track from current rotation)
  const heroTrack = useMemo(() => {
    return tracks.length > 0 ? tracks[0] : null;
  }, [tracks]);

  // Current active preset metadata
  const currentPresetMeta = useMemo(() => {
    return CURATED_PRESETS.find((p) => p.id === activePreset) || CURATED_PRESETS[0];
  }, [activePreset]);

  return (
    <AnimatePresence>
      {isOpen && isHudVisible && (
        <>
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 pointer-events-auto"
            data-testid="search-overlay"
          />

          {/* GATEKEEP // FREQUENCIES Main Exploration Panel */}
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: 'spring', damping: 30, stiffness: 380 }}
              className="relative w-full max-w-[840px] max-h-[86vh] flex flex-col bg-[#080809] border border-white/[0.08] rounded-2xl md:rounded-3xl shadow-[0_32px_96px_rgba(0,0,0,0.85)] pointer-events-auto overflow-hidden select-none"
              data-testid="search-discovery-drawer"
            >
            {/* Editorial Header */}
            <div className="relative px-5 py-4 border-b border-white/[0.06] bg-[#0A0A0C] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold tracking-[0.25em] text-white">
                      GATEKEEP // FREQUENCIES
                    </span>
                    <span className="text-[9px] font-mono tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-neutral-400 border border-white/[0.06]">
                      HI-FI LOSSLESS
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-400 font-sans tracking-tight mt-0.5">
                    Find your next obsession.
                  </span>
                </div>
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                className="group flex items-center gap-1.5 px-2.5 py-1 rounded-full text-neutral-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] transition-colors cursor-pointer text-xs font-mono"
                aria-label="Close search drawer"
              >
                <span className="text-[10px] hidden sm:inline text-neutral-400 group-hover:text-neutral-300">ESC</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Editorial Command Bar & Search Input */}
            <div className="relative flex items-center px-5 py-3 border-b border-white/[0.06] bg-[#0E0E11]/80">
              <Search className="w-4 h-4 text-neutral-400 mr-3 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  const spotifyId = SpotifyParser.extractPlaylistId(val);
                  if (spotifyId) {
                    triggerHaptic('medium');
                    setActiveTab('migrate');
                    setQuery('');
                    useLibraryStore.getState().startImport('spotify_url', val.trim());
                    return;
                  }
                  setQuery(val);
                  if (activeTab === 'discover' && val.trim()) {
                    setActiveTab('search');
                  }
                }}
                onFocus={() => {
                  if (query.trim()) setActiveTab('search');
                }}
                placeholder="Find your next obsession... (Search catalog)"
                className="w-full bg-transparent text-sm md:text-base text-neutral-100 placeholder-neutral-400 focus:outline-none font-sans"
                aria-label="Search catalog"
              />
              {isLoading && (
                <Loader2 className="w-4 h-4 text-neutral-400 animate-spin mr-2 shrink-0" />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="p-1 rounded-full text-neutral-400 hover:text-white transition-colors mr-1 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Navigation Tabs Rail */}
            <div className="flex items-center justify-between px-5 py-2.5 border-b border-white/[0.06] bg-[#080809] overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('discover');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'discover'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Discover</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('search');
                    setTimeout(() => inputRef.current?.focus(), 50);
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'search'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Search {query.trim() ? `("${query.trim()}")` : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('songs');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'songs'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Tracks ({tracks.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('albums');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'albums'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>Albums ({releases.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('artists');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'artists'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Artists</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('migrate');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'migrate'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span className="font-bold">MIGRATE (Spotify)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('library');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                    activeTab === 'library'
                      ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>Library</span>
                </button>

                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setActiveTab('queue');
                    }}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
                      activeTab === 'queue'
                        ? 'bg-white text-black font-semibold shadow-[0_2px_12px_rgba(255,255,255,0.18)]'
                        : 'text-neutral-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <ListMusic className="w-3.5 h-3.5" />
                    <span>Queue ({queue.length})</span>
                  </button>
                )}
              </div>

              <span className="hidden sm:inline-block text-[9px] font-mono text-neutral-400 tracking-widest uppercase">
                44.1 kHz / 16-BIT
              </span>
            </div>

            {/* Scrollable Main Content Surface */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 min-h-[360px] max-h-[64vh]">
              {error && (
                <div className="py-8 text-center text-rose-300 text-xs px-4 bg-rose-950/20 rounded-xl border border-rose-900/30">
                  {error}
                </div>
              )}

              {/* ----------------- TAB: DISCOVER ----------------- */}
              {activeTab === 'discover' && (
                <div className="space-y-6">
                  {/* Spotify Playlist Import Banner */}
                  <div
                    onClick={() => {
                      triggerHaptic('light');
                      setActiveTab('migrate');
                    }}
                    className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/30 via-neutral-900/40 to-black/60 border border-emerald-500/20 hover:border-emerald-500/40 transition-all cursor-pointer flex items-center justify-between group shadow-[0_4px_20px_rgba(0,0,0,0.4)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                        <ArrowRightLeft className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-100 flex items-center gap-2 truncate">
                          <span>IMPORT SPOTIFY PLAYLIST</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                            MIGRATE
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                          Paste any Spotify playlist link to match recordings & play them in lossless FLAC
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-400 group-hover:text-emerald-300 transition-colors shrink-0 ml-3">
                      <span className="hidden sm:inline">Paste Link</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>

                  {/* Curated Shelf Pills */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {CURATED_PRESETS.map((preset) => {
                      const isSelected = activePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setActivePreset(preset.id);
                          }}
                          className={`shrink-0 text-[10px] font-mono tracking-wider px-3 py-1.5 rounded-full transition-all cursor-pointer border ${
                            isSelected
                              ? 'bg-neutral-200 text-black border-neutral-200 font-bold shadow-[0_2px_8px_rgba(255,255,255,0.15)]'
                              : 'bg-white/[0.03] text-neutral-400 border-white/[0.07] hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Editorial Hero */}
                  {heroTrack && (
                    <div className="relative rounded-2xl bg-gradient-to-br from-[#18181C] via-[#101012] to-[#0A0A0C] border border-white/[0.08] p-4 sm:p-5 overflow-hidden group">
                      <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5">
                        {/* Artwork */}
                        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-neutral-900 shrink-0 border border-white/10 shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
                          {heroTrack.albumArt ? (
                            <img
                              src={heroTrack.albumArt}
                              alt={heroTrack.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <Music className="w-8 h-8 text-neutral-600 m-auto mt-8" />
                          )}
                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Play className="w-6 h-6 text-white fill-white" />
                          </div>
                        </div>

                        {/* Hero Meta */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[9px] font-mono tracking-widest uppercase text-neutral-400">
                              FEATURED SELECTION // {currentPresetMeta.label}
                            </span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/[0.06] text-neutral-300 border border-white/[0.08]">
                              MASTER
                            </span>
                          </div>
                          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                            {heroTrack.title}
                          </h2>
                          <p className="text-xs sm:text-sm text-neutral-400 truncate mt-0.5 font-medium">
                            {heroTrack.artist} {heroTrack.album ? `— ${heroTrack.album}` : ''}
                          </p>

                          {/* Hero Actions */}
                          <div className="flex items-center gap-2.5 mt-3.5">
                            <button
                              type="button"
                              onClick={() => handlePlayTrack(heroTrack)}
                              className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-white hover:bg-neutral-200 text-black text-xs font-semibold tracking-wide transition-all cursor-pointer shadow-[0_2px_12px_rgba(255,255,255,0.2)]"
                            >
                              <Play className="w-3.5 h-3.5 fill-black" />
                              <span>PLAY NOW</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handlePlayNext(heroTrack)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-neutral-300 hover:text-white text-xs font-medium transition-all cursor-pointer"
                              title="Play Next"
                            >
                              <ListPlus className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Play Next</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleAddToQueue(heroTrack)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-neutral-300 hover:text-white text-xs font-medium transition-all cursor-pointer"
                              title="Add to Queue"
                            >
                              {addedTrackIds.has(heroTrack.id) ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-neutral-200" />
                                  <span className="hidden sm:inline text-neutral-200">Added</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Queue</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Curated Track Shelf */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Flame className="w-4 h-4 text-neutral-400" />
                        <h3 className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-300">
                          {currentPresetMeta.label} TRACKS
                        </h3>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-400">
                        {currentPresetMeta.tagline}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {tracks.slice(0, 7).map((track, idx) => (
                        <TrackRowItem
                          key={track.id}
                          track={track}
                          index={idx + 1}
                          isPlayingCurrent={currentTrack.id === track.id}
                          isJustAdded={addedTrackIds.has(track.id)}
                          onPlay={() => handlePlayTrack(track)}
                          onPlayNext={() => handlePlayNext(track)}
                          onAddToQueue={() => handleAddToQueue(track)}
                          formatDuration={formatDuration}
                        />
                      ))}
                    </div>
                  </div>

                  {/* ALBUMS WORTH HEARING Shelf */}
                  {releases.length > 0 && (
                    <div className="space-y-2.5 pt-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Disc3 className="w-4 h-4 text-neutral-400" />
                          <h3 className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-300">
                            ALBUMS WORTH HEARING
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('albums')}
                          className="text-[11px] text-neutral-400 hover:text-white font-mono flex items-center gap-1 cursor-pointer"
                        >
                          View all ({releases.length}) <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {releases.slice(0, 4).map((release) => (
                          <div
                            key={release.id}
                            onClick={() => handleSelectAlbum(release.title)}
                            className="group p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] hover:border-white/[0.12] transition-all cursor-pointer flex flex-col"
                          >
                            <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-neutral-900 border border-white/10 mb-2">
                              {release.artwork ? (
                                <img
                                  src={release.artwork}
                                  alt={release.title}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <Disc3 className="w-8 h-8 text-neutral-600 m-auto mt-6" />
                              )}
                            </div>
                            <p className="text-xs font-semibold text-white truncate group-hover:text-neutral-200">
                              {release.title}
                            </p>
                            <p className="text-[10px] text-neutral-400 truncate mt-0.5">
                              {release.artist}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ARTIST SPOTLIGHT Shelf */}
                  <div className="space-y-2.5 pt-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Mic2 className="w-4 h-4 text-neutral-400" />
                        <h3 className="text-xs font-mono font-bold tracking-widest uppercase text-neutral-300">
                          ARTIST SPOTLIGHT
                        </h3>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-400">Curated Roster</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {FEATURED_ARTISTS.slice(0, 4).map((artist) => (
                        <div
                          key={artist.name}
                          onClick={() => handleSelectArtist(artist.name)}
                          className="group p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.06] hover:border-white/[0.12] transition-all cursor-pointer flex flex-col items-center text-center"
                        >
                          <div className="w-12 h-12 rounded-full bg-neutral-800 border border-white/10 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                            <span className="text-sm font-bold text-white font-mono">
                              {artist.name.slice(0, 2).toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-white truncate w-full group-hover:text-neutral-200">
                            {artist.name}
                          </p>
                          <p className="text-[10px] text-neutral-400 truncate mt-0.5">
                            {artist.genre}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ----------------- TAB: SEARCH ----------------- */}
              {activeTab === 'search' && (
                <div className="space-y-3">
                  {!error && tracks.length === 0 && !isLoading && (
                    <div className="py-16 text-center text-neutral-400 text-xs">
                      <Sparkles className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                      {query ? 'No catalog results found for this search.' : 'Type track name, artist, or album title above.'}
                    </div>
                  )}

                  {tracks.length > 0 && (
                    <div className="space-y-1">
                      {tracks.map((track, idx) => (
                        <TrackRowItem
                          key={track.id}
                          track={track}
                          index={idx + 1}
                          isPlayingCurrent={currentTrack.id === track.id}
                          isJustAdded={addedTrackIds.has(track.id)}
                          onPlay={() => handlePlayTrack(track)}
                          onPlayNext={() => handlePlayNext(track)}
                          onAddToQueue={() => handleAddToQueue(track)}
                          formatDuration={formatDuration}
                        />
                      ))}
                    </div>
                  )}

                  {/* Load More sentinel */}
                  {tracks.length > 0 && tracks.length < total && (
                    <div className="pt-3 pb-1 text-center">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={isLoadingMore}
                        className="px-5 py-2 text-xs font-mono font-medium rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-neutral-300 hover:text-white transition-all cursor-pointer"
                      >
                        {isLoadingMore ? (
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Loading more...
                          </span>
                        ) : (
                          `LOAD MORE (${total - tracks.length} REMAINING)`
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ----------------- TAB: SONGS ----------------- */}
              {activeTab === 'songs' && (
                <div className="space-y-1">
                  {tracks.length === 0 && !isLoading && (
                    <div className="py-16 text-center text-neutral-400 text-xs">
                      <Music className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                      No songs loaded. Select a shelf or search.
                    </div>
                  )}
                  {tracks.map((track, idx) => (
                    <TrackRowItem
                      key={track.id}
                      track={track}
                      index={idx + 1}
                      isPlayingCurrent={currentTrack.id === track.id}
                      isJustAdded={addedTrackIds.has(track.id)}
                      onPlay={() => handlePlayTrack(track)}
                      onPlayNext={() => handlePlayNext(track)}
                      onAddToQueue={() => handleAddToQueue(track)}
                      formatDuration={formatDuration}
                    />
                  ))}
                </div>
              )}

              {/* ----------------- TAB: ALBUMS ----------------- */}
              {activeTab === 'albums' && (
                <div>
                  {releases.length === 0 && !isLoading && (
                    <div className="py-16 text-center text-neutral-400 text-xs">
                      <Disc3 className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                      No albums currently cached. Search for an artist to populate.
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {releases.map((release) => (
                      <div
                        key={release.id}
                        onClick={() => handleSelectAlbum(release.title)}
                        className="group p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.06] hover:border-white/[0.14] transition-all cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-neutral-900 border border-white/10 mb-2.5">
                          {release.artwork ? (
                            <img
                              src={release.artwork}
                              alt={release.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <Disc3 className="w-10 h-10 text-neutral-600 m-auto mt-10" />
                          )}
                        </div>
                        <p className="text-xs font-semibold text-white truncate group-hover:text-neutral-200">
                          {release.title}
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                          {release.artist}
                        </p>
                        <div className="flex items-center gap-1.5 mt-2">
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/[0.05] text-neutral-400 border border-white/[0.05]">
                            {release.releaseType}
                          </span>
                          {release.releaseDate && (
                            <span className="text-[9px] font-mono text-neutral-400">
                              {new Date(release.releaseDate).getFullYear()}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ----------------- TAB: ARTISTS ----------------- */}
              {activeTab === 'artists' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {FEATURED_ARTISTS.map((artist) => (
                    <div
                      key={artist.name}
                      onClick={() => handleSelectArtist(artist.name)}
                      className="group p-4 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.06] hover:border-white/[0.14] transition-all cursor-pointer flex flex-col items-center text-center"
                    >
                      <div className="w-16 h-16 rounded-full bg-neutral-800 border border-white/10 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform shadow-inner">
                        <span className="text-base font-bold text-white font-mono">
                          {artist.name.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-white truncate w-full group-hover:text-neutral-200">
                        {artist.name}
                      </p>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                        {artist.genre}
                      </p>
                      <span className="text-[9px] font-mono text-neutral-400 tracking-wider px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06] mt-2">
                        {artist.tag}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* ----------------- TAB: QUEUE ----------------- */}
              {activeTab === 'queue' && (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono text-neutral-400 tracking-wider uppercase mb-1">
                    UP NEXT IN PLAY QUEUE ({queue.length})
                  </div>
                  <div className="space-y-1">
                    {queue.map((track, idx) => (
                      <TrackRowItem
                        key={`queue-${track.id}-${idx}`}
                        track={track}
                        index={idx + 1}
                        isPlayingCurrent={currentTrack.id === track.id}
                        isJustAdded={false}
                        onPlay={() => handlePlayTrack(track)}
                        onPlayNext={() => handlePlayNext(track)}
                        onAddToQueue={() => handleAddToQueue(track)}
                        formatDuration={formatDuration}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* MIGRATE Tab View */}
              {activeTab === 'migrate' && (
                <div className="py-2">
                  <MigrateView />
                </div>
              )}

              {/* Library Tab View */}
              {activeTab === 'library' && (
                <div className="py-2">
                  <LibraryView />
                </div>
              )}
            </div>

            {/* Editorial Footer Status */}
            <div className="px-5 py-2.5 border-t border-white/[0.06] bg-[#0A0A0C] flex items-center justify-between text-[10px] font-mono text-neutral-400">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-300" />
                <span>MONOCHROME ENGINE // VERIFIED LOSSLESS</span>
              </div>
              <div className="flex items-center gap-3">
                <span>[ESC] TO CLOSE</span>
              </div>
            </div>
          </motion.div>
        </div>
      </>
    )}
    </AnimatePresence>
  );
}

interface TrackRowItemProps {
  track: GatekeepTrack;
  index: number;
  isPlayingCurrent: boolean;
  isJustAdded: boolean;
  onPlay: () => void;
  onPlayNext: () => void;
  onAddToQueue: () => void;
  formatDuration: (ms: number) => string;
}

function TrackRowItem({
  track,
  index,
  isPlayingCurrent,
  isJustAdded,
  onPlay,
  onPlayNext,
  onAddToQueue,
  formatDuration,
}: TrackRowItemProps) {
  return (
    <div
      className={`group flex items-center gap-3 px-3 py-2 rounded-xl transition-all active:scale-[0.98] duration-75 ${
        isPlayingCurrent
          ? 'bg-white/[0.08] border border-white/15'
          : 'hover:bg-white/[0.04] border border-transparent'
      }`}
    >
      {/* Index or Equalizer Bar */}
      <div className="w-5 text-center shrink-0">
        {isPlayingCurrent ? (
          <div className="flex items-end justify-center gap-0.5 h-3">
            <span className="w-0.5 h-full bg-white rounded-full animate-pulse" />
            <span className="w-0.5 h-2 bg-white/80 rounded-full animate-pulse delay-75" />
            <span className="w-0.5 h-2.5 bg-white/90 rounded-full animate-pulse delay-150" />
          </div>
        ) : (
          <span className="text-[11px] font-mono text-neutral-400 group-hover:hidden">
            {index.toString().padStart(2, '0')}
          </span>
        )}
      </div>

      {/* Album Artwork + Hover Play */}
      <button
        type="button"
        onClick={onPlay}
        className="relative w-10 h-10 rounded-lg overflow-hidden bg-neutral-900 shrink-0 border border-white/10 flex items-center justify-center cursor-pointer group-hover:ring-1 group-hover:ring-white/20"
        title="Play now"
      >
        {track.albumArt ? (
          <img
            src={track.albumArt}
            alt={track.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
          />
        ) : (
          <Music className="w-4 h-4 text-neutral-600" />
        )}
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
          <Play className="w-3.5 h-3.5 text-white fill-white" />
        </div>
      </button>

      {/* Metadata */}
      <div
        className="flex-1 min-w-0 cursor-pointer"
        onClick={onPlay}
      >
        <div className="flex items-center gap-2">
          <p
            className={`text-xs md:text-sm font-semibold truncate ${
              isPlayingCurrent ? 'text-white' : 'text-neutral-200 group-hover:text-white'
            }`}
          >
            {track.title}
          </p>
          <span className="text-[8px] font-mono tracking-widest text-neutral-400 bg-white/[0.03] px-1 py-0.2 rounded border border-white/[0.05] shrink-0">
            FLAC
          </span>
        </div>
        <p className="text-[11px] text-neutral-400 truncate mt-0.5 font-medium">
          {track.artist} {track.album ? `• ${track.album}` : ''}
        </p>
      </div>

      {/* Track Duration */}
      <span className="text-xs font-mono text-neutral-400 tabular-nums mr-1 shrink-0">
        {formatDuration(track.durationMs)}
      </span>

      {/* Quick Action Buttons */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerHaptic('light');
            useLibraryStore.getState().toggleFavourite(track);
          }}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          title="Save to Liked Songs"
          aria-label={`Save ${track.title} to Liked Songs`}
        >
          <Heart className="w-3.5 h-3.5 transition-colors" />
        </button>

        <button
          type="button"
          onClick={onPlayNext}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          title="Play Next"
          aria-label={`Play ${track.title} next`}
        >
          <ListPlus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onAddToQueue}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isJustAdded
              ? 'text-white bg-white/20'
              : 'text-neutral-400 hover:text-white hover:bg-white/[0.08]'
          }`}
          title="Add to Queue"
          aria-label={`Add ${track.title} to queue`}
        >
          {isJustAdded ? <Check className="w-3.5 h-3.5 text-white" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}

export default SearchDiscoveryDrawer;
