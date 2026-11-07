# Orchestration Plan — VibeSync

## Objective
Build VibeSync: production-ready aesthetic synced lyrics visualizer, study HUD, and social card exporter web application.

## Overall Strategy (Project Pattern - Dual Track)
1. **Survey Phase (Step 0)**:
   - 3 Explorers / Spec Miner map the codebase, dependencies, exact requirements for R1-R5, edge cases, and contracts.
2. **Decomposition Phase (Step 1)**:
   - Synthesize survey findings into `PROJECT.md` Feature Inventory & Milestones.
   - Milestones:
     - M1: Architecture, Store & Dual-Mode Playback Engine (Demo Mode + Spotify PKCE)
     - M2: LRC Synced Lyrics Pipeline & Kinetic Typography Viewport
     - M3: WebGL Ambient Fluid Shader & Color LERP System
     - M4: 9:16 Story Flex Social Export Card Generator & Proxy Bridge
     - M5: Study HUD Mode & Native Document Picture-in-Picture
     - Final Milestone: Pass 100% of E2E Test Suite (Tiers 1-4) & Adversarial Hardening (Tier 5)
3. **Dual Track Execution**:
   - Implementation Track: Sequential milestone execution via subagents (Explorer -> Worker -> Reviewers -> Challengers -> Forensic Auditor).
   - E2E Testing Track: Parallel opaque-box test suite generation covering Tier 1 (Feature), Tier 2 (Boundary), Tier 3 (Pairwise Combinations), Tier 4 (Real-world Workload). Publishes `TEST_READY.md`.
4. **Final Gate & Hardening**:
   - Verify all tests pass, build succeeds with zero lint/type errors, run forensic audit for zero integrity violations.
   - Report final completion to Sentinel.
