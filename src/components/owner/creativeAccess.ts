'use client';

import { create } from 'zustand';
import { accountClient } from '@/lib/account/client';
import { useIdentity } from '@/lib/account/session';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';

type CreativeState = {
  owner: string | null;
  panel: 'cinema' | null;
  hideMode: boolean;
};

export const useCreative = create<CreativeState>(() => ({ owner: null, panel: null, hideMode: false }));

export function useOwnerHideMode() {
  return useCreative((s) => Boolean(s.owner && s.hideMode));
}

export const HIDE_MODE_TAP_TARGET = 5;
export const HIDE_MODE_TAP_WINDOW_MS = 1800;

export function recordCenterHideTap(
  state: { count: number; lastAt: number },
  x: number,
  y: number,
  width: number,
  height: number,
  nowMs: number,
): { count: number; lastAt: number; unlock: boolean } {
  const inCenter =
    width > 0 &&
    height > 0 &&
    x >= width * 0.28 &&
    x <= width * 0.72 &&
    y >= height * 0.28 &&
    y <= height * 0.72;
  if (!inCenter) return { count: 0, lastAt: 0, unlock: false };
  const withinWindow = state.lastAt > 0 && nowMs - state.lastAt <= HIDE_MODE_TAP_WINDOW_MS;
  const count = withinWindow ? state.count + 1 : 1;
  if (count >= HIDE_MODE_TAP_TARGET) return { count: 0, lastAt: 0, unlock: true };
  return { count, lastAt: nowMs, unlock: false };
}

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

type CreativeAsset = 'themes' | 'live' | 'studio' | 'worlds' | 'daastaan';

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
