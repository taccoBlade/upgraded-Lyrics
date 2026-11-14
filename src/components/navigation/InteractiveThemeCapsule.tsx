'use client';

import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { Lock, Sparkles, ChevronDown } from 'lucide-react';

interface InteractiveThemeCapsuleProps {
  onOpenGallery: () => void;
  className?: string;
}

export function InteractiveThemeCapsule({ onOpenGallery, className = '' }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  const [isHovered, setIsHovered] = useState(false);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const activeMeta = getThemeMeta(visualizerMode);

  const handleMouseEnter = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setIsHovered(true);
    triggerHaptic('light');
  };

  const handleMouseLeave = () => {
    closeTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 280);
  };

  const handleSelectTheme = (themeId: VisualizerMode) => {
    const unlocked = isThemeUnlocked(themeId);
    if (!unlocked) {
      setIsHovered(false);
      openUnlockModal(themeId);
      return;
    }

    triggerHaptic('medium');
    playModeWhoosh();
    setVisualizerMode(themeId);
    setIsHovered(false);
  };

  return (
    <div
      className={`relative select-none ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <AnimatePresence mode="wait">
        {!isHovered ? (
          /* COLLAPSED CAPSULE: Minimal Cyberpunk Hardware Beacon */
          <motion.button
            key="collapsed"
            initial={{ opacity: 0, y: -4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.95 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setIsHovered(true)}
            className="flex items-center gap-2 h-7 sm:h-8 px-3 rounded-full bg-[#07090D]/90 hover:bg-[#0C0F17] border border-white/15 hover:border-white/30 backdrop-blur-2xl shadow-[0_4px_20px_rgba(0,0,0,0.7)] transition-colors cursor-pointer group"
            title="Hover or Click to Expand Theme Engine (shortcut: T)"
          >
            {/* Luminous Pulsing Beacon matching active theme accent */}
            <span
              className="w-2 h-2 rounded-full shrink-0 transition-transform duration-300 group-hover:scale-125"
              style={{
                backgroundColor: activeMeta?.accentColor || '#1DB954',
                boxShadow: `0 0 10px ${activeMeta?.accentColor || '#1DB954'}`,
              }}
            />

            {/* Monospace Theme Title */}
            <span className="text-[10px] sm:text-[11px] font-mono font-bold tracking-widest uppercase text-white truncate max-w-[80px] sm:max-w-[120px]">
              {activeMeta?.name}
            </span>

            {/* Micro Equalizer Visualizer Bars */}
            <div className="hidden xs:flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
              <span className="w-0.5 h-2 bg-white/70 rounded-full animate-pulse" />
              <span className="w-0.5 h-3 bg-white/90 rounded-full animate-pulse delay-75" />
              <span className="w-0.5 h-1.5 bg-white/60 rounded-full animate-pulse delay-150" />
            </div>

            <ChevronDown size={11} className="text-neutral-400 group-hover:text-white transition-transform duration-200 group-hover:translate-y-0.5" />
          </motion.button>
        ) : (
          /* EXPANDED INTERACTIVE THEME DOCK: Floating Sonic Engine */
          <motion.div
            key="expanded"
            initial={{ opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-3xl bg-[#07080E]/95 border border-white/20 backdrop-blur-3xl shadow-[0_20px_60px_rgba(0,0,0,0.95)] p-2.5 sm:p-3 text-white flex flex-col gap-2.5 max-w-[94vw] sm:max-w-2xl overflow-hidden"
          >
            {/* Top Bar of Expanded Dock */}
            <div className="flex items-center justify-between px-2 pt-0.5 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981] animate-ping" />
                <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-neutral-300 uppercase">
                  THEME ENGINE // 9 FREQUENCIES
                </span>
              </div>
              <button
                onClick={() => {
                  setIsHovered(false);
                  onOpenGallery();
                }}
                className="text-[9px] font-mono uppercase font-bold text-emerald-400 hover:text-emerald-300 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles size={10} />
                <span>Gallery View</span>
              </button>
            </div>

            {/* Horizontal Interactive Theme Chips Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5 overflow-x-auto py-0.5 scrollbar-none">
              {VISUALIZER_THEMES.map((theme) => {
                const isSelected = theme.id === visualizerMode;
                const unlocked = isThemeUnlocked(theme.id);

                return (
                  <button
                    key={theme.id}
                    onClick={() => handleSelectTheme(theme.id)}
                    onMouseEnter={() => playMechanicalClick()}
                    className={`relative group/chip flex flex-col items-center justify-center py-2 px-1.5 rounded-2xl border transition-all duration-200 cursor-pointer min-w-[70px] sm:min-w-0 ${
                      isSelected
                        ? 'bg-white/15 border-white/40 shadow-[0_0_15px_rgba(255,255,255,0.15)] scale-[1.03]'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] hover:border-white/25 hover:scale-[1.02]'
                    }`}
                  >
                    {/* Glowing Theme Beacon Dot */}
                    <span
                      className="w-2.5 h-2.5 rounded-full mb-1.5 transition-transform duration-200 group-hover/chip:scale-125"
                      style={{
                        backgroundColor: theme.accentColor,
                        boxShadow: isSelected
                          ? `0 0 12px ${theme.accentColor}`
                          : `0 0 6px ${theme.accentColor}70`,
                      }}
                    />

                    {/* Theme Name */}
                    <span
                      className={`text-[9px] font-mono font-bold tracking-tight text-center truncate w-full px-0.5 ${
                        isSelected ? 'text-white' : 'text-neutral-400 group-hover/chip:text-neutral-200'
                      }`}
                    >
                      {theme.name.replace('JavaScript ', 'JS ').replace('3D Spotify Card', 'Spotify 3D')}
                    </span>

                    {/* Lock Indicator */}
                    {!unlocked && (
                      <div className="absolute top-1 right-1 text-amber-400/80">
                        <Lock size={9} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Bottom Keyboard Hint Bar */}
            <div className="flex items-center justify-between text-[9px] font-mono text-neutral-500 px-2 pt-1 border-t border-white/5">
              <span>Press [T] to cycle frequencies</span>
              <span className="text-neutral-400">Audio Reactive Shaders</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default InteractiveThemeCapsule;
