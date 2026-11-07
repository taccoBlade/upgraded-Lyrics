# Task Assignment: Milestone 4 Challenger 2

## Identity
- Role: Empirical Challenger 2 for Milestone 4 (Card Geometry, Icon Sizing & High-Res Export)
- Working Directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\challenger_m4_2\
- Parent: Orchestrator 1 (Conversation ID: f16027b6-c3b9-4b72-9fd7-730a326e2eca)

## Context & Inputs
- Original Request: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first!)
- Project Plan: c:\Users\saumy\Downloads\IDEA03\PROJECT.md
- Implementation Files:
  - `src/components/story/GlassAppleCard.tsx`
  - `src/components/story/BrutalistSwissCard.tsx`
  - `src/components/story/VinylReceiptCard.tsx`
  - `src/components/story/cardUtils.ts`
  - `src/components/story/StoryFlexModal.tsx`

## Objectives & Empirical Stress Tests
Author and run empirical tests to challenge Milestone 4:
1. **Aspect Ratio & Geometry**: Empirically verify that base dimensions for all 3 cards are strictly 360px wide by 640px high, and scaling with `pixelRatio: 3` yields exactly 1080px by 1920px (9:16 aspect ratio).
2. **Explicit Icon Sizing**: AST/DOM inspection verifying that EVERY Lucide icon in all cards and modal has an explicit numerical `size={...}` prop >= 12, ensuring zero SVG collapse inside `<foreignObject>`.
3. **Receipt Jagged Teeth & Barcode Integrity**: Stress-test the 18-tooth SVG jagged edge calculation across non-standard widths, and verify deterministic barcode generation across empty, long, and unicode title strings.
4. **Font Ready Guard & Snapshot Bridge Fallback**: Verify `await document.fonts.ready` timeout fallback and ensure `snapshotUrl` fallback behaves gracefully when snapshot is `null`.
5. Run full suite: `node tests/run-all.mjs`, `npx tsc --noEmit`.
6. Write handoff report to `c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\challenger_m4_2\handoff.md` with explicit verdict (`APPROVE` or `REQUEST_CHANGES`).
7. Send message to Parent with status and verdict.
