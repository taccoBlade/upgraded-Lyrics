import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasMusicAccess } from './musicTrial';

let verifier: SupabaseClient | undefined;

export async function requireMusicUser(request: Request): Promise<Response | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED !== 'true' || !url || !key)
    return Response.json({ error: 'Account sign-in is required.' }, { status: 503 });
  const token = request.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (!token) return Response.json({ error: 'Sign in with Google to listen.' }, { status: 401 });
  verifier ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await verifier.auth.getUser(token);
  if (error || !hasMusicAccess(data.user))
    return Response.json({ error: 'A verified Google account is required.' }, { status: 403 });
  return null;
}
