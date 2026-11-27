'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import { useCoverColors } from '@/hooks/useCoverColors';
import { usePlayerStore } from '@/stores/usePlayerStore';
import amber from './AmberLight.module.css';

export function AmbientUnderglow({
  insetClass = 'inset-x-6 sm:inset-x-10',
  lineInsetClass = 'inset-x-10 sm:inset-x-14',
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
  const glowFillRef = useRef<HTMLDivElement | null>(null);
  const lineFillRef = useRef<HTMLDivElement | null>(null);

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
      const shiftX = Math.sin((phase / 100) * Math.PI) * (4 + energy * 10);

      if (glowFillRef.current) {
        glowFillRef.current.style.backgroundPosition = pos;
        glowFillRef.current.style.transform = `translateX(${shiftX.toFixed(2)}px)`;
      }
      if (lineFillRef.current) {
        lineFillRef.current.style.backgroundPosition = pos;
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
    <div style={paletteStyle} aria-hidden="true" className="pointer-events-none">
      <div
        className={`absolute top-[calc(100%-1px)] ${insetClass} ${subtle ? 'h-3.5' : 'h-6'} pointer-events-none -z-10 overflow-hidden`}
        style={{
          opacity: subtle ? 0.42 : 0.78,
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, transparent 100%)',
        }}
      >
        <div ref={glowFillRef} className={`w-full ${subtle ? 'h-2 -mt-1 blur-[7px]' : 'h-3 -mt-1.5 blur-[10px]'} rounded-full will-change-transform ${amber.light}`} />
      </div>
      <div
        className={`absolute -bottom-[1px] ${lineInsetClass} ${subtle ? 'h-[1px]' : 'h-[1.5px]'} rounded-full pointer-events-none z-10 overflow-hidden`}
        style={{ opacity: subtle ? 0.45 : 0.72 }}
      >
        <div ref={lineFillRef} className={`w-full h-full ${amber.light}`} />
      </div>
    </div>
  );
}
