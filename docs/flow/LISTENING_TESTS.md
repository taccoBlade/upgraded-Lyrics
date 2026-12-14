# GATEKEEP. FLOW — Evaluation Corpus, Critical Fixtures & Blind Listening Protocol

---

## 1. Automated Deterministic Corpus Fixtures (Verified in `npm test`)

1. **Cultural / Linguistic Continuity (`T1.F102`, AP Dhillon Fixture)**:
   - Seed: Punjabi R&B/Hip-Hop (`96 BPM`).
   - Distractor: Unrelated English synthwave (`96.0 BPM` exact tempo, `M = 1.00`).
   - Verified result: English distractor 100% rejected (`HARD_LANGUAGE_CONFLICT`); authentic same-language/related-artist Punjabi track selected (`0.4611 ms` mean).
2. **Pulse / Meter Accuracy Fixtures (`T1.F103.2`)**:
   - 10 synthetic pulse-train tracks spanning `84, 92, 98, 105, 114, 120, 124, 128, 136, 144 BPM` across `4/4` and `3/4` meters (`421` evaluated beats).
   - Verified result: Median residual `1.00 ms`, p95 residual `3.00 ms`, zero octave errors.
3. **Harmonic Triad Fixtures (`T1.F103.3`)**:
   - Multi-harmonic `C Major (8B)` and `A Minor (8A)` test tones verified cleanly via Goertzel HPCP + Krumhansl profiles.
4. **Heavy Sub-Bass & Vocal Clash Fixtures (`T1.F103.5`, `T1.F104`)**:
   - Confirmed `bass_exchange` produces lower simulated sub-160 Hz `bassBuildupDb` than naive overlap (`continuity`).
   - Confirmed full-duration dual vocal overlaps veto long non-vocal-aware overlaps (`vocal_relay` / `energy_reset`).
5. **Failure Injection Fixtures (`T1.F105.2`)**:
   - Network load failure (`loadTrack -> false`), expired plan rejection, stale `queueRevision` mid-execution rejection, 5 interruption classes (`seek`, `pause`, `queue_edit`, `manual_skip`, `short_track`), and non-PCM `T0` graceful downgrade all verified.

---

## 2. Live Blind Comparative Listening Protocol (`NOT TESTED`)

> **Honest Status**: Headless Node test harnesses cannot substitute for human ear evaluation of commercial master timbre, vocal formant transparency under `playbackRate` time-stretch, or spatial stereo width on Bluetooth headphones and laptop speakers. **Zero live subjective listening scores are claimed.**

When the owner executes staging beta auditioning inside the **Private FLOW Lab** (`DjFlowDrawer` -> `FLOW Lab` button):
1. Select 10 authorized pair fixtures (Punjabi R&B, Hindi Indie, Gujarati Folk/Fusion, Western Pop/Electronic, Instrumental/Ambient, Short `< 30s`, tempo-mismatched explicit user queue).
2. Randomize blinded A/B playback across: `0s cut`, `8s fade`, `12s fade`, and `FLOW v2.0` (loudness-matched).
3. Record 1–5 ratings on naturalness, rhythm stability, harmony, vocal clarity, continuity, and artifacts in staging logs before approving a merge from `feature/flow-engine` to `main`.
