import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  const invalid = () => new Response('Open Gatekeep and start sign-in again.', { status: 400, headers });
  const parameters = new URL(request.url).searchParams;
  const state = parameters.get('state') ?? '';
  const authorize = parameters.get('authorize') ?? '';
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!site || !supabase || !/^[a-f0-9]{32}$/.test(state) || authorize.length > 2048) return invalid();
  let target: URL;
  try { target = new URL(authorize); } catch { return invalid(); }
  const query = target.searchParams;
  if (target.origin !== new URL(supabase).origin || target.pathname !== '/auth/v1/authorize' ||
    target.username || target.password || target.hash || query.get('provider') !== 'google' ||
    query.get('redirect_to') !== new URL('/account/callback', site).href ||
    query.get('code_challenge_method')?.toLowerCase() !== 's256' ||
    !/^[\w-]{43}$/.test(query.get('code_challenge') ?? '')) return invalid();

  target.search = new URLSearchParams({
    provider: 'google',
    redirect_to: new URL('/account/callback', site).href,
    code_challenge: query.get('code_challenge')!,
    code_challenge_method: 's256',
    scopes: 'openid email profile',
    prompt: 'select_account',
  }).toString();
  const response = NextResponse.redirect(target, { headers });
  response.cookies.set('gatekeep-android-state', state, {
    path: '/account/callback', maxAge: 600, sameSite: 'lax', secure: new URL(site).protocol === 'https:',
  });
  return response;
}
