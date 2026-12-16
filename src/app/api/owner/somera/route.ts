import { requireOwner } from '@/lib/account/requireOwner';
import { getOptionalSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import { appendSignedVaultMediaParams } from '@/lib/vault/mediaToken';
import { grantExpiry, issueGrant, validChallenge } from '@/lib/someraGrant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
}

export async function POST(request: Request) {
  const secret = process.env.SOMERA_PAIRING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return reply({ error: 'Pairing unavailable' }, 503);
  const body = await request.json().catch(() => null);
  const now = Math.floor(Date.now() / 1000);
  if (body?.action === 'verify' || body?.action === 'library') {
    const expiry = grantExpiry(secret, body.proof, body.grant, now);
    if (!expiry) return reply({ error: 'Pair again' }, 403);
    if (body.action === 'verify') return reply({ seconds: expiry - now });
    // The stream endpoint imposes a minimum lifetime of one minute.
    if (expiry - now < 60) return reply({ error: 'Pair again' }, 403);
    const db = getOptionalSupabaseAdmin();
    if (!db) return reply({ error: 'Vault unavailable' }, 503);
    const { data, error } = await db.from('vault_tracks').select('id,title,artist_name,album_title,duration_ms')
      .eq('availability_status', 'available').order('title').order('id').limit(200);
    if (error) return reply({ error: 'Vault unavailable' }, 503);
    return reply({ tracks: data.map(t => ({
      id: 'vault:' + t.id, title: t.title, artist: t.artist_name, album: t.album_title || '',
      duration: t.duration_ms || 0,
      uri: appendSignedVaultMediaParams('/api/vault/stream/' + t.id, t.id, 'stream', expiry - now),
      art: appendSignedVaultMediaParams('/api/vault/artwork/' + t.id, t.id, 'artwork', expiry - now),
    })) });
  }
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  if (body?.action !== 'pair' || !validChallenge(body.challenge)) return reply({ error: 'Invalid pairing request' }, 400);
  return reply({ grant: issueGrant(secret, body.challenge, now) });
}
