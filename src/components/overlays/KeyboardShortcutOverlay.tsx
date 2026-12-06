'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Command, Sparkles } from 'lucide-react';
import { playMechanicalClick } from '@/lib/soundFx';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';

interface KeyboardShortcutOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  key: string;
  label: string;
  description: string;
}

const SHORTCUTS: ShortcutItem[] = [
  { key: 'T', label: 'Cycle Visualizer Theme', description: 'Switch between 10 kinetic shader aesthetics' },
  { key: 'Space', label: 'Play / Pause', description: 'Toggle live audio and lyric tracking' },
  { key: 'E', label: 'Toggle Sound Lab & EQ', description: 'Open 10-band equalizer, spectrum & DSP controls' },
  { key: '/', label: 'Search Music Catalog', description: 'Open searchable GATEKEEP music library' },
  { key: '[ / ]', label: 'Nudge Sync Timing (Studio)', description: 'Fine-tune lyric sync offset (-50ms / +50ms, Shift: 200ms)' },
  { key: '\\', label: 'Reset Sync Offset (Studio)', description: 'Reset lyric synchronization offset to 0ms' },
  { key: 'F', label: 'Toggle Fullscreen', description: 'Immersive edge-to-edge ambient display' },
  { key: 'M', label: 'GATEKEEP MINI', description: 'Always-on-top floating lyrics window' },
  { key: 'O', label: 'OLED Protocol', description: 'Pure black, low brightness & pixel-shift profile' },
  { key: '← / →', label: 'Previous / Next Track', description: 'Navigate through demo track catalog' },
  { key: 'H', label: 'Toggle HUD Visibility', description: 'Hide all controls for distraction-free view' },
  { key: '?', label: 'Shortcuts Cheat Sheet', description: 'Toggle this keyboard shortcut overlay' },
  { key: 'ESC', label: 'Close Overlays / Exit', description: 'Dismiss modals and exit fullscreen' },
];

export function KeyboardShortcutOverlay({ isOpen, onClose }: KeyboardShortcutOverlayProps) {
  const canUseStudioControls = useAccountFeatureAccess('djFlowConsole');
  const visibleShortcuts = canUseStudioControls
    ? SHORTCUTS
    : SHORTCUTS.filter((s) => s.key !== '[ / ]' && s.key !== '\\' && s.key !== 'E');
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playMechanicalClick();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            playMechanicalClick();
            onClose();
          }
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-2xl select-none cursor-pointer"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 14 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="w-full max-w-md bg-[#0A0C10] border border-white/15 rounded-3xl shadow-2xl overflow-hidden text-white cursor-default"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-white/10 bg-white/[0.02]">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white/5 border border-white/10 text-emerald-400">
                <Command size={16} />
              </div>
              <div>
                <h3 className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
                  Keyboard Shortcuts
                  <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    Pro Tips
                  </span>
                </h3>
                <p className="text-[11px] font-mono text-neutral-400 mt-0.5">Control GATEKEEP with zero friction</p>
              </div>
            </div>

            <button
              onClick={() => {
                playMechanicalClick();
                onClose();
              }}
              className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Close (ESC)"
            >
              <X size={16} />
            </button>
          </div>

          {/* Shortcuts Grid */}
          <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto">
            {visibleShortcuts.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-white/10 transition"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-xs font-semibold text-neutral-200">{item.label}</p>
                  <p className="text-[10px] text-neutral-400 truncate">{item.description}</p>
                </div>

                <kbd className="inline-flex items-center justify-center min-w-[28px] h-7 px-2.5 rounded-lg bg-white/10 border border-white/20 text-[11px] font-mono font-bold text-white shadow-inner shrink-0">
                  {item.key}
                </kbd>
              </div>
            ))}
          </div>

          {/* Footer Note */}
          <div className="p-4 border-t border-white/10 bg-white/[0.01] flex items-center justify-between text-[11px] font-mono text-neutral-400">
            <span className="flex items-center gap-1.5 text-neutral-400">
              <Sparkles size={12} className="text-amber-400" />
              Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white text-[10px]">T</kbd> anytime
            </span>
            <button
              onClick={() => {
                playMechanicalClick();
                onClose();
              }}
              className="px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition cursor-pointer"
            >
              Got it
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
