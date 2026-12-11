import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';

let verifier: SupabaseClient | undefined;

function getVerifier(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  verifier ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return verifier;
}

export async function requireVaultOwner(req: Request): Promise<Response | null> {
  if (
    process.env.NODE_ENV !== 'production' &&
    (process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED !== 'true' ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim())
  ) {
    return null;
  }

  const token = req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (!token) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Allow server-to-server cron secret when configured
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret && cronSecret.length >= 32) {
    const a = Buffer.from(token);
    const b = Buffer.from(cronSecret);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return null;
    }
  }

  const client = getVerifier();
  if (!client) return Response.json({ error: 'Auth service unavailable' }, { status: 503 });

  const { data, error } = await client.auth.getClaims(token);
  const sub = data?.claims?.sub;
  if (error || !sub || data.claims.role !== 'authenticated' || data.claims.is_anonymous) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ownerId = process.env.VAULT_OWNER_USER_ID?.trim();
  const ownerEmail = typeof data.claims.email === 'string' && data.claims.email.trim().toLowerCase() === OWNER_EMAIL;
  if (sub !== ownerId && !ownerEmail) {
    return Response.json({ error: 'Forbidden: owner access required' }, { status: 403 });
  }

  return null;
}
