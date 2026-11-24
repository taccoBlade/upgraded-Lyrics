# GATEKEEPENGINE V2: Migration Roadmap & Component Evolution Plan

**Document ID**: `docs/architecture/MIGRATION_ROADMAP.md`  
**Milestone**: Milestone 4 (Phase 1: Architecture Specifications & TypeScript Contracts)  
**Target Repository**: `c:\Users\saumy\Downloads\gatekeep-engine-v2`  
**Feature Branch**: `feature/gatekeep-engine-v2`  
**Author**: Architecture & Contracts Author  
**Date**: 2026-11-24  
**Status**: APPROVED / NORMATIVE  

---

## 1. Executive Summary

The migration from GATEKEEP V1 to GATEKEEPENGINE V2 is designed as an **incremental, non-breaking phased transition**. 

Because GATEKEEP is an active production visualizer supporting 10 authentic Greek-mythology themes (Astraeus, Daemon, Pyraxis, Axioma, Erebos, Eris, Euphonia, Mnemosyne, Oneiris, and Thalassion), any abrupt rewrite risks runtime regressions, audio dropouts, and broken theme rendering.

This roadmap details the 5-phase evolution plan (Phase 0 through Phase 4), establishes the backward-compatibility adapter lifecycle, outlines the migration matrix for all 10 authentic visualizer themes, and defines the formal deprecation schedule.

---

## 2. Phased Evolution Overview (Phase 0 to Phase 4)

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                           GATEKEEPENGINE V2 EVOLUTION TIMELINE                              │
├─────────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                             │
│  [ Phase 0: Discovery & Baseline Profiling ] (Milestones 1 - 3) ──▶ [ COMPLETED ✅ ]        │
│  - Isolated Git worktree setup at ../gatekeep-engine-v2                                     │
│  - Empirical codebase audit & baseline performance profiling (PERFORMANCE_AUDIT.md)        │
│  - Research suite: Player landscape, providers, DSP, lyrics, free infra                     │
│                                                                                             │
│  [ Phase 1: Architecture Contracts & PoC ] (Milestones 4 - 6) ───▶ [ IN PROGRESS ⏳ ]       │
│  - Author 4 architecture specs in docs/architecture/                                        │
│  - Define complete TypeScript contracts in src/engine/ (Layer 0-4 strict DAG)              │
│  - Implement playback & analysis proof of concept (PoC) with 10-band EQ & honest degradation│
│  - Comprehensive regression test verification (341/341 tests green)                         │
│                                                                                             │
│  [ Phase 2: Core Subsystem Implementation ] (Milestones 7 - 9) ──▶ [ PLANNED 📅 ]          │
│  - Implement PlaybackCore with deterministic FSM and HTML5 transport                        │
│  - Implement SoundCore with 10-band ISO EQ cascade & dual-element audio routing             │
│  - Implement SyncCore with vocal onset clamping & module CJK segmenter                      │
│  - Implement FrameBus 60 FPS loop & throttled React bridge (10 Hz)                          │
│                                                                                             │
│  [ Phase 3: Visualizer & Component Migration ] (Milestones 10 - 12) ▶ [ PLANNED 📅 ]        │
│  - Migrate all 10 authentic themes to direct FrameBus subscriptions                         │
│  - Implement IThemeLifecycle contracts (clean WebGL_lose_context teardown)                  │
│  - Transition HUD and ControlBar to throttled 10 Hz React bridge                            │
│                                                                                             │
│  [ Phase 4: Production Hardening & Deprecation ] (Milestones 13 - 14) ▶ [ PLANNED 📅 ]      │
│  - Dual-run verification and performance regression audit                                   │
│  - Merge feature branch into main worktree                                                  │
│  - Deprecate legacy AudioController.tsx and direct 60 Hz Zustand mutations                 │
│                                                                                             │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Backward Compatibility Adapter Lifecycle

To guarantee that legacy components continue functioning throughout the multi-week migration, GATEKEEPENGINE V2 introduces the `usePlayerStoreShim` facade.

### 3.1 Architecture of the Adapter Bridge

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    ADAPTER LIFECYCLE ARCHITECTURE                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   [ Existing Legacy Components ]       [ Migrated V2 Visualizers ]      │
│   - PersistentPlaybackDock             - Pyraxis (Thermal FLIR)         │
│   - ControlBar                         - Thalassion (Abyssal Trench)    │
│   - InteractiveThemeCapsule            - Astraeus (Constellation)       │
│                │                                     │                  │
│                │ (10 Hz Throttled React)             │ (60 FPS Direct)  │
│                ▼                                     ▼                  │
│      ┌──────────────────┐                  ┌──────────────────┐         │
│      │usePlayerStoreShim│                  │     FrameBus     │         │
│      │  (Zustand Facade)│                  │(Direct Callbacks)│         │
│      └─────────┬────────┘                  └─────────┬────────┘         │
│                │                                     │                  │
│                ▼                                     │                  │
│   ┌──────────────────────────────────────────────────┴───────────────┐  │
│   │                        GATEKEEPENGINE V2                         │  │
│   │  [PlaybackCore] ──▶ [SoundCore (10-Band EQ)] ──▶ [SyncCore]      │  │
│   └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Phased Adapter Lifecycle:
1. **Bridge Phase (Phase 1 & 2)**:
   - `usePlayerStoreShim` wraps the V2 engine singleton.
   - All existing visualizers and UI docks consume `usePlayerStore` as before.
   - The engine synchronizes state to the shim at a throttled 10 Hz rate for scrubbers, but visualizers can opt-in to the 60 FPS `FrameBus`.
