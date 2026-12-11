import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasMusicTrial } from './musicTrial';
import { verifyOwnerRequestWithVerifier } from './ownerAuth';

let ownerVerifier: SupabaseClient | undefined;

/**
 * Strict server-side authorization gate allowing only `saumyaparekh937@gmail.com`.
 */
export async function requireOwner(req: Request, trial?: 'music'): Promise<Response | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const result = await verifyOwnerRequestWithVerifier(req, {
    accountsEnabled: process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true',
    supabaseUrl: url,
    supabasePublishableKey: key,
    verifyToken: async (token) => {
      if (!url || !key) return null;
      ownerVerifier ??= createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await ownerVerifier.auth.getUser(token);
      if (error || !data?.user) return null;
      if (trial === 'music' && !hasMusicTrial(data.user)) return null;
      return {
        email: data.user.email ?? null,
        isAnonymous: Boolean(data.user.is_anonymous),
        role: data.user.role,
      };
    },
  });

  if (result.authorized) return null;
  return Response.json(
    { error: result.reason || 'Unauthorized' },
    { status: result.status, headers: { 'Cache-Control': 'private, no-store' } }
  );
}
