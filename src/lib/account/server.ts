import 'server-only';
import { createClient } from '@supabase/supabase-js';

export function adminClient(recovery = false) {
  const url = recovery ? process.env.RECOVERY_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = recovery ? process.env.RECOVERY_SERVICE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !url ||
    !key ||
    (recovery && new URL(url).origin === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin)
  )
    throw new Error('Service configuration incomplete');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, cache: 'no-store', signal: AbortSignal.timeout(10000) }),
    },
  });
}
export function result(status: number, ok = false) {
  return Response.json(
    { ok },
    { status, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } },
  );
}
