'use client';

import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { Lock, Sparkles, ChevronDown } from 'lucide-react';
import styles from './InteractiveThemeCapsule.module.css';

interface InteractiveThemeCapsuleProps {
  onOpenGallery: () => void;
  className?: string;
}

const SHORT_NAMES: Partial<Record<VisualizerMode, string>> = {
  'constellation': 'Constellation',
  'js-terminal': 'JS Terminal',
  'spotify-card-3d': 'Spotify 3D',
  'swiss-editorial': 'Swiss Edit.',
  'thermal-flir': 'Thermal FLIR',
  'riot-zone': 'Riot Zone',
  'xerox-89': "Xerox '89",
  'void': 'The Void',
  'overworld': 'Overworld',
};

export function InteractiveThemeCapsule({ onOpenGallery, className = '' }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  const [isHovered, setIsHovered] = useState(false);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const palette = usePlayerStore((s) => s.currentTrack.palette);
  const activeMeta = getThemeMeta(visualizerMode);
  const activeName = SHORT_NAMES[visualizerMode] || activeMeta?.name || 'Themes';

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
            className={`${styles.capsule} flex items-center gap-2 h-7 sm:h-8 px-3 rounded-full cursor-pointer group`}
            style={{
              '--art-base': palette[1],
              '--art-accent': palette[2],
              '--art-light': palette[3],
            } as React.CSSProperties}
            title="Hover or Click to Expand Theme Engine (shortcut: T)"
          >
            <span aria-hidden="true" className={styles.halo} />
            <span aria-hidden="true" className={`${styles.beacon} w-2 h-2 rounded-full shrink-0`} />

            {/* Monospace Theme Title */}
            <span className="text-[10px] sm:text-[11px] font-mono font-bold tracking-widest uppercase text-white truncate max-w-[80px] sm:max-w-[120px]">
              {activeName}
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
          /* EXPANDED INTERACTIVE THEME DOCK: Floating Sonic Engine with Rich Previews & Color Palettes */
          <motion.div
            key="expanded"
            initial={{ opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-3xl bg-[#07080E]/95 border border-white/20 backdrop-blur-3xl shadow-[0_20px_60px_rgba(0,0,0,0.95)] p-2.5 sm:p-3.5 text-white flex flex-col gap-2.5 w-[96vw] max-w-sm sm:max-w-3xl md:max-w-4xl overflow-hidden"
          >
            {/* Top Bar of Expanded Dock */}
            <div className="flex items-center justify-between px-2 pt-0.5 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full animate-ping"
                  style={{
                    backgroundColor: activeMeta?.accentColor || '#10B981',
                    boxShadow: `0 0 8px ${activeMeta?.accentColor || '#10B981'}`,
                  }}
                />
                <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-neutral-300 uppercase">
                  {VISUALIZER_THEMES.length} Themes
                </span>
                <span className="hidden sm:inline-block text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-neutral-400">
                  {activeName}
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

            {/* Interactive Theme Cards Grid with Miniature Previews & Palettes */}
            <div className="grid max-h-[55dvh] grid-cols-3 gap-1.5 overflow-y-auto overscroll-contain p-1 sm:grid-cols-6 sm:gap-2 lg:grid-cols-5">
              {VISUALIZER_THEMES.map((theme) => {
                const isSelected = theme.id === visualizerMode;
                const unlocked = isThemeUnlocked(theme.id);
                return (
                  <button
                    key={theme.id}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTheme(theme.id as VisualizerMode)}
                    onMouseEnter={() => playMechanicalClick()}
                    className={`relative group/chip flex flex-col items-center justify-start gap-1.5 p-1.5 rounded-2xl border transition-all duration-200 cursor-pointer min-w-0 ${
                      isSelected
                        ? 'bg-white/15 border-white/40 shadow-[0_0_18px_rgba(255,255,255,0.18)] scale-[1.03]'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] hover:border-white/25 hover:scale-[1.02]'
                    }`}
                  >
                    <img src={theme.previewImage} alt="" loading="lazy" className="w-full aspect-[2/1] rounded-lg object-cover" />

                    {/* Full Untruncated Theme Name */}
                    <span
                      className={`text-[9px] sm:text-[9.5px] font-mono tracking-tight text-center leading-tight transition-colors duration-150 px-0.5 break-words line-clamp-1 w-full ${
                        isSelected ? 'text-white font-bold' : 'text-neutral-400 group-hover/chip:text-neutral-100'
                      }`}
                    >
                      {SHORT_NAMES[theme.id] || theme.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Keyboard Hint Bar */}
            <div className="flex items-center justify-between text-[9px] font-mono text-neutral-500 px-2 pt-1 border-t border-white/5">
              <span>Press [T] to cycle themes</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default InteractiveThemeCapsule;
