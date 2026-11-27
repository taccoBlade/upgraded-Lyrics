'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, Play, Pause, Shuffle, X } from 'lucide-react';
import { VISUALIZER_THEMES, getThemeMeta, type ThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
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

export function ThemeGalleryModal({ open, onClose, restoreFocusTo }: ThemeGalleryModalProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const startAuditionTheme = usePlayerStore((s) => s.startAuditionTheme);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [inspectedId, setInspectedId] = useState<VisualizerMode>(visualizerMode);
  const [previewId, setPreviewId] = useState<VisualizerMode | null>(null);
  const [closing, setClosing] = useState(false);

  const clearDwellTimer = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  }, []);

  // Sync initial focus & top-layer modal presentation + restore trigger focus on close
  useLayoutEffect(() => {
    if (!open) return;
    setClosing(false);
    setInspectedId(usePlayerStore.getState().visualizerMode);
    setPreviewId(null);

    const dialog = dialogRef.current;
    if (!dialog) return;

    const priorFocus = document.activeElement as HTMLElement | null;
    if (!dialog.open) {
      dialog.showModal();
    }

    const activeIdx = Math.max(
      0,
      VISUALIZER_THEMES.findIndex((t) => t.id === usePlayerStore.getState().visualizerMode)
    );
    requestAnimationFrame(() => {
      tileRefs.current[activeIdx]?.focus({ preventScroll: true });
    });

    return () => {
      clearDwellTimer();
      setPreviewId(null);
      if (dialog.open) {
        dialog.close();
      }
      const target = restoreFocusTo?.current ?? priorFocus;
      if (target && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    };
  }, [open, restoreFocusTo, clearDwellTimer]);

  const requestClose = useCallback(() => {
    clearDwellTimer();
    setPreviewId(null);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onClose();
      return;
    }
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      onClose();
    }, 175);
  }, [clearDwellTimer, onClose]);

  const handlePointerEnterCard = useCallback(
    (themeId: VisualizerMode, pointerType?: string) => {
      setInspectedId(themeId);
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
      setVisualizerMode(themeId);
      requestClose();
    },
    [clearDwellTimer, setVisualizerMode, requestClose]
  );

  const handleSurpriseMe = useCallback(() => {
    clearDwellTimer();
    setPreviewId(null);
    const picked = pickRandomTheme(usePlayerStore.getState().visualizerMode);
    triggerHaptic('medium');
    playModeWhoosh();
    setVisualizerMode(picked.id);
    requestClose();
  }, [clearDwellTimer, setVisualizerMode, requestClose]);

  const handleAudition = useCallback(
    (themeId: VisualizerMode) => {
      clearDwellTimer();
      setPreviewId(null);
      triggerHaptic('light');
      playMechanicalClick();
      startAuditionTheme(themeId);
      requestClose();
    },
    [clearDwellTimer, startAuditionTheme, requestClose]
  );

  const getGridColumnCount = useCallback(() => {
    const grid = gridRef.current;
    if (!grid || typeof window === 'undefined') return 4;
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
      const total = VISUALIZER_THEMES.length + 1;
      const nextIdx = resolveGalleryGridMove(
        currentIndex,
        e.key as GalleryNavKey,
        total,
        getGridColumnCount()
      );
      tileRefs.current[nextIdx]?.focus();
      const targetTheme = VISUALIZER_THEMES[nextIdx];
      if (targetTheme) setInspectedId(targetTheme.id);
    },
    [getGridColumnCount]
  );

  // Stop previews cleanly if document becomes hidden
  useEffect(() => {
    if (!open) return;
    const onVisibility = () => {
      if (document.hidden) {
        clearDwellTimer();
        setPreviewId(null);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [open, clearDwellTimer]);

  if (!open) return null;

  const featuredTheme: ThemeMeta =
    getThemeMeta(inspectedId) ?? getThemeMeta(visualizerMode) ?? VISUALIZER_THEMES[0];
  const featuredIndex = VISUALIZER_THEMES.findIndex((t) => t.id === featuredTheme.id);
  const isFeaturedActive = featuredTheme.id === visualizerMode;

  return (
    <dialog
      ref={dialogRef}
      className={styles.stage}
      data-closing={closing ? 'true' : 'false'}
      aria-labelledby="theme-gallery-heading"
      aria-describedby="theme-gallery-subhead"
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          requestClose();
          return;
        }
        // Scope navigation keys within dialog so global ControlBar shortcuts never trigger
        if (e.key === ' ' || e.key.startsWith('Arrow')) {
          e.stopPropagation();
        }
      }}
    >
      <div className={styles.frame}>
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            <span className={styles.brand}>GATEKEEP.</span>
            <h1 id="theme-gallery-heading" className={styles.title}>
              Choose your world.
            </h1>
            <p id="theme-gallery-subhead" className={styles.subtitle}>
              11 interpretations of sound.
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={requestClose}
            aria-label="Close theme gallery"
            title="Close (Esc)"
          >
            <X size={17} strokeWidth={1.75} />
          </button>
        </header>

        <div className={styles.body}>
          {/* Featured Exhibition Preview */}
          <section className={styles.featured} aria-label="Featured theme preview">
            <div className={styles.featuredMedia}>
              <img
                src={featuredTheme.previewImage}
                alt={`${featuredTheme.name} visual preview`}
                loading="eager"
                decoding="async"
              />
              <ThemeGalleryPreview
                themeId={featuredTheme.id}
                active={previewId === featuredTheme.id}
                accentColor={featuredTheme.accentColor}
              />
            </div>

            <div className={styles.featuredInfo}>
              <div className={styles.featuredMetaRow}>
                <span>{String(featuredIndex + 1).padStart(2, '0')} / {VISUALIZER_THEMES.length}</span>
                {isFeaturedActive ? (
                  <span className={styles.activeMark}>
                    <span className={styles.activeDot} aria-hidden="true" />
                    Currently active
                  </span>
                ) : (
                  <span>{featuredTheme.category}</span>
                )}
              </div>

              <h2 className={styles.featuredTitle}>{featuredTheme.name}</h2>
              <p className={styles.featuredDesc}>{featuredTheme.exhibitionNote}</p>

              <div className={styles.featuredActions}>
                {!isFeaturedActive && (
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={() => handleSelectTheme(featuredTheme.id)}
                  >
                    Select {featuredTheme.name}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.btnQuiet}
                  onClick={() => handleAudition(featuredTheme.id)}
                  title="Preview this theme live with the playing song without saving"
                >
                  <Eye size={13} />
                  <span>Audition live</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4x3 Exhibition Grid (11 Worlds + Surprise Me) */}
          <div ref={gridRef} className={styles.grid} role="region" aria-label="Visual themes">
            {VISUALIZER_THEMES.map((theme, index) => {
              const isSelected = theme.id === visualizerMode;
              const isPreviewActive = previewId === theme.id;
              const numLabel = String(index + 1).padStart(2, '0');

              return (
                <div
                  key={theme.id}
                  className={styles.cardWrap}
                  onPointerEnter={(e) => handlePointerEnterCard(theme.id, e.pointerType)}
                  onPointerLeave={handlePointerLeaveCard}
                >
                  <button
                    ref={(el) => {
                      tileRefs.current[index] = el;
                    }}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${numLabel} ${theme.name} — ${theme.exhibitionNote}${isSelected ? ' (Active)' : ''}`}
                    onClick={() => handleSelectTheme(theme.id)}
                    onFocus={() => setInspectedId(theme.id)}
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
                    </div>

                    <div className={styles.cardFooter}>
                      <span className={styles.cardLabel}>
                        <span className={styles.cardNum}>{numLabel}</span>
                        <span className={styles.cardName}>{theme.name}</span>
                      </span>
                      {isSelected && (
                        <span className={styles.activeDot} aria-hidden="true" title="Active" />
                      )}
                    </div>
                  </button>

                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      className={styles.miniAction}
                      aria-pressed={isPreviewActive}
                      aria-label={
                        isPreviewActive ? `Stop ${theme.name} preview` : `Animate ${theme.name} preview`
                      }
                      title={isPreviewActive ? 'Stop preview' : 'Preview motion'}
                      onClick={(e) => {
                        e.stopPropagation();
                        clearDwellTimer();
                        setInspectedId(theme.id);
                        setPreviewId((curr) => (curr === theme.id ? null : theme.id));
                      }}
                    >
                      {isPreviewActive ? <Pause size={11} /> : <Play size={11} />}
                    </button>
                    <button
                      type="button"
                      className={styles.miniAction}
                      aria-label={`Audition ${theme.name} live`}
                      title="Audition with current track"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAudition(theme.id);
                      }}
                    >
                      <Eye size={11} />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* 12th Slot: Surprise Me */}
            <div className={styles.cardWrap}>
              <button
                ref={(el) => {
                  tileRefs.current[VISUALIZER_THEMES.length] = el;
                }}
                type="button"
                aria-label="Surprise Me — select a random theme"
                onClick={handleSurpriseMe}
                onKeyDown={(e) => handleGridKeyDown(e, VISUALIZER_THEMES.length)}
                className={styles.cardBtn}
              >
                <div className={styles.surpriseTile}>
                  <Shuffle size={18} strokeWidth={1.6} />
                  <span className={styles.surpriseSub}>Random world</span>
                </div>
                <div className={styles.cardFooter}>
                  <span className={styles.cardLabel}>
                    <span className={styles.cardNum}>12</span>
                    <span className={styles.cardName}>SURPRISE ME</span>
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>

        <footer className={styles.footer}>
          <span>Arrows navigate · Enter select · Hover previews motion</span>
          <span>[T] Cycle · ESC Close</span>
        </footer>
      </div>
    </dialog>
  );
}
