'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { Music } from 'lucide-react';

export function PersistentPlaybackDock() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = currentTrack.durationMs || 1;
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);

  if (!isHudVisible) return null;

  const progressPct = Math.max(0, Math.min(100, (currentTimeMs / durationMs) * 100));

  const formatTime = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalTime = formatTime(durationMs);
  const elapsedTime = formatTime(currentTimeMs);

  return (
    <aside
      className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 select-none w-[calc(100%-2rem)] max-w-sm sm:max-w-md pointer-events-auto"
      aria-label="Persistent playback dock"
    >
      <div className="relative rounded-2xl border border-white/10 bg-[#0A0C10]/85 backdrop-blur-2xl px-3.5 py-2.5 sm:px-4 sm:py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.8)] overflow-hidden transition-all duration-300">
        {/* Discrete Top Micro Progress Bar */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-white/5">
          <motion.div
            className="h-full bg-emerald-400/90 shadow-[0_0_8px_#10B981]"
            style={{ width: `${progressPct}%` }}
            transition={{ ease: 'linear', duration: 0.1 }}
          />
        </div>

        <div className="flex items-center justify-between gap-3 min-w-0 mt-0.5">
          {/* Track Artwork & Info */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {currentTrack.albumArt ? (
              <img
                src={currentTrack.albumArt}
                alt={currentTrack.album || currentTrack.title}
                crossOrigin="anonymous"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg object-cover border border-white/10 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg border border-white/10 bg-white/[0.04] flex items-center justify-center text-neutral-500 shrink-0">
                <Music size={16} />
              </div>
            )}

            <div className="min-w-0 flex flex-col justify-center">
              <span className="text-xs sm:text-[13px] font-semibold text-white tracking-tight truncate leading-tight">
                {currentTrack.title || 'No Track Selected'}
              </span>
              <span className="text-[10px] sm:text-[11px] text-neutral-400 truncate leading-tight mt-0.5">
                {currentTrack.artist || 'Waiting for playback'}
              </span>
            </div>
          </div>

          {/* Clean Timecode Display (Elapsed / Total) */}
          <div className="flex items-center gap-1 font-mono text-[10px] sm:text-[11px] text-neutral-400 bg-white/[0.04] px-2.5 py-1 rounded-full border border-white/5 shrink-0">
            <span className="text-white font-medium">{elapsedTime}</span>
            <span className="text-neutral-600">/</span>
            <span className="text-neutral-500">{totalTime}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default PersistentPlaybackDock;
