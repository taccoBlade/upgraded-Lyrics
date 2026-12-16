'use client';

import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useOwnerCollection } from '@/components/owner/OwnerThemes';
import { useLiteMode } from '@/lib/lightGraphics';
import { buildSvgTakeoverScene, FLORA_PALETTE, type SvgVineSpec } from './floraComposition';
import { floraSpriteBox, pickFloraLeafSprite, pickFloraRoseSprite, type FloraSpriteSpec } from './floraAssets';
import styles from './FloraTrim.module.css';

type Part = 'logo' | 'topPill' | 'dock' | 'upNext';

function Engraving({ sprite, x, y, angle, size, delayMs, className }: {
  sprite: FloraSpriteSpec; x: number; y: number; angle: number; size: number; delayMs: number; className: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle - sprite.naturalAngleDeg})`}>
      <g className={className} style={{ animationDelay: delayMs + 'ms' }}>
        <image href={sprite.src} {...floraSpriteBox(sprite, size)} />
      </g>
    </g>
  );
}

function ControlRose({ id, rose }: { id: string; rose: NonNullable<SvgVineSpec['rose']> }) {
  const spriteIndex = id === 'queue-arch' ? 1 : id === 'dock-trail' || id === 'logo-underline' ? 3 : 0;
  const sprite = pickFloraRoseSprite(rose.variant, spriteIndex);
  const full = rose.variant === 'full';
  return (
    <Engraving sprite={sprite} x={rose.x} y={rose.y} className={styles.rose}
      angle={full ? rose.rotDeg : rose.stemAngleDeg + rose.rotDeg * 0.25}
      size={rose.radius * (full ? 2.2 : 2)} delayMs={rose.delayMs} />
  );
}

// The SVG is a child of the animated surface. Its origin, hiding, scaling,
// stacking context and pointer behavior stay with that surface, even mid-swap.
function Trim({ part }: { part: Part }) {
  const svg = useRef<SVGSVGElement>(null);
  const [vines, setVines] = useState<SvgVineSpec[]>([]);
  const lite = useLiteMode();
  const reduced = useReducedMotion() || lite;

  useLayoutEffect(() => {
    const target = svg.current;
    if (!target) return;
    const layout = () => {
      const width = target.width.baseVal.value;
      const height = target.height.baseVal.value;
      const box = { left: 0, top: 0, width, height, right: width, bottom: height };
      setVines(width > 0 && height > 0
        ? buildSvgTakeoverScene(window.innerWidth, window.innerHeight, { [part]: box }, 73)
        : []);
    };
    const observer = new ResizeObserver(layout);
    observer.observe(target);
    window.addEventListener('resize', layout);
    layout();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', layout);
    };
  }, [part]);

  return (
    <svg ref={svg} aria-hidden="true" width="100%" height="100%" className={styles.trim}
      data-still={reduced || undefined} data-flora-trim={part}>
      {vines.map(({ id, root, d, taperedD, width, delayMs, durMs, leaves, rose, tendrils }) => (
        <g key={id} className={styles.vine}
          style={{ transformOrigin: root[0] + 'px ' + root[1] + 'px', animationDuration: durMs + 'ms', animationDelay: delayMs + 'ms' }}>
          <path d={taperedD} fill={FLORA_PALETTE.vineMuted} stroke={FLORA_PALETTE.vineMuted} strokeWidth={0.8} />
          <path d={d} fill="none" stroke={FLORA_PALETTE.vineHighlight} strokeWidth={width * 0.42} strokeLinecap="round" />
          {tendrils.map((curl, i) => (
            <path key={i} d={curl.d} fill="none" stroke={FLORA_PALETTE.vineMuted} strokeWidth={1.4}
              strokeLinecap="round" pathLength={1} className={styles.stem} style={{ animationDelay: curl.delayMs + 'ms' }} />
          ))}
          {leaves.map((leaf, i) => (
            <Engraving key={i} sprite={pickFloraLeafSprite(i * 2)} className={styles.leaf}
              x={leaf.x} y={leaf.y} angle={leaf.angleDeg} size={leaf.scale * 36} delayMs={leaf.delayMs} />
          ))}
          {rose && <ControlRose id={id} rose={rose} />}
        </g>
      ))}
    </svg>
  );
}

export const FloraTrim = memo(function FloraTrim({ part }: { part: Part }) {
  const enabled = usePlayerStore(s => s.visualizerMode === 'type-garden' && s.isHudVisible);
  const collection = useOwnerCollection();
  return enabled && !collection?.selection ? <Trim part={part} /> : null;
});
