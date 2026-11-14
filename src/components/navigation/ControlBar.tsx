'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, THEME_MODES } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import {
  ChevronDown,
  Sliders,
  HelpCircle,
  X,
  ExternalLink,
  Coffee,
  Palette,
  Maximize2,
  Minimize2,
  Sparkles,
  Lock,
  Command,
} from 'lucide-react';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KeyboardShortcutOverlay } from '@/components/overlays/KeyboardShortcutOverlay';
import { VibeQuizModal } from '@/components/modals/VibeQuizModal';

interface ControlBarProps {
  onOpenThemeSelector: () => void;
}

export function ControlBar({ onOpenThemeSelector }: ControlBarProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const toggleHud = usePlayerStore((s) => s.toggleHud);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const mode = usePlayerStore((s) => s.mode);

  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  // Theme unlocking
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  // Fullscreen
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  // Modals & Popovers
  const [activePopover, setActivePopover] = useState<'theme' | null>(null);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isVibeQuizOpen, setIsVibeQuizOpen] = useState(false);

  const activeTheme = getThemeMeta(visualizerMode);

  // Handle outside click & Keyboard Shortcuts
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') {
          setActivePopover(null);
          setIsTutorialOpen(false);
          setIsShortcutsOpen(false);
          setIsVibeQuizOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        setActivePopover(null);
        setIsTutorialOpen(false);
        setIsShortcutsOpen(false);
        setIsVibeQuizOpen(false);
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          const currentIsPlaying = usePlayerStore.getState().isPlaying;
          useSpotifyStore.getState().executePlaybackCommand(currentIsPlaying ? 'pause' : 'play');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 250);
        } else {
          togglePlay();
        }
      } else if (e.key === 'h' || e.key === 'H') {
        triggerHaptic('light');
        toggleHud();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        triggerHaptic('light');
        setIsShortcutsOpen((prev) => !prev);
      } else if (e.key === 't' || e.key === 'T') {
        triggerHaptic('light');
        playModeWhoosh();
        const currentIdx = THEME_MODES.indexOf(visualizerMode);
        // Find next unlocked theme
        for (let i = 1; i <= THEME_MODES.length; i++) {
          const candidate = THEME_MODES[(currentIdx + i) % THEME_MODES.length];
          if (isThemeUnlocked(candidate)) {
            setVisualizerMode(candidate);
            break;
          }
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('next');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          nextTrack();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('previous');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          prevTrack();
        }
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    const handleOpenShortcutsEvent = () => setIsShortcutsOpen(true);
    window.addEventListener('gatekeep:open-shortcuts', handleOpenShortcutsEvent);

    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('gatekeep:open-shortcuts', handleOpenShortcutsEvent);
    };
  }, [
    toggleHud,
    togglePlay,
    visualizerMode,
    setVisualizerMode,
    toggleFullscreen,
    isThemeUnlocked,
    mode,
    nextTrack,
    prevTrack,
  ]);

  return (
    <>
      {/* Refined Fixed Top Navigation Grid */}
      <header className="fixed inset-x-0 top-0 z-40 select-none px-3 py-2.5 sm:px-8 sm:py-4 pointer-events-none flex items-center justify-between">
        {/* TOP LEFT: Brand, Support, & Vibe Quiz */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Brand Emblem */}
            <div className="relative w-5 h-5 sm:w-5.5 sm:h-5.5 rounded-full overflow-hidden border border-white/20 shadow-[0_0_12px_rgba(255,255,255,0.15)] shrink-0 bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/gatekeep-logo.jpg"
                alt="GATEKEEP Emblem"
                className="w-full h-full object-cover scale-105"
              />
            </div>
            <span className="text-[11px] sm:text-xs font-mono font-medium tracking-[0.25em] text-white/90">GATEKEEP</span>
            <span className="w-1 h-1 rounded-full bg-emerald-400 inline-block opacity-80" />
          </div>

          <span className="text-white/20 font-mono text-xs select-none">/</span>

          {/* Vibe Quiz Launcher Button */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsVibeQuizOpen(true);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-full bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-[10px] sm:text-[11px] font-mono text-purple-300 hover:text-purple-200 transition cursor-pointer"
            title="What's Your Vibe? Mini Quiz"
          >
            <Sparkles size={11} className="text-purple-400 animate-pulse" />
            <span className="hidden xs:inline">Vibe Match</span>
          </button>

          {/* Support Link */}
          <a
            href="https://topmate.io/saumya_parekh/2408148"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center gap-1.5 text-[10px] sm:text-[11px] font-mono tracking-wider text-amber-300/80 hover:text-amber-200 transition-colors cursor-pointer group"
            title="Support GATEKEEP via UPI / Cards on Topmate"
          >
            <Coffee size={11} className="text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="underline decoration-amber-400/30 underline-offset-4 group-hover:decoration-amber-300">Support</span>
          </a>
        </div>

        {/* TOP RIGHT: Theme Selector, Spotify, Fullscreen & Instruments */}
        <div ref={containerRef} className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {/* Consolidated Theme Selector */}
          <div className="relative">
            <button
              onClick={() => {
                triggerHaptic('light');
                setActivePopover((prev) => (prev === 'theme' ? null : 'theme'));
              }}
              className={`flex items-center gap-1.5 sm:gap-2 h-7 sm:h-8 rounded-full border px-2 sm:px-3 text-[10px] font-mono transition-all duration-200 backdrop-blur-xl cursor-pointer ${
                activePopover === 'theme'
                  ? 'border-white/30 bg-white/10 text-white'
                  : 'border-white/10 bg-[#0A0C10]/70 text-neutral-300 hover:border-white/20 hover:text-white'
              }`}
              title="Select Visualizer Theme (shortcut: T)"
            >
              <Palette
                size={12}
                className="shrink-0"
                style={{ color: activeTheme?.accentColor || '#1DB954' }}
              />
              <span className="max-w-[65px] sm:max-w-[110px] truncate">{activeTheme?.name}</span>
              <ChevronDown size={10} className="text-neutral-400 shrink-0" />
            </button>

            {/* Quick Theme Dropdown */}
            <AnimatePresence>
              {activePopover === 'theme' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-white/15 bg-[#0C0D12]/95 p-2 shadow-2xl z-50 text-neutral-200 backdrop-blur-3xl"
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-neutral-400">
                      THEME ENGINE ({VISUALIZER_THEMES.length})
                    </span>
                    <button
                      onClick={() => {
                        setActivePopover(null);
                        onOpenThemeSelector();
                      }}
                      className="text-[9px] text-emerald-400 hover:underline cursor-pointer uppercase font-bold"
                    >
                      Gallery View
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-white/5">
                    {VISUALIZER_THEMES.map((theme) => {
                      const isSelected = theme.id === visualizerMode;
                      const unlocked = isThemeUnlocked(theme.id);
                      return (
                        <button
                          key={theme.id}
                          onClick={() => {
                            if (!unlocked) {
                              setActivePopover(null);
                              openUnlockModal(theme.id);
                            } else {
                              triggerHaptic('light');
                              playModeWhoosh();
                              setVisualizerMode(theme.id);
                              setActivePopover(null);
                            }
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer text-[10px] ${
                            isSelected
                              ? 'bg-white/10 text-white font-bold'
                              : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: theme.accentColor }}
                            />
                            <span className="truncate">{theme.name}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!unlocked ? (
                              <span className="flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                <Lock size={8} />
                                <span>SHARE</span>
                              </span>
                            ) : (
                              <span className="text-[8px] text-neutral-500 uppercase">{theme.category}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Spotify Connection Button */}
          <SpotifyLoginButton variant="compact" />

          {/* Shortcuts Icon */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsShortcutsOpen(true);
            }}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0A0C10]/70 hover:bg-white/10 border border-white/10 text-neutral-300 hover:text-white transition flex items-center justify-center cursor-pointer backdrop-blur-xl"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Command size={12} />
          </button>

          {/* Help / Guide Icon */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsTutorialOpen(true);
            }}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0A0C10]/70 hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition flex items-center justify-center cursor-pointer backdrop-blur-xl hidden xs:flex"
            title="Spotify Connection Guide"
            aria-label="Spotify Guide"
          >
            <HelpCircle size={12} />
          </button>

          {/* Settings Sliders */}
          <button
            onClick={() => {
              triggerHaptic('light');
              openSetupModal();
            }}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0A0C10]/70 hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition flex items-center justify-center cursor-pointer backdrop-blur-xl"
            title="Settings & Diagnostics"
            aria-label="Settings"
          >
            <Sliders size={12} />
          </button>
        </div>
      </header>

      {/* Keyboard Shortcuts Overlay Modal */}
      <KeyboardShortcutOverlay
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* What's Your Vibe Modal */}
      <VibeQuizModal
        isOpen={isVibeQuizOpen}
        onClose={() => setIsVibeQuizOpen(false)}
      />

      {/* Tutorial Modal */}
      <AnimatePresence>
        {isTutorialOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl select-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-lg rounded-3xl border border-white/15 bg-[#0B0D12] p-6 sm:p-8 shadow-2xl text-white"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                    <HelpCircle size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-white">How to Connect Spotify</h2>
                    <p className="text-xs text-neutral-400">Step-by-step setup guide</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsTutorialOpen(false)}
                  className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="my-6 space-y-3.5 text-xs">
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[11px]">
                    1
                  </span>
                  <div>
                    <p className="font-semibold text-white mb-0.5">Click "Connect Spotify"</p>
                    <p className="text-neutral-400 leading-relaxed">
                      Tap the Spotify button in the top-right corner. A secure Spotify authorization window will open.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[11px]">
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-white mb-0.5">Authorize GATEKEEP</p>
                    <p className="text-neutral-400 leading-relaxed">
                      Log in to your Spotify account and approve playback permissions so GATEKEEP can read the live track.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[11px]">
                    3
                  </span>
                  <div>
                    <p className="font-semibold text-white mb-0.5">Play Music Anywhere</p>
                    <p className="text-neutral-400 leading-relaxed">
                      Start playing any song on your mobile, desktop, or web Spotify app. Lyrics, artwork, and lighting sync instantly.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={() => {
                    setIsTutorialOpen(false);
                    openSetupModal();
                  }}
                  className="text-xs font-mono text-neutral-400 hover:text-emerald-400 transition flex items-center gap-1 cursor-pointer"
                >
                  <span>Advanced Settings</span>
                  <ExternalLink size={12} />
                </button>

                <button
                  onClick={() => setIsTutorialOpen(false)}
                  className="px-5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold font-mono uppercase tracking-wider transition cursor-pointer"
                >
                  Got It
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export default ControlBar;
