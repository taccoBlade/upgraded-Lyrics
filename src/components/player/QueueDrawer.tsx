'use client';

import React, { useEffect, useState } from 'react';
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
  Plus,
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
  const setIsSearchDrawerOpen = usePlayerStore((s) => s.setIsSearchDrawerOpen);
  const [confirmClear, setConfirmClear] = useState(false);

  // Close on Escape and reset inline clear confirmation when closed
  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
    }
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

          {/* Drawer Container (Bottom sheet on mobile, anchored card on desktop) */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 bottom-0 md:bottom-20 md:inset-x-auto md:right-8 md:w-[420px] max-h-[78vh] flex flex-col bg-[#0A0A0E]/92 backdrop-blur-2xl border-t md:border border-white/15 rounded-t-3xl md:rounded-2xl pb-[env(safe-area-inset-bottom,0px)] shadow-2xl winter-frost-subtle z-50 pointer-events-auto overflow-hidden"
            data-testid="queue-drawer"
          >
            {/* Mobile bottom-sheet pull indicator */}
            <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-white/[0.02]">
              <div className="flex items-center gap-2.5">
                <ListMusic className="w-4 h-4 text-neutral-300" />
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
                    onClose();
                    setIsSearchDrawerOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-neutral-200 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition-colors cursor-pointer mr-1"
                  title="Add songs from library"
                  aria-label="Add songs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>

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

                {queue.length > 0 && !confirmClear && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setConfirmClear(true);
                    }}
                    className="p-1.5 rounded-lg text-white/50 hover:text-rose-400 transition-colors cursor-pointer"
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

            {/* Inline Clear Queue Confirmation Banner */}
            {confirmClear && queue.length > 0 && (
              <div className="flex items-center justify-between gap-3 px-5 py-2.5 bg-rose-500/10 border-b border-rose-500/20 text-xs">
                <span className="text-rose-200 font-medium">Clear all {queue.length} queued tracks?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-neutral-200 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      clearQueue();
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/80 hover:bg-rose-500 text-white font-semibold transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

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
