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

interface ThemePreviewData {
  displayName: string;
  glyph: string;
  tag: string;
  palette: [string, string, string, string];
  bgGradient: string;
}

const THEME_PREVIEWS: Record<VisualizerMode, ThemePreviewData> = {
  'constellation': {
    displayName: 'Constellation',
    glyph: '✦',
    tag: 'STARS',
    palette: ['#04060E', '#1A233A', '#E2B857', '#38BDF8'],
    bgGradient: 'linear-gradient(135deg, #050814 0%, #0F172A 50%, #1E293B 100%)',
  },
  'js-terminal': {
    displayName: 'JS Terminal',
    glyph: '>_',
    tag: 'CODE',
    palette: ['#0A0D12', '#161B22', '#00FF66', '#38EF7D'],
    bgGradient: 'linear-gradient(135deg, #0A0D12 0%, #0D1117 50%, #161B22 100%)',
  },
  'spotify-card-3d': {
    displayName: 'Spotify 3D',
    glyph: 'ılı',
    tag: 'VINYL',
    palette: ['#0D0D0D', '#181818', '#1DB954', '#1ED760'],
    bgGradient: 'linear-gradient(135deg, #0A0A0A 0%, #121212 50%, #1A2E20 100%)',
  },
  'swiss-editorial': {
    displayName: 'Swiss Edit.',
    glyph: '■',
    tag: 'GRID',
    palette: ['#000000', '#1C1C1E', '#FF3B30', '#FFFFFF'],
    bgGradient: 'linear-gradient(135deg, #000000 0%, #111111 60%, #1C1C1E 100%)',
  },
  'thermal-flir': {
    displayName: 'Thermal FLIR',
    glyph: '♨',
    tag: 'HEAT',
    palette: ['#050014', '#7E22CE', '#FF5500', '#FFD700'],
    bgGradient: 'linear-gradient(135deg, #050014 0%, #7E22CE 40%, #FF5500 75%, #FFD700 100%)',
  },
  'riot-zone': {
    displayName: 'Riot Zone',
    glyph: '//',
    tag: 'PUNK',
    palette: ['#121212', '#262626', '#FF2828', '#EBE5D8'],
    bgGradient: 'linear-gradient(135deg, #141414 0%, #1F1F1F 55%, #380C0C 100%)',
  },
  'xerox-89': {
    displayName: "Xerox '89",
    glyph: ':::',
    tag: 'DITHER',
    palette: ['#08080C', '#1F2230', '#00F0FF', '#EC4899'],
    bgGradient: 'linear-gradient(135deg, #08080C 0%, #121420 50%, #201328 100%)',
  },
  'liquid-type': {
    displayName: 'Liquid Type',
    glyph: '〰',
    tag: 'FLUID',
    palette: ['#080214', '#3B0764', '#A855F7', '#F472B6'],
    bgGradient: 'linear-gradient(135deg, #080214 0%, #3B0764 50%, #6B21A8 100%)',
  },
  'void': {
    displayName: 'The Void',
    glyph: '○',
    tag: 'ABYSS',
    palette: ['#000000', '#171717', '#404040', '#F8FAFC'],
    bgGradient: 'linear-gradient(135deg, #000000 0%, #080808 60%, #171717 100%)',
  },
};

export function InteractiveThemeCapsule({ onOpenGallery, className = '' }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  const [isHovered, setIsHovered] = useState(false);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const activeMeta = getThemeMeta(visualizerMode);
  const activePreview = THEME_PREVIEWS[visualizerMode] || THEME_PREVIEWS['constellation'];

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
              {activePreview.displayName}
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
                  THEME ENGINE // 9 FREQUENCIES
                </span>
                <span className="hidden sm:inline-block text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-neutral-400">
                  ACTIVE: {activePreview.displayName.toUpperCase()}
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
            <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5 sm:gap-2 overflow-x-auto py-0.5 scrollbar-none">
              {VISUALIZER_THEMES.map((theme) => {
                const isSelected = theme.id === visualizerMode;
                const unlocked = isThemeUnlocked(theme.id);
                const preview = THEME_PREVIEWS[theme.id as VisualizerMode] || {
                  displayName: theme.name,
                  glyph: '●',
                  tag: 'THEME',
                  palette: ['#0A0A0A', '#1E1E1E', theme.accentColor, '#FFFFFF'],
                  bgGradient: 'linear-gradient(135deg, #0A0A0A, #1A1A1A)',
                };

                return (
                  <button
                    key={theme.id}
                    onClick={() => handleSelectTheme(theme.id as VisualizerMode)}
                    onMouseEnter={() => playMechanicalClick()}
                    className={`relative group/chip flex flex-col items-center justify-start gap-1.5 p-1.5 rounded-2xl border transition-all duration-200 cursor-pointer min-w-0 ${
                      isSelected
                        ? 'bg-white/15 border-white/40 shadow-[0_0_18px_rgba(255,255,255,0.18)] scale-[1.03]'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08] hover:border-white/25 hover:scale-[1.02]'
                    }`}
                  >
                    {/* Miniature Theme Preview Tile */}
                    <div
                      className="w-full h-8 sm:h-9 rounded-xl overflow-hidden relative flex flex-col justify-between p-1.5 border transition-all duration-200"
                      style={{
                        background: preview.bgGradient,
                        borderColor: isSelected ? `${theme.accentColor}80` : 'rgba(255, 255, 255, 0.1)',
                        boxShadow: isSelected ? `0 0 12px ${theme.accentColor}40` : 'none',
                      }}
                    >
                      {/* Top Row: Signature Glyph & Accent Beacon */}
                      <div className="flex items-center justify-between w-full">
                        <span
                          className="text-[10px] font-mono font-bold leading-none select-none drop-shadow-sm"
                          style={{ color: theme.accentColor }}
                        >
                          {preview.glyph}
                        </span>
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{
                            backgroundColor: theme.accentColor,
                            boxShadow: `0 0 6px ${theme.accentColor}`,
                          }}
                        />
                      </div>

                      {/* Bottom Row: 4-Color Swatch Palette Strip */}
                      <div className="flex items-center gap-0.5 w-full h-1 rounded-sm overflow-hidden bg-black/40 p-[1px]">
                        {preview.palette.map((color, i) => (
                          <span
                            key={i}
                            className="flex-1 h-full rounded-[1px]"
                            style={{ backgroundColor: color }}
                            title={color}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Full Untruncated Theme Name */}
                    <span
                      className={`text-[9px] sm:text-[9.5px] font-mono tracking-tight text-center leading-tight transition-colors duration-150 px-0.5 break-words line-clamp-1 w-full ${
                        isSelected ? 'text-white font-bold' : 'text-neutral-400 group-hover/chip:text-neutral-100'
                      }`}
                    >
                      {preview.displayName}
                    </span>

                    {/* Lock Indicator */}
                    {!unlocked && (
                      <div className="absolute top-1 right-1 text-amber-400/90 bg-black/60 rounded-full p-0.5 backdrop-blur-sm">
                        <Lock size={8} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Bottom Keyboard Hint Bar */}
            <div className="flex items-center justify-between text-[9px] font-mono text-neutral-500 px-2 pt-1 border-t border-white/5">
              <span>Press [T] to cycle frequencies</span>
              <span className="text-neutral-400">9 Audio-Reactive Shaders &bull; Live Palettes</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default InteractiveThemeCapsule;
