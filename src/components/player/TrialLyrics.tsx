'use client';

import type { ReactNode } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useTrialLyrics, selectLyricChoice } from '@/lib/trialLyricsClient';

export function TrialLyrics({ children }: { children: ReactNode }) {
  const id = usePlayerStore(s => s.currentTrack.id);
  const plain = useTrialLyrics(s => s.key === id && s.choices[s.selected]?.timing === 'Not synced' ? s.choices[s.selected].plain : undefined);
  if (!plain) return children;
  return <div key={id} aria-label="Unsynced lyrics" tabIndex={0}
    className="max-h-[52dvh] mx-auto max-w-xl overflow-y-auto whitespace-pre-line px-6 text-xl leading-relaxed text-white">{plain}</div>;
}

export function TrialLyricPicker() {
  const id = usePlayerStore(s => s.currentTrack.id);
  const { key, choices, selected } = useTrialLyrics();
  if (id !== key || !choices.length) return null;
  return <label className="fixed left-3 bottom-36 sm:left-6 z-30 flex flex-col gap-1 max-w-[80vw] rounded-xl bg-neutral-950/90 px-3 py-2 text-xs text-neutral-300">
    Lyrics source
    <select className="bg-neutral-950 text-sm text-white" value={selected} onChange={event => selectLyricChoice(Number(event.target.value))}>
      {choices.map((choice, i) => <option key={choice.source} value={i}>{choice.label} · {choice.timing}</option>)}
    </select>
  </label>;
}
