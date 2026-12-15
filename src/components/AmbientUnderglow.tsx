'use client';

import { lightGraphics } from '@/lib/lightGraphics';
import { useEffect, useRef, type CSSProperties } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import { useCoverColors } from '@/hooks/useCoverColors';
import { usePlayerStore } from '@/stores/usePlayerStore';
import amber from './AmberLight.module.css';

export function AmbientUnderglow({
  subtle = false,
  crimson = false,
  bottomStrip = false,
}: {
  insetClass?: string;
  lineInsetClass?: string;
  subtle?: boolean;
  crimson?: boolean;
  bottomStrip?: boolean;
}) {
  const albumArt = usePlayerStore((s) => s.currentTrack?.albumArt);
  const colors = useCoverColors(albumArt);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (lightGraphics()) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    let phase = 0;
    let energy = 0;
    let lastOpacity = -1;
    let lastTranslate = -999;

    return getSharedFrameBus().subscribe((snapshot) => {
      const playing = snapshot.isPlaying;
      const target = playing
        ? Math.min(1, snapshot.pulse.overall * 0.65 + snapshot.pulse.bass * 0.45)
        : 0;
      energy += (target - energy) * 0.08;

      if (!playing && energy < 0.005) {
        if (lastOpacity !== 0 && haloRef.current) {
          lastOpacity = 0;
          haloRef.current.style.opacity = subtle ? '0.45' : '0.68';
        }
        return;
      }

      if (haloRef.current) {
        const nextOpacity = (subtle ? 0.45 : 0.68) + energy * (subtle ? 0.25 : 0.32);
        if (Math.abs(nextOpacity - lastOpacity) > 0.015) {
          lastOpacity = nextOpacity;
          haloRef.current.style.opacity = nextOpacity.toFixed(2);
        }
      }

      if (bottomStrip && rimRef.current) {
        const step = 0.3 + energy * 0.75;
        phase = (phase + step) % 200;
        const pct = phase <= 100 ? phase - 50 : 150 - phase;
        if (Math.abs(pct - lastTranslate) > 0.25) {
          lastTranslate = pct;
          rimRef.current.style.transform = `translate3d(${pct.toFixed(1)}%, 0, 0)`;
        }
      }
    });
  }, [subtle, bottomStrip]);

  if (lightGraphics()) return null;

  const paletteStyle = (
    crimson
      ? {
          '--art-base': '#7F1D1D',
          '--art-accent': '#EF4444',
          '--art-light': '#FCA5A5',
        }
      : {
          '--art-base': colors.base !== '#272727' ? colors.base : '#18181B',
          '--art-accent': colors.accent !== '#a7a7a7' ? colors.accent : '#52525B',
          '--art-light': colors.light !== '#dedede' ? colors.light : '#D4D4D8',
        }
  ) as CSSProperties;

  return (
    <div style={paletteStyle} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit]">
      {/* Compositor-friendly halo opacity (never mutates box-shadow blur per frame) */}
      <div
        ref={haloRef}
        className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"
        style={{
          opacity: subtle ? 0.45 : 0.68,
          willChange: 'opacity',
          boxShadow: subtle
            ? '0 0 12px -1px color-mix(in srgb, var(--art-accent) 26%, transparent)'
            : '0 0 18px 0px color-mix(in srgb, var(--art-accent) 34%, transparent)',
        }}
      />
      {/* Crisp 1px perimeter border accent */}
      <div
        className={`pointer-events-none absolute inset-0 rounded-[inherit] p-[1px] ${amber.light}`}
        style={{
          opacity: subtle ? 0.32 : 0.62,
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
          WebkitMaskComposite: 'xor',
        }}
      />
      {/* Compositor-only bottom sweep highlight strip (dock only) */}
      {bottomStrip && (
        <div
          className="pointer-events-none absolute inset-x-4 bottom-0 h-[1.5px] rounded-full overflow-hidden"
          style={{
            opacity: subtle ? 0.65 : 0.92,
          }}
        >
          <div
            ref={rimRef}
            className="w-full h-full"
            style={{
              willChange: 'transform',
              backgroundImage:
                'linear-gradient(90deg, transparent 0%, var(--art-base) 22%, var(--art-accent) 50%, var(--art-light) 78%, transparent 100%)',
            }}
          />
        </div>
      )}
    </div>
  );
}
