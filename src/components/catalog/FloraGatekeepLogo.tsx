'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const LETTERS = 'GATEKEEP.'.split('');

/**
 * Compact botanical GATEKEEP. wordmark animated with FLORA-style letter reveal,
 * cobalt stems, and crimson blooms.
 */
export function FloraGatekeepLogo({ className = '' }: { className?: string }) {
  const reduced = useReducedMotion();

  return (
    <span
      className={`relative inline-flex items-center select-none px-1 py-0.5 ${className}`}
      aria-label="GATEKEEP."
    >
      {/* Botanical stems & crimson blossoms behind/around the wordmark */}
      <svg
        viewBox="0 0 120 28"
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-2 -inset-y-1.5 w-[calc(100%+16px)] h-[calc(100%+12px)] overflow-visible"
      >
        <motion.path
          d="M6 18 C14 7, 26 9, 32 4"
          fill="none"
          stroke="#3257FF"
          strokeWidth="1.25"
          strokeLinecap="round"
          initial={reduced ? undefined : { pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: reduced ? 0 : 0.75, ease: 'easeOut' }}
        />
        <motion.path
          d="M52 21 C60 25, 72 20, 82 24"
          fill="none"
          stroke="#3257FF"
          strokeWidth="1.2"
          strokeLinecap="round"
          initial={reduced ? undefined : { pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.85 }}
          transition={{ duration: reduced ? 0 : 0.85, delay: reduced ? 0 : 0.15, ease: 'easeOut' }}
        />
        <motion.path
          d="M78 10 C88 4, 100 12, 112 7"
          fill="none"
          stroke="#3257FF"
          strokeWidth="1.2"
          strokeLinecap="round"
          initial={reduced ? undefined : { pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.85 }}
          transition={{ duration: reduced ? 0 : 0.8, delay: reduced ? 0 : 0.25, ease: 'easeOut' }}
        />
        {/* Blossoms */}
        <motion.circle
          cx="32"
          cy="4"
          r="3.2"
          fill="#FF2A00"
          initial={reduced ? undefined : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: reduced ? 0 : 0.35, delay: reduced ? 0 : 0.45, ease: 'easeOut' }}
        />
        <motion.circle
          cx="82"
          cy="24"
          r="3.4"
          fill="#FF2A00"
          initial={reduced ? undefined : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: reduced ? 0 : 0.35, delay: reduced ? 0 : 0.55, ease: 'easeOut' }}
        />
        <motion.circle
          cx="112"
          cy="7"
          r="2.4"
          fill="#FF4500"
          initial={reduced ? undefined : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: reduced ? 0 : 0.3, delay: reduced ? 0 : 0.65, ease: 'easeOut' }}
        />
      </svg>

      {/* FLORA-style letter-by-letter typing reveal */}
      <span className="relative z-10 inline-flex items-baseline font-serif font-bold text-[11px] tracking-[0.22em] text-white">
        {LETTERS.map((ch, idx) => (
          <motion.span
            key={`${ch}-${idx}`}
            initial={reduced ? undefined : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduced ? 0 : 0.16,
              delay: reduced ? 0 : idx * 0.04,
              ease: 'easeOut',
            }}
          >
            {ch}
          </motion.span>
        ))}
      </span>
    </span>
  );
}
