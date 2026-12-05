'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import {
  buildSvgTakeoverScene,
  FLORA_PALETTE,
  type BotanicalDepth,
  type HudRect,
  type RoseVariant,
  type SvgVineSpec,
} from './floraComposition';
import {
  FLORA_CLUSTER_LEAF_SPRITE,
  pickFloraLeafSprite,
  pickFloraRoseSprite,
  preloadAllFloraSprites,
} from './floraAssets';

function hashStrSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function WebpCobaltLeaf({
  x,
  y,
  angleDeg,
  scale,
  delayMs,
  dark,
  reduced,
  spriteKey,
  preferCluster,
}: {
  x: number;
  y: number;
  angleDeg: number;
  scale: number;
  delayMs: number;
  dark?: boolean;
  reduced: boolean;
  spriteKey: number;
  preferCluster?: boolean;
}) {
  const sprite = preferCluster ? FLORA_CLUSTER_LEAF_SPRITE : pickFloraLeafSprite(spriteKey);
  const targetH = (preferCluster ? 74 : 44) * scale;
  const targetW = (sprite.w / sprite.h) * targetH;
  const ox = -sprite.anchorX * targetW;
  const oy = -sprite.anchorY * targetH;
  const rotateDeg = angleDeg - sprite.naturalAngleDeg;
  const opacity = dark ? 0.62 : 0.94;
  const filter = dark ? 'brightness(0.72) contrast(1.08)' : 'drop-shadow(0 3px 6px rgba(0, 0, 0, 0.85))';

  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rotateDeg.toFixed(1)})`}>
      <g
        style={{
          transformOrigin: '0px 0px',
          animation: reduced
            ? 'none'
            : `flora-leaf-unfold 620ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms both, flora-ambient-sway 11s ease-in-out ${delayMs + 1500}ms infinite`,
        }}
      >
        <image
          href={sprite.src}
          x={ox.toFixed(1)}
          y={oy.toFixed(1)}
          width={targetW.toFixed(1)}
          height={targetH.toFixed(1)}
          preserveAspectRatio="xMidYMid meet"
          opacity={opacity}
          style={{ filter }}
        />
      </g>
    </g>
  );
}

/**
 * Botanical Rose WebP Layer — replaces simplistic vector circles/petals with
 * separated, recolored, museum-grade Redouté & woodcut rose engravings anchored
 * onto the growing procedural SVG stems.
 */
function WebpBotanicalRose({
  x,
  y,
  radius,
  rotDeg,
  delayMs,
  variant,
  depth,
  reduced,
  spriteKey,
}: {
  x: number;
  y: number;
  radius: number;
  rotDeg: number;
  delayMs: number;
  variant: RoseVariant;
  depth: BotanicalDepth;
  reduced: boolean;
  spriteKey: number;
}) {
  const sprite = pickFloraRoseSprite(variant, spriteKey);
  // Size proportionally to botanical role so hero Cluster 2 blooms carry presence without crowding lyrics
  const baseScale = variant === 'full' ? 2.65 : variant === 'half' ? 2.55 : 2.35;
  const maxSide = radius * baseScale;
  const aspect = sprite.w / sprite.h;
  const targetW = aspect >= 1 ? maxSide : maxSide * aspect;
  const targetH = aspect >= 1 ? maxSide / aspect : maxSide;
  const ox = -sprite.anchorX * targetW;
  const oy = -sprite.anchorY * targetH;

  const depthOpacity = depth === 'recessed' ? 0.68 : depth === 'main' ? 0.96 : 1;
  const filter =
    depth === 'foreground'
      ? 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.94))'
      : depth === 'recessed'
        ? 'brightness(0.76) contrast(1.06)'
        : 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.88))';

  // For 'bud' and 'half' orient along stem tip; for full blooms apply gentle organic tilt
  const appliedRot = variant === 'full' ? rotDeg : rotDeg * 0.65;

  return (
    <g
      transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${appliedRot.toFixed(1)})`}
      opacity={depthOpacity}
    >
      <g
        style={{
          transformOrigin: '0px 0px',
          animation: reduced
            ? 'none'
            : `flora-petal-bloom 880ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms both, flora-ambient-sway 13s ease-in-out ${delayMs + 1700}ms infinite`,
        }}
      >
        <image
          href={sprite.src}
          x={ox.toFixed(1)}
          y={oy.toFixed(1)}
          width={targetW.toFixed(1)}
          height={targetH.toFixed(1)}
          preserveAspectRatio="xMidYMid meet"
          style={{ filter }}
        />
      </g>
    </g>
  );
}

