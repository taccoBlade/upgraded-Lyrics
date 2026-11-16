'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { ArrowRight, Key, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';

export function LoginGateModal() {
  const { data: session } = useSession();
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  const [mounted, setMounted] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isAuthed = Boolean(session?.user || isAuthenticated);

  // If already authenticated or not yet mounted or setup modal is currently open or user dismissed, don't show login gate
  if (!mounted || isAuthed || isSetupModalOpen || isDismissed) return null;

  const handleCustomSetup = () => {
    triggerHaptic('light');
    playMechanicalClick();
    openSetupModal();
  };

  const handleDismiss = () => {
    triggerHaptic('light');
    setIsDismissed(true);
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl select-none"
      >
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

            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold mb-1">
              GATEKEEP // VISUALIZER
            </span>
            <h3 className="text-2xl font-bold tracking-tight text-white mb-2">
              Spotify Connect
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-6">
              Connect your Spotify account to experience real-time synchronized lyrics, reactive audio shaders, and custom aesthetic visualizer themes.
            </p>
          </div>

          {/* Primary Action Button: Only Setup Guide & Custom Client ID */}
          <div className="space-y-3">
            <button
              onClick={handleCustomSetup}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.4)] transition cursor-pointer"
            >
              <Key size={15} className="text-black" />
              <span>Setup Guide &amp; Custom Client ID</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {/* Footer disclaimer */}
          <p className="text-[10px] font-mono text-neutral-500 text-center mt-5">
            Zero tracking • Official Spotify OAuth • Syncs live with your playback
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default LoginGateModal;
