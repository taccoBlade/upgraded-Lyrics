# NEXUS — FLOW Autonomous Transition & Feature Compatibility

**Status**: `Implemented` & `Tested` (`src/engine/nexus/recommendations/FlowPlanner.ts`)  
**Repository Audit Finding**: Existing `main` contains `DropAnticipationEngine.ts`, `TrackOutroEngine.ts`, and basic artist/album queue continuation, while full harmonic crossfade (`useQueueCrossfade.ts`) existed only on `origin/feature/crossfade-engine` and autonomous FLOW DJ matching was **incomplete**. NEXUS introduces `FlowPlanner` cleanly without modifying the visual UI.

---

## 1. Provider Capability Negotiation for GATEKEEP Features

| Feature | Direct CORS Full MP3 (`Demo`, `Audius`, `Jamendo`, `BYO OpenSubsonic`) | Non-CORS Audio Element (`legacy mirrors`) | DRM / IFrame Sandboxed (`Spotify SDK`, future `YouTube IFrame`) |
|---|---|---|---|
| **Standard Playback & Lock-Screen** | Full | Full (unmuted native `<audio>`) | Native SDK / IFrame control |
| **Precise Timeline Seeking** | Full (Note: `Audius` creatornode serves `200` without `206`, so distant forward seek waits for buffer) | CDN dependent | SDK / IFrame API seek |
| **10-Band EQ & 256-Bin FFT (`SoundCore`)** | **Full Web Audio DSP** | **Disabled** (`analysisAvailable = false`, procedural pulse) | **Disabled** (sandboxed / EME DRM blocks PCM) |
| **THE MOMENT Analyzer** | **Full PCM + Lyrics** | Lyrics timing only | Lyrics timing only |
| **Lyrics Sync (`lrclib.ts` + `/api/lyrics`)** | **Full** | **Full** | **Full** (clock-driven sync) |
| **FLOW Transition Strategy** | `harmonic_crossfade` or `clean_sequenced_gapless` | `clean_sequenced_cut` (crossfade suppressed to prevent Web Audio silence bug) | `clean_sequenced_cut` |

---

## 2. `FlowPlanner` Compatibility Scoring & Transition Logic

1. **Musical & Cultural Continuity (`scoreTransition(current, candidate)`)**:
   - Infers lightweight attributes from canonical track metadata (`language`, `genres`, `normalizedArtist`, `durationMs`, `palette`, `bpmEstimate`, `energyEstimate`).
   - Scores compatibility on shared language/regional pool (preventing jarring Hindi -> hardstyle shifts unless seeded), genre/vibe proximity, tempo/energy continuity, and duplicate-artist cooldown.
2. **Honest Transition Mode Selection (`planTransition(fromTrack, toTrack, fromCaps, toCaps)`)**:
   - Selects `'harmonic_crossfade'` (with tailored overlap `ms` + intro/outro fade profile) **ONLY when both outgoing and incoming tracks verify `permitsCrossfade && permitsWebAudioPCM`**.
   - Downgrades cleanly to `'clean_sequenced_cut'` when either source lacks CORS/PCM capability (preserving playback reliability and avoiding muted/silent `<audio>` glitches).
