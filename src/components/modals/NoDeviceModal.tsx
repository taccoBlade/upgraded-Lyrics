'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { ALL_DEMO_TRACKS } from '@/data/demoTracks';
import { ExternalLink, Play, Radio, Sparkles, X, Smartphone, ArrowRight, Music2, Laptop } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export function NoDeviceModal() {
  const isNoDeviceModalOpen = useSpotifyStore((s) => s.isNoDeviceModalOpen);
  const closeNoDeviceModal = useSpotifyStore((s) => s.closeNoDeviceModal);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const loadCustomTrack = usePlayerStore((s) => s.loadCustomTrack);

  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    }
  }, []);

  // When playback starts on Spotify, automatically take the user back into the visualizer
  useEffect(() => {
    if (isPlaying && isNoDeviceModalOpen) {
      triggerHaptic('success');
      playModeWhoosh();
      closeNoDeviceModal();
    }
  }, [isPlaying, isNoDeviceModalOpen, closeNoDeviceModal]);

  // When returning to tab, poll immediately to detect playback
  useEffect(() => {
    if (!isNoDeviceModalOpen) return;
    const handleFocus = () => {
      pollCurrentlyPlaying();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [isNoDeviceModalOpen, pollCurrentlyPlaying]);

  if (!isNoDeviceModalOpen) return null;

  const trackId = currentTrack?.id;
  const webUrl = trackId ? `https://open.spotify.com/track/${trackId}` : 'https://open.spotify.com';
  const appUri = trackId ? `spotify:track:${trackId}` : 'spotify:';

  const handleOpenSpotifyApp = () => {
    triggerHaptic('medium');
    window.location.href = appUri;
  };

  const handleOpenSpotifyWeb = () => {
    triggerHaptic('medium');
    window.open(webUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSwitchToDemo = () => {
    triggerHaptic('success');
    playModeWhoosh();
    const track = ALL_DEMO_TRACKS[Math.floor(Math.random() * ALL_DEMO_TRACKS.length)];
    if (track) {
      loadCustomTrack(track);
    }
    closeNoDeviceModal();
  };

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            playMechanicalClick();
            closeNoDeviceModal();
          }
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl select-none cursor-pointer"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative w-full max-w-md bg-[#0A0C10] border border-white/15 rounded-3xl p-6 sm:p-7 shadow-2xl text-white overflow-hidden cursor-default"
        >
          {/* Ambient Glow */}
          <div className="absolute -top-20 -right-20 w-44 h-44 rounded-full bg-emerald-500/20 blur-[60px] pointer-events-none" />

          {/* Close Button */}
          <button
            onClick={() => {
              playMechanicalClick();
              closeNoDeviceModal();
            }}
            className="absolute top-4 right-4 p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={16} />
          </button>

          {/* Header */}
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-3 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <Radio size={24} className="animate-pulse" />
            </div>

            <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold mb-1">
              SPOTIFY CONNECT
            </span>
            <h3 className="text-xl font-bold tracking-tight text-white mb-1.5">
              Start Playback on Spotify
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-4">
              Hit play in Spotify, then switch back to GATEKEEP to watch your synchronized visualizer come alive.
            </p>
          </div>

          {/* Track Preview Card if track is loaded */}
          {Boolean(currentTrack?.title) && (
            <div className="mb-4 p-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
              {currentTrack.albumArt ? (
                <img
                  src={currentTrack.albumArt}
                  alt={currentTrack.title}
                  crossOrigin="anonymous"
                  className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0 shadow-sm"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-neutral-400 shrink-0">
                  <Music2 size={18} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold block truncate">
                  Target Track
                </span>
                <span className="text-xs font-bold text-white block truncate">
                  {currentTrack.title}
                </span>
                <span className="text-[11px] text-neutral-400 block truncate font-mono">
                  {currentTrack.artist}
                </span>
              </div>
            </div>
          )}

          {/* Step Guide Banner */}
          <div className="mb-5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5 font-mono text-[11px]">
            <div className="flex items-center gap-2 text-emerald-300 font-bold">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-black flex items-center justify-center text-[9px] font-black">
                1
              </span>
              <span>Open Spotify &amp; tap ▶ Play</span>
            </div>
            <div className="flex items-center gap-2 text-neutral-300">
              <span className="w-4 h-4 rounded-full bg-white/20 text-white flex items-center justify-center text-[9px] font-black">
                2
              </span>
              <span>Return here — visualizer syncs automatically!</span>
            </div>
          </div>

          {/* Platform-Aware Actions */}
          <div className="space-y-2.5">
            {isMobile ? (
              <>
                <button
                  onClick={handleOpenSpotifyApp}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_25px_rgba(16,185,129,0.4)] transition cursor-pointer"
                >
                  <Smartphone size={15} />
                  <span>Open Spotify App (Android / iOS)</span>
                  <ArrowRight size={13} />
                </button>

                <button
                  onClick={handleOpenSpotifyWeb}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
                >
                  <ExternalLink size={13} className="text-emerald-400" />
                  <span>Open in Mobile Web Browser</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleOpenSpotifyWeb}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_25px_rgba(16,185,129,0.4)] transition cursor-pointer"
                >
                  <ExternalLink size={15} />
                  <span>Open Spotify Web Player</span>
                  <ArrowRight size={13} />
                </button>

                <button
                  onClick={handleOpenSpotifyApp}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
                >
                  <Laptop size={13} className="text-emerald-400" />
                  <span>Launch Desktop App</span>
                </button>
              </>
            )}

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-white/10"></div>
              <span className="flex-shrink mx-3 text-[10px] font-mono text-neutral-500 uppercase">or</span>
              <div className="flex-grow border-t border-white/10"></div>
            </div>

            <button
              onClick={handleSwitchToDemo}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-purple-500/10 border border-purple-500/30 hover:bg-purple-500/20 text-purple-300 hover:text-purple-200 font-mono text-xs transition cursor-pointer"
            >
              <Sparkles size={13} className="text-purple-400" />
              <span>Switch to Built-in Demo Tracks</span>
            </button>
          </div>

          {/* Listening radar indicator */}
          <div className="flex items-center justify-center gap-2 mt-4 text-[11px] font-mono text-neutral-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
            <span>Listening for Spotify playback...</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default NoDeviceModal;
