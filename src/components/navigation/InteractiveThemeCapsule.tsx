'use client';

import { lightGraphics } from '@/lib/lightGraphics';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronDown, Check, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import amber from '../AmberLight.module.css';
import styles from './InteractiveThemeCapsule.module.css';
import { selectOwnerTheme, useOwnerCollection } from '@/components/owner/OwnerThemes';
import { ThemeGalleryModal } from './ThemeGalleryModal';

interface InteractiveThemeCapsuleProps {
  className?: string;
  embedded?: boolean;
}

export function InteractiveThemeCapsule({ className = '', embedded = false }: InteractiveThemeCapsuleProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const auditionOriginMode = usePlayerStore((s) => s.auditionOriginMode);
  const startAuditionTheme = usePlayerStore((s) => s.startAuditionTheme);
  const commitAuditionTheme = usePlayerStore((s) => s.commitAuditionTheme);
  const cancelAuditionTheme = usePlayerStore((s) => s.cancelAuditionTheme);
  const canUseExhibitionGallery = useAccountFeatureAccess('cinematicThemeGallery');

  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const capsuleContainerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const classicMenuRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const handleMouseEnter = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsOpen(true);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 260);
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const collection = useOwnerCollection();
  const activeMeta = getThemeMeta(visualizerMode);
  const originMeta = auditionOriginMode ? getThemeMeta(auditionOriginMode) : undefined;
  const activeName = collection?.selection?.name || activeMeta?.name || 'Themes';
  const isAuditioning = canUseExhibitionGallery && auditionOriginMode !== null;

  // Classic dropdown click-outside / Escape close for non-entitled accounts
  useEffect(() => {
    if (!isOpen || canUseExhibitionGallery) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || classicMenuRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, canUseExhibitionGallery]);

  // Lazy idle warm-up for preview assets
  useEffect(() => {
    if (!canUseExhibitionGallery || lightGraphics()) return;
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
  }, [canUseExhibitionGallery]);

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
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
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
      ref={capsuleContainerRef}
      onPointerEnter={event => { if (event.pointerType === 'mouse') handleMouseEnter(); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') handleMouseLeave(); }}
      className={`relative select-none ${className}`}
      style={
        {
          '--art-base': 'var(--cover-muted)',
          '--art-accent': 'var(--cover-primary)',
          '--art-light': 'var(--cover-accent)',
        } as React.CSSProperties
      }
    >
      {/* CAPSULE TRIGGER BUTTON */}
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleGallery}
        className={`${
          embedded
            ? 'relative flex items-center gap-2 h-full px-3 rounded-lg hover:bg-white/[0.07] transition-colors duration-150'
            : `${styles.capsule} flex items-center gap-1.5 sm:gap-2 h-8 px-2.5 sm:px-3 rounded-full transition-colors duration-150`
        } cursor-pointer group ${isOpen ? (embedded ? 'bg-white/[0.09]' : 'ring-1 ring-white/35') : ''}`}
        title="Open Theme Gallery (or press T to cycle)"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        {!embedded && (
          <>
            <span aria-hidden="true" className={`${styles.halo} ${amber.light}`} />
            <span aria-hidden="true" className={`${styles.rim} ${amber.light}`} />
          </>
        )}
        <span aria-hidden="true" className={`${styles.beacon} w-2 h-2 rounded-full shrink-0`} />

        <span className="text-[10px] sm:text-[11px] font-mono font-bold tracking-widest uppercase text-white truncate max-w-[84px] sm:max-w-[130px]">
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

      {/* CINEMATIC EXHIBITION GALLERY (entitled accounts) OR CLASSIC COMPACT DROPDOWN */}
      {canUseExhibitionGallery ? (
        <ThemeGalleryModal
          open={isOpen}
          onClose={() => setIsOpen(false)}
          restoreFocusTo={triggerRef}
        />
      ) : (
        isOpen && (
          <div
            ref={classicMenuRef}
            role="menu"
            aria-label="Visualizer themes"
            className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-52 p-1.5 rounded-xl bg-black/90 border border-white/15 backdrop-blur-xl shadow-2xl flex flex-col gap-0.5 max-h-[60dvh] overflow-y-auto"
          >
            {VISUALIZER_THEMES.map((theme, idx) => {
              const selected = !collection?.selection && theme.id === visualizerMode;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    triggerHaptic('medium');
                    playModeWhoosh();
                    selectOwnerTheme(null);
                    setVisualizerMode(theme.id as VisualizerMode);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-mono uppercase tracking-wider cursor-pointer transition ${
                    selected
                      ? 'bg-white text-black font-semibold'
                      : 'text-neutral-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span>
                    <span className="opacity-50 mr-1.5">{String(idx + 1).padStart(2, '0')}</span>
                    {theme.name}
                  </span>
                  {selected && <Check size={12} />}
                </button>
              );
            })}
            {collection?.renderer.themes.map(theme => <button key={theme.id} type="button" role="menuitemradio"
              aria-checked={collection.selection?.id === theme.id} className="p-2 text-left text-sm"
              onClick={() => { selectOwnerTheme(theme.id); setIsOpen(false); }}>{theme.name}</button>)}
          </div>
        )
      )}
    </div>
  );
}

export default InteractiveThemeCapsule;
