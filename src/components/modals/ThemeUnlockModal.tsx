'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, Sparkles, Share2, Check, Music2, X, Key } from 'lucide-react';
import { useThemeUnlockStore, isAuthorizedClientIdConfigured } from '@/stores/useThemeUnlockStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { getThemeMeta, VISUALIZER_THEMES } from '@/components/visualizer/themes/ThemeRegistry';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';

export function ThemeUnlockModal() {
  const isUnlockModalOpen = useThemeUnlockStore((s) => s.isUnlockModalOpen);
  const pendingUnlockTheme = useThemeUnlockStore((s) => s.pendingUnlockTheme);
  const closeUnlockModal = useThemeUnlockStore((s) => s.closeUnlockModal);
  const shareToUnlock = useThemeUnlockStore((s) => s.shareToUnlock);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  const [isCopied, setIsCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  if (!isUnlockModalOpen || !pendingUnlockTheme) return null;

  const isClientAuthorized = isAuthorizedClientIdConfigured();
  const themeMeta = getThemeMeta(pendingUnlockTheme);

  const handleShare = async () => {
    setIsSharing(true);
    triggerHaptic('medium');
    const unlocked = await shareToUnlock(pendingUnlockTheme);
    if (unlocked) {
      setVisualizerMode(pendingUnlockTheme);
      playModeWhoosh();
      setIsCopied(true);
      setTimeout(() => {
        setIsCopied(false);
        setIsSharing(false);
        closeUnlockModal();
      }, 1200);
    } else {
      setIsSharing(false);
    }
  };

  const handleConnectSpotify = () => {
    closeUnlockModal();
    openSetupModal();
  };

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            playMechanicalClick();
            closeUnlockModal();
          }
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl select-none cursor-pointer"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="relative w-full max-w-md bg-[#0A0C10] border border-white/15 rounded-3xl p-6 sm:p-7 shadow-[0_20px_60px_rgba(0,0,0,0.8)] text-white overflow-hidden cursor-default"
        >
          {/* Subtle Ambient Radial Glow */}
          <div
            className="absolute -top-24 -right-24 w-48 h-48 rounded-full blur-[70px] opacity-25 pointer-events-none"
            style={{ backgroundColor: themeMeta?.accentColor || '#1DB954' }}
          />

          {/* Close Button */}
          <button
            onClick={() => {
              playMechanicalClick();
              closeUnlockModal();
            }}
            className="absolute top-4 right-4 p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={16} />
          </button>

          {/* Icon & Title */}
          <div className="flex flex-col items-center text-center">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 border shadow-lg relative"
              style={{
                backgroundColor: `${themeMeta?.accentColor}15` || '#1DB95415',
                borderColor: `${themeMeta?.accentColor}40` || '#1DB95440',
              }}
            >
              <Lock size={22} style={{ color: themeMeta?.accentColor || '#1DB954' }} />
              <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-black flex items-center justify-center">
                <Sparkles size={11} />
              </div>
            </div>

            <span className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 font-bold mb-1">
              THEME ENGINE LOCKED
            </span>
            <h3 className="text-xl font-bold tracking-tight text-white mb-2">
              Unlock {themeMeta?.name}
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-6">
              {themeMeta?.tagline}. Share GATEKEEP once to unlock this kinetic engine instantly, or link Spotify to unlock all 9 engines.
            </p>
          </div>

          {/* Actions */}
          <div className="space-y-3">
            {isClientAuthorized ? (
              <button
                onClick={handleShare}
                disabled={isSharing}
                className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-2xl bg-white text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_20px_rgba(255,255,255,0.2)] hover:bg-neutral-200 transition-all cursor-pointer"
              >
                {isCopied ? (
                  <>
                    <Check size={15} className="text-emerald-600" />
                    <span>UNLOCKED & LINK COPIED!</span>
                  </>
                ) : (
                  <>
                    <Share2 size={15} />
                    <span>SHARE TO UNLOCK INSTANTLY</span>
                  </>
                )}
              </button>
            ) : (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-center space-y-2">
                <p className="text-xs font-semibold text-amber-300">
                  Authorized Client ID Required
                </p>
                <p className="text-[10px] text-neutral-400 font-mono leading-relaxed">
                  Theme unlocks are reserved for sessions configured with the authorized Spotify Client ID.
                </p>
                <button
                  onClick={handleConnectSpotify}
                  className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-mono text-[11px] transition cursor-pointer"
                >
                  <Key size={12} />
                  <span>Configure Client ID</span>
                </button>
              </div>
            )}

            <button
              onClick={handleConnectSpotify}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.05] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-emerald-400 font-mono text-xs transition cursor-pointer"
            >
              <Music2 size={14} className="text-emerald-400" />
              <span>Connect Spotify (Unlock All {VISUALIZER_THEMES.length} Themes)</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