function SvgVineCluster({
  vines,
  gradPrefix,
  reduced,
}: {
  vines: SvgVineSpec[];
  gradPrefix: string;
  reduced: boolean;
}) {
  return (
    <>
      {vines.map((v) => {
        const clipId = `${gradPrefix}-clip-${v.id}`;
        const opacity = v.depth === 'recessed' ? 0.68 : v.depth === 'main' ? 0.94 : 1;
        const vineSeed = hashStrSeed(v.id);
        return (
          <g key={v.id} opacity={opacity}>
            {/* Reveal tapered procedural stem progressively using animated SVG path-length mask */}
            <defs>
              <mask id={clipId}>
                <path
                  d={v.d}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={v.width * 3.5}
                  strokeLinecap="round"
                  style={
                    reduced
                      ? undefined
                      : {
                          strokeDasharray: v.lengthEstimate,
                          strokeDashoffset: v.lengthEstimate,
                          animation: `flora-vine-draw ${v.durMs}ms cubic-bezier(0.22, 1, 0.36, 1) ${v.delayMs}ms forwards`,
                        }
                  }
                />
              </mask>
            </defs>

            <g mask={`url(#${clipId})`}>
              <path d={v.taperedD} fill={v.depth === 'recessed' ? FLORA_PALETTE.vineShadow : FLORA_PALETTE.vineMuted} />
              <path
                d={v.d}
                fill="none"
                stroke={FLORA_PALETTE.vineHighlight}
                strokeWidth={Math.max(0.55, v.width * 0.28)}
                strokeLinecap="round"
                opacity="0.45"
              />
            </g>

            {/* Irregular curling SVG tendrils */}
            {v.tendrils.map((td, idx) => (
              <path
                key={`${v.id}-tendril-${idx}`}
                d={td.d}
                fill="none"
                stroke={v.depth === 'recessed' ? FLORA_PALETTE.vineShadow : FLORA_PALETTE.vineMuted}
                strokeWidth="0.95"
                strokeLinecap="round"
                style={
                  reduced
                    ? undefined
                    : {
                        strokeDasharray: td.len,
                        strokeDashoffset: td.len,
                        animation: `flora-vine-draw 640ms cubic-bezier(0.22, 1, 0.36, 1) ${td.delayMs}ms forwards`,
                      }
                }
              />
            ))}

            {/* Separated cobalt-blue engraved leaves unfolding directly from vine stem coordinates */}
            {v.leaves.map((lf, idx) => (
              <WebpCobaltLeaf
                key={`${v.id}-leaf-${idx}`}
                x={lf.x}
                y={lf.y}
                angleDeg={lf.angleDeg}
                scale={lf.scale}
                delayMs={lf.delayMs}
                dark={lf.dark ?? v.depth === 'recessed'}
                reduced={reduced}
                spriteKey={vineSeed + idx * 17}
                preferCluster={(v.id === 'cluster2-hero' && idx === 1) || (v.id === 'logo-bg-crown' && idx === 0)}
              />
            ))}

            {/* Separated crimson/burgundy botanical roses & buds at vine termini */}
            {v.rose && (
              <WebpBotanicalRose
                x={v.rose.x}
                y={v.rose.y}
                radius={v.rose.radius}
                rotDeg={v.rose.rotDeg}
                delayMs={v.rose.delayMs}
                variant={v.rose.variant}
                depth={v.depth}
                reduced={reduced}
                spriteKey={vineSeed + 97}
              />
            )}
          </g>
        );
      })}
    </>
  );
}

