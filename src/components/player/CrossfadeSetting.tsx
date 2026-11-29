'use client';

import { getLibraryDb } from '@/engine/library/db';
import { usePlayerStore } from '@/stores/usePlayerStore';

export function CrossfadeSetting() {
  const seconds = usePlayerStore((s) => s.crossfadeSeconds);
  const label = seconds ? `${seconds} s` : 'Off';
  return (
    <label className="block space-y-2 text-xs text-neutral-300">
      <span className="flex justify-between">
        <span>Crossfade</span>
        <span>{label}</span>
      </span>
      <input
        type="range"
        min="0"
        max="12"
        step="1"
        value={seconds}
        aria-label="Crossfade"
        aria-valuetext={label}
        className="w-full accent-[#1DB954]"
        onChange={(e) => {
          const value = e.currentTarget.valueAsNumber;
          usePlayerStore.setState({ crossfadeSeconds: value });
          void getLibraryDb()
            .preferences.put({ key: 'crossfadeSeconds', value })
            .catch(() => {});
        }}
      />
    </label>
  );
}
