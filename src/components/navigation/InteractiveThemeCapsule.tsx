'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { ChevronDown, X, Check } from 'lucide-react';
import { useCoverColors } from '@/hooks/useCoverColors';
import { AmbientUnderglow } from '@/components/AmbientUnderglow';
import amber from '../AmberLight.module.css';
import styles from './InteractiveThemeCapsule.module.css';

interface InteractiveThemeCapsuleProps {
  className?: string;
}

// Framer Dropdown Spring Transition Constants (matching https://framer.com/m/Dropdown-Ah5jaD.js)
const framerSpringTransition = {
  type: 'spring',
  bounce: 0.2,
  duration: 0.4,
} as const;

export function InteractiveThemeCapsule({ className = '' }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);

  const [isOpen, setIsOpen] = useState(false);
  const capsuleContainerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const art = usePlayerStore((s) => s.currentTrack.albumArt);
  const colors = useCoverColors(art);
  const activeMeta = getThemeMeta(visualizerMode);
  const activeName = activeMeta?.name || 'Themes';

  // Preload theme preview WebPs on idle
  useEffect(() => {
    const preload = () => {
      VISUALIZER_THEMES.forEach((theme) => {
        if (theme.previewImage && typeof window !== 'undefined') {
          const img = new Image();
          img.src = theme.previewImage;
        }
      });
    };

    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        const handle = (window as any).requestIdleCallback(preload, { timeout: 2000 });
        return () => {
          if ('cancelIdleCallback' in window) (window as any).cancelIdleCallback(handle);
        };
      } else {
        const timer = setTimeout(preload, 1000);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsOpen(true);
    triggerHaptic('light');
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 280);
  }, []);

  // Click outside and escape handling
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (capsuleContainerRef.current && !capsuleContainerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const toggleDropdown = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    triggerHaptic('light');
    playMechanicalClick();
    setIsOpen((prev) => !prev);
  }, []);

  const handleSelectTheme = useCallback((themeId: VisualizerMode) => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    triggerHaptic('medium');
    playModeWhoosh();
    setVisualizerMode(themeId);
    setIsOpen(false);
  }, [setVisualizerMode]);

  return (
    <div
      ref={capsuleContainerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative select-none ${className}`}
      style={{
        '--art-base': colors.base,
        '--art-accent': colors.accent,
        '--art-light': colors.accent,
      } as React.CSSProperties}
    >
      {/* Framer Gooey SVG Filter */}
      <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="theme-dropdown-gooey">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* CAPSULE TRIGGER BUTTON */}
      <motion.button
        type="button"
        onClick={toggleDropdown}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        className={`${styles.capsule} flex items-center gap-2 h-7 sm:h-8 px-3 rounded-full cursor-pointer group transition-shadow duration-300 ${
          isOpen ? 'ring-2 ring-white/30 shadow-[0_0_20px_rgba(255,255,255,0.2)]' : ''
        }`}
        title="Hover to open Theme Selector (or press T)"
        aria-expanded={isOpen}
      >
        <span aria-hidden="true" className={`${styles.halo} ${amber.light}`} />
        <span aria-hidden="true" className={`${styles.rim} ${amber.light}`} />
        <span aria-hidden="true" className={`${styles.beacon} w-2 h-2 rounded-full shrink-0`} />

        {/* Active Theme Title */}
        <span className="text-[10px] sm:text-[11px] font-mono font-bold tracking-widest uppercase text-white truncate max-w-[80px] sm:max-w-[130px]">
          {activeName}
        </span>

        {/* Micro Visualizer Pulse Bars */}
        <div className="hidden xs:flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
          <span className="w-0.5 h-2 bg-white/70 rounded-full animate-pulse" />
          <span className="w-0.5 h-3 bg-white/90 rounded-full animate-pulse delay-75" />
          <span className="w-0.5 h-1.5 bg-white/60 rounded-full animate-pulse delay-150" />
        </div>

        {/* Rotating Chevron with Framer Spring */}
        <motion.span
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={framerSpringTransition}
          className="inline-flex items-center justify-center text-neutral-400 group-hover:text-white"
        >
          <ChevronDown size={11} />
        </motion.span>
      </motion.button>

      {/* FRAMER DROPDOWN MENU CONTAINER (Dead Center under capsule) */}
      <AnimatePresence>
        {isOpen && (
          <div
            className="absolute top-full left-1/2 -translate-x-1/2 mt-2 sm:mt-3 z-50 w-[92vw] max-w-sm sm:max-w-2xl md:max-w-3xl pointer-events-auto"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <motion.div
              key="framer-theme-dropdown"
              initial={{ opacity: 0, y: -14, scale: 0.94, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -10, scale: 0.96, filter: 'blur(6px)' }}
              transition={framerSpringTransition}
              className="relative w-full rounded-3xl bg-[#06070B]/92 border border-white/12 ring-1 ring-inset ring-white/[0.06] backdrop-blur-3xl shadow-[0_28px_80px_rgba(0,0,0,0.95)] p-2.5 sm:p-4 text-white flex flex-col gap-2.5 origin-top"
            >
              <AmbientUnderglow subtle insetClass="inset-x-10" lineInsetClass="inset-x-16" />

              {/* Top Header of Dropdown */}
              <div className="flex items-center justify-between px-2 pt-0.5 border-b border-white/[0.08] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className={`${styles.beacon} w-2 h-2 rounded-full`} />
                  <span className="text-[10px] font-mono font-bold tracking-[0.22em] text-neutral-200 uppercase">
                    Themes · {VISUALIZER_THEMES.length}
                  </span>
                  <span className="hidden sm:inline-block text-[9px] font-mono tracking-wider uppercase px-2 py-0.5 rounded-full bg-white/[0.06] text-neutral-300 border border-white/10">
                    {activeName}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-6 h-6 rounded-full bg-white/[0.04] hover:bg-white/15 border border-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition cursor-pointer"
                    title="Close theme menu (Esc)"
                    aria-label="Close theme menu"
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>

              {/* Interactive Theme Cards Grid with Miniature Previews */}
              <div className="grid max-h-[52dvh] grid-cols-3 gap-2 overflow-y-auto overscroll-contain p-1 sm:grid-cols-4 md:grid-cols-5">
                {VISUALIZER_THEMES.map((theme, index) => {
                  const isSelected = theme.id === visualizerMode;
                  return (
                    <motion.button
                      key={theme.id}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        type: 'spring',
                        bounce: 0.15,
                        duration: 0.35,
                        delay: Math.min(index * 0.015, 0.2),
                      }}
                      whileHover={{ scale: 1.025, y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectTheme(theme.id as VisualizerMode)}
                      onMouseEnter={() => playMechanicalClick()}
                      className={`relative group/chip flex flex-col items-center justify-start gap-1.5 p-1.5 rounded-2xl border transition-all duration-200 cursor-pointer min-w-0 text-left ${
                        isSelected
                          ? 'bg-white/[0.11] border-white/45 shadow-[0_8px_28px_rgba(0,0,0,0.65)] ring-1 ring-white/25'
                          : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden bg-black/50 ring-1 ring-white/10">
                        <img
                          src={theme.previewImage}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover/chip:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                        <span className="pointer-events-none absolute bottom-1 left-1.5 text-[8px] font-mono text-white/55 tracking-wider">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        {isSelected && (
                          <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-white text-black flex items-center justify-center shadow-[0_0_12px_rgba(255,255,255,0.65)]">
                            <Check size={10} strokeWidth={3} />
                          </div>
                        )}
                      </div>

                      {/* Theme Name */}
                      <span
                        className={`text-[9px] sm:text-[9.5px] font-mono tracking-[0.14em] uppercase text-center leading-tight transition-colors duration-150 px-0.5 pb-0.5 truncate w-full ${
                          isSelected ? 'text-white font-semibold' : 'text-neutral-400 group-hover/chip:text-neutral-100'
                        }`}
                      >
                        {theme.name}
                      </span>
                    </motion.button>
                  );
                })}
              </div>

              {/* Bottom Keyboard Hint Bar */}
              <div className="flex items-center justify-between text-[9px] font-mono tracking-wider uppercase text-neutral-500 px-2 pt-1.5 border-t border-white/[0.06]">
                <span>[T] Cycle themes</span>
                <span>ESC Close</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default InteractiveThemeCapsule;
