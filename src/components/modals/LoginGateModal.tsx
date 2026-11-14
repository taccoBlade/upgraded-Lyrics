'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { signIn, useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { ArrowRight, Sparkles, Key, Radio, Music, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export function LoginGateModal() {
  const { data: session, status } = useSession();
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const dismissed = sessionStorage.getItem('gatekeep_login_gate_dismissed');
    const isAuthed = Boolean(session?.user || isAuthenticated);
    if (!dismissed && !isAuthed) {
      setIsOpen(true);
    }
  }, [session, isAuthenticated]);

  // If user becomes authenticated, immediately close gate modal
  useEffect(() => {
    if (session?.user || isAuthenticated) {
      setIsOpen(false);
    }
  }, [session, isAuthenticated]);

  if (!mounted || !isOpen) return null;

  const handleSpotifyLogin = () => {
    triggerHaptic('medium');
    playModeWhoosh();
    signIn('spotify');
  };

  const handleCustomSetup = () => {
    triggerHaptic('light');
    playMechanicalClick();
    setIsOpen(false);
    openSetupModal();
  };

  const handleDismissDemo = () => {
    triggerHaptic('success');
    playMechanicalClick();
    sessionStorage.setItem('gatekeep_login_gate_dismissed', 'true');
    setIsOpen(false);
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
          {/* Subtle Ambient Glow */}
          <div className="absolute -top-24 -right-24 w-52 h-52 rounded-full bg-emerald-500/20 blur-[70px] pointer-events-none" />

          {/* Close / Dismiss button */}
          <button
            onClick={handleDismissDemo}
            className="absolute top-4 right-4 p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Explore Demo Mode"
          >
            <X size={16} />
          </button>

          {/* Icon & Title */}
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 text-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.25)]">
              <SpotifyBrandIcon className="w-8 h-8" fill="#1DB954" />
            </div>

            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold mb-1">
              GATEKEEP // VISUALIZER
            </span>
            <h3 className="text-2xl font-bold tracking-tight text-white mb-2">
              Log in with Spotify
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-sm mb-6">
              Connect your Spotify account to experience real-time synchronized lyrics, reactive audio shaders, and custom aesthetic visualizer themes.
            </p>
          </div>

          {/* Primary Action Buttons */}
          <div className="space-y-3">
            <button
              onClick={handleSpotifyLogin}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.4)] transition cursor-pointer"
            >
              <SpotifyBrandIcon className="w-4 h-4" fill="#000000" />
              <span>Continue with Spotify</span>
              <ArrowRight size={14} />
            </button>

            <button
              onClick={handleCustomSetup}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10 text-neutral-300 hover:text-white font-mono text-xs transition cursor-pointer"
            >
              <Key size={13} className="text-emerald-400" />
              <span>Use Custom Spotify Client ID</span>
            </button>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-white/10"></div>
              <span className="flex-shrink mx-3 text-[10px] font-mono text-neutral-500 uppercase">or</span>
              <div className="flex-grow border-t border-white/10"></div>
            </div>

            <button
              onClick={handleDismissDemo}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-purple-500/10 border border-purple-500/30 hover:bg-purple-500/20 text-purple-300 hover:text-purple-200 font-mono text-xs transition cursor-pointer"
            >
              <Sparkles size={13} className="text-purple-400" />
              <span>Preview Demo Mode First</span>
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
