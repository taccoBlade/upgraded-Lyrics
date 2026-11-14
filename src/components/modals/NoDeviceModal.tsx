'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { ALL_DEMO_TRACKS } from '@/data/demoTracks';
import { ExternalLink, Play, Radio, Sparkles, X, Smartphone } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export function NoDeviceModal() {
  const isNoDeviceModalOpen = useSpotifyStore((s) => s.isNoDeviceModalOpen);
  const closeNoDeviceModal = useSpotifyStore((s) => s.closeNoDeviceModal);
  const loadCustomTrack = usePlayerStore((s) => s.loadCustomTrack);

  if (!isNoDeviceModalOpen) return null;

  const handleOpenSpotifyWeb = () => {
    triggerHaptic('medium');
    window.open('https://open.spotify.com', '_blank', 'noopener,noreferrer');
    closeNoDeviceModal();
  };

  const handleOpenSpotifyApp = () => {
    triggerHaptic('medium');
    window.location.href = 'spotify:';
    closeNoDeviceModal();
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
          {/* Subtle Ambient Pulse */}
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
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <Radio size={24} className="animate-pulse" />
            </div>

            <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold mb-1">
              SPOTIFY CONNECT
            </span>
            <h3 className="text-xl font-bold tracking-tight text-white mb-2">
              No Active Spotify Player
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-6">
              Spotify requires an active device (phone, desktop app, or web player) to stream audio. Open Spotify on any device to start live sync, or switch to built-in Demo Mode.
            </p>
          </div>

          {/* Actions */}
          <div className="space-y-2.5">
            <button
              onClick={handleOpenSpotifyWeb}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_20px_rgba(16,185,129,0.3)] transition cursor-pointer"
            >
              <ExternalLink size={14} />
              <span>Open Spotify Web Player</span>
            </button>

            <button
              onClick={handleOpenSpotifyApp}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-200 hover:text-white font-mono text-xs transition cursor-pointer"
            >
              <Smartphone size={13} className="text-emerald-400" />
              <span>Launch Desktop / Mobile App</span>
            </button>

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
              <span>Play Built-in Demo Tracks</span>
            </button>
          </div>

          {/* Footer note */}
          <p className="text-[10px] font-mono text-neutral-500 text-center mt-4">
            Once music is playing on Spotify, lyrics &amp; visualizers sync automatically.
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
