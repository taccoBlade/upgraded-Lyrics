'use client';

import React from 'react';
import { ListMusic, Play, Plus } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { triggerHaptic } from '@/lib/haptics';

/**
 * Minimal cinematic bento-grid Up Next widget anchored to the bottom-right corner.
 */
export function UpNextBento() {
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const jumpToQueueIndex = usePlayerStore((s) => s.jumpToQueueIndex);
  const setIsQueueDrawerOpen = usePlayerStore((s) => s.setIsQueueDrawerOpen);
  const toggleSearchDrawer = usePlayerStore((s) => s.toggleSearchDrawer);

  const start = queueIndex >= 0 ? queueIndex + 1 : 0;
  const upcoming = queue.slice(start, start + 2);
  const nextTrack = upcoming[0];
  const secondTrack = upcoming[1];
  const remainingCount = Math.max(0, queue.length - start);

  return (
    <aside
      aria-label="Up Next"
      className={`fixed bottom-4 right-4 sm:right-8 z-30 hidden lg:block pointer-events-auto transition-all duration-500 ease-out ${
        isHudVisible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
      }`}
    >
      <div className="relative w-[228px] rounded-2xl bg-black/70 backdrop-blur-2xl border border-white/15 p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)] winter-frost-subtle">
        <div className="grid grid-cols-3 gap-1.5">
          {/* Primary Up Next tile */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              if (nextTrack) {
                jumpToQueueIndex(start);
              } else {
                toggleSearchDrawer();
              }
            }}
            className="col-span-3 group flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/15 transition-all text-left cursor-pointer"
            title={nextTrack ? `Play next: ${nextTrack.title}` : 'Search tracks'}
          >
            <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-white/5 shrink-0 ring-1 ring-white/10 flex items-center justify-center">
              {nextTrack?.albumArt ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={nextTrack.albumArt}
                  alt={nextTrack.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <Plus size={14} className="text-neutral-400 group-hover:text-white transition-colors" />
              )}
              {nextTrack && (
                <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Play size={12} className="text-white fill-white" />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-mono tracking-[0.2em] uppercase text-neutral-400">
                  Up Next
                </span>
                {remainingCount > 0 && (
                  <span className="text-[9px] font-mono text-neutral-500">
                    {String(remainingCount).padStart(2, '0')}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-neutral-100 truncate mt-0.5">
                {nextTrack ? nextTrack.title : 'Queue is empty'}
              </p>
              <p className="text-[10px] text-neutral-400 truncate">
                {nextTrack ? nextTrack.artist : 'Add a track to play'}
              </p>
            </div>
          </button>

          {/* Secondary upcoming tile */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              if (secondTrack) {
                jumpToQueueIndex(start + 1);
              } else {
                toggleSearchDrawer();
              }
            }}
            className="col-span-2 group flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.05] hover:border-white/15 transition-all text-left cursor-pointer min-w-0"
            title={secondTrack ? `Play: ${secondTrack.title}` : 'Browse songs'}
          >
            {secondTrack?.albumArt ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={secondTrack.albumArt}
                alt={secondTrack.title}
                className="w-5 h-5 rounded object-cover shrink-0 ring-1 ring-white/10"
              />
            ) : (
              <Plus size={12} className="text-neutral-500 group-hover:text-white shrink-0 transition-colors" />
            )}
            <span className="text-[10px] text-neutral-300 group-hover:text-white truncate transition-colors">
              {secondTrack ? secondTrack.title : 'Add song'}
            </span>
          </button>

          {/* Queue drawer trigger tile */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsQueueDrawerOpen(true);
            }}
            className="col-span-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] hover:border-white/15 text-neutral-400 hover:text-white transition-all cursor-pointer"
            title="Open Play Queue"
            aria-label="Open Play Queue"
          >
            <ListMusic size={12} />
            <span className="text-[9px] font-mono tracking-wider uppercase">Q</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

export default UpNextBento;
