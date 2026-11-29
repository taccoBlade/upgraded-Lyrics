import { createClient } from '@supabase/supabase-js';
import { result } from '@/lib/account/server';

export const dynamic = 'force-dynamic';

function formatDuration(totalSec: number) {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m ${rem}s`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

function cleanName(raw: unknown) {
  const cleaned = String(raw || 'Listener')
    .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .trim()
    .slice(0, 80);
  return /@|https?:/i.test(cleaned) ? 'Listener' : cleaned || 'Listener';
}

export async function POST(req: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_ADMIN_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !chat || !url || !anon) return result(503);

  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const origin = req.headers.get('origin');
  if (!site || origin !== new URL(site).origin) return result(403);

  let body: { type?: unknown; token?: unknown; durationSec?: unknown };
  try {
    const reader = req.body?.getReader();
    if (!reader) return result(400);
    const decoder = new TextDecoder();
    let raw = '';
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 16384) { await reader.cancel(); return result(400); }
      raw += decoder.decode(chunk.value, {stream: true});
    }
    raw += decoder.decode();
    if (!raw || raw.length > 16384) return result(400);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return result(400);
  } catch {
    return result(400);
  }

  const jwt =
    req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1] ??
    (typeof body.token === 'string' && /^[\w.-]{20,8192}$/.test(body.token) ? body.token : null);
  if (!jwt) return result(401);

  const type = body.type === 'login' || body.type === 'session' ? body.type : null;
  if (!type) return result(400);

  const durationSec = typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
    ? Math.min(86400, Math.max(0, Math.round(body.durationSec)))
    : 0;
  if (type === 'session' && durationSec < 5) return result(200, true);

  try {
    const supabase = createClient(url, anon, {
      global: { headers: { Authorization: 'Bearer ' + jwt } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.auth.getUser(jwt);
    const user = data.user;
    if (error || !user) return result(401);

    const admission = await supabase.rpc('gk_allow_activity');
    if (admission.error) return result(503);
    if (!admission.data) return result(429);
    const name = cleanName(user.user_metadata?.full_name || user.user_metadata?.name);
    const providerRaw = String(user.app_metadata?.provider || 'account').trim();
    const provider = providerRaw ? providerRaw.charAt(0).toUpperCase() + providerRaw.slice(1) : 'Account';

    const text =
      type === 'login'
        ? ['◉ USER SIGNED IN', `Name: ${name}`, `Provider: ${provider}`, 'GATEKEEP // Live'].join('\n\n')
        : ['◉ SESSION ENDED', `Name: ${name}`, `Time spent: ${formatDuration(durationSec)}`, 'GATEKEEP // Live'].join('\n\n');

    const sent = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }),
    });
    if (!sent.ok) return result(502);
    const payload = (await sent.json()) as { ok?: boolean };
    return payload.ok ? result(200, true) : result(502);
  } catch {
    return result(503);
  }
}
