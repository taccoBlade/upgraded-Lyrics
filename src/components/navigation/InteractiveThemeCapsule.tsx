'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronDown, Check, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { useCoverColors } from '@/hooks/useCoverColors';
import amber from '../AmberLight.module.css';
import styles from './InteractiveThemeCapsule.module.css';
import { ThemeGalleryModal } from './ThemeGalleryModal';

interface InteractiveThemeCapsuleProps {
  className?: string;
}

export function InteractiveThemeCapsule({ className = '' }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const auditionOriginMode = usePlayerStore((s) => s.auditionOriginMode);
  const startAuditionTheme = usePlayerStore((s) => s.startAuditionTheme);
  const commitAuditionTheme = usePlayerStore((s) => s.commitAuditionTheme);
  const cancelAuditionTheme = usePlayerStore((s) => s.cancelAuditionTheme);

  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const art = usePlayerStore((s) => s.currentTrack.albumArt);
  const colors = useCoverColors(art);
  const activeMeta = getThemeMeta(visualizerMode);
  const originMeta = auditionOriginMode ? getThemeMeta(auditionOriginMode) : undefined;
  const activeName = activeMeta?.name || 'Themes';
  const isAuditioning = auditionOriginMode !== null;

  // Lazy idle warm-up for preview assets
  useEffect(() => {
    const preload = () => {
      VISUALIZER_THEMES.forEach((theme) => {
        if (theme.previewImage && typeof window !== 'undefined') {
          const img = new Image();
          img.decoding = 'async';
          img.src = theme.previewImage;
        }
      });
    };

    if (typeof window === 'undefined') return;
    if ('requestIdleCallback' in window) {
      const handle = (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback: (id: number) => void }).requestIdleCallback(preload, { timeout: 2500 });
      return () => {
        if ('cancelIdleCallback' in window) {
          (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(handle);
        }
      };
    }
    const timer = setTimeout(preload, 1200);
    return () => clearTimeout(timer);
  }, []);

  // Escape cancels live audition when the gallery dialog itself is closed
  useEffect(() => {
    if (!isAuditioning || isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        cancelAuditionTheme();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuditioning, isOpen, cancelAuditionTheme]);

  const toggleGallery = useCallback(() => {
    triggerHaptic('light');
    playMechanicalClick();
    setIsOpen((prev) => !prev);
  }, []);

  const stepAudition = useCallback(
    (delta: -1 | 1) => {
      const idx = VISUALIZER_THEMES.findIndex((t) => t.id === visualizerMode);
      const nextIdx =
        idx === -1
          ? 0
          : (idx + delta + VISUALIZER_THEMES.length) % VISUALIZER_THEMES.length;
      triggerHaptic('light');
      playMechanicalClick();
      startAuditionTheme(VISUALIZER_THEMES[nextIdx].id as VisualizerMode);
    },
    [visualizerMode, startAuditionTheme]
  );

  return (
    <div
      className={`relative select-none ${className}`}
      style={
        {
          '--art-base': colors.base,
          '--art-accent': colors.accent,
          '--art-light': colors.accent,
        } as React.CSSProperties
      }
    >
      {/* CAPSULE TRIGGER BUTTON */}
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleGallery}
        className={`${styles.capsule} flex items-center gap-2 h-7 sm:h-8 px-3 rounded-full cursor-pointer group transition-colors duration-150 ${
          isOpen ? 'ring-1 ring-white/35' : ''
        }`}
        title="Open Theme Gallery (or press T to cycle)"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <span aria-hidden="true" className={`${styles.halo} ${amber.light}`} />
        <span aria-hidden="true" className={`${styles.rim} ${amber.light}`} />
        <span aria-hidden="true" className={`${styles.beacon} w-2 h-2 rounded-full shrink-0`} />

        <span className="text-[10px] sm:text-[11px] font-mono font-bold tracking-widest uppercase text-white truncate max-w-[80px] sm:max-w-[130px]">
          {activeName}
        </span>

        {isAuditioning && (
          <span className="hidden sm:inline text-[9px] font-mono uppercase tracking-wider text-lime-300">
            Audition
          </span>
        )}

        <ChevronDown
          size={11}
          className={`text-neutral-400 group-hover:text-white transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* FLOATING AUDITION CONFIRMATION BAR */}
      <AnimatePresence>
        {isAuditioning && !isOpen && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: 'easeOut' }}
            role="region"
            aria-label="Theme audition controls"
            className="absolute top-full left-1/2 -translate-x-1/2 mt-2.5 z-40 pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#0a0a0c]/95 border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.75)] whitespace-nowrap"
          >
            <button
              type="button"
              onClick={() => stepAudition(-1)}
              aria-label="Audition previous theme"
              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="text-[10px] font-mono tracking-wider uppercase text-neutral-300 px-1">
              Audition: <strong className="text-white font-semibold">{activeName}</strong>
            </span>
            <button
              type="button"
              onClick={() => stepAudition(1)}
              aria-label="Audition next theme"
              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronRight size={13} />
            </button>
            <span className="w-px h-3.5 bg-white/15 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                playModeWhoosh();
                commitAuditionTheme();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white text-black text-[10px] font-mono font-semibold uppercase tracking-wider hover:bg-neutral-200 transition cursor-pointer"
            >
              <Check size={11} strokeWidth={2.5} />
              <span>Use</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playMechanicalClick();
                cancelAuditionTheme();
              }}
              title={`Restore ${originMeta?.name ?? 'previous theme'} (Esc)`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-neutral-300 hover:text-white hover:bg-white/10 text-[10px] font-mono uppercase tracking-wider transition cursor-pointer"
            >
              <RotateCcw size={11} />
              <span className="hidden xs:inline">Restore</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CINEMATIC EXHIBITION GALLERY MODAL */}
      <ThemeGalleryModal
        open={isOpen}
        onClose={() => setIsOpen(false)}
        restoreFocusTo={triggerRef}
      />
    </div>
  );
}

export default InteractiveThemeCapsule;
