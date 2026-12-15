'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { getThemeFlowDirector, type ArtworkTransitionStyle } from '@/engine/flow';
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
 * 60 FPS GPU-composited Theme-Native Artwork Metamorphosis Stage.
 * Renders outgoing and incoming covers simultaneously across ACT I–III without React re-renders,
 * driving theme-specific masks, perspective pivots, thermal exposure, or eclipse fades directly via refs.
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
  const spec = getThemeFlowDirector(mode);
  const styleKind: ArtworkTransitionStyle = spec.artworkStyle;

  const outSrc = displayedTrack.albumArt || '';
  const rawInSrc =
    flowVisual.incomingAlbumArt && flowVisual.incomingAlbumArt !== outSrc
      ? flowVisual.incomingAlbumArt
      : '';

  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const outLayerRef = useRef<HTMLDivElement | null>(null);
  const inLayerRef = useRef<HTMLDivElement | null>(null);
  const fxOverlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const outEl = outLayerRef.current;
      const inEl = inLayerRef.current;
      const fxEl = fxOverlayRef.current;
      if (!outEl) return;

      const d = frame.depart;
      const b = frame.blend;
      const a = frame.arrive;
      const intensity = frame.intensityScalar;
      const variant = frame.variantIndex;
      const hasIn = Boolean(rawInSrc);

      if (!frame.isActive || prefersReducedMotion) {
        const simpleOutOp = hasIn && frame.phase === 'blending' ? 1 - b : 1;
        const simpleInOp = hasIn && frame.phase === 'blending' ? b : 0;
        outEl.style.opacity = String(simpleOutOp);
        outEl.style.transform = 'translate3d(0,0,0) scale(1)';
        outEl.style.clipPath = 'none';
        outEl.style.filter = '';
        if (inEl) {
          inEl.style.opacity = String(simpleInOp);
          inEl.style.transform = 'translate3d(0,0,0) scale(1)';
          inEl.style.clipPath = 'none';
          inEl.style.filter = '';
        }
        if (fxEl) fxEl.style.opacity = '0';
        return;
      }

      const dirSign = variant % 2 === 0 ? 1 : -1;

      switch (styleKind) {
        case 'celestial-warp': {
          // STELLAR: Outgoing dissolves into starfield center; incoming emerges from cosmic distance
          const warp = 0.14 * intensity;
          const outScale = 1 - d * 0.04 * intensity - b * warp;
          const inScale = 0.84 + b * 0.14 + a * 0.02;
          outEl.style.opacity = (1 - b).toFixed(4);
          outEl.style.transform = `translate3d(${(dirSign * b * 14).toFixed(1)}px, 0, 0) scale(${outScale.toFixed(4)})`;
          outEl.style.clipPath =
            b > 0.01 ? `circle(${((1 - b * 0.92) * 78).toFixed(1)}% at 50% 50%)` : 'none';
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.pow(b, 0.85).toFixed(4) : '0';
            inEl.style.transform = `translate3d(${(-dirSign * (1 - b) * 16).toFixed(1)}px, 0, 0) scale(${inScale.toFixed(4)})`;
            inEl.style.clipPath = `circle(${(18 + b * 66).toFixed(1)}% at 50% 50%)`;
          }
          break;
        }
        case 'botanical-reclaim': {
          // FLORA: Dark botanical iris softly obscures edges on departure, parting cleanly onto incoming cover
          const reclaimPct = 76 - d * 12 - b * 64;
          outEl.style.opacity = (1 - Math.pow(b, 1.15) - d * 0.12).toFixed(4);
          outEl.style.transform = `scale(${(1 + d * 0.018 + b * 0.03).toFixed(4)})`;
          outEl.style.clipPath = `ellipse(${Math.max(4, reclaimPct).toFixed(1)}% ${Math.max(4, reclaimPct * 0.94).toFixed(1)}% at 50% 48%)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.min(1, b * 1.12).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.95 + b * 0.05).toFixed(4)})`;
            inEl.style.clipPath = `ellipse(${(14 + b * 66).toFixed(1)}% ${(14 + b * 66).toFixed(1)}% at 50% 48%)`;
          }
          break;
        }
        case 'negative-space-eclipse': {
          // VOID: Slow austere dimming into pure silence, razor-thin hairline at midpoint, calm emergence
          const blackout = Math.sin(b * Math.PI);
          outEl.style.opacity = Math.max(0, 1 - d * 0.35 - b * 1.35).toFixed(4);
          outEl.style.transform = `scale(${(1 - b * 0.04).toFixed(4)})`;
          if (inEl) {
            const lateReveal = Math.max(0, (b - 0.36) / 0.64);
            inEl.style.opacity = hasIn ? (lateReveal * 0.92 + a * 0.08).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.965 + lateReveal * 0.035).toFixed(4)})`;
          }
          if (fxEl) {
            fxEl.style.opacity = blackout.toFixed(4);
            fxEl.style.transform = `scaleX(${(0.18 + blackout * 0.82).toFixed(3)})`;
          }
          break;
        }
        case 'crt-scan-slice': {
          // GHOST: Raster horizontal scan wipe
          const wipePct = Math.round(b * 100);
          outEl.style.opacity = (1 - d * 0.1 - b * 0.4).toFixed(4);
          outEl.style.clipPath = `inset(${wipePct}% 0 0 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '0.92' : '0';
            inEl.style.clipPath = `inset(0 0 ${Math.max(0, 100 - wipePct)}% 0)`;
          }
          break;
        }
        case 'editorial-shutter': {
          // AXIOM: Modular column or vertical shutter wipe
          const p = Math.round(b * 100);
          outEl.style.opacity = (1 - b * 0.25).toFixed(4);
          outEl.style.clipPath =
            variant % 2 === 0 ? `inset(0 ${p}% 0 0)` : `inset(0 0 ${p}% 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '1' : '0';
            inEl.style.clipPath =
              variant % 2 === 0 ? `inset(0 0 0 ${100 - p}%)` : `inset(${100 - p}% 0 0 0)`;
          }
          break;
        }
        case 'vinyl-sleeve-pivot': {
          // EUPHONIA: Gentle deck sleeve Y-tilt + swap across spotlight midpoint
          const pivotOut = b * dirSign * 78;
          const pivotIn = (1 - b) * -dirSign * 78;
          outEl.style.opacity = (b < 0.55 ? 1 - b * 1.4 : 0).toFixed(4);
          outEl.style.transform = `perspective(900px) rotateY(${pivotOut.toFixed(1)}deg) translate3d(${(dirSign * -b * 28).toFixed(1)}px, 0, 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn && b > 0.35 ? Math.min(1, (b - 0.35) / 0.65).toFixed(4) : '0';
            inEl.style.transform = `perspective(900px) rotateY(${pivotIn.toFixed(1)}deg) translate3d(${(-dirSign * (1 - b) * 28).toFixed(1)}px, 0, 0)`;
          }
          break;
        }
        case 'thermal-cool-bloom': {
          // PYRAXIS: Outgoing cools into midnight violet, incoming blooms with radiant warmth
          outEl.style.opacity = (1 - b).toFixed(4);
          outEl.style.filter = `brightness(${(1 - b * 0.45).toFixed(2)}) saturate(${(1 - b * 0.5).toFixed(2)})`;
          outEl.style.transform = `scale(${(1 + d * 0.02 - b * 0.05).toFixed(4)})`;
          if (inEl) {
            inEl.style.opacity = hasIn ? b.toFixed(4) : '0';
            inEl.style.filter = `brightness(${(0.65 + b * 0.35 + a * 0.08).toFixed(2)}) contrast(1.08)`;
            inEl.style.transform = `scale(${(0.95 + b * 0.05).toFixed(4)})`;
          }
          break;
        }
        case 'photocopier-halftone': {
          // ECHO: Paper sheet feed + exposure bar mask
          const feedPct = Math.round(b * 100);
          outEl.style.opacity = (1 - b * 0.3).toFixed(4);
          outEl.style.transform = `translate3d(0, ${(-b * 14).toFixed(1)}px, 0)`;
          outEl.style.clipPath = `inset(${feedPct}% 0 0 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? '1' : '0';
            inEl.style.transform = `translate3d(0, ${((1 - b) * 14).toFixed(1)}px, 0)`;
            inEl.style.clipPath = `inset(0 0 ${Math.max(0, 100 - feedPct)}% 0)`;
          }
          break;
        }
        case 'horizon-veil': {
          // DREAM (Overworld): Soft lateral twilight mist sweep
          outEl.style.opacity = (1 - b).toFixed(4);
          outEl.style.transform = `translate3d(${(dirSign * -b * 22).toFixed(1)}px, 0, 0)`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.min(1, b * 1.15).toFixed(4) : '0';
            inEl.style.transform = `translate3d(${(dirSign * (1 - b) * 22).toFixed(1)}px, 0, 0)`;
          }
          break;
        }
        case 'depth-refocus': {
          // DEPTH: Gentle Z rack-focus drift
          outEl.style.opacity = (1 - b).toFixed(4);
          outEl.style.transform = `scale(${(1 + b * 0.09).toFixed(4)})`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.pow(b, 0.9).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.92 + b * 0.08).toFixed(4)})`;
          }
          break;
        }
        default: {
          // UNSENT: Quiet late-night portrait cross-expose
          outEl.style.opacity = (1 - d * 0.14 - b * 0.88).toFixed(4);
          outEl.style.transform = `scale(${(1 - b * 0.03).toFixed(4)})`;
          if (inEl) {
            inEl.style.opacity = hasIn ? Math.pow(b, 0.85).toFixed(4) : '0';
            inEl.style.transform = `scale(${(0.97 + b * 0.03).toFixed(4)})`;
          }
        }
      }
    });
  }, [prefersReducedMotion, rawInSrc, styleKind]);

  const showFallback = !outSrc || Boolean(failedUrls[outSrc]);
  const showIncoming = Boolean(rawInSrc) && !failedUrls[rawInSrc];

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
            src={outSrc}
            alt={alt}
            crossOrigin="anonymous"
            draggable={false}
            onError={() => setFailedUrls((prev) => ({ ...prev, [outSrc]: true }))}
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
            src={rawInSrc}
            alt=""
            crossOrigin="anonymous"
            draggable={false}
            onError={() => setFailedUrls((prev) => ({ ...prev, [rawInSrc]: true }))}
            className={imgClassName}
            style={imgStyle}
          />
        </div>
      )}

      {styleKind === 'negative-space-eclipse' && (
        <div
          ref={fxOverlayRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
          style={{ opacity: 0 }}
        />
      )}
    </div>
  );
}

export default FlowArtworkMorph;
