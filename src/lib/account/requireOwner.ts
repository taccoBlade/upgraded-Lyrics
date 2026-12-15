import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { verifyOwnerRequestWithVerifier } from './ownerAuth';

let ownerVerifier: SupabaseClient | undefined;

/** Check the signed-in account on the server, including confirmation for primary-only requests. */
export async function requireOwner(req: Request, primaryOnly = false): Promise<Response | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const result = await verifyOwnerRequestWithVerifier(req, {
    primaryOnly,
    accountsEnabled: process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true',
    supabaseUrl: url,
    supabasePublishableKey: key,
    verifyToken: async (token) => {
      if (!url || !key) return null;
      ownerVerifier ??= createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await ownerVerifier.auth.getUser(token);
      if (error || !data?.user || (primaryOnly && !data.user.email_confirmed_at)) return null;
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
