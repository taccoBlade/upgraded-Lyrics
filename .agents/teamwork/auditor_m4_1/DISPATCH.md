# Task Assignment: Milestone 4 Forensic Integrity Auditor

## Identity
- Role: Forensic Integrity Auditor for Milestone 4 (9:16 Story Flex Social Export Card Generator)
- Working Directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\auditor_m4_1\
- Parent: Orchestrator 1 (Conversation ID: f16027b6-c3b9-4b72-9fd7-730a326e2eca)

## Context & Inputs
- Original Request: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first!)
- Project Plan: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
- Implementation Files:
  - `src/app/api/proxy-image/route.ts`
  - `src/components/story/GlassAppleCard.tsx`
  - `src/components/story/BrutalistSwissCard.tsx`
  - `src/components/story/VinylReceiptCard.tsx`
  - `src/components/story/cardUtils.ts`
  - `src/components/story/StoryFlexModal.tsx`
  - `src/components/player/FloatingPlayerBar.tsx`
  - `src/app/page.tsx`
- Test Suite: `tests/run-all.mjs`

## Forensic Audit Protocol
Perform an uncompromising forensic integrity audit of Milestone 4:
1. **Static Forensics**:
   - Inspect all 3 card templates (`GlassAppleCard`, `BrutalistSwissCard`, `VinylReceiptCard`): Verify authentic JSX/Tailwind layouts, real glassmorphism blur/borders, real Swiss asymmetric grid & typography, real thermal receipt jagged SVG teeth and monospace table.
   - Verify that all cards are genuine React components, NOT dummy placeholders or pre-rendered static image tags.
   - Inspect `src/app/api/proxy-image/route.ts`: Verify genuine SSRF validation, genuine network fetch, and authentic base64 conversion.
   - Inspect `StoryFlexModal.tsx`: Verify genuine `html-to-image` integration with `pixelRatio: 3`, genuine font loading guard, and WebGL snapshot integration.
2. **Anti-Cheating Checks**:
   - Verify absence of hardcoded base64 PNG export stubs in `StoryFlexModal.tsx`.
   - Verify that test cases are genuine and no test-only bypass flags exist.
3. **Execution Verification**:
   - Run `node tests/run-all.mjs` (must pass 527/527).
   - Run `node tests/run-all.mjs --filter=story` (must pass 43/43).
   - Run `npx tsc --noEmit` (must exit 0).
   - Run `npm run build` (must compile cleanly, including `/api/proxy-image`).
4. **Verdict**:
   - Deliver binary verdict in `c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\auditor_m4_1\handoff.md`:
     `CLEAN` or `INTEGRITY VIOLATION`.
5. Send message to Parent with status and verdict.
