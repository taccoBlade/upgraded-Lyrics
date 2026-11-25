'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { ArrowRight, Key, X, Disc3, User } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export function LoginGateModal() {
  const { data: session } = useSession();
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const isAuthLoading = useSpotifyStore((s) => s.isAuthLoading);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const setMode = usePlayerStore((s) => s.setMode);
  const setIsSearchDrawerOpen = usePlayerStore((s) => s.setIsSearchDrawerOpen);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const [mounted, setMounted] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [visitorName, setVisitorName] = useState('');
  const [step, setStep] = useState<'name' | 'choose'>('name');

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const previouslyDismissed = localStorage.getItem('gatekeep_login_gate_dismissed') === 'true';
      const savedName = localStorage.getItem('gatekeep_visitor_name') || '';
      if (savedName.trim()) {
        setVisitorName(savedName.trim());
        setStep('choose');
      }
      if (previouslyDismissed && savedName.trim()) {
        setIsDismissed(true);
      }
    }
  }, []);

  const isAuthed = Boolean(session?.user || isAuthenticated);
  if (!mounted || isAuthLoading || isAuthed || isSetupModalOpen || isDismissed) return null;

  const notifyTelegram = (name: string, chosenMode?: string) => {
    if (typeof window === 'undefined' || !name.trim()) return;
    try {
      const sessionId = sessionStorage.getItem('gatekeep_telemetry_sid') || 's_welcome';
      const userId = localStorage.getItem('gatekeep_uid') || '';
      const visitCount = parseInt(localStorage.getItem('gatekeep_visits') || '1', 10);
      void fetch('/api/telemetry/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'visitor_named',
          sessionId,
          userId,
          visitCount,
          isReturning: visitCount > 1,
          userName: name.trim(),
          chosenMode,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = visitorName.trim();
    if (!trimmed) return;
    triggerHaptic('light');
    playMechanicalClick();
    if (typeof window !== 'undefined') {
      localStorage.setItem('gatekeep_visitor_name', trimmed);
    }
    notifyTelegram(trimmed);
    setStep('choose');
  };

  const handleEasyLibrary = () => {
    triggerHaptic('medium');
    playModeWhoosh();
    notifyTelegram(visitorName || 'Guest', 'Inbuilt Library (Easy)');
    setMode('demo');
    setVisualizerMode('constellation');
    setIsDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('gatekeep_login_gate_dismissed', 'true');
    }
    setIsSearchDrawerOpen(true);
  };

  const handleHardSpotify = () => {
    triggerHaptic('light');
    playMechanicalClick();
    notifyTelegram(visitorName || 'Guest', 'Spotify (Hard)');
    setIsDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('gatekeep_login_gate_dismissed', 'true');
    }
    openSetupModal();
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

          {step === 'name' ? (
            <form onSubmit={handleNameSubmit} className="space-y-5">
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 text-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.25)]">
                  <User size={26} />
                </div>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold mb-1">
                  GATEKEEP // WELCOME
                </span>
                <h3 className="text-2xl font-bold tracking-tight text-white mb-1.5">
                  What&apos;s your name?
                </h3>
                <p className="text-xs text-neutral-400 leading-relaxed max-w-xs">
                  Enter your name to personalize your session before picking how you want to listen.
                </p>
              </div>

              <div>
                <input
                  type="text"
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="Enter your name..."
                  maxLength={40}
                  autoFocus
                  required
                  className="w-full px-4 py-3.5 rounded-2xl bg-white/[0.05] border border-white/15 focus:border-emerald-500/60 focus:outline-none text-sm text-white placeholder-neutral-500 font-medium transition"
                />
              </div>

              <button
                type="submit"
                disabled={!visitorName.trim()}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_30px_rgba(16,185,129,0.35)] transition cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight size={14} />
              </button>
            </form>
          ) : (
            <div>
              <div className="flex flex-col items-center text-center mb-5">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-3 text-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.25)]">
                  <SpotifyBrandIcon className="w-7 h-7" fill="#1DB954" />
                </div>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold mb-1">
                  Hey {visitorName || 'there'} // Choose Mode
                </span>
                <h3 className="text-xl font-bold tracking-tight text-white mb-1">
                  How do you want to play?
                </h3>
                <p className="text-xs text-neutral-400 leading-relaxed max-w-sm">
                  Start right away with the inbuilt Hi-Fi catalog or connect your own Spotify app.
                </p>
              </div>

              <div className="space-y-3">
                {/* EASY: Inbuilt Library */}
                <button
                  onClick={handleEasyLibrary}
                  className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 text-left transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500 text-black flex items-center justify-center shrink-0">
                      <Disc3 size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Play with Inbuilt Library</span>
                        <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500 text-black">
                          EASY
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                        Instant Hi-Fi FLAC search &amp; playback • No login
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={15} className="text-emerald-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>

                {/* HARD: Spotify Connect */}
                <button
                  onClick={handleHardSpotify}
                  className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-amber-400/40 text-left transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center shrink-0">
                      <Key size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Play with Spotify</span>
                        <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          HARD
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                        Requires your Spotify Developer Client ID
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={15} className="text-neutral-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStep('name')}
                className="w-full text-center text-[10px] font-mono text-neutral-500 hover:text-neutral-300 mt-4 transition cursor-pointer"
              >
                Change name ({visitorName})
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default LoginGateModal;
