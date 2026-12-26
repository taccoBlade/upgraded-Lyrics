import { create } from 'zustand';
import type { AtlasWorldId } from './atlasModel';

interface AtlasWorldState {
  activeWorld: AtlasWorldId;
  override: AtlasWorldId | 'auto';
  setActiveWorld: (world: AtlasWorldId) => void;
  setOverride: (override: AtlasWorldId | 'auto') => void;
}

export const useAtlasWorldStore = create<AtlasWorldState>((set) => ({
  activeWorld: 'riso',
  override: 'auto',
  setActiveWorld: (activeWorld) =>
    set((s) => (s.activeWorld === activeWorld ? s : { activeWorld })),
  setOverride: (override) => set({ override }),
}));
