'use client';

import React, { useMemo } from 'react';
import styles from './OverworldSnow.module.css';

interface OverworldSnowProps {
  layer: 'foreground' | 'background';
  particleCount?: number;
  className?: string;
}

export const OverworldSnow: React.FC<OverworldSnowProps> = ({
  layer,
  particleCount = layer === 'foreground' ? 38 : 65,
  className = '',
}) => {
  const flakes = useMemo(() => {
    const near = layer === 'foreground';
    return Array.from({ length: particleCount }, (_, i) => {
      // Keep the snow in place across lyric changes and hydration.
      const noise = (n: number) => {
        const value = Math.sin((i + 1) * 78.233 + n * 12.9898 + (near ? 19 : 0)) * 43758.5453;
        return value - Math.floor(value);
      };
      const seconds = (near ? 12 : 21) + noise(1) * 9;
      return {
        left: noise(2) * 100 + '%',
        width: (near ? 3 : 1) + noise(3) * 2,
        opacity: (near ? .45 : .18) + noise(4) * .32,
        animationDuration: seconds + 's',
        animationDelay: -noise(5) * seconds + 's',
        '--sway': (noise(6) - .45) * 55 + 'px',
      } as React.CSSProperties;
    });
  }, [layer, particleCount]);

  return <div aria-hidden="true" className={`${styles.snow} ${styles[layer]} ${className}`}>
    {flakes.map((style, i) => <i key={i} style={style} />)}
  </div>;
};

export default OverworldSnow;
