'use client';

import { create } from 'zustand';
import { accountClient } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';

type CreativeState = {
  owner: string | null;
  panel: 'cinema' | null;
};

export const useCreative = create<CreativeState>(() => ({ owner: null, panel: null }));

export function primaryUserId(state: ReturnType<typeof useIdentity.getState>) {
  const user = state.user;
  return state.ready && user?.email?.trim().toLowerCase() === OWNER_EMAIL ? user.id : null;
}

export function isCurrentOwner(id: string) {
  return useCreative.getState().owner === id && primaryUserId(useIdentity.getState()) === id;
}

export async function creativeToken(id: string) {
  const { data, error } = await accountClient().auth.getSession();
  const session = data.session;
  if (error || !session || session.user.id !== id || useIdentity.getState().user?.id !== id ||
      session.user.email?.trim().toLowerCase() !== OWNER_EMAIL) throw new Error('Owner sign-in required.');
  return session.access_token;
}

type CreativeAsset = 'themes' | 'live' | 'studio' | 'worlds';

export async function checkCreative(id: string, method: 'GET' | 'POST', signal?: AbortSignal, asset?: CreativeAsset) {
  const token = await creativeToken(id);
  const response = await fetch(asset ? '/api/owner/creative?asset=' + asset : '/api/owner/creative', {
    method, signal, cache: 'no-store', redirect: 'error', headers: { Authorization: 'Bearer ' + token },
  });
  if (!response.ok || useIdentity.getState().user?.id !== id ||
      (method === 'GET' && response.headers.get('X-Gatekeep-Creative') !== 'v1') ||
      (method === 'POST' && !response.headers.get('content-type')?.startsWith('text/javascript'))) {
    throw new Error('Owner verification failed.');
  }
  return response;
}

export async function loadOwnerModule<T>(id: string, asset: CreativeAsset, signal: AbortSignal): Promise<T> {
  const response = await checkCreative(id, 'POST', signal, asset);
  const blob = await response.blob();
  if (signal.aborted || !isCurrentOwner(id)) throw new Error('Owner session changed.');
  const url = URL.createObjectURL(blob);
  try {
    const loaded = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
    if (signal.aborted || !isCurrentOwner(id)) throw new Error('Owner session changed.');
    return loaded as T;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type NativeBridge = {
  postMessage: (data: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};

export function nativeCreative() {
  return (window as Window & { GatekeepCreative?: NativeBridge }).GatekeepCreative;
}

export function postNative(action: string, data: Record<string, unknown> = {}) {
  nativeCreative()?.postMessage(JSON.stringify({ action, ...data }));
}
