import { createSign } from 'node:crypto';

const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

export type VaultAuthMode = 'oauth2' | 'service_account';

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  mode: VaultAuthMode;
}

let cached: CachedToken | null = null;
let inFlight: Promise<CachedToken> | null = null;

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function detectVaultAuthMode(): VaultAuthMode {
  const hasOAuth =
    Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID?.trim()) &&
    Boolean(process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()) &&
    Boolean(process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim());
  if (hasOAuth) return 'oauth2';

  const hasServiceAccount =
    Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()) &&
    Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim());
  if (hasServiceAccount) return 'service_account';

  throw new Error(
    'Google Drive credentials are not configured. Set GOOGLE_OAUTH_* or GOOGLE_SERVICE_ACCOUNT_* env vars.'
  );
}

async function exchangeOAuthRefreshToken(): Promise<CachedToken> {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID!.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET!.trim();
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN!.trim();

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google OAuth2 token refresh failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google OAuth2 response missing access_token.');
  }

  return {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + Math.max(60, Number(data.expires_in ?? 3600) - 60) * 1000,
    mode: 'oauth2',
  };
}

async function exchangeServiceAccountJwt(): Promise<CachedToken> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!.trim();
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY!.replace(/\\n/g, '\n').trim();
  const nowSec = Math.floor(Date.now() / 1000);

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: email,
      scope: DRIVE_READONLY_SCOPE,
      aud: TOKEN_ENDPOINT,
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const unsigned = `${header}.${claim}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(privateKey));
  const assertion = `${unsigned}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Service Account auth failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google Service Account response missing access_token.');
  }

  return {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + Math.max(60, Number(data.expires_in ?? 3600) - 60) * 1000,
    mode: 'service_account',
  };
}

export async function getGoogleDriveAccessToken(): Promise<{
  accessToken: string;
  mode: VaultAuthMode;
}> {
  if (cached && Date.now() < cached.expiresAtMs) {
    return { accessToken: cached.accessToken, mode: cached.mode };
  }

  if (!inFlight) {
    const mode = detectVaultAuthMode();
    inFlight = (mode === 'oauth2' ? exchangeOAuthRefreshToken() : exchangeServiceAccountJwt())
      .then((next) => {
        cached = next;
        return next;
      })
      .finally(() => {
        inFlight = null;
      });
  }

  const resolved = await inFlight;
  return { accessToken: resolved.accessToken, mode: resolved.mode };
}

export function clearVaultTokenCacheForTests(): void {
  cached = null;
  inFlight = null;
}
