import { adminClient, result } from '@/lib/account/server';
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED !== 'true' || !process.env.NEXT_PUBLIC_SITE_URL)
    return result(503);
  if (req.headers.get('origin') !== new URL(process.env.NEXT_PUBLIC_SITE_URL).origin)
    return result(403);
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length') || 0) > 256
  )
    return result(400);
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (!token) return result(401);
  try {
    const reader = req.body?.getReader();
    if (!reader) return result(400);
    let body = '';
    const decoder = new TextDecoder();
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      body += decoder.decode(chunk.value, { stream: true });
      if (body.length > 256) {
        await reader.cancel();
        return result(400);
      }
    }
    if (JSON.parse(body).confirmation !== 'DELETE') return result(400);
  } catch {
    return result(400);
  }
  try {
    const admin = adminClient();
    const [verified, claims] = await Promise.all([
      admin.auth.getUser(token),
      admin.auth.getClaims(token),
    ]);
    const user = verified.data.user,
      jwt = claims.data?.claims;
    const now = Date.now() / 1000;
    if (
      verified.error ||
      claims.error ||
      !user ||
      jwt?.sub !== user.id ||
      !jwt?.amr?.some(
        (a: any) =>
          (a.method === 'oauth' || a.method === 'password') && Number(a.timestamp) > now - 300 && Number(a.timestamp) <= now + 5,
      )
    )
      return result(401);
    const recovery = adminClient(true);
    const tombstone = await recovery
      .from('gk_deletions')
      .upsert({ owner_id: user.id }, { onConflict: 'owner_id', ignoreDuplicates: true });
    if (tombstone.error) return result(503);
    const removed = await admin.auth.admin.deleteUser(user.id);
    return removed.error ? result(503) : result(200, true);
  } catch {
    return result(503);
  }
}
