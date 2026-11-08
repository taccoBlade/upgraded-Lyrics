'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { DEMO_TRACKS, BATHROOM_VIBES_TRACKS, SPOTIFY_PLAYLIST_BATHROOM_VIBES_ID } from '@/data/demoTracks';
import {
  Search,
  Music,
  ExternalLink,
  Settings,
  X,
  Sparkles,
  Check,
  Disc,
  Upload,
} from 'lucide-react';

interface CommandBarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSpotifySetup?: () => void;
  onOpenCustomAudio?: () => void;
}

export function CommandBar({
  isOpen,
  onClose,
  onOpenSpotifySetup,
  onOpenCustomAudio,
}: CommandBarProps) {
  const [query, setQuery] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const mode = usePlayerStore((s) => s.mode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const selectDemoTrack = usePlayerStore((s) => s.selectDemoTrack);
  const loadCustomTrack = usePlayerStore((s) => s.loadCustomTrack);
  const setMode = usePlayerStore((s) => s.setMode);
  const lyrics = usePlayerStore((s) => s.lyrics) || [];
  const seekTo = usePlayerStore((s) => s.seekTo);

  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const playTrackUri = useSpotifyStore((s) => s.playTrackUri);

  // Keyboard shortcut listener: Cmd+K / Ctrl+K & Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          // Trigger open
        }
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Handle Spotify URL or URI submission
  const handleSpotifySubmit = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    // Check if it's a Spotify URL or URI
    let trackUri = '';
    const playlistMatch = trimmed.match(/spotify\.com\/playlist\/([a-zA-Z0-9]+)/) || trimmed.match(/spotify:playlist:([a-zA-Z0-9]+)/);
    const albumMatch = trimmed.match(/spotify\.com\/album\/([a-zA-Z0-9]+)/) || trimmed.match(/spotify:album:([a-zA-Z0-9]+)/);
    const urlMatch = trimmed.match(/spotify\.com\/track\/([a-zA-Z0-9]+)/);
    const uriMatch = trimmed.match(/spotify:track:([a-zA-Z0-9]+)/);

    // If it's a playlist or album URL
    if (playlistMatch || albumMatch) {
      const isAlbum = Boolean(albumMatch && !playlistMatch);
      const collectionId = (playlistMatch || albumMatch)![1];
      const contextUri = isAlbum ? `spotify:album:${collectionId}` : `spotify:playlist:${collectionId}`;

      // If connected to Spotify, start playback directly on active device
      if (isAuthenticated) {
        setMode('spotify');
        setStatusMessage(`Starting ${isAlbum ? 'album' : 'playlist'} on your Spotify device...`);
        const success = await playTrackUri(contextUri);
        if (success) {
          setStatusMessage(`Playing ${isAlbum ? 'album' : 'playlist'} on Spotify! Syncing lyrics...`);
        } else {
          setStatusMessage('Playback command sent! Ensure Spotify is active on your device.');
        }
        setTimeout(() => {
          onClose();
          setQuery('');
          setStatusMessage(null);
        }, 1200);
        return;
      }

      // If not authenticated, load pre-loaded studio demo tracks
      const targetTrack = BATHROOM_VIBES_TRACKS[0];
      setStatusMessage(`Loaded '${targetTrack ? "bathroom vibes" : collectionId}' playlist (8 tracks ready)!`);
      if (targetTrack) {
        loadCustomTrack(targetTrack);
      }
      setTimeout(() => {
        onClose();
        setQuery('');
        setStatusMessage(null);
      }, 900);
      return;
    }

    if (urlMatch) {
      trackUri = `spotify:track:${urlMatch[1]}`;
    } else if (uriMatch) {
      trackUri = trimmed;
    }

    if (trackUri) {
      if (!isAuthenticated) {
        setStatusMessage('Please connect your Spotify account first.');
        if (onOpenSpotifySetup) {
          setTimeout(() => {
            onClose();
            onOpenSpotifySetup();
          }, 800);
        }
        return;
      }

      setMode('spotify');
      setStatusMessage('Requesting Spotify playback...');
      const success = await playTrackUri(trackUri);
      if (success) {
        setStatusMessage('Playing on active Spotify device!');
        setTimeout(() => {
          onClose();
          setQuery('');
          setStatusMessage(null);
        }, 1000);
      } else {
        setStatusMessage('Observer mode active or device inactive.');
        setTimeout(() => {
          onClose();
          setQuery('');
          setStatusMessage(null);
        }, 1200);
      }
    } else {
      // Filter demo tracks or set status
      setStatusMessage('Paste a Spotify track link (e.g., https://open.spotify.com/track/...)');
    }
  }, [query, isAuthenticated, onOpenSpotifySetup, onClose, setMode, playTrackUri]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-28 px-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl rounded-2xl bg-neutral-900/90 border border-white/15 shadow-2xl shadow-black/80 overflow-hidden flex flex-col">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-white/10">
          <Search size={18} className="text-neutral-400 mr-3 flex-shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setStatusMessage(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleSpotifySubmit();
              }
            }}
            placeholder="Paste Spotify track URL or jump to demo track..."
            autoFocus
            className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder-neutral-500 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                setStatusMessage(null);
              }}
              className="p-1 rounded-md text-neutral-400 hover:text-white"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Status message */}
        {statusMessage && (
          <div className="px-4 py-2 bg-violet-500/10 border-b border-violet-500/20 text-xs text-violet-300 flex items-center justify-between">
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Matched Lyrics Quick Jump (when query is entered) */}
        {query.trim().length >= 2 && !query.includes('spotify.com') && (
          <div className="p-3 border-b border-white/10 max-h-48 overflow-y-auto space-y-1 bg-black/20">
            <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 px-2 py-0.5">
              Jump to Lyric Line
            </div>
            {lyrics.filter((l) => l.text.toLowerCase().includes(query.toLowerCase())).length > 0 ? (
              lyrics
                .filter((l) => l.text.toLowerCase().includes(query.toLowerCase()))
                .slice(0, 5)
                .map((line, idx) => (
                  <button
                    key={`${line.timeMs}-${idx}`}
                    onClick={() => {
                      seekTo(line.timeMs);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-left hover:bg-white/10 text-white text-xs transition-colors cursor-pointer"
                  >
                    <span className="truncate pr-2 font-medium">"{line.text}"</span>
                    <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/60 px-1.5 py-0.5 rounded flex-shrink-0">
                      {Math.floor(line.timeMs / 1000)}s
                    </span>
                  </button>
                ))
            ) : (
              <p className="px-2 py-1 text-xs text-neutral-500 italic">No lyrics matching "{query}"</p>
            )}
          </div>
        )}

        {/* Tracks Jump List */}
        <div className="p-3 max-h-80 overflow-y-auto space-y-1">
          {/* Spotify "Bathroom Vibes" Playlist Section */}
          <div className="pb-1 text-[11px] font-semibold text-cyan-400 uppercase tracking-wider px-2 flex items-center justify-between">
            <span className="flex items-center space-x-1.5">
              <span>🛁 Bathroom Vibes (Spotify Playlist)</span>
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                8 Ready
              </span>
            </span>
            <span className="text-[10px] text-neutral-400 font-mono">Synced Lyrics + Audio</span>
          </div>

          {BATHROOM_VIBES_TRACKS.map((track) => {
            const isSelected = mode === 'demo' && currentTrack.id === track.id;
            return (
              <button
                key={track.id}
                onClick={() => {
                  loadCustomTrack(track);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all ${
                  isSelected
                    ? 'bg-gradient-to-r from-cyan-950/70 via-indigo-950/50 to-transparent text-white border border-cyan-400/40 shadow-lg shadow-cyan-500/10'
                    : 'hover:bg-white/5 text-neutral-300 hover:text-white'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="relative w-9 h-9 rounded-lg overflow-hidden flex-shrink-0 bg-neutral-800 border border-white/10 shadow-sm">
                    <img
                      src={track.albumArt}
                      alt={track.title}
                      crossOrigin="anonymous"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="truncate">
                    <p className="text-sm font-semibold leading-none truncate text-white">{track.title}</p>
                    <p className="text-xs text-neutral-400 mt-1 truncate">{track.artist}</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 flex-shrink-0">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-800/40 text-cyan-300">
                    {track.lyrics.length} Lines
                  </span>
                  {isSelected && <Check size={14} className="text-cyan-400" />}
                </div>
              </button>
            );
          })}

          {/* Original Synthwave / Ambient Soundscapes Section */}
          <div className="pt-3 pb-1 border-t border-white/10 mt-2 text-[11px] font-semibold text-neutral-400 uppercase tracking-wider px-2 flex items-center justify-between">
            <span>Synthwave Soundscapes</span>
            <span className="text-[10px] text-neutral-500">Zero-Config Mode</span>
          </div>

          {DEMO_TRACKS.map((track, idx) => {
            const isSelected = mode === 'demo' && currentTrack.id === track.id;
            return (
              <button
                key={track.id}
                onClick={() => {
                  setMode('demo');
                  selectDemoTrack(idx);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors ${
                  isSelected
                    ? 'bg-white/15 text-white'
                    : 'hover:bg-white/5 text-neutral-300 hover:text-white'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-neutral-800 border border-white/10">
                    <img
                      src={track.albumArt}
                      alt={track.title}
                      crossOrigin="anonymous"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="truncate">
                    <p className="text-sm font-medium leading-none truncate">{track.title}</p>
                    <p className="text-xs text-neutral-400 mt-1 truncate">{track.artist}</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 flex-shrink-0">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-neutral-400">
                    {track.vibeTag}
                  </span>
                  {isSelected && <Check size={14} className="text-cyan-400" />}
                </div>
              </button>
            );
          })}

          {/* Quick Actions Shortcuts */}
          <div className="pt-2 border-t border-white/10 mt-2 space-y-1">
            {onOpenCustomAudio && (
              <button
                onClick={() => {
                  onClose();
                  onOpenCustomAudio();
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-neutral-300 hover:text-white hover:bg-white/5 transition-colors text-xs cursor-pointer"
              >
                <div className="flex items-center space-x-2">
                  <Upload size={14} className="text-cyan-400" />
                  <span>Load Custom Audio / .lrc File</span>
                </div>
                <span className="font-mono text-[10px] bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 px-1.5 py-0.5 rounded">
                  Upload
                </span>
              </button>
            )}

            <button
              onClick={() => {
                onClose();
                if (onOpenSpotifySetup) onOpenSpotifySetup();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-neutral-400 hover:text-white hover:bg-white/5 transition-colors text-xs cursor-pointer"
            >
              <div className="flex items-center space-x-2">
                <Settings size={14} />
                <span>Configure Spotify Client ID &amp; PKCE OAuth</span>
              </div>
              <span className="font-mono text-[10px] bg-white/10 px-1.5 py-0.5 rounded">Setup</span>
            </button>
          </div>
        </div>

        {/* Footer info */}
        <div className="px-4 py-2 bg-black/40 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-500 font-mono">
          <span>Press Enter to play link</span>
          <span>Esc to dismiss</span>
        </div>
      </div>
    </div>
  );
}
