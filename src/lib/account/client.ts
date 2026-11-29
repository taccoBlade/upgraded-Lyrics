import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.types';

export const accountsEnabled =
  process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true' &&
  !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
  !!process.env.NEXT_PUBLIC_SITE_URL;
let client: SupabaseClient<Database> | undefined;

export function accountClient() {
  if (!accountsEnabled) throw new Error('Account sign-in has not been enabled on this installation.');
  return (client ??= createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'gatekeep.identity',
      },
    },
  ));
}

export async function googleProviderEnabled(signal: AbortSignal): Promise<boolean> {
  const response = await fetch(new URL('/auth/v1/settings', process.env.NEXT_PUBLIC_SUPABASE_URL!), {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error('Account service unavailable.');
  const settings = await response.json();
  if (typeof settings.external?.google !== 'boolean') throw new Error('Unknown provider status.');
  return settings.external.google;
}

export async function googleLogin() {
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL!).origin;
  if (origin !== window.location.origin)
    throw new Error('Use the configured GATEKEEP address to sign in.');
  const { data, error } = await accountClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: origin + '/account/callback',
      skipBrowserRedirect: true,
      scopes: 'openid email profile',
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error || !data.url) throw new Error('Google sign-in is unavailable. Try again.');
  const { captureRedirectPlayback } = await import('./redirectPlayback');
  captureRedirectPlayback();
  const destination = new URL(data.url);
  if (destination.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin ||
      destination.pathname !== '/auth/v1/authorize')
    throw new Error('Unexpected sign-in destination.');
  window.location.assign(destination.href);
}

export async function musicRequestHeaders(): Promise<HeadersInit> {
  if (!accountsEnabled) return {};
  const { data, error } = await accountClient().auth.getSession();
  if (error || !data.session) throw new Error('Sign in to access the music library.');
  return { Authorization: 'Bearer ' + data.session.access_token };
}
