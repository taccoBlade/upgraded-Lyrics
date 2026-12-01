# NEXUS — Security Hardening & PROJECT BLACKWALL Guardrails

**Status**: `Implemented` & `Tested` (`src/engine/nexus/security/`)

---

## 1. Threat Model & Hard Boundaries

1. **No Server-Side Open Proxy / SSRF**: Serverless routes (`/api/catalog/search`, `/api/nexus/diagnostics`, future server helpers) MUST NEVER fetch user-supplied arbitrary URLs or act as raw audio relays.
2. **Untrusted Upstream Payloads**: External catalog JSON (Track titles, artist names, artwork URLs, stream URLs) can contain `javascript:` URIs, private intranet URLs (`http://169.254.169.254/...`, `http://127.0.0.1/...`), oversized blobs, or XSS payloads.
3. **Secret Exposure Prevention**: API keys (`AUTH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, future `YOUTUBE_API_KEY`) must stay strictly server-side; client-side bundles may hold only intentionally public OAuth client IDs (e.g., `NEXT_PUBLIC_SPOTIFY_CLIENT_ID`).
4. **Owner-Only Diagnostics Access Control**: Infrastructure health metrics, circuit states, and provider policy configuration MUST NOT leak publicly; access is restricted strictly to authenticated owner account `saumyaparekh937@gmail.com` both client-side (`entitlements.ts`) and server-side (`/api/nexus/diagnostics/route.ts`).

---

## 2. Implemented Guards (`src/engine/nexus/security/`)

### 2.1 Strict Stream & Artwork URL Validation (`urlValidator.ts`)
`validateExternalMediaUrl(rawUrl, allowedHosts, options)`:
- Rejects empty/non-string/oversized URLs (`> 2048` chars).
- Permits relative local demo assets ONLY when matching `/^\/demo\/[a-zA-Z0-9._/-]+$/` without `..` traversal.
- Requires `https:` scheme on all remote URLs (blocks `http:`, `javascript:`, `data:`, `blob:` unless explicitly flagged, `file:`, `ftp:`).
- Rejects embedded userinfo (`username:password@host`).
- Blocks loopback/private/link-local hosts:
  - `localhost`, `*.localhost`, `*.local`, `*.internal`
  - IPv4 `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `0.0.0.0/8`, `100.64.0.0/10`
  - IPv6 `::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped `::ffff:...`
- Enforces hostname allowlist per provider (`discoveryprovider.audius.co`, `*.audius.co`, `*.storage.jamendo.com`, `mzstatic.com`, `scdn.co`, etc.) so compromised search JSON cannot redirect playback to arbitrary phishing/SSRF endpoints.

### 2.2 Metadata Sanitizer & Diagnostic Redactor (`sanitizer.ts`)
- `sanitizeText(value, maxLen)`: Strips ASCII control chars (`\x00-\x1F`, `\x7F`), collapses excessive whitespace, truncates safely (`<= 240` chars titles/artists).
- `redactSecretFields(obj)`: Deep-scrubs keys matching `/secret|token|key|password|authorization|cookie|credential/i` before recording diagnostics or telemetry.
- Never executes dynamic remote code (`eval`, `new Function`, untrusted remote JS plugins — unlike desktop extension models).

### 2.3 Server-Side Owner Route Protection (`/api/nexus/diagnostics`)
- Validates signed NextAuth / Supabase session token on the server via `getAuthenticatedAccount(req)` (`requireAccount` pattern) AND compares `session.email.toLowerCase() === 'saumyaparekh937@gmail.com'`.
- Fails closed with HTTP `401` when unauthenticated and HTTP `403` for any non-owner signed-in user (even if dev mode has accounts disabled or header spoofing is attempted—does NOT trust client-supplied email headers!).
- Never exposes `process.env` secret values; returns boolean configuration state (`configured: boolean`) + sanitized in-memory health/latency telemetry only.
