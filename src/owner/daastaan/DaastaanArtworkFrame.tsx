'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { DaastaanTransitionId } from './daastaanModel';
import styles from './DaastaanTheme.module.css';

export interface DaastaanArtworkFrameProps {
  trackTitle: string;
  trackArtist: string;
  outgoingArt: string;
  incomingArt: string;
  isTransitionActive: boolean;
  transitionType: DaastaanTransitionId;
  swapProgress: number;     // 0..1 across 40..65% handover
  handoverMask: number;     // 0..1 peak around 50%
  isInstrumental: boolean;
  isMehfil: boolean;
  sheenOffsetRef?: React.RefObject<HTMLDivElement | null>;
  frameRef?: React.RefObject<HTMLDivElement | null>;
}

/**
 * Engraved antique brass miniature painting frame protecting album artwork's original
 * colors and aspect ratio (zero destructive CSS filters). Intentionally omits
 * `crossOrigin="anonymous"` on standard DOM <img> elements so non-CORS cover CDNs
 * (Spotify/Apple/YouTube) always display cleanly.
 */
export const DaastaanArtworkFrame = React.memo(function DaastaanArtworkFrame({
  trackTitle,
  trackArtist,
  outgoingArt,
  incomingArt,
  isTransitionActive,
  transitionType,
  swapProgress,
  handoverMask,
  isInstrumental,
  isMehfil,
  sheenOffsetRef,
  frameRef,
}: DaastaanArtworkFrameProps) {
  const [displayedPrimary, setDisplayedPrimary] = useState(outgoingArt);
  const [readyIncoming, setReadyIncoming] = useState<string>('');
  const [failedPrimaryUrl, setFailedPrimaryUrl] = useState<string>('');
  const [failedIncomingUrl, setFailedIncomingUrl] = useState<string>('');
  const [primaryNonSquare, setPrimaryNonSquare] = useState(false);
  const [incomingNonSquare, setIncomingNonSquare] = useState(false);
  const primarySeqRef = useRef(0);
  const incomingSeqRef = useRef(0);

  // Preload & decode primary artwork cleanly before committing swap (never blank mid-playback)
  useEffect(() => {
    if (!outgoingArt) {
      primarySeqRef.current += 1;
      setDisplayedPrimary('');
      setFailedPrimaryUrl('');
      setPrimaryNonSquare(false);
      return;
    }
    if (outgoingArt === displayedPrimary && failedPrimaryUrl !== outgoingArt) return;

    let cancelled = false;
    const seq = ++primarySeqRef.current;
    const img = new Image();
    img.decoding = 'async';
    img.src = outgoingArt;

    const commit = () => {
      if (cancelled || seq !== primarySeqRef.current) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const ratio = img.naturalWidth / img.naturalHeight;
        setPrimaryNonSquare(ratio < 0.86 || ratio > 1.18);
      }
      setFailedPrimaryUrl('');
      setDisplayedPrimary(outgoingArt);
    };

    const fail = () => {
      if (cancelled || seq !== primarySeqRef.current) return;
      setFailedPrimaryUrl(outgoingArt);
      setDisplayedPrimary(outgoingArt);
    };

    if (typeof img.decode === 'function') {
      img.decode().then(commit).catch(() => {
        if (img.complete && img.naturalWidth > 0) commit();
        else fail();
      });
    } else {
      img.onload = commit;
      img.onerror = fail;
    }

    return () => {
      cancelled = true;
    };
  }, [outgoingArt, displayedPrimary, failedPrimaryUrl]);

  // Preload & decode incoming FLOW artwork ahead of midpoint handover
  useEffect(() => {
    if (!incomingArt || incomingArt === displayedPrimary) {
      incomingSeqRef.current += 1;
      setReadyIncoming('');
      setFailedIncomingUrl('');
      setIncomingNonSquare(false);
      return;
    }
    let cancelled = false;
    const seq = ++incomingSeqRef.current;
    const img = new Image();
    img.decoding = 'async';
    img.src = incomingArt;

    const markReady = () => {
      if (cancelled || seq !== incomingSeqRef.current) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const ratio = img.naturalWidth / img.naturalHeight;
        setIncomingNonSquare(ratio < 0.86 || ratio > 1.18);
      }
      setFailedIncomingUrl('');
      setReadyIncoming(incomingArt);
    };
    const markFailed = () => {
      if (cancelled || seq !== incomingSeqRef.current) return;
      setFailedIncomingUrl(incomingArt);
      setReadyIncoming('');
    };

    if (typeof img.decode === 'function') {
      img.decode().then(markReady).catch(() => {
        if (img.complete && img.naturalWidth > 0) markReady();
        else markFailed();
      });
    } else {
      img.onload = markReady;
      img.onerror = markFailed;
    }
    return () => {
      cancelled = true;
    };
  }, [incomingArt, displayedPrimary]);

  const showPrimary = Boolean(displayedPrimary) && failedPrimaryUrl !== displayedPrimary;
  const showIncoming =
    Boolean(readyIncoming) &&
    failedIncomingUrl !== readyIncoming &&
    isTransitionActive;

  // Frame styling adapts gently to active transition without distorting artwork colors
  const primaryOpacity = showIncoming ? Math.max(0, 1 - swapProgress) : 1;
  const incomingOpacity = showIncoming ? swapProgress : 0;
  const artFxOpacity =
    isTransitionActive &&
    (transitionType === 'manuscript' || transitionType === 'embers' || transitionType === 'monsoon')
      ? handoverMask * 0.58
      : isInstrumental
        ? 0.22
        : 0;

  return (
    <div
      className={`${styles.artworkSlot} ${isInstrumental ? styles.artworkSlotInstrumental : ''} ${isMehfil ? styles.artworkSlotMehfil : ''}`}
      data-art-fx={isInstrumental ? 'instrumental' : isTransitionActive ? transitionType : 'rest'}
    >
      <div
        ref={frameRef}
        className={styles.brassFrame}
        style={{
          ['--daastaan-art-fx' as string]: artFxOpacity.toFixed(3),
        }}
      >
        <div className={styles.brassInnerRim}>
          <div className={styles.artworkViewport}>
            {showPrimary ? (
              <img
                src={displayedPrimary}
                alt={trackTitle ? `${trackTitle} artwork` : 'Album artwork'}
                draggable={false}
                className={`${styles.artworkImg} ${primaryNonSquare ? styles.artworkImgContain : ''}`}
                style={{ opacity: primaryOpacity }}
                onError={() => setFailedPrimaryUrl(displayedPrimary)}
              />
            ) : (
              <div className={styles.frameFallback}>
                <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.65 }} aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M6 12c0-1.7.7-3.2 1.8-4.2" />
                  <circle cx="12" cy="12" r="2" />
                  <path d="M18 12c0 1.7-.7 3.2-1.8 4.2" />
                </svg>
                <span className="mt-2 text-[10px] tracking-[0.2em] uppercase opacity-75">
                  Daastaan
                </span>
              </div>
            )}

            {showIncoming && (
              <img
                src={readyIncoming}
                alt=""
                aria-hidden="true"
                draggable={false}
                className={`${styles.artworkImg} ${incomingNonSquare ? styles.artworkImgContain : ''}`}
                style={{ opacity: incomingOpacity }}
                onError={() => setFailedIncomingUrl(readyIncoming)}
              />
            )}

            <div className={styles.artworkDispersion} aria-hidden="true" />
            <div ref={sheenOffsetRef} className={styles.artworkSheen} aria-hidden="true" />
          </div>
        </div>

        {/* Engraved Antique Brass Corner Medallions & Filigree Edge */}
        <svg
          viewBox="0 0 220 220"
          preserveAspectRatio="none"
          className={styles.frameSvgOverlay}
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="4"
            width="212"
            height="212"
            stroke="rgba(226,190,126,0.45)"
            strokeWidth="0.9"
          />
          <rect
            x="8"
            y="8"
            width="204"
            height="204"
            stroke="rgba(22,14,6,0.58)"
            strokeWidth="0.8"
          />
          <path d="M4 22 L12 22 L22 12 L22 4" stroke="rgba(242,211,150,0.68)" strokeWidth="1.2" />
          <path d="M216 22 L208 22 L198 12 L198 4" stroke="rgba(242,211,150,0.68)" strokeWidth="1.2" />
          <path d="M4 198 L12 198 L22 208 L22 216" stroke="rgba(242,211,150,0.68)" strokeWidth="1.2" />
          <path d="M216 198 L208 198 L198 208 L198 216" stroke="rgba(242,211,150,0.68)" strokeWidth="1.2" />
          <path d="M98 4 L110 1 L122 4" stroke="rgba(242,211,150,0.62)" strokeWidth="1.1" />
          <path d="M98 216 L110 219 L122 216" stroke="rgba(242,211,150,0.62)" strokeWidth="1.1" />
        </svg>
      </div>

      {trackTitle && (
        <div className={styles.artworkCaption}>
          <div className={styles.artworkTitle}>{trackTitle}</div>
          {trackArtist && <div className={styles.artworkArtist}>{trackArtist}</div>}
        </div>
      )}
    </div>
  );
});

export default DaastaanArtworkFrame;
