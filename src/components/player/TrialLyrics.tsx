'use client';

import type { ReactNode } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useTrialLyrics } from '@/lib/trialLyricsClient';

export function TrialLyrics({ children }: { children: ReactNode }) {
  const id = usePlayerStore(s => s.currentTrack.id);
  const plain = useTrialLyrics(s => s.key === id && s.choice?.timing === 'Not synced' ? s.choice.plain : undefined);
  if (!plain) return children;
  return <div key={id} aria-label="Unsynced lyrics" tabIndex={0}
    className="max-h-[52dvh] mx-auto max-w-xl overflow-y-auto whitespace-pre-line px-6 text-xl leading-relaxed text-white">{plain}</div>;
}
