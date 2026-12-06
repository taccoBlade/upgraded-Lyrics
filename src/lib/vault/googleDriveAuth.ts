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

function cleanEnvValue(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

function hasOAuthCreds(): boolean {
  return (
    Boolean(cleanEnvValue(process.env.GOOGLE_OAUTH_CLIENT_ID)) &&
    Boolean(cleanEnvValue(process.env.GOOGLE_OAUTH_CLIENT_SECRET)) &&
    Boolean(cleanEnvValue(process.env.GOOGLE_OAUTH_REFRESH_TOKEN))
  );
}

function hasServiceAccountCreds(): boolean {
  return (
    Boolean(cleanEnvValue(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL)) &&
    Boolean(cleanEnvValue(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY))
  );
}

export function detectVaultAuthMode(): VaultAuthMode {
  if (hasOAuthCreds()) return 'oauth2';
  if (hasServiceAccountCreds()) return 'service_account';

  throw new Error(
    'Google Drive credentials are not configured. Set GOOGLE_OAUTH_* or GOOGLE_SERVICE_ACCOUNT_* env vars.'
  );
}

async function exchangeOAuthRefreshToken(): Promise<CachedToken> {
  const clientId = cleanEnvValue(process.env.GOOGLE_OAUTH_CLIENT_ID);
  const clientSecret = cleanEnvValue(process.env.GOOGLE_OAUTH_CLIENT_SECRET);
  const refreshToken = cleanEnvValue(process.env.GOOGLE_OAUTH_REFRESH_TOKEN);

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
  const email = cleanEnvValue(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  const privateKey = cleanEnvValue(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY).replace(/\\n/g, '\n');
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
    const acquireToken = async (): Promise<CachedToken> => {
      if (mode === 'oauth2') {
        try {
          return await exchangeOAuthRefreshToken();
        } catch (oauthErr) {
          if (hasServiceAccountCreds()) {
            return await exchangeServiceAccountJwt();
          }
          throw oauthErr;
        }
      }
      return await exchangeServiceAccountJwt();
    };
    inFlight = acquireToken()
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

export function classifyVaultDriveError(err: unknown): {
  status: number;
  code: string;
  detail: string;
  error: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  if (/credentials are not configured|Missing Google Drive credentials/i.test(msg)) {
    return {
      status: 503,
      code: 'NO_DRIVE_ENV',
      detail: 'Missing Drive env',
      error: 'Google Drive credentials are not configured on server.',
    };
  }
  if (/OAuth2 token refresh failed|Service Account auth failed|missing access_token/i.test(msg)) {
    const statusMatch = msg.match(/\((\d+)\)/);
    const errMatch = msg.match(/"error"\s*:\s*"([^"]+)"/);
    const detail = statusMatch
      ? errMatch
        ? `${statusMatch[1]}:${errMatch[1]}`
        : `HTTP ${statusMatch[1]}`
      : 'auth_err';
    return {
      status: 502,
      code: 'DRIVE_TOKEN_FAILED',
      detail,
      error: 'Google Drive auth token exchange failed.',
    };
  }
  if (err instanceof DOMException && err.name === 'TimeoutError') {
    return {
      status: 504,
      code: 'DRIVE_TIMEOUT',
      detail: 'Drive timeout',
      error: 'Google Drive request timed out.',
    };
  }
  return {
    status: 502,
    code: 'DRIVE_STREAM_ERROR',
    detail: msg.replace(/[\r\n]+/g, ' ').slice(0, 60) || 'stream_err',
    error: 'Failed to stream audio.',
  };
}

export function clearVaultTokenCacheForTests(): void {
  cached = null;
  inFlight = null;
}
