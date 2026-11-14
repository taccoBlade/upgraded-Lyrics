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
  X,
  Coffee,
  Palette,
  Sparkles,
  Lock,
  Command,
} from 'lucide-react';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KeyboardShortcutOverlay } from '@/components/overlays/KeyboardShortcutOverlay';
import { VibeQuizModal } from '@/components/modals/VibeQuizModal';
import { InteractiveThemeCapsule } from '@/components/navigation/InteractiveThemeCapsule';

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
          setIsShortcutsOpen(false);
          setIsVibeQuizOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        setActivePopover(null);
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
            <span className="text-[11px] sm:text-xs font-mono font-bold tracking-[0.25em] text-white">GATEKEEP</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shadow-[0_0_8px_#10B981]" />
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

        {/* CENTER TOP: Futuristic Dynamic Interactive Theme Engine */}
        <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-2 sm:top-2.5 z-50">
          <InteractiveThemeCapsule onOpenGallery={onOpenThemeSelector} />
        </div>

        {/* TOP RIGHT: Spotify Connection & Shortcuts */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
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
    </>
  );
}

export default ControlBar;
