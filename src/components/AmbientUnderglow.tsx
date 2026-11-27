'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import { useCoverColors } from '@/hooks/useCoverColors';
import { usePlayerStore } from '@/stores/usePlayerStore';
import amber from './AmberLight.module.css';

export function AmbientUnderglow({
  subtle = false,
  crimson = false,
}: {
  insetClass?: string;
  lineInsetClass?: string;
  subtle?: boolean;
  crimson?: boolean;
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
        haloRef.current.style.backgroundPosition = pos;
      }
      if (rimRef.current) {
        rimRef.current.style.backgroundPosition = pos;
      }
    });
  }, []);

  const paletteStyle = (
    crimson
      ? {
          '--art-base': '#7F1D1D',
          '--art-accent': '#EF4444',
          '--art-light': '#FCA5A5',
        }
      : {
          '--art-base': colors.base !== '#272727' ? colors.base : '#059669',
          '--art-accent': colors.accent !== '#a7a7a7' ? colors.accent : '#10B981',
          '--art-light': colors.light !== '#dedede' ? colors.light : '#6EE7B7',
        }
  ) as CSSProperties;

  return (
    <div style={paletteStyle} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit]">
      {/* Wrap-around ambient halo around the whole element */}
      <div
        ref={haloRef}
        className={`pointer-events-none absolute ${subtle ? '-inset-[2px] blur-[9px]' : '-inset-[4px] blur-[14px]'} -z-10 rounded-[inherit] ${amber.light}`}
        style={{ opacity: subtle ? 0.3 : 0.48 }}
      />
      {/* Full-perimeter subtle luminous rim matching element shape */}
      <div
        ref={rimRef}
        className={`pointer-events-none absolute inset-0 rounded-[inherit] p-[1px] ${amber.light}`}
        style={{
          opacity: subtle ? 0.42 : 0.58,
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
          WebkitMaskComposite: 'xor',
        }}
      />
    </div>
  );
}
