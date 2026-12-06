const SAFE_DEMO_PATH_RE = /^\/demo\/[a-zA-Z0-9._/-]+$/;
const SAFE_VAULT_PATH_RE = /^\/api\/vault\/(stream|artwork)\/[a-zA-Z0-9._:-]+(\?[a-zA-Z0-9=&._%-]+)?$/;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export interface UrlValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly normalizedUrl?: string;
  readonly hostname?: string;
}

function isPrivateOrReservedIpv4(host: string): boolean {
  const m = host.match(IPV4_RE);
  if (!m) return false;
  const octets = m.slice(1).map((n) => Number(n));
  if (octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true; // Cloud instance metadata SSRF guard
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd') || h.includes('::ffff:')) {
    return true;
  }
  return isPrivateOrReservedIpv4(h);
}

function matchesHostAllowlist(hostname: string, allowlist: readonly string[]): boolean {
  if (!allowlist.length) return false;
  const lower = hostname.toLowerCase();
  return allowlist.some((pattern) => {
    const clean = pattern.toLowerCase().trim();
    if (!clean) return false;
    if (clean === '*') return false; // Never permit wildcard bypasses in provider security checks
    if (clean.startsWith('*.')) {
      const suffix = clean.slice(1); // '.audius.co'
      return lower.endsWith(suffix) || lower === clean.slice(2);
    }
    return lower === clean;
  });
}

/**
 * Validate media/metadata URLs against scheme, credential, SSRF private-IP, and host allowlist rules.
 */
export function validateExternalMediaUrl(
  rawUrl: string | undefined | null,
  allowedHosts: readonly string[],
  options: { allowRelativeDemo?: boolean; allowRelativeVault?: boolean; allowWildcardHttps?: boolean } = {}
): UrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'Empty URL' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) {
    return { valid: false, reason: 'URL length out of bounds' };
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return { valid: false, reason: 'Control characters in URL' };
  }

  // Same-origin bundled demo & authenticated Vault API paths (block path traversal '..')
  if (trimmed.startsWith('/')) {
    if (!trimmed.includes('..')) {
      if (options.allowRelativeDemo && SAFE_DEMO_PATH_RE.test(trimmed)) {
        return { valid: true, normalizedUrl: trimmed, hostname: 'self' };
      }
      if (options.allowRelativeVault && SAFE_VAULT_PATH_RE.test(trimmed)) {
        return { valid: true, normalizedUrl: trimmed, hostname: 'self' };
      }
    }
    return { valid: false, reason: 'Relative path outside permitted /demo/ namespace' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Malformed URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: `Disallowed protocol ${parsed.protocol} (HTTPS required)` };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Embedded URL credentials disallowed' };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { valid: false, reason: `Private or loopback host blocked (${parsed.hostname})` };
  }
  if (!options.allowWildcardHttps && !matchesHostAllowlist(parsed.hostname, allowedHosts)) {
    return { valid: false, reason: `Hostname ${parsed.hostname} not in provider allowlist` };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname: parsed.hostname.toLowerCase(),
  };
}
