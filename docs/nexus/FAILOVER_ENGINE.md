# NEXUS — Health Monitoring, Circuit Breakers & Bounded Failover

**Status**: `Implemented` & `Tested` (`src/engine/nexus/health/` & `src/engine/nexus/playback/` & `src/engine/nexus/resolver/`)

---

## 1. Failure Classification & State Machine (`HealthMonitor.ts`)

Every upstream call failure is categorized rather than treated identically:
- `transient_timeout` (network timeout / 502 / 504)
- `rate_limited` (HTTP `429` + honors `Retry-After` seconds/date)
- `auth_revoked` (HTTP `401`/`403` / invalid client key — immediately opens circuit longer rather than hammering dead auth)
- `cors_blocked` (`TypeError` preflight/CORS failure on browser DSP path)
- `upstream_down` (DNS failure / connection refused / repeated `5xx`)
- `geo_blocked` / `schema_changed`

### Circuit Breaker States
```
           failure threshold (e.g. 3 consecutive or auth_revoked)
[HEALTHY] ──────────────────────────────────────────────────────► [OPEN]
   ▲   │                                                            │
   │   └─ 1-2 failures ─► [DEGRADED]                                │ cooldown expired (Retry-After or backoff)
   │                                                                ▼
   └─────────── probe succeeds ──────────────────────────────► [HALF_OPEN]
                                                                    │ probe fails -> re-[OPEN] with capped backoff
```
- Legacy broken sources (`monochrome`) are quarantined (`UNAVAILABLE` / pre-opened cooldown) so GATEKEEP never stalls the search drawer or preloader with repetitive 8-second timeouts.
- Exponential backoff with deterministic/bounded jitter prevents synchronized retry bursts.

---

## 2. Failover Execution & Continuity (`SourceResolver.ts` & `FailoverController.ts`)

1. **Bounded Resolution Budget**: Default max `3` distinct eligible provider attempts and total budget `<= 4500ms`. Never spins infinitely.
2. **State Preservation on Failover**: When mid-track stream errors occur, `FailoverController` captures `{ canonicalId, resumePositionMs, wasPlaying }`, advances cleanly to the next ranked eligible stream source (or reports explicit `PROVIDER_UNAVAILABLE` if exhausted), and restores timestamp once loaded.
3. **Safe Cache Expiry**: Stream URLs with finite `expiresAt` are clamped by safety margin (`expiresAt - 30_000ms`), preventing stale 403 URL playback.
4. **Audio-Element Stabilization (`AudioController.tsx`)**: Existing infinite `0:00` retry hazards on dead `tracks.monochrome.st` origins are short-circuited once failover fails so the UI surfaces a clean recoverable unavailable notice without losing queue/playlist state.
