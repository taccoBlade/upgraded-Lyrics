'use client';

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
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let phase = 0;
    let energy = 0;

    return getSharedFrameBus().subscribe((snapshot) => {
      if (reduced) return;
      const target = snapshot.isPlaying
        ? Math.min(1, snapshot.pulse.overall * 0.65 + snapshot.pulse.bass * 0.45)
        : 0;
      energy += (target - energy) * 0.08;
      // Continuous sideways sweep driven by audio energy (no opacity blinking)
      const step = snapshot.isPlaying ? 0.14 + energy * 0.42 : 0.04;
      phase = (phase + step) % 200;
      const pos = `${(phase <= 100 ? phase : 200 - phase).toFixed(2)}% 50%`;

      if (haloRef.current) {
        const mixPct = subtle ? 16 + energy * 18 : 22 + energy * 22;
        haloRef.current.style.setProperty('--glow-mix', `${mixPct.toFixed(1)}%`);
      }
      if (rimRef.current) {
        rimRef.current.style.backgroundPosition = pos;
      }
    });
  }, [subtle]);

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
      {/* Strictly outside-only border glow via outer box-shadow (never fills interior under translucent glass) */}
      <div
        ref={haloRef}
        className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"
        style={{
          boxShadow: subtle
            ? '0 0 14px -1px color-mix(in srgb, var(--art-accent) var(--glow-mix, 20%), transparent)'
            : '0 0 22px 0px color-mix(in srgb, var(--art-accent) var(--glow-mix, 28%), transparent)',
        }}
      />
      {/* Crisp 1px full-perimeter border accent matching element contour (outside interior) */}
      <div
        ref={bottomStrip ? undefined : rimRef}
        className={`pointer-events-none absolute inset-0 rounded-[inherit] p-[1px] ${amber.light}`}
        style={{
          opacity: subtle ? 0.32 : 0.62,
          backgroundSize: '200% 100%',
          backgroundPosition: '50% 50%',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
          WebkitMaskComposite: 'xor',
        }}
      />
      {/* Cinematic side-to-side sweeping bottom ambient light strip (dock only) */}
      {bottomStrip && (
        <div
          ref={rimRef}
          className="pointer-events-none absolute inset-x-4 bottom-0 h-[1.5px] rounded-full"
          style={{
            opacity: subtle ? 0.65 : 0.92,
            backgroundImage:
              'linear-gradient(90deg, transparent 0%, var(--art-base) 22%, var(--art-accent) 50%, var(--art-light) 78%, transparent 100%)',
            backgroundSize: '200% 100%',
            backgroundPosition: '50% 50%',
            boxShadow: subtle
              ? '0 2px 10px color-mix(in srgb, var(--art-accent) 40%, transparent)'
              : '0 2px 16px color-mix(in srgb, var(--art-accent) 60%, transparent)',
          }}
        />
      )}
    </div>
  );
}