2. **Dual-Run Verification Phase (Phase 3)**:
   - Components are migrated one by one to `FrameBus.subscribe()`.
   - Side-by-side performance verification confirms zero frame drops and zero memory leaks.
3. **Deprecation Phase (Phase 4)**:
   - `AudioController.tsx` is completely decommissioned.
   - `usePlayerStore` is simplified to a lightweight UI state store (theme selection, modal state, volume preferences), while audio playback and 60 FPS synchronization live entirely in `GatekeepEngine`.

---

## 4. Visualizer Migration Matrix (All 10 Authentic Themes)

The 10 authentic visualizer themes in `src/components/visualizer/themes/` will be migrated from passive React rendering to high-performance `FrameBus` subscriptions according to the matrix below:

| # | Theme Key | Authentic Name | Rendering Layer | Legacy State Source | Target V2 Subscription | Lifecycle Teardown (`IThemeLifecycle`) | Target Milestone |
|---|---|---|---|---|---|---|---|
| 1 | `constellation` | **ASTRAEUS** | HTML5 Canvas 2D (200 stars, cosmic fluid) | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | `ctx.clearRect()`, cancel rAF | Milestone 10 |
| 2 | `js-terminal` | **DAEMON** | Monospace DOM / CSS Matrix | React `usePlayerStore` (60 Hz selector) | Throttled `FrameBus.subscribe(15Hz)` | Clear terminal stream buffers | Milestone 10 |
| 3 | `thermal-flir` | **PYRAXIS** | WebGL 2.0 (Ironbow fragment shader) + 2D Canvas | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | `WEBGL_lose_context`, delete shaders/textures | Milestone 11 |
| 4 | `swiss-editorial`| **AXIOMA** | Pure CSS Typography & Kinetic DOM | React `usePlayerStore` (60 Hz selector) | Throttled `FrameBus.subscribe(30Hz)` | DOM element unmount | Milestone 10 |
| 5 | `void` | **EREBOS** | Canvas 2D Gravitational Ingestion | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | Clear gravitational particle arrays | Milestone 11 |
| 6 | `riot-zone` | **ERIS** | Canvas 2D Kinetic Stroboscopic Glitch | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | Cancel glitch timer intervals | Milestone 11 |
| 7 | `spotify-card-3d`| **EUPHONIA** | CSS 3D Perspective + Framer Motion | React `usePlayerStore` (60 Hz selector) | Throttled `FrameBus.subscribe(30Hz)` | Reset CSS 3D transform matrices | Milestone 10 |
| 8 | `xerox-89` | **MNEMOSYNE** | Canvas 2D Halftone Dither Engine | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | Release ImageData bitmap buffers | Milestone 11 |
| 9 | `overworld` | **ONEIRIS** | Canvas 2D Retro Pixelated Horizon | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | Reset pixel tile map cache | Milestone 11 |
| 10| `abyssal-trench`| **THALASSION**| WebGL 2.0 (Bioluminescent shader) + Wake Particles | React `usePlayerStore` (60 Hz selector) | Direct `FrameBus.subscribe()` | `WEBGL_lose_context`, delete VAO/FBO buffers | Milestone 11 |

---

## 5. Teardown Lifecycle Contract (`IThemeLifecycle`)

To eliminate WebGL context exhaustion (LT-04) and main-thread transition spikes (LT-03), all WebGL and Canvas visualizers must implement the following lifecycle contract:

```typescript
export interface IThemeLifecycle {
  /** Initialize WebGL programs, allocate canvas framebuffers, register FrameBus */
  mount(container: HTMLElement, frameBus: IFrameBus): void;

  /** Pause animation loops when theme is occluded or in background tab */
  pause(): void;

  /** Resume animation loops */
  resume(): void;

  /**
   * Mandatory cleanup:
   * 1. Unsubscribe from FrameBus
   * 2. Delete WebGL textures, shaders, and programs
   * 3. Invoke gl.getExtension('WEBGL_lose_context')?.loseContext()
   * 4. Clear Canvas 2D ImageData buffers
   */
  dispose(): void;
}
```

---

## 6. Deprecation Schedule & Breaking Changes

| Phase | Milestone | Target | Action | Breaking? |
|---|---|---|---|---|
| **Phase 1** | M4 | `src/engine/` | Introduce Layer 0-4 TypeScript contracts | No (Pure additive) |
| **Phase 1** | M5 | `tests/poc/` | Implement PoC audio transport and DSP graph | No (Isolated harness) |
| **Phase 2** | M7-M9 | `src/engine/` | Implement core subsystems and singleton engine | No (Parallel runtime) |
| **Phase 3** | M10-M11 | `src/components/visualizer/` | Migrate 10 themes to `FrameBus` & `IThemeLifecycle` | No (Adapter backward-compatible) |
| **Phase 3** | M12 | `src/components/player/` | Migrate HUD and docks to throttled React bridge | No (Store API preserved) |
| **Phase 4** | M13 | `src/components/player/AudioController.tsx` | **DEPRECATE & REMOVE**: Replaced by `PlaybackCore` | Internal only |
| **Phase 4** | M14 | `src/stores/usePlayerStore.ts` | **DEPRECATE 60Hz MUTATIONS**: Store reduced to UI state | Yes (Direct 60Hz state listeners must use FrameBus) |
