'use client';

import { useRef } from 'react';
import { motion, motionValue } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';

// Driven by the existing playback clock; subscribers update opacity outside React.
export const coverProgress = motionValue(0);

export function useCoverDissolve(url: string | undefined) {
  const mix = usePlayerStore((s) => s.crossfadeArtwork);
  const shell = useRef({ url, key: url });
  if (mix) {
    shell.current.url = mix.url;
  } else if (url !== shell.current.url) {
    shell.current = { url, key: url };
  }
  return {
    key: shell.current.key,
    source: mix?.from || url,
    overlay: (className: string) =>
      mix?.url && mix.url !== mix.from ? (
        <motion.img
          src={mix.url}
          aria-hidden="true"
          alt=""
          draggable={false}
          className={'absolute inset-0 pointer-events-none ' + className}
          style={{ opacity: coverProgress }}
        />
      ) : null,
  };
}
