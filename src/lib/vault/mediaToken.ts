import { createHmac, timingSafeEqual } from 'node:crypto';

export type VaultMediaKind = 'stream' | 'artwork';

const DEFAULT_MEDIA_TTL_SEC = 6 * 60 * 60;

function resolveSigningSecret(explicitSecret?: string): string | null {
  const secret =
    explicitSecret?.trim() ||
    process.env.VAULT_MEDIA_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return secret && secret.length > 0 ? secret : null;
}

function normalizeTrackId(trackId: string): string {
  return trackId.replace(/^vault:/, '').trim();
}

export function createVaultMediaSignature(
  trackId: string,
  kind: VaultMediaKind,
  expUnixSec: number,
  secret: string
): string {
  const cleanId = normalizeTrackId(trackId);
  return createHmac('sha256', secret)
    .update(`${kind}:${cleanId}:${expUnixSec}`)
    .digest('base64url');
}

/**
 * HTML <audio> and <img> requests cannot carry Authorization headers, so Vault
 * media routes accept a short-lived HMAC token bound to (kind, trackId, exp).
 */
export function appendSignedVaultMediaParams(
  path: string,
  trackId: string,
  kind: VaultMediaKind,
  ttlSec = DEFAULT_MEDIA_TTL_SEC,
  explicitSecret?: string
): string {
  const secret = resolveSigningSecret(explicitSecret);
  if (!secret) return path;

  const exp = Math.floor(Date.now() / 1000) + Math.max(60, Math.floor(ttlSec));
  const sig = createVaultMediaSignature(trackId, kind, exp, secret);
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}exp=${exp}&sig=${sig}`;
}

export function verifyVaultMediaToken(
  rawUrl: string,
  trackId: string,
  kind: VaultMediaKind,
  explicitSecret?: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
): boolean {
  const secret = resolveSigningSecret(explicitSecret);
  if (!secret) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://localhost');
  } catch {
    return false;
  }

  const expRaw = parsed.searchParams.get('exp');
  const sig = parsed.searchParams.get('sig') ?? '';
  if (!expRaw || !sig) return false;

  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp < nowUnixSec) return false;

  const expected = createVaultMediaSignature(trackId, kind, exp, secret);
  const providedBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(providedBuf, expectedBuf);
}
