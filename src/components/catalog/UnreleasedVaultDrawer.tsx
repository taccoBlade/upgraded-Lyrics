'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import type { GatekeepTrack } from '@/engine/types';
import {
  LockKeyhole,
  Search,
  X,
  ArrowLeft,
  Play,
  ListPlus,
  Loader2,
  Disc3,
  Check,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface UnreleasedArtist {
  id: string;
  name: string;
  artwork: string;
}

const FEATURED_ARTISTS: UnreleasedArtist[] = [
  { id: '12nGHPPh5dVTfLuBLVQYzC3QgPxKfvp-jgCoNccvEasM', name: 'Kanye West', artwork: 'https://assets.artistgrid.cx/webp/kanyewest.webp' },
  { id: '1ivoRJskby8zykhH_szifY4a1HIQCTnVh6c2WfIfMbkM', name: 'Playboi Carti', artwork: 'https://assets.artistgrid.cx/webp/playboicarti.webp' },
  { id: '1zqqdIds1iwnx4lh29iF1IlraeuqfGhxH9qLNlWOnryo', name: 'Lil Uzi Vert', artwork: 'https://assets.artistgrid.cx/webp/liluzivert.webp' },
  { id: 'franktracker.net', name: 'Frank Ocean', artwork: 'https://assets.artistgrid.cx/webp/frankocean.webp' },
  { id: '1v55XAPLzw1iuWxH1OQKajCIYPhW2BXcLoV4mXDZ55DI', name: 'Drake', artwork: 'https://assets.artistgrid.cx/webp/drake.webp' },
  { id: '1i4OQglDHiiqMDthqfUFPutGmpZzK7n63LaoWApqhQXI', name: 'Kendrick Lamar', artwork: 'https://assets.artistgrid.cx/webp/kendricklamar.webp' },
  { id: '1gJqbQrb3dIWF-PLMsKkNUrftpQb8zxsZFDAIpSvT5Fo', name: 'Travis Scott', artwork: 'https://assets.artistgrid.cx/webp/travisscott.webp' },
  { id: '1tD3ytt5wPx4zfcefXi5ATeYhIiDaugWjMS46nZrP568', name: 'Juice WRLD', artwork: 'https://assets.artistgrid.cx/webp/juicewrld.webp' },
  { id: '1OARID98xCqRaBr8gyQCvI3aD4jKQDGgtedyRaiP_pyo', name: 'Ken Carson', artwork: 'https://assets.artistgrid.cx/webp/kencarson.webp' },
  { id: '1J16EyxHqZD4m0VZ6g6SoY_1GC21TU7P2kk9FeteSKvE', name: 'Destroy Lonely', artwork: 'https://assets.artistgrid.cx/webp/destroylonely.webp' },
  { id: '1FUzAZyTCgFTVxQ--qbCAS2bUk4dsAw6ASxwjURPHbyI', name: 'Yeat', artwork: 'https://assets.artistgrid.cx/webp/yeat.webp' },
  { id: 'asaprockytracker.net', name: 'A$AP Rocky', artwork: 'https://assets.artistgrid.cx/webp/aaprocky.webp' },
];

interface UnreleasedTrack {
  id: string;
  title: string;
  artist: string;
  era: string;
  notes?: string;
  leakDate?: string;
  quality?: string;
  durationMs: number;
  audioSrc: string;
  fallbackUrls?: string[];
  artwork: string;
}

interface UnreleasedVaultDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

function toGatekeepTrack(t: UnreleasedTrack): GatekeepTrack {
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: `${t.era} (Unreleased)`,
    albumArt: t.artwork,
    durationMs: t.durationMs,
    palette: ['#090407', '#450A0A', '#EF4444', '#FCA5A5'],
    vibeTag: t.quality || 'Unreleased Vault',
    provider: 'monochrome',
    audioSrc: t.audioSrc,
    stream: {
      streamUrl: t.audioSrc,
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: 'artistgrid',
      fallbackUrls: t.fallbackUrls,
    },
  };
}

