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

export const MAX_VAULT_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;

/**
 * Caps open-ended or oversized Range requests to <= 2 MB so progressive audio
 * playback stays well under Vercel's 4.5 MB serverless function payload limit.
 */
export function buildCappedVaultRangeHeader(
  rawRange: string | null,
  fileSizeBytes: number | null
): string | null {
  const match = rawRange?.match(/^bytes=(\d+)-(\d*)$/i);
  if (match) {
    const start = Number(match[1]);
    if (!Number.isFinite(start) || start < 0) return rawRange;
    const requestedEnd = match[2] ? Number(match[2]) : null;
    const maxEnd = start + MAX_VAULT_STREAM_CHUNK_BYTES - 1;
    let effectiveEnd =
      requestedEnd !== null && Number.isFinite(requestedEnd) && requestedEnd >= start
        ? Math.min(requestedEnd, maxEnd)
        : maxEnd;
    if (fileSizeBytes && fileSizeBytes > 0) {
      effectiveEnd = Math.min(effectiveEnd, fileSizeBytes - 1);
    }
    if (effectiveEnd < start) return `bytes=${start}-${start}`;
    return `bytes=${start}-${effectiveEnd}`;
  }

  if (fileSizeBytes && fileSizeBytes > MAX_VAULT_STREAM_CHUNK_BYTES) {
    return `bytes=0-${MAX_VAULT_STREAM_CHUNK_BYTES - 1}`;
  }
  return rawRange;
}
