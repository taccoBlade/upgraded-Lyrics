'use client';

import { create } from 'zustand';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { authentic, type Remix } from './remix';

type Configs = Partial<Record<VisualizerMode, Remix>>;
type RemixState = {
  open: boolean;
  live: Configs;
  shared: Configs;
  drafts: Configs;
  draftOwner: string | null;
};

export const useRemixStore = create<RemixState>(() => ({
  open: false, live: {}, shared: {}, drafts: {}, draftOwner: null,
}));

export function useRemix(theme: VisualizerMode) {
  const owner = useAccountFeatureAccess('themeRemix');
  return useRemixStore(s => s.shared[theme] ?? (owner ? s.drafts[theme] : undefined) ?? s.live[theme] ?? authentic);
}
