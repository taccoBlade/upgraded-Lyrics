# GATEKEEP. FLOW — Dependencies & License Compliance

No new npm packages or external SaaS APIs were installed for GATEKEEP FLOW v2.0.

---

## 1. Retained / Existing Stack Summary (from `package.json`)

| Dependency | Version Range | Usage in FLOW / App | Notes |
|---|---|---|---|
| `next` | `^15.1.7` | App Router & API endpoints | MIT |
| `react` / `react-dom` | `^19.0.0` | UI components (`DjFlowDrawer`, `ThemeTransitionOrchestrator`) | MIT |
| `zustand` | `^5.0.3` | `usePlayerStore` player & queue state | MIT |
| `dexie` | `^4.4.7` | `GatekeepDatabase` Schema v2 IndexedDB `flowAnalysisProfiles` cache | Apache-2.0 |
| `meyda` | `^5.6.3` | Existing repo audio feature dependency (`Audio` utilities) | MIT |
| `@supabase/supabase-js` | `2.119.0` | Server-side owner session token verification (`requireOwner`) | MIT |

---

## 2. Evaluated & Deferred Dependencies (Spec Page 13)

| Candidate Package | Evaluation Outcome | Reason |
|---|---|---|
| **Essentia.js** | Not installed | Built self-contained zero-dependency Ellis DP beat tracker & Goertzel/Krumhansl HPCP in `TrackAnalysisProfile.ts` (`src/engine/flow` total = `0.18 MB`), avoiding WASM bundle overhead while hitting `1.00 ms` median synthetic beat residual. |
| **Rubber Band / SoundTouch** | Not installed | AGPL / GPL / LGPL licensing & binary bundle footprint evaluated unnecessary for `±4%` bounds; native browser pitch-preserving `playbackRate` + step slew active. |
| **Client-side Source Separation / Demucs** | Rejected for public bundle | Multi-hundred-MB model weights violate `20 MB` / low-bandwidth constraints; spectral mid attenuation handles `vocal_relay`. |
