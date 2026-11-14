'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { X, ArrowRight } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

export function SpotifyConnectBanner() {
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const [isDismissed, setIsDismissed] = useState(false);

  // If already authenticated with Spotify or user dismissed it, hide banner
  if (isAuthenticated || isDismissed) return null;

  const handleConnect = () => {
    triggerHaptic('medium');
    openSetupModal();
  };

  const handleDismiss = () => {
    triggerHaptic('light');
    setIsDismissed(true);
  };

  return (
    <AnimatePresence>
      <motion.aside
        aria-label="Spotify integration prompt"
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="fixed bottom-20 sm:bottom-24 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-sm sm:max-w-md pointer-events-auto select-none"
      >
        <div className="relative rounded-2xl border border-emerald-500/30 bg-[#0A0C10]/95 backdrop-blur-3xl px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_10px_35px_rgba(16,185,129,0.15)] flex items-center justify-between gap-3 overflow-hidden">
          {/* Subtle glowing ambient pulse */}
          <div className="absolute -left-10 -bottom-10 w-24 h-24 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />

          {/* Left Text */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(29,185,84,0.2)]">
              <SpotifyBrandIcon className="w-4 h-4" fill="#1DB954" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] sm:text-xs font-bold text-white tracking-tight truncate">
                  Connect Your Spotify
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping inline-block" />
              </div>
              <p className="text-[10px] text-neutral-400 truncate font-mono">
                Visualize YOUR live music in real-time
              </p>
            </div>
          </div>

          {/* Right CTA */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleConnect}
              className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-bold text-[10px] sm:text-[11px] uppercase tracking-wider shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all cursor-pointer"
            >
              <span>Connect</span>
              <ArrowRight size={11} />
            </button>

            <button
              onClick={handleDismiss}
              className="p-1 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      </motion.aside>
    </AnimatePresence>
  );
}
