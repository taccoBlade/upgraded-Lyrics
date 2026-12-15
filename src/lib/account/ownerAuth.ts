export const OWNER_EMAIL = 'saumyaparekh937@gmail.com';
export const OWNER_EMAILS: ReadonlySet<string> = new Set([
  OWNER_EMAIL,
  'techsam927@gmail.com',
]);

export interface OwnerAuthResult {
  readonly authorized: boolean;
  readonly status: 200 | 401 | 403 | 503;
  readonly reason?: string;
}

/** Only verified authenticated accounts qualify. Creative tools require the primary owner. */
export async function verifyOwnerRequestWithVerifier(
  req: Request,
  options: {
    primaryOnly?: boolean;
    accountsEnabled: boolean;
    supabaseUrl?: string;
    supabasePublishableKey?: string;
    verifyToken?: (
      token: string
    ) => Promise<{ email?: string | null; isAnonymous?: boolean; role?: string } | null>;
  }
): Promise<OwnerAuthResult> {
  if (!options.accountsEnabled) {
    return {
      authorized: false,
      status: 401,
      reason: 'Account verification required for owner diagnostics',
    };
  }
  if (!options.supabaseUrl || !options.supabasePublishableKey) {
    return { authorized: false, status: 503, reason: 'Auth verifier not configured' };
  }
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (!token) {
    return { authorized: false, status: 401, reason: 'Missing bearer token' };
  }
  if (!options.verifyToken) {
    return { authorized: false, status: 503, reason: 'Token verifier unavailable' };
  }

  const claims = await options.verifyToken(token);
  if (!claims || claims.isAnonymous || claims.role !== 'authenticated') {
    return { authorized: false, status: 401, reason: 'Invalid session' };
  }

  const normalized = (claims.email || '').trim().toLowerCase();
  if (options.primaryOnly ? normalized !== OWNER_EMAIL : !OWNER_EMAILS.has(normalized)) {
    return { authorized: false, status: 403, reason: 'Owner access restricted' };
  }

  return { authorized: true, status: 200 };
}
