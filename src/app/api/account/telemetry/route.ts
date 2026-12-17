import { createClient } from '@supabase/supabase-js';
import { result } from '@/lib/account/server';
import { recordClientTelemetry } from '@/lib/owner/telemetryStore';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED !== 'true') {
    return result(200, true);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return result(503);

  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const origin = req.headers.get('origin');
  if (site && origin && origin !== new URL(site).origin) return result(403);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (!raw || raw.length > 24576) return result(400);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result(400);
    body = parsed as Record<string, unknown>;
  } catch {
    return result(400);
  }

  const jwt =
    req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1] ??
    (typeof body.token === 'string' && /^[\w.-]{20,8192}$/.test(body.token) ? body.token : null);
  if (!jwt) return result(401);

  try {
    const supabase = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.auth.getUser(jwt);
    const user = data.user;
    if (error || !user || user.is_anonymous) return result(401);

    const saved = await recordClientTelemetry(user.id, body);
    return Response.json(
      { ok: true, storageMode: saved.storageMode },
      { status: 200, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } }
    );
  } catch {
    return result(503);
  }
}
