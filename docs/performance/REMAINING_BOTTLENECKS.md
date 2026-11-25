# GATEKEEP — Fluid Engine: Remaining Bottlenecks & Roadmap

## 1. Identified Remaining Bottlenecks

1. **Third-Party CORS Album Art Luminance Extraction**:
   - `sampleCover` in `src/hooks/useCoverColors.ts` attempts to read pixel data from album art via a 32x32 canvas.
   - For third-party CDN images that do not serve `Access-Control-Allow-Origin: *`, browser canvas security disallows `getImageData()`, causing a fallback to neutral gray/white ambient colors.
   - *Roadmap Solution*: Route artwork URLs through a lightweight same-origin image proxy or extract dominant palette headers upstream.

2. **Offscreen Canvas Rendering for WebGL Themes**:
   - Currently, WebGL shaders for PYRAXIS and THALASSION run on the main thread canvas.
   - *Roadmap Solution*: In future engine updates, move complex procedural fragment shaders into a Dedicated Web Worker via `OffscreenCanvas` to guarantee zero main-thread impact even on low-end mobile devices.

3. **ServiceWorker Audio Cache for Offline Playback**:
   - Unreleased vault audio tracks and demo audio can be proactively cached in IndexedDB / CacheStorage via the registered Service Worker for instantaneous instant-play upon re-selection.
