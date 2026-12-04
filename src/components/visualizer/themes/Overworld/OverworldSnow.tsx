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
        snowflakeCount: particleCount ?? 18,
        speed: [1.2, 2.5],
        wind: wind ?? [-0.3, 0.7],
        radius: [1.6, 3.2],
        opacity: [0.55, 0.95],
        transitionTime: 400,
      };
    }
    return {
      color: 'rgba(230, 238, 255, 0.85)',
      snowflakeCount: particleCount ?? 45,
      speed: [0.5, 1.3],
      wind: wind ?? [-0.2, 0.4],
      radius: [0.7, 1.8],
      opacity: [0.2, 0.5],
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
