'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import {
  X,
  ListMusic,
  Shuffle,
  Repeat,
  Repeat1,
  Trash2,
  Play,
  ArrowUp,
  ArrowDown,
  Music,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface QueueDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

export function QueueDrawer({ isOpen, onClose }: QueueDrawerProps) {
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const isShuffled = usePlayerStore((s) => s.isShuffled);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);

  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const jumpToQueueIndex = usePlayerStore((s) => s.jumpToQueueIndex);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);

  // Close on Escape
  useEffect(() => {
    if (!isOpen || !isHudVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isHudVisible, onClose]);

  const formatDuration = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getRepeatIcon = () => {
    if (repeatMode === 'track') {
      return <Repeat1 className="w-4 h-4 text-[#1DB954]" />;
    }
    if (repeatMode === 'queue') {
      return <Repeat className="w-4 h-4 text-[#1DB954]" />;
    }
    return <Repeat className="w-4 h-4 text-white/50" />;
  };

  return (
    <AnimatePresence>
      {isOpen && isHudVisible && (
        <>
          {/* Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 pointer-events-auto"
            data-testid="queue-overlay"
          />

          {/* Drawer Container */}
          <motion.div
            initial={{ opacity: 0, y: 100, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 100, scale: 0.96 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed bottom-20 inset-x-4 md:inset-x-auto md:right-8 md:w-[420px] max-h-[75vh] flex flex-col bg-[#0A0A0E]/90 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl winter-frost-subtle z-50 pointer-events-auto overflow-hidden"
            data-testid="queue-drawer"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-white/[0.02]">
              <div className="flex items-center gap-2.5">
                <ListMusic className="w-5 h-5 text-[#1DB954]" />
                <h2 className="text-sm font-semibold tracking-wide text-white uppercase">
                  Play Queue
                </h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                  {queue.length}
                </span>
              </div>

              {/* Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    toggleShuffle();
                  }}
                  className={`p-1.5 rounded-lg transition-colors ${
                    isShuffled ? 'bg-white/10 text-[#1DB954]' : 'text-white/50 hover:text-white'
                  }`}
                  title={isShuffled ? 'Shuffle On' : 'Shuffle Off'}
                  aria-label="Toggle shuffle"
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    cycleRepeatMode();
                  }}
                  className="p-1.5 rounded-lg text-white/50 hover:text-white transition-colors"
                  title={`Repeat: ${repeatMode}`}
                  aria-label="Cycle repeat mode"
                >
                  {getRepeatIcon()}
                </button>

                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      clearQueue();
                    }}
                    className="p-1.5 rounded-lg text-white/50 hover:text-rose-400 transition-colors"
                    title="Clear queue"
                    aria-label="Clear queue"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-white/50 hover:text-white transition-colors ml-1"
                  aria-label="Close queue"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Now Playing Summary */}
            {currentTrack && currentTrack.title && (
              <div className="px-5 py-3 bg-white/[0.04] border-b border-white/5 flex items-center gap-3">
                <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-white/5 shrink-0 border border-white/10 flex items-center justify-center">
                  {currentTrack.albumArt ? (
                    <img
                      src={currentTrack.albumArt}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music className="w-5 h-5 text-white/40" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-[#1DB954]">
                    Now Playing
                  </span>
                  <p className="text-xs font-medium text-white truncate">{currentTrack.title}</p>
                  <p className="text-[11px] text-white/60 truncate">{currentTrack.artist}</p>
                </div>
              </div>
            )}

            {/* Track List */}
            <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1 divide-y divide-white/[0.03]">
              {queue.length === 0 ? (
                <div className="py-12 text-center text-white/40 text-xs">
                  The queue is currently empty.
                  <br />
                  Search the catalog to add tracks.
                </div>
              ) : (
                queue.map((track, idx) => {
                  const isCurrent = idx === queueIndex;
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      className={`group flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all ${
                        isCurrent
                          ? 'bg-[#1DB954]/10 border border-[#1DB954]/20'
                          : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          jumpToQueueIndex(idx);
                        }}
                        className="relative w-8 h-8 rounded-lg overflow-hidden bg-white/5 shrink-0 border border-white/10 flex items-center justify-center group-hover:ring-1 group-hover:ring-white/20"
                        title="Play this track"
                      >
                        {track.albumArt ? (
                          <img
                            src={track.albumArt}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music className="w-4 h-4 text-white/40" />
                        )}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-3.5 h-3.5 text-white fill-white" />
                        </div>
                      </button>

                      <div
                        className="flex-1 min-w-0 cursor-pointer"
                        onClick={() => {
                          triggerHaptic('light');
                          jumpToQueueIndex(idx);
                        }}
                      >
                        <p
                          className={`text-xs font-medium truncate ${
                            isCurrent ? 'text-[#1DB954]' : 'text-white'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-[10px] text-white/50 truncate">
                          {track.artist} • {track.provider}
                        </p>
                      </div>

                      <span className="text-[10px] tabular-nums text-white/40">
                        {formatDuration(track.durationMs)}
                      </span>

                      {/* Reorder Up / Down */}
                      <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              reorderQueue(idx, idx - 1);
                            }}
                            className="p-1 rounded text-white/40 hover:text-white"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                        )}
                        {idx < queue.length - 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              reorderQueue(idx, idx + 1);
                            }}
                            className="p-1 rounded text-white/40 hover:text-white"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('light');
                            removeFromQueue(idx);
                          }}
                          className="p-1 rounded text-white/40 hover:text-rose-400"
                          title="Remove from queue"
                          aria-label={`Remove ${track.title} from queue`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