export function FloraTakeoverOverlay({ seed }: { seed: number }) {
  const reduced = useReducedMotion() ?? false;
  const gradPrefix = useId().replace(/:/g, '');
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const trackId = usePlayerStore((s) => s.currentTrack.id);
  const [viewport, setViewport] = useState<{
    w: number;
    h: number;
    rects: { dock?: HudRect | null; topPill?: HudRect | null; upNext?: HudRect | null; logo?: HudRect | null };
  }>({ w: 0, h: 0, rects: {} });

  useEffect(() => {
    preloadAllFloraSprites();
  }, []);

  useEffect(() => {
    const readRect = (sel: string, minH = 10): HudRect | null => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < minH) return null;
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };

    const measure = () => {
      const nextDock = readRect('[data-flora-hud="dock"]');
      const nextTop = readRect('[data-flora-hud="top-pill"]');
      const nextUp = readRect('[aria-label="Up Next"]');
      const nextLogo = readRect('[data-flora-hud="logo"]', 8);
      setViewport((prev) => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (
          prev.w === w &&
          prev.h === h &&
          Math.round(prev.rects.dock?.left ?? -1) === Math.round(nextDock?.left ?? -1) &&
          Math.round(prev.rects.dock?.width ?? -1) === Math.round(nextDock?.width ?? -1) &&
          Math.round(prev.rects.topPill?.left ?? -1) === Math.round(nextTop?.left ?? -1) &&
          Math.round(prev.rects.upNext?.left ?? -1) === Math.round(nextUp?.left ?? -1) &&
          Math.round(prev.rects.logo?.left ?? -1) === Math.round(nextLogo?.left ?? -1)
        ) {
          return prev;
        }
        return { w, h, rects: { dock: nextDock, topPill: nextTop, upNext: nextUp, logo: nextLogo } };
      });
    };

    measure();
    const t1 = window.setTimeout(measure, 380);
    const t2 = window.setTimeout(measure, 1100);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
    };
  }, [isPlaying, trackId, isHudVisible]);

  const { bgVines, fgVines } = useMemo(() => {
    if (!viewport.w || !viewport.h) return { bgVines: [], fgVines: [] };
    const all = buildSvgTakeoverScene(viewport.w, viewport.h, viewport.rects, seed);
    return {
      bgVines: all.filter((v) => v.layer === 'bg'),
      fgVines: all.filter((v) => v.layer === 'fg'),
    };
  }, [viewport, seed]);

  if (!viewport.w || !viewport.h) return null;

  return (
    <>
      <style>{`
        @keyframes flora-vine-draw {
          to { stroke-dashoffset: 0; }
        }
        @keyframes flora-leaf-unfold {
          0% { opacity: 0; transform: scale(0.08) rotate(-14deg); }
          100% { opacity: 1; transform: scale(1) rotate(0deg); }
        }
        @keyframes flora-petal-bloom {
          0% { opacity: 0; transform: scale(0.24) rotate(-12deg); }
          100% { opacity: 1; transform: scale(1) rotate(0deg); }
        }
        @keyframes flora-ambient-sway {
          0%, 100% { transform: rotate(-0.85deg); }
          50% { transform: rotate(0.85deg); }
        }
      `}</style>

      {/* Layer 3: Recessed background SVG stems + botanical WebP foliage/buds behind HUD and lyrics */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        className="fixed inset-0 z-[2] w-screen h-screen pointer-events-none select-none overflow-visible"
      >
        <SvgVineCluster vines={bgVines} gradPrefix={`${gradPrefix}bg`} reduced={reduced} />
      </svg>

      {/* Layer 5: Foreground reclaimed architectural SVG vines + WebP blooms overlapping outer UI borders */}
      {typeof document !== 'undefined' &&
        createPortal(
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${viewport.w} ${viewport.h}`}
            style={{ opacity: isHudVisible ? 1 : 0, transition: 'opacity 320ms ease' }}
            className="fixed inset-0 z-[52] w-screen h-screen pointer-events-none select-none overflow-visible"
          >
            <SvgVineCluster vines={fgVines} gradPrefix={`${gradPrefix}fg`} reduced={reduced} />
          </svg>,
          document.body
        )}
    </>
  );
}
