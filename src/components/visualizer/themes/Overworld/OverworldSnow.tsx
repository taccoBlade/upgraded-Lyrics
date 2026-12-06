'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ParticleField, type ParticleConfig } from '@/components/seasonal/Snowfall';

export interface OverworldSnowProps {
  layer: 'foreground' | 'background';
  particleCount?: number;
  wind?: [number, number];
  paused?: boolean;
  className?: string;
}

export const OverworldSnow: React.FC<OverworldSnowProps> = ({
  layer,
  particleCount,
  wind,
  paused = false,
  className = '',
}) => {
  const isForeground = layer === 'foreground';
  const [isPageVisible, setIsPageVisible] = useState(true);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVis = () => setIsPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  const config: ParticleConfig = useMemo(() => {
    if (isForeground) {
      return {
        color: '#FFFFFF',
        accentColor: '#FDE68A',
        accentRatio: 0.16,
        shape: 'square',
        snowflakeCount: particleCount ?? 56,
        speed: [1.35, 2.95],
        wind: wind ?? [-0.45, 0.95],
        radius: [1.5, 3.6],
        opacity: [0.65, 0.98],
        transitionTime: 400,
      };
    }
    return {
      color: 'rgba(235, 245, 255, 0.94)',
      accentColor: '#BAE6FD',
      accentRatio: 0.24,
      shape: 'square',
      snowflakeCount: particleCount ?? 125,
      speed: [0.65, 1.65],
      wind: wind ?? [-0.3, 0.65],
      radius: [1.0, 2.2],
      opacity: [0.35, 0.72],
      transitionTime: 400,
    };
  }, [isForeground, particleCount, wind]);

  const zIndexClass = isForeground ? 'z-30' : 'z-10';

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none overflow-hidden ${zIndexClass} ${className}`}
    >
      <ParticleField
        {...config}
        paused={paused || !isPageVisible}
      />
    </div>
  );
};

export default OverworldSnow;
