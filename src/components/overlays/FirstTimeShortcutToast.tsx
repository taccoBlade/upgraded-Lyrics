'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X, HelpCircle } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface FirstTimeShortcutToastProps {
  onOpenShortcuts: () => void;
}

export function FirstTimeShortcutToast({ onOpenShortcuts }: FirstTimeShortcutToastProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasSeen = localStorage.getItem('gatekeep_seen_shortcut_toast');
    if (!hasSeen) {
      // Delay slightly for smooth page entrance
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 1800);

      // Auto dismiss after 8 seconds
      const autoDismiss = setTimeout(() => {
        handleDismiss();
      }, 9800);

      return () => {
        clearTimeout(timer);
        clearTimeout(autoDismiss);
      };
    }
  }, []);

  const handleDismiss = () => {
    setIsVisible(false);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_seen_shortcut_toast', 'true');
      } catch {
        // Safe fallback
      }
    }
  };

  if (!isVisible) return null;

  return (
    <AnimatePresence>
      <motion.aside
        aria-label="Pro tips: keyboard shortcuts"
        initial={{ opacity: 0, y: -20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -16, scale: 0.95 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 max-w-[92vw] pointer-events-auto"
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full border border-emerald-500/30 bg-[#0A0C10]/90 backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] text-xs text-neutral-200">
          <div className="flex items-center gap-1.5 text-emerald-400 shrink-0">
            <Sparkles size={13} className="animate-pulse" />
            <span className="font-mono font-bold text-[10px] uppercase tracking-wider hidden xs:inline">PRO TIP</span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px] sm:text-xs text-neutral-300">
            <span>Press</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-bold border border-white/20 text-[10px]">T</kbd>
            <span className="hidden sm:inline">to switch themes •</span>
            <span className="sm:hidden">•</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-bold border border-white/20 text-[10px]">Space</kbd>
            <span className="hidden sm:inline">play/pause •</span>
            <span className="sm:hidden">•</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-bold border border-white/20 text-[10px]">F</kbd>
            <span className="hidden sm:inline">fullscreen</span>
          </div>

          <button
            onClick={() => {
              triggerHaptic('light');
              onOpenShortcuts();
            }}
            className="p-1 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition cursor-pointer"
            title="View all shortcuts"
          >
            <HelpCircle size={13} />
          </button>

          <button
            onClick={() => {
              triggerHaptic('light');
              handleDismiss();
            }}
            className="p-1 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition cursor-pointer"
            title="Dismiss"
          >
            <X size={12} />
          </button>
        </div>
      </motion.aside>
    </AnimatePresence>
  );
}
