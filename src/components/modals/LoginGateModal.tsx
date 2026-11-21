'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { ArrowRight, Key, X, Play } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export function LoginGateModal() {
  const { data: session } = useSession();
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const isAuthLoading = useSpotifyStore((s) => s.isAuthLoading);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const selectDemoTrack = usePlayerStore((s) => s.selectDemoTrack);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const [mounted, setMounted] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const previouslyDismissed = localStorage.getItem('gatekeep_login_gate_dismissed') === 'true';
      if (previouslyDismissed) {
        setIsDismissed(true);
      }
    }
  }, []);

  const isAuthed = Boolean(session?.user || isAuthenticated);
  if (!mounted || isAuthLoading || isAuthed || isSetupModalOpen || isDismissed) return null;

  const handleCustomSetup = () => {
    triggerHaptic('light');
    playMechanicalClick();
    openSetupModal();
  };

  const handleExploreDemo = () => {
    triggerHaptic('medium');
    playModeWhoosh();
    selectDemoTrack(0);
    setVisualizerMode('constellation');
    setIsDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('gatekeep_login_gate_dismissed', 'true');
    }
  };

  const handleDismiss = () => {
    triggerHaptic('light');
    setIsDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('gatekeep_login_gate_dismissed', 'true');
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          className="relative w-full max-w-md bg-[#0A0C10] border border-white/15 rounded-3xl p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.9)] text-white overflow-hidden"
        >
          {/* Close / Dismiss Button */}
          <button
            onClick={handleDismiss}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition cursor-pointer z-10"
            title="Dismiss"
          >
            <X size={16} />
          </button>

          {/* Subtle Ambient Glow */}
          <div className="absolute -top-24 -right-24 w-52 h-52 rounded-full bg-emerald-500/20 blur-[70px] pointer-events-none" />

          {/* Icon & Title */}
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 text-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.25)]">
              <SpotifyBrandIcon className="w-8 h-8" fill="#1DB954" />
            </div>

            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold">
                GATEKEEP // VISUALIZER
              </span>
              <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                Spotify Premium
              </span>
            </div>

            <h3 className="text-2xl font-bold tracking-tight text-white mb-2">
              Spotify Connect
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-5">
              Connect your Spotify Premium account for real-time synchronized lyrics, reactive audio shaders, and custom constellation visualizers.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              onClick={handleCustomSetup}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.4)] transition cursor-pointer"
            >
              <Key size={15} />
              <span>Log in</span>
              <ArrowRight size={14} />
            </button>
            <button
              onClick={handleExploreDemo}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
            >
              <Play size={13} className="text-neutral-400" />
              <span>Explore in Demo Mode (No Login)</span>
            </button>
          </div>

          {/* Footer disclaimer */}
          <p className="text-[10px] font-mono text-neutral-500 text-center mt-4">
            Official Spotify PKCE OAuth • Zero passwords saved
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default LoginGateModal;
