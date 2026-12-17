'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { subscribeFlowVisualFrame, useThemeTransition } from '../ThemeTransitionOrchestrator';

export interface FlowArtworkMorphProps {
  mode: VisualizerMode;
  className?: string;
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
  alt?: string;
  fallbackClassName?: string;
}

/**
 * Continuous 60 FPS Dual-Slot Artwork Dissolve across ALL 11 GATEKEEP themes
 * (zero ugly oval/circle stencils, zero handover snaps).
 */
export function FlowArtworkMorph({
  mode,
  className = '',
  imgClassName = 'w-full h-full object-cover',
  imgStyle,
  alt = '',
  fallbackClassName = '',
}: FlowArtworkMorphProps) {
  const { displayedTrack, flowVisual } = useThemeTransition();
  const prefersReducedMotion = useReducedMotion() ?? false;

  const liveOutUrl = flowVisual.outgoingAlbumArt || displayedTrack.albumArt || '';
  const liveInUrl = flowVisual.incomingAlbumArt || '';

  const [slotUrls, setSlotUrls] = useState<{ out: string; in: string }>({
    out: liveOutUrl,
    in: liveInUrl && liveInUrl !== liveOutUrl ? liveInUrl : '',
  });
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const isTransitionActive =
      flowVisual.phase === 'departing' ||
      flowVisual.phase === 'blending' ||
      flowVisual.phase === 'arriving';

    setSlotUrls((prev) => {
      if (!isTransitionActive) {
        const nextOut = displayedTrack.albumArt || liveOutUrl;
        const nextIn = liveInUrl && liveInUrl !== nextOut ? liveInUrl : '';
        if (prev.out === nextOut && prev.in === nextIn) return prev;
        return { out: nextOut, in: nextIn };
      }
      const nextOut = prev.out || liveOutUrl;
      const candidateIn = liveInUrl || displayedTrack.albumArt || '';
      const nextIn = candidateIn && candidateIn !== nextOut ? candidateIn : prev.in;
      if (prev.out === nextOut && prev.in === nextIn) return prev;
      return { out: nextOut, in: nextIn };
    });
  }, [displayedTrack.albumArt, flowVisual.phase, liveInUrl, liveOutUrl]);

  const outLayerRef = useRef<HTMLDivElement | null>(null);
  const inLayerRef = useRef<HTMLDivElement | null>(null);
  const fxOverlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const outEl = outLayerRef.current;
      const inEl = inLayerRef.current;
      const fxEl = fxOverlayRef.current;
      if (!outEl) return;

      const hasIn = Boolean(inEl);
      if (!hasIn || !frame.isActive || prefersReducedMotion) {
        const settled = frame.phase === 'arriving' && hasIn;
        outEl.style.opacity = settled ? '0' : '1';
        outEl.style.transform = 'translate3d(0,0,0) scale(1)';
        outEl.style.clipPath = 'none';
        outEl.style.filter = '';
        if (inEl) {
          inEl.style.opacity = settled ? '1' : '0';
          inEl.style.transform = 'translate3d(0,0,0) scale(1)';
          inEl.style.clipPath = 'none';
          inEl.style.filter = '';
        }
        if (fxEl) fxEl.style.opacity = '0';
        return;
      }

      const bRaw = frame.phase === 'arriving' ? 1 : frame.blend;
      const b = bRaw * bRaw * (3 - 2 * bRaw);
      const d = frame.depart;
      const a = frame.arrive;
      const variant = frame.variantIndex;
      const intensity = frame.intensityScalar;
      const dirSign = variant % 2 === 0 ? 1 : -1;

      switch (mode) {
        case 'constellation': {
          const outGlowFade = Math.max(0, 1 - Math.pow(b, 0.85) - d * 0.08);
          outEl.style.opacity = hasIn ? outGlowFade.toFixed(4) : '1';
          outEl.style.transform = `translate3d(${(dirSign * b * 10 * intensity).toFixed(1)}px, 0, 0) scale(${(1 - d * 0.025 - b * 0.12).toFixed(4)})`;
          outEl.style.filter = b > 0.02 ? `brightness(${(1 + b * 0.35).toFixed(2)}) blur(${(b * 3.2).toFixed(1)}px)` : '';
          outEl.style.clipPath = 'none';
          if (inEl) {
            const inCurve = Math.max(0, Math.min(1, (b - 0.14) / 0.86));
            const easeIn = inCurve * inCurve * (3 - 2 * inCurve);
            inEl.style.opacity = hasIn ? (frame.phase === 'arriving' ? 1 : easeIn).toFixed(4) : '0';
            inEl.style.transform = `translate3d(${(-dirSign * (1 - easeIn) * 10).toFixed(1)}px, 0, 0) scale(${(0.88 + easeIn * 0.12).toFixed(4)})`;
            inEl.style.filter = easeIn < 0.98 ? `blur(${((1 - easeIn) * 4).toFixed(1)}px)` : '';
            inEl.style.clipPath = 'none';
          }
          break;
        }
        case 'type-garden': {
          const outFade = Math.max(0, 1 - Math.pow(b, 0.92) - d * 0.10);
          outEl.style.opacity = hasIn ? outFade.toFixed(4) : '1';
          outEl.style.transform = `scale(${(1 + d * 0.015 + b * 0.045).toFixed(4)})`;
          outEl.style.filter = b > 0.02 ? `brightness(${(1 - Math.sin(b * Math.PI) * 0.32).toFixed(2)}) blur(${(b * 2.5).toFixed(1)}px)` : '';
          outEl.style.clipPath = 'none';
          if (inEl) {
            const bloomT = Math.max(0, Math.min(1, (b - 0.18) / 0.82));
            const easeBloom = bloomT * bloomT * (3 - 2 * bloomT);
            inEl.style.opacity = hasIn ? (frame.phase === 'arriving' ? 1 : easeBloom).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.95 + easeBloom * 0.05).toFixed(4)})`;
            inEl.style.filter = easeBloom < 0.98 ? `brightness(${(0.75 + easeBloom * 0.25).toFixed(2)}) blur(${((1 - easeBloom) * 2.8).toFixed(1)}px)` : '';
            inEl.style.clipPath = 'none';
          }
          break;
        }
        case 'void': {
          const outSink = Math.max(0, 1 - d * 0.35 - Math.min(1, b * 1.48));
          outEl.style.opacity = hasIn ? outSink.toFixed(4) : '1';
          outEl.style.transform = `scale(${(1 - b * 0.035).toFixed(4)})`;
          outEl.style.clipPath = 'none';
          if (inEl) {
            const lateReveal = frame.phase === 'arriving' ? 1 : Math.max(0, Math.min(1, (b - 0.42) / 0.58));
            const smoothLate = lateReveal * lateReveal * (3 - 2 * lateReveal);
            inEl.style.opacity = hasIn ? smoothLate.toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.97 + smoothLate * 0.03).toFixed(4)})`;
            inEl.style.clipPath = 'none';
          }
          if (fxEl) {
            const blackout = frame.phase === 'arriving' ? (1 - a) * 0.4 : Math.sin(b * Math.PI);
            fxEl.style.opacity = blackout.toFixed(4);
            fxEl.style.transform = `scaleX(${(0.2 + blackout * 0.8).toFixed(3)})`;
          }
          break;
        }
        case 'js-terminal': {
          const wipePct = Math.round(b * 100);
          outEl.style.opacity = hasIn ? (1 - d * 0.08 - b * 0.35).toFixed(4) : '1';
          outEl.style.clipPath = `inset(${wipePct}% 0 0 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '0.92' : '0';
            inEl.style.clipPath = `inset(0 0 ${Math.max(0, 100 - wipePct)}% 0)`;
          }
          break;
        }
        case 'swiss-editorial': {
          const p = Math.round(b * 100);
          outEl.style.opacity = hasIn ? (1 - b * 0.25).toFixed(4) : '1';
          outEl.style.clipPath = variant % 2 === 0 ? `inset(0 ${p}% 0 0)` : `inset(0 0 ${p}% 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '1' : '0';
            inEl.style.clipPath = variant % 2 === 0 ? `inset(0 0 0 ${100 - p}%)` : `inset(${100 - p}% 0 0 0)`;
          }
          break;
        }
        case 'spotify-card-3d': {
          const pivotOut = b * dirSign * 64;
          const pivotIn = (1 - b) * -dirSign * 64;
          outEl.style.opacity = hasIn ? (b < 0.62 ? 1 - b * 1.35 : 0).toFixed(4) : '1';
          outEl.style.transform = `perspective(900px) rotateY(${pivotOut.toFixed(1)}deg)`;
          if (inEl) {
            inEl.style.opacity = hasIn && b > 0.32 ? Math.min(1, (b - 0.32) / 0.68).toFixed(4) : '0';
            inEl.style.transform = `perspective(900px) rotateY(${pivotIn.toFixed(1)}deg)`;
          }
          break;
        }
        case 'xerox-89': {
          const feedPct = Math.round(b * 100);
          outEl.style.opacity = hasIn ? (1 - b * 0.3).toFixed(4) : '1';
          outEl.style.transform = `translate3d(0, ${(-b * 12).toFixed(1)}px, 0)`;
          outEl.style.clipPath = `inset(${feedPct}% 0 0 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '1' : '0';
            inEl.style.transform = `translate3d(0, ${((1 - b) * 12).toFixed(1)}px, 0)`;
            inEl.style.clipPath = `inset(0 0 ${Math.max(0, 100 - feedPct)}% 0)`;
          }
          break;
        }
        case 'thermal-flir': {
          outEl.style.opacity = hasIn ? (1 - b).toFixed(4) : '1';
          outEl.style.filter = `brightness(${(1 - b * 0.4).toFixed(2)}) saturate(${(1 - b * 0.45).toFixed(2)})`;
          if (inEl) {
            inEl.style.opacity = hasIn ? b.toFixed(4) : '0';
            inEl.style.filter = `brightness(${(0.7 + b * 0.3).toFixed(2)})`;
          }
          break;
        }
        case 'overworld': {
          outEl.style.opacity = hasIn ? (1 - b).toFixed(4) : '1';
          outEl.style.transform = `translate3d(${(dirSign * -b * 14).toFixed(1)}px, 0, 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.min(1, b * 1.1).toFixed(4) : '0';
            inEl.style.transform = `translate3d(${(dirSign * (1 - b) * 14).toFixed(1)}px, 0, 0)`;
          }
          break;
        }
        case 'depth-flow': {
          outEl.style.opacity = hasIn ? (1 - b).toFixed(4) : '1';
          outEl.style.transform = `scale(${(1 + b * 0.07).toFixed(4)})`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.pow(b, 0.9).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.93 + b * 0.07).toFixed(4)})`;
          }
          break;
        }
        default: {
          // UNSENT & neutral
          outEl.style.opacity = hasIn ? Math.max(0, 1 - d * 0.14 - Math.min(1, b * 1.05)).toFixed(4) : '1';
          outEl.style.transform = `scale(${(1 - b * 0.03).toFixed(4)})`;
          if (inEl) {
            const expose = frame.phase === 'arriving' ? 1 : Math.max(0, Math.min(1, (b - 0.15) / 0.85));
            inEl.style.opacity = hasIn ? (expose * expose * (3 - 2 * expose)).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.97 + expose * 0.03).toFixed(4)})`;
          }
        }
      }
    });
  }, [mode, prefersReducedMotion, slotUrls.in]);

  const showFallback = !slotUrls.out || Boolean(failedUrls[slotUrls.out]);
  const showIncoming = Boolean(slotUrls.in) && !failedUrls[slotUrls.in];

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={outLayerRef} className="absolute inset-0 w-full h-full will-change-transform">
        {showFallback ? (
          <div
            className={`w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/30 ${fallbackClassName}`}
          >
            <Disc3 className="w-1/3 h-1/3 opacity-40" />
          </div>
        ) : (
          <img
            src={slotUrls.out}
            alt={alt}
            crossOrigin="anonymous"
            draggable={false}
            onError={() => setFailedUrls((prev) => ({ ...prev, [slotUrls.out]: true }))}
            className={imgClassName}
            style={imgStyle}
          />
        )}
      </div>

      {showIncoming && (
        <div
          ref={inLayerRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none will-change-transform"
          style={{ opacity: 0 }}
        >
          <img
            src={slotUrls.in}
            alt=""
            crossOrigin="anonymous"
            draggable={false}
            onError={() => setFailedUrls((prev) => ({ ...prev, [slotUrls.in]: true }))}
            className={imgClassName}
            style={imgStyle}
          />
        </div>
      )}

      {mode === 'void' && (
        <div
          ref={fxOverlayRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
          style={{ opacity: 0 }}
        />
      )}
    </div>
  );
}

export default FlowArtworkMorph;
