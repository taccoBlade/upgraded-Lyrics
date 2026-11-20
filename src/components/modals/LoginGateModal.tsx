'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { ArrowRight, Key, X, Play, Loader2, Settings, AlertCircle } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { initiateSpotifyLogin, getStoredClientId } from '@/lib/spotifyAuth';

export function LoginGateModal() {
  const { data: session } = useSession();
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const isAuthLoading = useSpotifyStore((s) => s.isAuthLoading);
  const clientId = useSpotifyStore((s) => s.clientId);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const selectDemoTrack = usePlayerStore((s) => s.selectDemoTrack);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const [mounted, setMounted] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
  const effectiveClientId = (clientId || getStoredClientId()).trim();
  const hasConfiguredClientId = Boolean(effectiveClientId && effectiveClientId.length > 0);

  if (!mounted || isAuthLoading || isAuthed || isSetupModalOpen || isDismissed) return null;

  const handleDirectConnect = async () => {
    triggerHaptic('medium');
    playModeWhoosh();
    setIsConnecting(true);
    setErrorMessage(null);
    try {
      await initiateSpotifyLogin(effectiveClientId);
    } catch (err: any) {
      setIsConnecting(false);
      setErrorMessage(err.message || 'Failed to initiate Spotify login');
    }
  };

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

          {/* Error Message */}
          {errorMessage && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-mono flex items-center gap-2">
              <AlertCircle size={15} className="text-red-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2.5">
            {hasConfiguredClientId ? (
              <>
                <button
                  onClick={handleDirectConnect}
                  disabled={isConnecting}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.4)] transition cursor-pointer disabled:opacity-60"
                >
                  {isConnecting ? (
                    <>
                      <Loader2 size={15} className="animate-spin text-black" />
                      <span>Connecting to Spotify…</span>
                    </>
                  ) : (
                    <>
                      <SpotifyBrandIcon className="w-4 h-4" fill="#000000" />
                      <span>Log In with Spotify</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>

                <button
                  onClick={handleExploreDemo}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
                >
                  <Play size={13} className="text-neutral-400" />
                  <span>Explore in Demo Mode (No Login)</span>
                </button>

                <button
                  onClick={handleCustomSetup}
                  className="w-full flex items-center justify-center gap-1.5 pt-1 text-[11px] text-neutral-400 hover:text-white transition font-mono cursor-pointer"
                >
                  <Settings size={12} />
                  <span>Setup Guide &amp; Client ID Settings</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleCustomSetup}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.4)] transition cursor-pointer"
                >
                  <Key size={15} className="text-black" />
                  <span>Setup Guide &amp; Custom Client ID</span>
                  <ArrowRight size={14} />
                </button>

                <button
                  onClick={handleExploreDemo}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
                >
                  <Play size={13} className="text-neutral-400" />
                  <span>Explore in Demo Mode (No Login)</span>
                </button>
              </>
            )}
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
