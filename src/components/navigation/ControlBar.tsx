'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { usePlayerStore, VisualizerMode, THEME_MODES } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import {
  ChevronDown,
  Sliders,
  Check,
  X,
} from 'lucide-react';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';

interface ControlBarProps {
  onOpenThemeSelector: () => void;
}

export function ControlBar({ onOpenThemeSelector }: ControlBarProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const toggleHud = usePlayerStore((s) => s.toggleHud);

  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  // Active popovers
  const [activePopover, setActivePopover] = useState<'theme' | null>(null);

  const activeTheme = getThemeMeta(visualizerMode);

  // Handle outside click & Esc
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') setActivePopover(null);
        return;
      }
      if (e.key === 'Escape') {
        setActivePopover(null);
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'h' || e.key === 'H') {
        toggleHud();
      } else if (e.key === 't' || e.key === 'T') {
        const idx = THEME_MODES.indexOf(visualizerMode);
        const next = THEME_MODES[(idx + 1) % THEME_MODES.length];
        setVisualizerMode(next);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [toggleHud, togglePlay, visualizerMode, setVisualizerMode]);

  return (
    <header className="fixed inset-x-0 top-0 z-40 select-none px-3 py-3 sm:px-6 pointer-events-none">
      <div
        ref={containerRef}
        className="pointer-events-auto mx-auto flex max-w-6xl items-center justify-between rounded-full border border-white/10 bg-[#090A0D]/90 px-4 py-2 backdrop-blur-2xl shadow-[0_8px_30px_rgb(0_0_0/0.5)] text-[11px] font-mono tracking-wider text-neutral-300"
      >
        {/* LEFT: Wordmark matching Reference Image */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[12px] font-mono font-bold tracking-[0.32em] text-white">GATEKEEP .</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shadow-[0_0_8px_#10B981]" />
        </div>

        {/* RIGHT: Minimalist Instruments */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* 1. Theme Selector Pill */}
          <div className="relative">
            <button
              onClick={() => setActivePopover((prev) => (prev === 'theme' ? null : 'theme'))}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 transition cursor-pointer text-[10px] uppercase font-mono ${
                activePopover === 'theme'
                  ? 'border-white/40 bg-white/15 text-white'
                  : 'border-white/10 bg-white/[0.04] text-neutral-200 hover:border-white/25 hover:text-white'
              }`}
              title="Select Visualizer Theme (shortcut: T)"
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0"
                style={{ backgroundColor: activeTheme?.accentColor || '#FFFFFF' }}
              />
              <span className="max-w-[90px] sm:max-w-[140px] truncate">{activeTheme?.name}</span>
              <ChevronDown size={11} className="text-neutral-400" />
            </button>

            {/* Quick Theme Dropdown */}
            <AnimatePresence>
              {activePopover === 'theme' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-white/15 bg-[#0C0D12] p-2 shadow-2xl z-50 text-neutral-200 backdrop-blur-3xl"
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
                      return (
                        <button
                          key={theme.id}
                          onClick={() => {
                            setVisualizerMode(theme.id);
                            setActivePopover(null);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer text-[10px] ${
                            isSelected
                              ? 'bg-white/10 text-white font-bold'
                              : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: theme.accentColor }}
                            />
                            <span>{theme.name}</span>
                          </div>
                          <span className="text-[8px] text-neutral-500 uppercase">{theme.category}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 2. Spotify Connection Pill */}
          <SpotifyLoginButton variant="compact" />

          {/* 3. Settings Icon Toggle */}
          <button
            onClick={openSetupModal}
            className="p-1.5 rounded-full bg-white/[0.04] hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition cursor-pointer"
            title="Spotify & Developer Settings"
            aria-label="Spotify Settings"
          >
            <Sliders size={12} />
          </button>
        </div>
      </div>
    </header>
  );
}

export default ControlBar;