'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import {
  ProviderRegistry,
  DemoProvider,
  AudiusProvider,
  JamendoProvider,
  MonochromeProvider,
} from '@/engine/catalog';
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
  Radio,
  Sparkles,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface SearchDiscoveryDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

type ProviderFilter = 'all' | 'monochrome' | 'audius' | 'jamendo' | 'demo';

// Client-side singleton provider registry
let globalRegistry: ProviderRegistry | null = null;
function getSharedRegistry(): ProviderRegistry {
  if (!globalRegistry) {
    globalRegistry = new ProviderRegistry();
    globalRegistry.registerProvider(new MonochromeProvider());
    globalRegistry.registerProvider(new AudiusProvider());
    globalRegistry.registerProvider(new JamendoProvider());
    globalRegistry.registerProvider(new DemoProvider());
  }
  return globalRegistry;
}

export function SearchDiscoveryDrawer({ isOpen, onClose }: SearchDiscoveryDrawerProps) {
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('monochrome');
  const [tracks, setTracks] = useState<GatekeepTrack[]>([]);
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

      const registry = getSharedRegistry();
      const trimmed = query.trim();

      try {
        const result = await registry.search(
          {
            query: trimmed,
            limit: 20,
            offset: 0,
            signal: controller.signal,
          },
          providerFilter
        );

        if (!controller.signal.aborted) {
          setTracks(result.tracks as GatekeepTrack[]);
          setTotal(result.total);
          setOffset(result.tracks.length);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          // Normal abort on rapid typing, ignore
          return;
        }
        console.warn('[Search] Catalog search error:', err);
        setError('Failed to fetch catalog tracks. Please try again.');
        setIsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, providerFilter, isOpen, isHudVisible]);

  // Infinite scroll / pagination
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || isLoading || tracks.length >= total) return;

    setIsLoadingMore(true);
    const registry = getSharedRegistry();
    try {
      const result = await registry.search(
        {
          query: query.trim(),
          limit: 20,
          offset,
        },
        providerFilter
      );
      setTracks((prev) => [...prev, ...(result.tracks as GatekeepTrack[])]);
      setOffset((prev) => prev + result.tracks.length);
    } catch (err) {
      console.warn('[Search] Load more error:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, isLoading, tracks.length, total, query, offset, providerFilter]);

  const handlePlayTrack = async (track: GatekeepTrack) => {
    triggerHaptic('medium');
    const registry = getSharedRegistry();
    try {
      let resolvedTrack = track;
      if (!track.stream) {
        const stream = await registry.resolveStream(track);
        resolvedTrack = { ...track, stream };
      }
      playGatekeepTrack(resolvedTrack);
    } catch (err) {
      console.error('[Search] Failed to resolve stream:', err);
      // Fallback: try playing with existing descriptors
      playGatekeepTrack(track);
    }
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

  const formatDuration = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getProviderBadge = (provider: string) => {
    switch (provider) {
      case 'monochrome':
        return (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/20">
            Hi-Fi FLAC
          </span>
        );
      case 'audius':
        return (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/20">
            Audius 320k
          </span>
        );
      case 'jamendo':
        return (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/20">
            Jamendo CC
          </span>
        );
      case 'demo':
      default:
        return (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
            Local Demo
          </span>
        );
    }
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
                placeholder="Search tracks, artists, vibe tags across direct CDNs..."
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
                  className="p-1 rounded-full text-white/40 hover:text-white transition-colors mr-2"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-white/40 hover:text-white transition-colors"
                aria-label="Close search drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Provider Filter Tabs */}
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5 bg-white/[0.01] overflow-x-auto">
              <span className="text-[11px] font-medium text-white/40 mr-1 uppercase tracking-wider">
                Source:
              </span>
              {(
                [
                  { id: 'monochrome', label: 'Monochrome (Hi-Fi FLAC)' },
                  { id: 'all', label: 'All Providers' },
                  { id: 'audius', label: 'Audius (320k Direct)' },
                  { id: 'jamendo', label: 'Jamendo (CC Free)' },
                  { id: 'demo', label: 'Local Demo' },
                ] as const
              ).map((tab) => {
                const isSelected = providerFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setProviderFilter(tab.id);
                    }}
                    className={`text-xs px-3 py-1 rounded-full transition-all shrink-0 ${
                      isSelected
                        ? 'bg-[#1DB954] text-black font-semibold shadow-[0_0_12px_rgba(29,185,84,0.3)]'
                        : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Results Content */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5 min-h-[280px]">
              {error && (
                <div className="py-8 text-center text-rose-400 text-xs px-4">
                  {error}
                </div>
              )}

              {!error && tracks.length === 0 && !isLoading && (
                <div className="py-16 text-center text-white/40 text-xs">
                  <Sparkles className="w-8 h-8 text-white/20 mx-auto mb-2" />
                  {query ? 'No tracks found for this query.' : 'Type a query above to search full-track online catalogs.'}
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
                      className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/5 shrink-0 border border-white/10 flex items-center justify-center group-hover:ring-1 group-hover:ring-white/25"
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
                        {getProviderBadge(track.provider)}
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
                        className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                        title="Play Next"
                        aria-label={`Play ${track.title} next`}
                      >
                        <ListPlus className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAddToQueue(track)}
                        className={`p-1.5 rounded-lg transition-colors ${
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
                    className="px-4 py-1.5 text-xs rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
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
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
