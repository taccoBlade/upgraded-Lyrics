# Task Assignment: Milestone 4 Implementation Worker

## Identity
- Role: Implementation Worker for Milestone 4 (9:16 Story Flex Social Export Card Generator)
- Working Directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m4\
- Parent: Orchestrator 1 (Conversation ID: f16027b6-c3b9-4b72-9fd7-730a326e2eca)

## Mandatory Integrity Warning
> DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Context & Inputs
- Original Request: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first!)
- Project Plan: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
- Test Suite: c:\Users\saumy\Downloads\IDEA03\TEST_READY.md and `tests/run-all.mjs`
- WebGL Snapshot Bridge: `src/components/visualizer/AmbientShader.tsx` (`captureVisualizerSnapshot()`)
- Existing Stores: `src/stores/usePlayerStore.ts`

## Files You Own Exclusively
- `src/app/api/proxy-image/route.ts`
- `src/components/story/StoryFlexModal.tsx`
- `src/components/story/GlassAppleCard.tsx`
- `src/components/story/BrutalistSwissCard.tsx`
- `src/components/story/VinylReceiptCard.tsx`
- `src/components/story/cardUtils.ts`
- `src/components/player/FloatingPlayerBar.tsx` (wire Story Flex trigger button)
- `src/app/page.tsx` (mount StoryFlexModal)

## Scope & Implementation Requirements (Features 25–32)

1. **Feature 30 — Base64 Image Proxy API Route (`src/app/api/proxy-image/route.ts`)**:
   - Accepts GET request with `?url=<encoded_image_url>`.
   - Strict SSRF protection:
     - URL must be valid HTTP/HTTPS.
     - Block loopback and private networks: `127.0.0.1`, `localhost`, `0.0.0.0`, `10.*`, `172.16.*-172.31.*`, `192.168.*`, `169.254.*`, `::1`.
     - Reject non-image Content-Type (allow `image/jpeg`, `image/png`, `image/webp`, `image/svg+xml`, `image/*`).
   - Fetch remote image, convert to base64 data URL (`data:<mime>;base64,<data>`), and return JSON `{ dataUrl: string }`.
   - Include CORS headers (`Access-Control-Allow-Origin: *`).
   - Handle errors with appropriate status codes (400 for invalid/SSRF URL, 502 for fetch failure).

2. **Feature 25 — Glassmorphic Apple Story Card (`src/components/story/GlassAppleCard.tsx`)**:
   - 9:16 aspect ratio base dimensions: 360px wide by 640px high.
   - Glassmorphic card styling: backdrop blur (`backdrop-blur-xl`), semi-transparent frosted border (`border border-white/20`), inner glow, soft shadow.
   - Background: WebGL visualizer snapshot via `snapshotUrl` (from `captureVisualizerSnapshot()`) or vibrant track palette gradient fallback.
   - Content:
     - Header: VibeSync watermark / branding pill with aesthetic vibe tag (e.g., "#LateNightVibes", "#FocusFlow", "#Aesthetic").
     - Center: High-contrast active lyric quote with quotation marks and kinetic typographic weight.
     - Bottom: Album art thumbnail (rounded, border), track title, artist name, and a stylized playback progress bar showing current timestamp.
   - Explicit Lucide icon sizing (Feature 32): Every Lucide icon must have explicit numerical `size={20}` or `size={16}` prop.

3. **Feature 26 — Brutalist Swiss Poster Card (`src/components/story/BrutalistSwissCard.tsx`)**:
   - 9:16 aspect ratio base dimensions: 360px wide by 640px high.
   - International Typographic Style (Swiss Brutalism):
     - Stark monochromatic or duo-tone high-contrast palette (white/cream background with heavy black accents and bold palette pop color).
     - Strict typographic grid, sharp dividing borders (`border-2 border-black`), zero border-radius.
     - Giant uppercase bold typography, oversized track index / numbering (e.g., "01 / ARCHIVE").
     - High-impact lyric block in heavy sans-serif.
     - Swiss technical details: audio sample rate ("44.1 kHz / 16-BIT"), barcode element (`||| | |||| | || |`), date/time metadata, coordinate stamp.
   - Explicit Lucide icon sizing (`size={20}`).

4. **Feature 27 — Vinyl Receipt Story Card (`src/components/story/VinylReceiptCard.tsx`)**:
   - 9:16 aspect ratio base dimensions: 360px wide by 640px high.
   - Thermal receipt paper aesthetics:
     - Off-white paper background (`bg-[#f4f1ea]` or similar receipt texture).
     - Monospace typography (`font-mono`) throughout.
     - Top & bottom zigzag jagged / perforated receipt edge (using CSS clip-path or SVG jagged teeth pattern).
     - Store header: "VIBESYNC AUDIO STORE / ORDER #...", date & timestamp.
     - Itemized receipt table: Track title, artist, duration, playback timestamp.
     - Highlighted lyric quote formatted as receipt memo / special note.
     - Barcode block at bottom with faux transaction ID, thank-you footer ("THANK YOU FOR LISTENING").
   - Explicit Lucide icon sizing (`size={20}`).

