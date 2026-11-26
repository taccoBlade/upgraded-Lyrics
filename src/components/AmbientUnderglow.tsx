'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { getSharedFrameBus } from '@/engine/runtime';
import { useCoverColors } from '@/hooks/useCoverColors';
import { usePlayerStore } from '@/stores/usePlayerStore';
import amber from './AmberLight.module.css';

export function AmbientUnderglow({ insetClass = 'inset-x-6 sm:inset-x-10', lineInsetClass = 'inset-x-10 sm:inset-x-14' }: {
  insetClass?: string;
  lineInsetClass?: string;
}) {
  const albumArt = usePlayerStore((s) => s.currentTrack?.albumArt);
  const colors = useCoverColors(albumArt);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let smoothed = 0;

    return getSharedFrameBus().subscribe((snapshot) => {
      const target = snapshot.isPlaying
        ? Math.min(1, snapshot.pulse.bass * 0.65 + snapshot.pulse.overall * 0.45)
        : 0;
      smoothed += (target - smoothed) * (target > smoothed ? 0.35 : 0.14);
      const level = reduced ? (snapshot.isPlaying ? 0.35 : 0) : smoothed;

      if (glowRef.current) {
        glowRef.current.style.opacity = (0.45 + level * 0.55).toFixed(3);
        glowRef.current.style.transform = `scaleX(${(0.92 + level * 0.14).toFixed(3)}) scaleY(${(0.85 + level * 0.75).toFixed(3)})`;
      }
      if (lineRef.current) {
        lineRef.current.style.opacity = (0.45 + level * 0.55).toFixed(3);
      }
    });
  }, []);

  const paletteStyle = {
    '--art-base': colors.base !== '#272727' ? colors.base : '#059669',
    '--art-accent': colors.accent !== '#a7a7a7' ? colors.accent : '#10B981',
    '--art-light': colors.light !== '#dedede' ? colors.light : '#6EE7B7',
  } as CSSProperties;

  return (
    <div style={paletteStyle} aria-hidden="true">
      <div
        ref={glowRef}
        className={`absolute top-[calc(100%-1px)] ${insetClass} h-6 pointer-events-none -z-10 overflow-hidden origin-top will-change-transform`}
        style={{
          opacity: 0.45,
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, transparent 100%)',
        }}
      >
        <div className={`w-full h-3 -mt-1.5 rounded-full blur-[10px] ${amber.light}`} />
      </div>
      <div
        ref={lineRef}
        className={`absolute -bottom-[1px] ${lineInsetClass} h-[1.5px] rounded-full pointer-events-none z-10 overflow-hidden`}
        style={{ opacity: 0.45 }}
      >
        <div className={`w-full h-full ${amber.light}`} />
      </div>
    </div>
  );
}
