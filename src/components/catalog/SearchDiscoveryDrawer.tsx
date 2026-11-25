'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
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
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface SearchDiscoveryDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

type SearchCategory = 'songs' | 'albums';
type CuratedPresetId = 'trending' | 'all_time_best' | 'all_time_hindi' | 'trending_hindi';

const CURATED_PRESETS: ReadonlyArray<{
  id: CuratedPresetId;
  label: string;
  queries: readonly string[];
}> = [
  { id: 'trending', label: 'Trending Songs', queries: ['the weeknd', 'sabrina carpenter', 'kendrick lamar'] },
  { id: 'all_time_best', label: 'All Time Best', queries: ['frank ocean', 'kanye west', 'daft punk'] },
  { id: 'all_time_hindi', label: 'All Time Best Hindi', queries: ['arijit singh', 'kk', 'a.r. rahman'] },
  { id: 'trending_hindi', label: 'Trending Hindi', queries: ['barbaad', 'anuv jain', 'karan aujla'] },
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
  const [query, setQuery] = useState('');
  const [providerFilter] = useState<'monochrome'>('monochrome');
  const [activeCategory, setActiveCategory] = useState<SearchCategory>('songs');
  const [activePreset, setActivePreset] = useState<CuratedPresetId | null>('trending');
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
        if (!trimmed && activePreset) {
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
          limit: 20,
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
        limit: 20,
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
    setActiveCategory('songs');
  };

  const formatDuration = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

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
            className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 pointer-events-auto"
            data-testid="search-overlay"
          />

          {/* Search Drawer Panel */}
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.98 }}
            transition={{ type: 'spring', damping: 28, stiffness: 350 }}
            className="fixed top-12 md:top-16 inset-x-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-[680px] max-h-[82vh] flex flex-col bg-[#08080C]/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl z-50 pointer-events-auto overflow-hidden"
            data-testid="search-discovery-drawer"
          >
            {/* Search Input Bar */}
            <div className="relative flex items-center px-4 py-3.5 border-b border-white/10 bg-white/[0.02]">
              <Search className="w-5 h-5 text-white/40 mr-3 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tracks, artists, albums (Monochrome Hi-Fi FLAC)..."
                className="w-full bg-transparent text-sm md:text-base text-white placeholder-white/40 focus:outline-none"
                aria-label="Search catalog"
              />
              {isLoading && (
                <Loader2 className="w-4 h-4 text-white/50 animate-spin mr-2 shrink-0" />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="p-1 rounded-full text-white/40 hover:text-white transition-colors mr-2 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-white/40 hover:text-white transition-colors cursor-pointer"
                aria-label="Close search drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Curated Discovery Pills */}
            <div className="flex items-center gap-1.5 px-4 py-2 border-b border-white/5 bg-white/[0.015] overflow-x-auto no-scrollbar">
              {CURATED_PRESETS.map((preset) => {
                const isSelected = !query.trim() && activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setQuery('');
                      setActivePreset(preset.id);
                    }}
                    className={`shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-white text-black border-white font-semibold shadow-[0_0_12px_rgba(255,255,255,0.25)]'
                        : 'bg-white/[0.04] text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Categorized Filter Tabs (Songs vs Albums) */}
            <div className="flex items-center justify-between px-4 py-2 border-b border-white/5 bg-white/[0.01]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveCategory('songs');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1 rounded-full transition-all cursor-pointer ${
                    activeCategory === 'songs'
                      ? 'bg-[#1DB954] text-black font-semibold shadow-[0_0_12px_rgba(29,185,84,0.3)]'
                      : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Songs ({tracks.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveCategory('albums');
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1 rounded-full transition-all cursor-pointer ${
                    activeCategory === 'albums'
                      ? 'bg-[#1DB954] text-black font-semibold shadow-[0_0_12px_rgba(29,185,84,0.3)]'
                      : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" />
                  <span>Albums & EPs ({releases.length})</span>
                </button>
              </div>

              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                Monochrome Hi-Fi
              </span>
            </div>

            {/* Results Content */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5 min-h-[300px]">
              {error && (
                <div className="py-8 text-center text-rose-400 text-xs px-4">
                  {error}
                </div>
              )}

              {/* SONGS VIEW */}
              {activeCategory === 'songs' && (
                <>
                  {!error && tracks.length === 0 && !isLoading && (
                    <div className="py-16 text-center text-white/40 text-xs">
                      <Sparkles className="w-8 h-8 text-white/20 mx-auto mb-2" />
                      {query ? 'No songs found for this query.' : 'Type a query above to search Monochrome Hi-Fi songs.'}
                    </div>
                  )}

                  {tracks.map((track) => {
                    const isPlayingCurrent = currentTrack.id === track.id;
                    const isJustAdded = addedTrackIds.has(track.id);

                    return (
                      <div
                        key={track.id}
                        className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all ${
                          isPlayingCurrent
                            ? 'bg-[#1DB954]/10 border border-[#1DB954]/25'
                            : 'hover:bg-white/[0.05] border border-transparent'
                        }`}
                      >
                        {/* Artwork + Play Trigger */}
                        <button
                          type="button"
                          onClick={() => handlePlayTrack(track)}
                          className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/5 shrink-0 border border-white/10 flex items-center justify-center group-hover:ring-1 group-hover:ring-white/25 cursor-pointer"
                          title="Play now"
                        >
                          {track.albumArt ? (
                            <img
                              src={track.albumArt}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Music className="w-5 h-5 text-white/40" />
                          )}
                          <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            <Play className="w-4 h-4 text-white fill-white" />
                          </div>
                        </button>

                        {/* Metadata */}
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => handlePlayTrack(track)}
                        >
                          <div className="flex items-center gap-2">
                            <p
                              className={`text-xs md:text-sm font-medium truncate ${
                                isPlayingCurrent ? 'text-[#1DB954]' : 'text-white'
                              }`}
                            >
                              {track.title}
                            </p>
                            <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 shrink-0">
                              FLAC
                            </span>
                          </div>
                          <p className="text-[11px] text-white/60 truncate mt-0.5">
                            {track.artist} {track.album ? `• ${track.album}` : ''}
                          </p>
                        </div>

                        {/* Duration */}
                        <span className="text-xs tabular-nums text-white/40 mr-1 shrink-0">
                          {formatDuration(track.durationMs)}
                        </span>

                        {/* Actions */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePlayNext(track)}
                            className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title="Play Next"
                            aria-label={`Play ${track.title} next`}
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAddToQueue(track)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isJustAdded
                                ? 'text-[#1DB954] bg-[#1DB954]/20'
                                : 'text-white/50 hover:text-white hover:bg-white/10'
                            }`}
                            title="Add to Queue"
                            aria-label={`Add ${track.title} to queue`}
                          >
                            {isJustAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Load More sentinel */}
                  {tracks.length > 0 && tracks.length < total && (
                    <div className="pt-2 pb-1 text-center">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={isLoadingMore}
                        className="px-4 py-1.5 text-xs rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                      >
                        {isLoadingMore ? (
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Loading more...
                          </span>
                        ) : (
                          `Load More (${total - tracks.length} remaining)`
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* ALBUMS & EPS VIEW */}
              {activeCategory === 'albums' && (
                <>
                  {!error && releases.length === 0 && !isLoading && (
                    <div className="py-16 text-center text-white/40 text-xs">
                      <Disc3 className="w-8 h-8 text-white/20 mx-auto mb-2" />
                      {query ? 'No albums found for this query.' : 'Type an artist or album name above.'}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {releases.map((release) => (
                      <div
                        key={release.id}
                        onClick={() => handleSelectAlbum(release.title)}
                        className="group flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/5 hover:border-white/15 transition-all cursor-pointer"
                      >
                        <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-white/5 shrink-0 border border-white/10">
                          {release.artwork ? (
                            <img
                              src={release.artwork}
                              alt={release.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          ) : (
                            <Disc3 className="w-6 h-6 text-white/40 m-auto mt-4" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-xs md:text-sm font-semibold text-white truncate group-hover:text-[#1DB954] transition-colors">
                            {release.title}
                          </p>
                          <p className="text-[11px] text-white/60 truncate mt-0.5">
                            {release.artist}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-white/70">
                              {release.releaseType}
                            </span>
                            {release.releaseDate && (
                              <span className="text-[10px] font-mono text-white/40">
                                {new Date(release.releaseDate).getFullYear()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export default SearchDiscoveryDrawer;