export function UnreleasedVaultDrawer({ isOpen, onClose }: UnreleasedVaultDrawerProps) {
  const [artists, setArtists] = useState<UnreleasedArtist[]>(FEATURED_ARTISTS);
  const [selectedArtist, setSelectedArtist] = useState<UnreleasedArtist | null>(null);
  const [tracks, setTracks] = useState<UnreleasedTrack[]>([]);
  const [globalTracks, setGlobalTracks] = useState<UnreleasedTrack[]>([]);
  const [isSearchingSongs, setIsSearchingSongs] = useState(false);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  const playGatekeepTrack = usePlayerStore((s) => s.playGatekeepTrack);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const currentTrack = usePlayerStore((s) => s.currentTrack);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Fetch full artist directory once when opened
  useEffect(() => {
    if (!isOpen || artists.length > FEATURED_ARTISTS.length) return;
    let active = true;
    fetch('/api/unreleased')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.artists) && data.artists.length > 0) {
          setArtists(data.artists);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, artists.length]);

  // Cross-artist unreleased song search when typing in main directory view
  useEffect(() => {
    if (!isOpen || selectedArtist) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGlobalTracks([]);
      setIsSearchingSongs(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setIsSearchingSongs(true);
      fetch(`/api/unreleased?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((r) => r.json())
        .then((data) => {
          if (!controller.signal.aborted) {
            setGlobalTracks(Array.isArray(data.tracks) ? data.tracks : []);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setIsSearchingSongs(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, selectedArtist, query]);

  const handleSelectArtist = async (artist: UnreleasedArtist) => {
    triggerHaptic('light');
    setSelectedArtist(artist);
    setQuery('');
    setTracks([]);
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/unreleased?id=${encodeURIComponent(artist.id)}&artist=${encodeURIComponent(artist.name)}`
      );
      const data = await res.json();
      if (Array.isArray(data.tracks)) {
        setTracks(data.tracks);
      } else {
        setError(data.error || 'No playable unreleased tracks found');
      }
    } catch {
      setError('Failed to load artist vault');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredArtists = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return artists.slice(0, 120);
    return artists.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 120);
  }, [artists, query]);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.era.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q))
    );
  }, [tracks, query]);

  const formatDuration = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 pointer-events-auto"
          />

          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              className="relative w-full sm:w-[640px] md:w-[680px] h-[560px] max-h-[86vh] min-h-[420px] flex flex-col bg-[#090608]/95 backdrop-blur-2xl border border-red-500/20 rounded-2xl shadow-[0_20px_70px_rgba(127,29,29,0.28)] pointer-events-auto overflow-hidden text-white"
            >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-red-500/15 bg-red-950/15">
              <div className="flex items-center gap-2.5 min-w-0">
                {selectedArtist ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedArtist(null);
                      setQuery('');
                      setError(null);
                    }}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition cursor-pointer"
                    aria-label="Back to artists"
                  >
                    <ArrowLeft size={14} />
                  </button>
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                    <LockKeyhole size={13} strokeWidth={2.2} />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-mono font-bold tracking-wider uppercase text-red-100 truncate">
                    {selectedArtist ? `${selectedArtist.name} // Vault` : 'Unreleased Vault'}
                  </h2>
                  <p className="text-[10px] font-mono text-red-300/60 truncate">
                    {selectedArtist
                      ? `${tracks.length} playable unreleased tracks`
                      : `${artists.length || 600}+ artist trackers via ArtistGrid`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="Close vault"
              >
                <X size={16} />
              </button>
            </div>

            {/* Search Input */}
            <div className="flex items-center px-4 py-2.5 border-b border-white/10 bg-black/30">
              <Search size={15} className="text-red-300/50 mr-2.5 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  selectedArtist
                    ? `Search ${selectedArtist.name} leaks or eras...`
                    : 'Search unreleased artist or song (e.g. Playboi Carti, Molly, Can U Be)...'
                }
                autoFocus
                className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-neutral-400 hover:text-white p-1 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 text-red-200/70">
                  <Loader2 size={22} className="animate-spin text-red-400" />
                  <span className="text-xs font-mono">
                    {selectedArtist ? 'Decrypting tracker links...' : 'Loading artist trackers...'}
                  </span>
                </div>
              ) : error ? (
                <div className="text-center py-14 text-xs font-mono text-red-300/80">{error}</div>
              ) : !selectedArtist ? (
                <div className="space-y-4">
                  {filteredArtists.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {filteredArtists.map((artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() => handleSelectArtist(artist)}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-red-500/10 border border-white/5 hover:border-red-500/30 text-left transition active:scale-[0.98] duration-75 cursor-pointer group"
                        >
                          <img
                            src={artist.artwork}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-9 h-9 rounded-lg object-cover bg-white/5 shrink-0"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-neutral-100 group-hover:text-red-200 truncate">
                              {artist.name}
                            </div>
                            <div className="text-[10px] font-mono text-neutral-500">Tracker</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Global Unreleased Songs matching query */}
                  {query.trim().length >= 2 && (
                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between px-1 pb-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-red-300/80">
                          Matching Unreleased Songs
                        </span>
                        {isSearchingSongs && <Loader2 size={12} className="animate-spin text-red-400" />}
                      </div>
                      {globalTracks.length === 0 && !isSearchingSongs ? (
                        <div className="text-center py-4 text-[11px] font-mono text-neutral-500">
                          No matching unreleased songs found in top trackers. Try selecting an artist above.
                        </div>
                      ) : (
                        globalTracks.map((track) => {
                          const isActive = currentTrack.id === track.id;
                          const isAdded = addedIds.has(track.id);
                          return (
                            <div
                              key={track.id}
                              onClick={() => {
                                triggerHaptic('medium');
                                playGatekeepTrack(toGatekeepTrack(track));
                              }}
                              className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition cursor-pointer group ${
                                isActive
                                  ? 'bg-red-500/15 border-red-500/40'
                                  : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/5'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/20 flex items-center justify-center text-red-300 shrink-0">
                                  {isActive ? <Disc3 size={14} className="animate-spin" /> : <Play size={13} />}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs sm:text-sm font-semibold text-white truncate">
                                    {track.title}
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400 truncate">
                                    <span className="text-red-200">{track.artist}</span>
                                    <span>• {track.era}</span>
                                    <span>• {formatDuration(track.durationMs)}</span>
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerHaptic('light');
                                  addToQueue(toGatekeepTrack(track));
                                  setAddedIds((prev) => new Set(prev).add(track.id));
                                  setTimeout(() => {
                                    setAddedIds((prev) => {
                                      const next = new Set(prev);
                                      next.delete(track.id);
                                      return next;
                                    });
                                  }, 1200);
                                }}
                                className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition shrink-0 cursor-pointer"
                                title="Add to Queue"
                              >
                                {isAdded ? <Check size={14} className="text-emerald-400" /> : <ListPlus size={14} />}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              ) : filteredTracks.length === 0 ? (
                <div className="text-center py-14 text-xs font-mono text-neutral-500">
                  No playable unreleased tracks matched.
                </div>
              ) : (
                filteredTracks.map((track) => {
                  const isActive = currentTrack.id === track.id;
                  const isAdded = addedIds.has(track.id);
                  return (
                    <div
                      key={track.id}
                      onClick={() => {
                        triggerHaptic('medium');
                        playGatekeepTrack(toGatekeepTrack(track));
                      }}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition cursor-pointer group ${
                        isActive
                          ? 'bg-red-500/15 border-red-500/40'
                          : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/20 flex items-center justify-center text-red-300 shrink-0">
                          {isActive ? <Disc3 size={14} className="animate-spin" /> : <Play size={13} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-semibold text-white truncate">
                            {track.title}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400 truncate">
                            <span className="text-red-300/80">{track.era}</span>
                            {track.leakDate && <span>• {track.leakDate}</span>}
                            <span>• {formatDuration(track.durationMs)}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('light');
                          addToQueue(toGatekeepTrack(track));
                          setAddedIds((prev) => new Set(prev).add(track.id));
                          setTimeout(() => {
                            setAddedIds((prev) => {
                              const next = new Set(prev);
                              next.delete(track.id);
                              return next;
                            });
                          }, 1200);
                        }}
                        className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition shrink-0 cursor-pointer"
                        title="Add to Queue"
                      >
                        {isAdded ? <Check size={14} className="text-emerald-400" /> : <ListPlus size={14} />}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      </>
    )}
    </AnimatePresence>
  );
}

export default UnreleasedVaultDrawer;
