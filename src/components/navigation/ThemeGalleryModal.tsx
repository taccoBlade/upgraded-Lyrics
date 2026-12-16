'use client';

import { lightGraphics } from '@/lib/lightGraphics';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, Shuffle, X } from 'lucide-react';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { selectOwnerTheme, useOwnerCollection } from '@/components/owner/OwnerThemes';
import { ThemeGalleryPreview } from './ThemeGalleryPreview';
import {
  GALLERY_PREVIEW_DELAY_MS,
  pickRandomTheme,
  resolveGalleryGridMove,
  type GalleryNavKey,
} from './themeGalleryModel';
import styles from './ThemeGalleryModal.module.css';

interface ThemeGalleryModalProps {
  open: boolean;
  onClose: () => void;
  restoreFocusTo?: React.RefObject<HTMLElement | null>;
}

const GALLERY_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 30,
  mass: 0.7,
};

export function ThemeGalleryModal({ open, onClose, restoreFocusTo }: ThemeGalleryModalProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const collection = useOwnerCollection();
  const privateThemes = collection?.renderer.themes;
  const themeCount = VISUALIZER_THEMES.length + (privateThemes?.length ?? 0);
  const shouldReduceMotion = useReducedMotion() || lightGraphics();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [previewId, setPreviewId] = useState<VisualizerMode | null>(null);

  const clearDwellTimer = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      clearDwellTimer();
      setPreviewId(null);
      return;
    }
    return () => {
      clearDwellTimer();
      setPreviewId(null);
    };
  }, [open, clearDwellTimer]);

  const handlePointerEnterCard = useCallback(
    (themeId: VisualizerMode, pointerType?: string) => {
      if (pointerType === 'touch') return;
      clearDwellTimer();
      dwellTimerRef.current = setTimeout(() => {
        setPreviewId(themeId);
      }, GALLERY_PREVIEW_DELAY_MS);
    },
    [clearDwellTimer]
  );

  const handlePointerLeaveCard = useCallback(() => {
    clearDwellTimer();
    setPreviewId(null);
  }, [clearDwellTimer]);

  const handleSelectTheme = useCallback(
    (themeId: VisualizerMode) => {
      clearDwellTimer();
      setPreviewId(null);
      triggerHaptic('medium');
      playModeWhoosh();
      selectOwnerTheme(null);
      setVisualizerMode(themeId);
      onClose();
    },
    [clearDwellTimer, setVisualizerMode, onClose]
  );

  const handleSurpriseMe = useCallback(() => {
    clearDwellTimer();
    setPreviewId(null);
    const picked = pickRandomTheme(usePlayerStore.getState().visualizerMode);
    triggerHaptic('medium');
    playModeWhoosh();
    selectOwnerTheme(null);
    setVisualizerMode(picked.id);
    onClose();
  }, [clearDwellTimer, setVisualizerMode, onClose]);

  const getGridColumnCount = useCallback(() => {
    const grid = gridRef.current;
    if (!grid || typeof window === 'undefined') return 5;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    return Math.max(1, cols);
  }, []);

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent, currentIndex: number) => {
      const navKeys: GalleryNavKey[] = [
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ];
      if (!navKeys.includes(e.key as GalleryNavKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const total = themeCount + 1;
      const nextIdx = resolveGalleryGridMove(
        currentIndex,
        e.key as GalleryNavKey,
        total,
        getGridColumnCount()
      );
      tileRefs.current[nextIdx]?.focus();
    },
    [getGridColumnCount, themeCount]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        restoreFocusTo?.current?.focus({ preventScroll: true });
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (dialogRef.current?.contains(target) || restoreFocusTo?.current?.contains(target)) return;
      onClose();
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearDwellTimer();
        setPreviewId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [open, onClose, restoreFocusTo, clearDwellTimer]);

  const activeName = collection?.selection?.name || getThemeMeta(visualizerMode)?.name || 'STELLAR';

  return (
    <AnimatePresence>
      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="false"
          aria-label="Theme Gallery"
          className={styles.stage}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key.startsWith('Arrow')) {
              e.stopPropagation();
            }
          }}
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={shouldReduceMotion ? { duration: 0.08 } : GALLERY_SPRING}
            className={styles.frame}
            style={{ transformOrigin: 'top center' }}
          >
            <header className={styles.header}>
              <div className={styles.headerLeft}>
                <span className={styles.headerDot} aria-hidden="true" />
                <span className={styles.headerCount}>{themeCount} THEMES</span>
                <span className={styles.activePill}>Active: {activeName}</span>
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => {
                  playMechanicalClick();
                  onClose();
                }}
                aria-label="Close theme gallery"
                title="Close (Esc)"
              >
                <X size={13} strokeWidth={2} />
              </button>
            </header>

            <div className={styles.body}>
              <div ref={gridRef} className={styles.grid} role="region" aria-label="Visual themes">
                {VISUALIZER_THEMES.map((theme, index) => {
                  const isSelected = !collection?.selection && theme.id === visualizerMode;
                  const isPreviewActive = previewId === theme.id;

                  return (
                    <motion.button
                      key={theme.id}
                      ref={(el) => {
                        tileRefs.current[index] = el;
                      }}
                      type="button"
                      whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.02 }}
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                      transition={{ duration: 0.14, ease: 'easeOut' }}
                      aria-pressed={isSelected}
                      aria-label={`${theme.name}${isSelected ? ' (Active)' : ''}`}
                      onClick={() => handleSelectTheme(theme.id)}
                      onPointerEnter={(e) => handlePointerEnterCard(theme.id, e.pointerType)}
                      onPointerLeave={handlePointerLeaveCard}
                      onKeyDown={(e) => handleGridKeyDown(e, index)}
                      className={styles.cardBtn}
                    >
                      <div className={styles.thumb}>
                        <img
                          src={theme.previewImage}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className={styles.thumbImg}
                        />
                        <ThemeGalleryPreview
                          themeId={theme.id}
                          active={isPreviewActive}
                          accentColor={theme.accentColor}
                        />
                        {isSelected && (
                          <span className={styles.checkBadge} aria-hidden="true">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                      </div>
                      <span className={styles.cardName}>{theme.name}</span>
                    </motion.button>
                  );
                })}

                {privateThemes?.map((theme, index) => (
                  <button key={theme.id} ref={el => { tileRefs.current[VISUALIZER_THEMES.length + index] = el; }}
                    type="button" aria-pressed={collection?.selection?.id === theme.id} className={styles.cardBtn}
                    onKeyDown={e => handleGridKeyDown(e, VISUALIZER_THEMES.length + index)}
                    onClick={() => { selectOwnerTheme(theme.id); triggerHaptic('medium'); onClose(); }}>
                    <div className={styles.thumb}>
                      <img src={theme.thumbnail} className={styles.thumbImg} alt="" />
                      {collection?.selection?.id === theme.id && <span className={styles.checkBadge}><Check size={10} /></span>}
                    </div>
                    <span className={styles.cardName}>{theme.name}</span>
                  </button>
                ))}

                <motion.button
                  ref={(el) => {
                    tileRefs.current[themeCount] = el;
                  }}
                  type="button"
                  whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.02 }}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  aria-label="Surprise Me — select a random theme"
                  onClick={handleSurpriseMe}
                  onKeyDown={(e) => handleGridKeyDown(e, themeCount)}
                  className={styles.cardBtn}
                >
                  <div className={styles.surpriseTile}>
                    <Shuffle size={16} strokeWidth={1.6} />
                  </div>
                  <span className={styles.cardName}>SURPRISE ME</span>
                </motion.button>
              </div>
            </div>

            <footer className={styles.footer}>
              <span>Press [T] to cycle themes</span>
              <span>ESC to close</span>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
