# Dispatch: Survey Phase — Spec Miner (Story Flex Social Export, Study HUD & Document PiP)

## Context & Objectives
You are the Spec Miner investigating the technical requirements, edge cases, specifications, and test criteria for VibeSync's social export and study HUD.
Working directory: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\spec_miner_survey_3\
Original Request path: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Reference Plan path: C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Project root: c:\Users\saumy\Downloads\IDEA03

## Scope of Investigation
1. Investigate Requirement R4 (9:16 "Story Flex" Social Export Card Generator):
   - 3 card layouts: Glassmorphic Apple, Brutalist Swiss Poster, Vinyl Receipt.
   - 1080x1920 PNG export via `html-to-image` at `pixelRatio: 3`.
   - Snapshot bridge pattern: WebGL `.toDataURL()` and base64 image proxy API route (`src/app/api/proxy-image/route.ts`) to prevent CORS canvas taints.
   - Export safety guards: `await document.fonts.ready;`, explicit pixel `size` props on all Lucide icons (prevent `<foreignObject>` dimension collapse).
2. Investigate Requirement R5 (Study HUD Mode & Native Document Picture-in-Picture):
   - Zen Study HUD (toggle via shortcut 'S' or button).
   - Spinning vinyl/cassette visualization.
   - Customizable Pomodoro timer (25/5, 50/10) with celebratory confetti (`canvas-confetti`).
   - Web Audio API procedural sound generators for vinyl crackle, rain on window, and brown noise with individual volume controls.
   - Native Chromium Document Picture-in-Picture (`window.documentPictureInPicture`) using React portal, cloning all `link[rel="stylesheet"]` and `style` nodes to the PiP window `<head>`.
   - Audio autoplay resilience: Catch `NotAllowedError` on `audio.play()` and show pulsing unmute/play pill.
3. Map all edge cases, browser compatibility fallbacks (Firefox/Safari without PiP), Web Audio context resumption rules, and acceptance criteria.

## Deliverables
Write your comprehensive findings and recommendations to:
`c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\spec_miner_survey_3\handoff.md`
Include:
- Exhaustive requirement and edge-case inventory for R4 and R5
- DOM cloning and PiP portal lifecycle specifications
- Procedural Web Audio synthesis architecture (white noise buffer, biquad filter, periodic pops)
- HTML-to-image export pipeline rules
Update `progress.md` with your progress and timestamp. When finished, send a message to orchestrator with your summary.

## 2026-11-06T19:32:52Z
You are the Spec Miner conducting the survey phase for VibeSync.
Your working directory is: c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\spec_miner_survey_3\
Read your dispatch file at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\spec_miner_survey_3\DISPATCH.md
Read the original request at c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\ORIGINAL_REQUEST.md
Read the reference plan at C:\Users\saumy\.gemini\antigravity\brain\0df81562-2986-4550-82c1-ec6db3308254\vibesync_implementation_plan.md
Investigate Requirement R4 (9:16 "Story Flex" Social Export Card Generator: 3 layouts Glassmorphic Apple, Brutalist Swiss Poster, Vinyl Receipt; 1080x1920 PNG export via html-to-image at pixelRatio: 3; snapshot bridge via WebGL .toDataURL() and base64 proxy API route; document.fonts.ready; explicit icon sizes) and Requirement R5 (Study HUD Mode & Native Document Picture-in-Picture: shortcut 'S', spinning vinyl/cassette, Pomodoro 25/5 and 50/10 with confetti, Web Audio procedural sound generators for vinyl crackle, rain, brown noise with sliders; window.documentPictureInPicture with stylesheet cloning; audio NotAllowedError catch with unmute pill).
Write your findings to c:\Users\saumy\Downloads\IDEA03\.agents\teamwork\spec_miner_survey_3\handoff.md and maintain progress.md. When done, message the orchestrator.
