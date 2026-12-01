# NEXUS — Deterministic Recording Matching Engine (`src/engine/nexus/matching/`)

**Status**: `Implemented` & `Tested` (`RecordingMatcher.ts` + backward-compatible `CatalogMatcher.ts` integration)

---

## 1. Multi-Stage Verification Pipeline

Instead of fuzzy string guessing alone, `RecordingMatcher.evaluateCandidate(target, candidate)` executes a strict ordered cascade:

1. **Stage 1 — Exact External Recording Identifiers**:
   - Exact normalized `ISRC` match (weighted confidence `1.0` unless duration diverges `> 20s` or version hard-conflicts).
   - Exact `MBID` or `SpotifyId` match across canonical records (`0.98`).
2. **Stage 2 — Normalized Identity + Version Compatibility**:
   - Computes version types on both `target` and `candidate` (`classifyVersion()`).
   - **Hard Reject Rules**:
     - Studio request vs `cover`, `karaoke`, `slowed`, `sped_up`, `remix` candidate -> rejected immediately (`rejectReason: 'version_conflict'`).
     - Studio request vs `live` candidate -> rejected unless `target` itself requests live (`live` vs `studio` rejection required by `f77_migrate_library.test.mjs`).
     - `studio` vs `remaster` -> allowed if duration difference `<= 15,000ms` (with slight score preference for exact studio).
     - Duration delta `> 25,000ms` (when both > 0) -> hard rejection (`rejectReason: 'duration_mismatch'`).
   - **Tribute / Impersonation Guard**: Rejects candidates where uploader/artist includes `karaoke`, `tribute`, `cover band`, `lullaby`, or misses primary artist overlap while claiming exact song title.
3. **Stage 3 — Weighted Confidence Score** (`[0..1]`):
   - Normalized Title Similarity (exact + transliteration phonetic check): **`0.40`**
   - Artist Token Alignment (primary artist weighted higher than featured): **`0.30`**
   - Duration Proximity (`<= 3s` = 1.0, `<= 10s` = 0.85, `<= 20s` = 0.55): **`0.20`**
   - Album / Edition Alignment (neutral `0.5` when missing rather than false penalty): **`0.10`**
   - Exact title + exact artist + duration within 4s unlocks exact-tier boost; acceptance threshold `score >= 0.72`.

---

## 2. Safeguards Against False Substitution

Live benchmarks against Audius proved why conservative rejection matters: searching `"Tum Hi Ho Arijit Singh"` returned `"Arijit Singh - Tum Hi Ho (fingerstyle cover)"` and `"Blinding Lights The Weeknd"` returned `"Remix Version"`. `RecordingMatcher` refuses to silently pass off covers, fingerstyle instrumentals, or slowed edits as original studio tracks—marking unresolvable tracks honestly as `'unresolved'` so user libraries never silently degrade into wrong covers.
