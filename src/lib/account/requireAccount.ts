import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let verifier: SupabaseClient | undefined;
export async function requireAccount(req: Request): Promise<Response | null> {
  if (
    process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED !== 'true' ||
    (process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim())
  ) {
    return null;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return new Response(null, { status: 503 });
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (token) {
    verifier ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await verifier.auth.getClaims(token);
    if (!error && data?.claims.sub && data.claims.role === 'authenticated' && !data.claims.is_anonymous) return null;
  }
  return new Response(null, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
}