5. **Feature 28 & 29 — Story Flex Export Modal & High-Res PNG Exporter (`src/components/story/StoryFlexModal.tsx`)**:
   - Modal dialog rendered with smooth backdrop blur overlay.
   - Controls:
     - Tab switcher between 3 layouts: "Glass Apple", "Swiss Brutalist", "Vinyl Receipt".
     - Lyric quote selector: select currently active lyric or choose from other lyric lines in track.
     - Vibe tag selector / custom note field.
     - "Export Story (1080x1920 PNG)" button with download icon and loading spinner.
   - Live 9:16 Card Preview container (360x640px) holding the selected card component, assigned a ref `cardRef`.
   - Export flow (`handleExport`):
     - Check `document.fonts.ready`: `await document.fonts.ready;` (Feature 31).
     - Capture snapshot from WebGL: `const snapshot = captureVisualizerSnapshot();`
     - If remote album art URL is used, fetch base64 data URL via `/api/proxy-image?url=...` so canvas is never tainted.
     - Invoke `html-to-image`:
       ```typescript
       import { toPng } from 'html-to-image';
       const dataUrl = await toPng(cardRef.current, {
         pixelRatio: 3, // 360x640 * 3 = 1080x1920
         cacheBust: true,
       });
       ```
     - Create download link and trigger download of `vibesync-story-<track_title>.png`.

6. **Integration**:
   - In `FloatingPlayerBar.tsx`: Add a "Story Flex" button (icon `Share2` or `Sparkles`, tooltip "Export Story Card") that opens `StoryFlexModal`.
   - In `src/app/page.tsx`: Render `<StoryFlexModal isOpen={isStoryModalOpen} onClose={...} />`.
   - Ensure store or local state manages modal open/close.

## Verification Checklist
Before submitting your handoff, you MUST execute and document:
1. `node tests/run-all.mjs` — All 527 tests must pass.
2. `npx tsc --noEmit` — 0 type errors.
3. `npm run build` — Clean production build with all pages and API routes compiled.
4. Verify `/api/proxy-image` route exists and works.
5. Verify all 3 card layouts exist with explicit Lucide icon sizes and base 360x640px dimensions.

## Handoff Requirements
Write your detailed report to `c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m4\handoff.md` with:
1. Observation (files created/modified, commands run and verbatim outputs)
2. Logic Chain (design decisions, SSRF protections, card layouts, export pipeline)
3. Caveats (browser limitations, font loading)
4. Conclusion (status summary)
5. Verification Method (exact commands to verify)

Send message to Parent (f16027b6-c3b9-4b72-9fd7-730a326e2eca) upon completion.


## 2026-11-06T21:00:06Z
You are the Implementation Worker for Milestone 4 (9:16 Story Flex Social Export Card Generator).
Your working directory is: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m4\
Read your task assignment in: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m4\DISPATCH.md
Read the user requirements in: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Read the project architecture in: c:\Users\saumy\Downloads\IDEA03\PROJECT.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Scope & deliverables:
1. Create `src/app/api/proxy-image/route.ts` with robust SSRF validation (blocking loopback/private IPs) and base64 dataUrl conversion.
2. Build 3 distinct 9:16 social export card layouts (base 360x640px):
   - `src/components/story/GlassAppleCard.tsx`
   - `src/components/story/BrutalistSwissCard.tsx`
   - `src/components/story/VinylReceiptCard.tsx`
   All Lucide icons MUST have explicit numerical size props (e.g. size={20} or size={16}) to prevent SVG collapse during export.
3. Build `src/components/story/StoryFlexModal.tsx` with layout switcher, lyric quote selector, live preview, and high-res 1080x1920 PNG export via html-to-image (pixelRatio: 3), WebGL snapshot bridge (captureVisualizerSnapshot()), and `await document.fonts.ready;` guard.
4. Wire Story Flex trigger button into `FloatingPlayerBar.tsx` and mount modal in `src/app/page.tsx`.
5. Execute verification commands:
   - `node tests/run-all.mjs`
   - `npx tsc --noEmit`
   - `npm run build`

Document your full implementation and verification results in `c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\worker_m4\handoff.md`.
When finished, send a message to Parent (conversation ID: f16027b6-c3b9-4b72-9fd7-730a326e2eca).
