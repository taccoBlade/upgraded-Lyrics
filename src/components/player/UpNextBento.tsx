'use client';

import { FloraTrim } from '@/components/visualizer/themes/FloraTakeoverOverlay';

import React from 'react';
import { ChevronUp, ListMusic, Play } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { triggerHaptic } from '@/lib/haptics';

/**
 * Refined bottom-right Up Next card (desktop).
 * Expands directly into the full Queue drawer; shrinks to a compact pill when nothing is queued.
 */
export function UpNextBento() {
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isHudDimmed = usePlayerStore((s) => s.isHudDimmed);
  const jumpToQueueIndex = usePlayerStore((s) => s.jumpToQueueIndex);
  const setIsQueueDrawerOpen = usePlayerStore((s) => s.setIsQueueDrawerOpen);

  const start = queueIndex >= 0 ? queueIndex + 1 : 0;
  const nextTrack = queue[start];
  const remainingCount = Math.max(0, queue.length - start);

  return (
    <aside
      aria-label="Up Next"
      className={`fixed bottom-4 right-4 sm:right-8 z-30 hidden lg:block pointer-events-auto transition-all duration-500 ease-out ${
        isHudVisible
          ? isHudDimmed
            ? 'opacity-25 hover:opacity-100 focus-within:opacity-100 translate-y-0 scale-100'
            : 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
      }`}
    >
      <FloraTrim part="upNext" />
      {nextTrack ? (
        <div className="relative w-[calc(50vw-23rem)] min-w-[9rem] max-w-[240px] rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 p-2 shadow-[0_12px_36px_rgba(0,0,0,0.55)] winter-frost-subtle">
          {/* Header row with integrated Queue expansion trigger */}
          <div className="flex items-center justify-between px-1 pb-1.5">
            <span className="truncate text-[9px] font-mono tracking-[0.2em] uppercase text-neutral-400">
              Up Next{remainingCount > 1 ? ` · ${remainingCount}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsQueueDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono text-neutral-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Open Play Queue"
              aria-label="Open Play Queue"
            >
              <span className="hidden xl:inline">Queue</span>
              <ChevronUp size={12} />
            </button>
          </div>

          {/* Primary Next Track Card */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              jumpToQueueIndex(start);
            }}
            className="w-full group flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/15 transition-all text-left cursor-pointer"
            title={`Play next: ${nextTrack.title}`}
          >
            <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-white/5 shrink-0 ring-1 ring-white/10 flex items-center justify-center">
              {nextTrack.albumArt ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={nextTrack.albumArt}
                  alt={nextTrack.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <ListMusic size={14} className="text-neutral-400" />
              )}
              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Play size={12} className="text-white fill-white" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-neutral-100 truncate">
                {nextTrack.title}
              </p>
              <p className="text-[10px] text-neutral-400 truncate mt-0.5">
                {nextTrack.artist}
              </p>
            </div>
          </button>
        </div>
      ) : (
        /* Compact understated entry point when no tracks are queued */
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setIsQueueDrawerOpen(true);
          }}
          className="h-10 px-3.5 rounded-full bg-black/70 backdrop-blur-md border border-white/12 hover:border-white/25 hover:bg-black/85 shadow-[0_8px_24px_rgba(0,0,0,0.45)] winter-frost-subtle inline-flex items-center gap-2 text-neutral-300 hover:text-white transition-all cursor-pointer"
          title="Open Play Queue"
          aria-label="Open Play Queue"
        >
          <ListMusic size={13} className="text-neutral-400" />
          <span className="text-[10px] font-mono uppercase tracking-[0.16em]">Up Next</span>
          <ChevronUp size={12} className="text-neutral-500" />
        </button>
      )}
    </aside>
  );
}

export default UpNextBento;
