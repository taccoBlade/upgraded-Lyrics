# PROJECT VAULT — Security Specification (PROJECT BLACKWALL)

1. **Least-Privilege Google Drive Access**
   - Scope restricted to `https://www.googleapis.com/auth/drive.readonly`.
   - Service account is shared **only** on the single `GATEKEEP_VAULT` folder as **Viewer**.
   - Importer and stream adapter validate that any accessed `fileId` belongs to the indexed `vault_tracks` table (and was discovered under `GOOGLE_DRIVE_VAULT_FOLDER_ID`). Arbitrary `?fileId=` proxying is forbidden.

2. **Server-Side Credential Isolation**
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, and `GOOGLE_DRIVE_VAULT_FOLDER_ID` are server-only environment variables.
   - Never exposed to client bundles (`NEXT_PUBLIC_*` prohibited), never logged, never returned in API responses.
   - Access tokens minted server-side and cached in memory with expiry margin; never sent to browsers.

3. **Authentication & Authorization**
   - **Playback & Search:** Protected by `requireAccount(request)` (verified Supabase JWT via `auth.getClaims`).
   - **Admin / Diagnostics / Sync / Metadata Edits:** Protected by `requireVaultOwner(request)` checking `claims.sub === process.env.VAULT_OWNER_USER_ID`.

4. **Supabase Row Level Security (RLS)**
   - `vault_tracks`, `vault_artists`, `vault_albums`, `vault_audio_analysis`: `SELECT` allowed for authenticated users; `INSERT/UPDATE/DELETE` restricted to `service_role` (server-side only).
   - `vault_sync_state` & `vault_api_usage`: `service_role` only (owner diagnostics reads via authenticated server route).

5. **Abuse & Resource Protection**
   - Request validation on `trackId` format, `Range` headers, and search query length (`<= 256` chars).
   - Bounded retries with exponential backoff on `429`/`5xx` (max 3 attempts).
   - Per-user rate limiting and global daily Google Drive API budget circuit breaker.
