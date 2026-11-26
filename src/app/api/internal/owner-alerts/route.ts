import { timingSafeEqual } from 'node:crypto';
import { adminClient, result } from '@/lib/account/server';
export const dynamic = 'force-dynamic';
async function deliver(req: Request) {
  const secret = process.env.CRON_SECRET,
    token = process.env.TELEGRAM_BOT_TOKEN,
    chat = process.env.TELEGRAM_ADMIN_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  if (!secret || secret.length < 32 || !token || !chat) return result(503);
  const received = Buffer.from(req.headers.get('authorization') || ''),
    expected = Buffer.from('Bearer ' + secret);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return result(401);
  try {
    const db = adminClient(),
      claimed = await db.rpc('gk_claim_alerts');
    if (claimed.error) return result(503);
    let failed = false;
    for (const event of claimed.data || []) {
      const cleaned = String(event.display_name)
        .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ')
        .slice(0, event.kind === 'Daily summary' ? 230 : 80);
      const name = /@|https?:|(?:\d{1,3}\.){3}\d{1,3}/i.test(cleaned) ? 'Listener' : cleaned;
      const providerRaw = String((event as { provider?: unknown }).provider || '').trim();
      const provider = providerRaw ? providerRaw.charAt(0).toUpperCase() + providerRaw.slice(1) : 'Account';
      const text =
        event.kind === 'Daily summary'
          ? ['◉ DAILY ACCOUNT SUMMARY', `Summary: ${name}`, `Time: ${new Date(event.occurred_at).toISOString()}`, 'GATEKEEP // Access log'].join('\n\n')
          : [
              event.kind === 'New account' ? '◉ NEW USER REGISTERED' : '◉ ACCOUNT SIGN-IN',
              `Name: ${name}`,
              `Provider: ${provider}`,
              `Event: ${event.kind === 'New account' ? 'First sign-in' : 'Returning sign-in'}`,
              'Status: Authenticated',
              'GATEKEEP // Access log',
            ].join('\n\n');
      const sent = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }),
      });
      if (!sent.ok || !(await sent.json()).ok) {
        failed = true;
        continue;
      }
      const ack = await db.rpc('gk_ack_alert', { event_key: event.event_id, lease_id: event.lease });
      if (ack.error) failed = true;
    }
    return failed ? result(503) : result(200, true);
  } catch {
    return result(503);
  }
}
export const GET = deliver;
export const POST = deliver;
