'use client';

import React from 'react';
import { useThemeTransition } from '../visualizer/ThemeTransitionOrchestrator';
import { FlowArtworkMorph } from '../visualizer/flow/FlowArtworkMorph';

export function DockThumbnailCover() {
  const { displayedTrack, displayedMode } = useThemeTransition();

  return (
    <div className="relative w-7 h-7 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 bg-black/60 shadow-sm">
      <FlowArtworkMorph
        mode={displayedMode}
        className="w-full h-full"
        imgClassName="w-full h-full object-cover select-none"
        alt={displayedTrack?.album || displayedTrack?.title || ''}
      />
    </div>
  );
}

export default DockThumbnailCover;
