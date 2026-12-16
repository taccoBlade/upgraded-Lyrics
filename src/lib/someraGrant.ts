import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const token = /^[A-Za-z0-9_-]{43}$/;
export const validChallenge = (value: unknown): value is string => typeof value === 'string' && value.length === 43 && token.test(value);
export const sessionSeconds = 4 * 60 * 60;

export function issueGrant(secret: string, challenge: string, now: number) {
  if (!secret || !validChallenge(challenge)) throw new Error('Invalid pairing request');
  const expiry = now + sessionSeconds;
  const signature = createHmac('sha256', secret).update('gatekeep/somera/v1/' + expiry + '/' + challenge).digest('base64url');
  return expiry + '.' + signature;
}

export function grantExpiry(secret: string, proof: unknown, grant: unknown, now: number) {
  if (!secret || !validChallenge(proof) || typeof grant !== 'string' || grant.length !== 54 || !/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(grant)) return 0;
  const expiry = Number(grant.slice(0, 10));
  if (expiry <= now || expiry > now + sessionSeconds) return 0;
  const challenge = createHash('sha256').update(proof).digest('base64url');
  const expected = issueGrant(secret, challenge, expiry - sessionSeconds);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(grant)) ? expiry : 0;
}
