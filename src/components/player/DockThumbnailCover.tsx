'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useThemeTransition } from '../visualizer/ThemeTransitionOrchestrator';
import { Music } from 'lucide-react';

export function DockThumbnailCover() {
  const { displayedTrack, displayedMode, phase } = useThemeTransition();
  const albumArt = displayedTrack?.albumArt;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!albumArt || failedUrl === albumArt) {
    return (
      <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-white/[0.04] flex items-center justify-center text-neutral-500 shrink-0">
        <Music size={16} />
      </div>
    );
  }

  return (
    <div
      className="relative w-7 h-7 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 bg-black/60 shadow-sm"
    >
      <AnimatePresence>
        <motion.div
          key={`${albumArt}-${displayedMode}`}
          className="absolute inset-0 w-full h-full"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <img
            src={albumArt}
            alt={displayedTrack?.album || displayedTrack?.title || ''}
            crossOrigin="anonymous"
            onError={() => setFailedUrl(albumArt)}
            className="w-full h-full object-cover select-none"
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default DockThumbnailCover;
