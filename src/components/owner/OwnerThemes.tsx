'use client';

import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useIdentity } from '@/lib/account/session';
import { useLiteMode } from '@/lib/lightGraphics';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { findActiveLineIndex, usePlayerStore } from '@/stores/usePlayerStore';
import { isCurrentOwner, loadOwnerModule, primaryUserId, useCreative } from './creativeAccess';
import { OwnerLiveTheme } from './OwnerLiveTheme';
import { OwnerWorldsTheme } from './OwnerWorldsTheme';
import { OwnerDaastaanTheme } from './OwnerDaastaanTheme';

type Theme = { id: string; name: string; thumbnail: string; live?: boolean; asset?: 'worlds' | 'daastaan' };
type Renderer = {
  themes: Theme[];
  mount: (canvas: HTMLCanvasElement, theme: string, input: {
    state: typeof usePlayerStore.getState;
    subscribe: typeof usePlayerStore.subscribe;
    indexAt: typeof findActiveLineIndex;
    words: typeof computeLineWordTimings;
    sync: typeof resolveWordSyncState;
    lite: boolean;
  }) => () => void;
};
type Collection = { owner: string; renderer: Renderer; selection: Theme | null };
const useCollection = create<{ collection: Collection | null; suspended: boolean }>(() => ({ collection: null, suspended: false }));
// A CSV take uses a public theme temporarily. Keep the owner's saved selection intact.
export function suspendOwnerTheme(suspended: boolean) {
  useCollection.setState({ suspended });
}
const storageKey = (id: string) => 'gatekeep.private-theme.' + id;

export function useOwnerCollection() {
  const owner = useCreative(s => s.owner);
  const id = useIdentity(primaryUserId);
  const collection = useCollection(s => s.suspended ? null : s.collection);
  return owner && owner === id && collection?.owner === owner ? collection : null;
}

export function selectOwnerTheme(id: string | null) {
  const { collection } = useCollection.getState();
  if (!collection || !isCurrentOwner(collection.owner)) return;
  const selection = collection.renderer.themes.find(t => t.id === id) ?? null;
  if (id && !selection) return;
  useCollection.setState({ collection: { ...collection, selection } });
  try {
    const key = storageKey(collection.owner);
    if (selection) localStorage.setItem(key, selection.id);
    else localStorage.removeItem(key);
  } catch {}
}

export function OwnerThemeLoader() {
  const verified = useCreative(s => s.owner);
  const id = useIdentity(primaryUserId);
  useEffect(() => {
    if (!verified || verified !== id) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    async function load() {
      const renderer = await loadOwnerModule<Renderer>(verified!, 'themes', controller.signal);
      if (controller.signal.aborted || !isCurrentOwner(verified!)) return;
      let saved = null;
      try { saved = localStorage.getItem(storageKey(verified!)); } catch {}
      useCollection.setState({ collection: { owner: verified!, renderer, selection: renderer.themes.find(t => t.id === saved) ?? null } });
    }
    function attempt() {
      if (!controller.signal.aborted) void load().catch(() => {
        if (!controller.signal.aborted) retry = setTimeout(attempt, 30000);
      });
    }
    attempt();
    return () => {
      controller.abort();
      clearTimeout(retry);
      useCollection.setState({ collection: null });
    };
  }, [verified, id]);
  return null;
}

export function OwnerThemeStage({ collection }: { collection: Collection }) {
  if (collection.selection?.asset === 'daastaan') {
    return <OwnerDaastaanTheme owner={collection.owner} theme={collection.selection} onUnavailable={clearSelection} />;
  }
  if (collection.selection?.asset === 'worlds') {
    return <OwnerWorldsTheme owner={collection.owner} theme={collection.selection} onUnavailable={clearSelection} />;
  }
  if (collection.selection?.live) {
    return <OwnerLiveTheme owner={collection.owner} theme={collection.selection} onUnavailable={clearSelection} />;
  }
  return <ReadingRoomStage collection={collection} />;
}

function clearSelection() {
  selectOwnerTheme(null);
}

function ReadingRoomStage({ collection }: { collection: Collection }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lite = useLiteMode();
  const { renderer, selection } = collection;
  const line = usePlayerStore(s => s.lyrics[s.activeLineIndex]?.text || s.currentTrack.title);
  useEffect(() => {
    if (!canvas.current || !selection) return;
    return renderer.mount(canvas.current, selection.id, {
      state: usePlayerStore.getState, subscribe: usePlayerStore.subscribe,
      words: computeLineWordTimings, sync: resolveWordSyncState, indexAt: findActiveLineIndex, lite,
    });
  }, [renderer, selection, lite]);
  return <canvas ref={canvas} role="img" aria-label={line} className="absolute inset-0 w-full h-full" />;
}
