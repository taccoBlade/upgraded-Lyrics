# Specification Survey & Edge-Case Mining: R4 (Story Flex 9:16 Social Export) & R5 (Study HUD & Document PiP)

## 1. Observation

### 1.1 Direct Observations from Authoritative Sources
1. **`ORIGINAL_REQUEST.md` (lines 25–30)**:
   - **R4**: "Generate 9:16 social share cards in 3 layouts (Glassmorphic Apple, Brutalist Swiss Poster, Vinyl Receipt) exporting crisp 1080x1920 PNGs via `html-to-image` at `pixelRatio: 3`. Implement snapshot bridge pattern via WebGL `.toDataURL()` and a base64 image proxy API route (`src/app/api/proxy-image/route.ts`) to prevent CORS canvas taints. Guard export with `await document.fonts.ready;` and provide explicit pixel `size` props on all Lucide icons."
   - **R5**: "Provide a Zen Study HUD (toggled via shortcut 'S' or button) featuring spinning vinyl/cassette visualization, customizable Pomodoro timer (25/5, 50/10) with celebratory confetti, and Web Audio API procedural sound generators for vinyl crackle, rain on window, and brown noise with individual volume controls. Support native Chromium Document Picture-in-Picture (`window.documentPictureInPicture`) using React portal, cloning all `link[rel="stylesheet"]` and `style` nodes to the PiP window head. Catch `NotAllowedError` on `audio.play()` and show a pulsing unmute/play pill."
2. **`vibesync_implementation_plan.md` (lines 7–30, 74–98)**:
   - Document PiP Stylesheet Injection:
     ```typescript
     document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
       pip.document.head.appendChild(node.cloneNode(true));
     });
     ```
   - Safe feature detection: `typeof window !== 'undefined' && 'documentPictureInPicture' in window`.
   - Planned files:
     - `src/components/story/StoryFlexModal.tsx`
     - `src/components/story/layouts/GlassAppleCard.tsx`
     - `src/components/story/layouts/BrutalistSwissCard.tsx`
     - `src/components/story/layouts/VinylReceiptCard.tsx`
     - `src/app/api/proxy-image/route.ts`
     - `src/components/study/StudyHUD.tsx`
     - `src/components/study/MiniLyricsHUD.tsx`
     - `src/components/study/AmbientAudioEngine.ts`
     - `src/hooks/useDocumentPip.ts`
     - `src/hooks/useKeyboardShortcuts.ts`
     - `src/stores/useStudyStore.ts`
3. **Workspace Environment & Installed Dependencies (`package.json`)**:
   - Next.js 15.1.7, React 19.0.0, React DOM 19.0.0.
   - `html-to-image`: `^1.11.11` (actual installed version `1.11.13`).
   - `canvas-confetti`: `^1.9.4` and `@types/canvas-confetti`: `^1.9.0`.
   - `framer-motion`: `^12.4.7`.
   - `lucide-react`: `^1.16.0`.
   - `zustand`: `^5.0.3`.
   - Tailwind CSS: `^3.4.17`.
4. **Project Rules (`.antigravity/rules.md` & `.cursorrules`)**:
   - "Prefer raw Tailwind + Framer Motion springs (stiffness: 180, damping: 25) over heavy component libraries, and ensure all `<img />` tags use `crossOrigin="anonymous"` so Canvas color extraction and html-to-image exports never hit CORS taint errors."
5. **Existing Data Contracts (`src/data/demoTracks.ts`)**:
   - `DemoTrack` includes: `id`, `title`, `artist`, `album`, `themeSlug`, `durationMs`, `audioSrc`, `albumArt`, `palette: [string, string, string, string]`, `lyrics: { timeMs: number; text: string }[]`, `vibeTag: string`, `storyQuote: string`.

---

## 2. Features Discovered

| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | R4 Layout | Glassmorphic Apple Card (`GlassAppleCard.tsx`) | iOS/visionOS aesthetic 9:16 card: frosted glass container (`backdrop-blur-2xl bg-white/10 border-white/20`), high-res album art with soft drop shadow, bold typography, ambient WebGL glow backdrop, scrub bar with elapsed/duration timestamps, and track `vibeTag` pill. | Track data, active lyric/quote, base64 snapshot background, playback timestamps | Styled DOM tree (360x640px) | Missing background falls back to solid dark palette gradient; long text truncates gracefully | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 2 | R4 Layout | Brutalist Swiss Poster (`BrutalistSwissCard.tsx`) | International Typographic Style (Swiss): Stark monochromatic/high-contrast background (`#F5F5F0` or `#0A0A0A`), heavy 2px architectural grid lines, massive bold display typography, technical metadata stamps (`FREQ 44.1kHz`, `SPEED 33 RPM`), raw unrounded artwork, editorial numbered quote, and catalog barcode. | Track data, active lyric/quote, track metadata | Styled DOM tree (360x640px) | Text overflow contained via tight tracking and dynamic leading | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 3 | R4 Layout | Vinyl Receipt Card (`VinylReceiptCard.tsx`) | Vintage record store thermal paper receipt: ivory paper texture (`#FAF8F5`), top and bottom zig-zag jagged perforated edges (`clip-path` or SVG jagged cut), monospace typography throughout, itemized receipt table (item, artist, album, vibe tag, total listening time), framed lyric transcript box, and thermal barcode. | Track data, active lyric/quote, duration, timestamp | Styled DOM tree (360x640px) | Long lyric wrapped cleanly in monospace column width | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 4 | R4 UI | Story Flex Modal (`StoryFlexModal.tsx`) | Modal dialog with interactive 9:16 live preview, layout selector tabs (Apple, Swiss, Receipt), lyric quote selector/editor, and "Download PNG (1080x1920)" export trigger with loading spinner. | Open state, current track, active lyric | Interactive modal dialog with DOM ref to card | Modal closes cleanly on Escape or backdrop click; prevents export while rendering | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 5 | R4 Export | High-Res 1080x1920 PNG Exporter | Uses `html-to-image` `toPng(node, { pixelRatio: 3, width: 360, height: 640 })` to produce exact 1080x1920 high-DPI PNG data URL, triggering programmatic download via synthetic `<a download="...">` click. | Target card DOM node (360x640), filename string | 1080x1920 PNG file download | Rejects with error alert if DOM node is detached or rasterization fails | `ORIGINAL_REQUEST.md`, `node_modules/html-to-image/lib/types.d.ts` |
| 6 | R4 Bridge | WebGL Canvas Snapshot Bridge | Captures current WebGL fluid shader canvas state via `canvas.toDataURL('image/png')` when opening export modal or changing layout. Passed as static base64 image into card background to avoid blank canvas in `<foreignObject>`. Requires WebGL context initialized with `preserveDrawingBuffer: true`. | WebGL `<canvas>` element | Base64 PNG data URL | If canvas context is lost, falls back to track palette CSS linear-gradient | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 7 | R4 Bridge | Base64 Image Proxy API Route (`/api/proxy-image`) | Next.js App Router GET endpoint (`src/app/api/proxy-image/route.ts`) that fetches remote album art (e.g. Spotify `i.scdn.co`), validates protocol, and returns `{ dataUrl: "data:image/...;base64,..." }` with 24h cache headers to prevent CORS canvas taints. | Query param `?url=...` | JSON `{ dataUrl: string }` or 200 image response | Returns 400 for invalid/missing URL; 400 for non-image; 502 if upstream fails | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 8 | R4 Safety | Font Ready Guard | Executes `await document.fonts.ready;` immediately prior to `toPng()` execution, ensuring all custom web fonts (Inter, Geist, Space Mono) are fully rendered before DOM rasterization. | Document FontFaceSet | Promise resolving when all fonts are ready | Falls back gracefully after timeout (e.g. 2000ms max wait) if a font stalls | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 9 | R4 Safety | Explicit Lucide Icon Sizing | Passes numeric `size={...}` props (e.g. `size={20}`, `size={16}`) directly on all Lucide React SVG components within cards to prevent `<foreignObject>` dimension collapse. | Numeric pixel dimension | `<svg width="X" height="X">` inline attributes | Prevents icons from rendering as 0x0 or defaulting to unbound size in SVG clones | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 10 | R4 Safety | Cross-Origin Anonymous Tagging | All `<img>` tags inside the application and export cards have explicit `crossOrigin="anonymous"` attributes. | HTML img element | CORS-enabled DOM image | Prevents canvas taint `SecurityError` during rasterization | `.antigravity/rules.md`, `.cursorrules` |
| 11 | R5 HUD | Zen Study HUD Mode Overlay (`StudyHUD.tsx`) | Fullscreen distraction-free ambient study interface. Displays central spinning vinyl or cassette, track details, active mini lyrics, Pomodoro timer, ambient sound mixer, and Document PiP popout button. | Shortcut `'S'`, button toggle, study store state | Fullscreen immersive overlay | ESC key or close button exits back to main visualizer view | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 12 | R5 Input | Global Keyboard Shortcut 'S' | Window `keydown` event listener toggles Study HUD on pressing `'S'` or `'s'`, safely guarded against input/textarea elements and modifier keys (`ctrlKey`, `metaKey`, `altKey`). | KeyboardEvent (`e.key === 's' \|\| e.key === 'S'`) | Toggle `isOpen` in `useStudyStore` | Ignored if focused in text fields or if `Ctrl+S`/`Cmd+S` pressed | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 13 | R5 Visual | Spinning Vinyl Visualization | Grooved 12-inch vinyl disc animation with center circular album label and tonearm. Uses CSS `animation: spin 3s linear infinite` with `animationPlayState: isPlaying ? 'running' : 'paused'`. | Playback state, track album art | Animated spinning vinyl DOM/SVG | Pauses smoothly when audio is paused | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 14 | R5 Visual | Retro Cassette Tape Mode | Alternative visualization for Study HUD: vintage cassette tape with dual spinning spools, magnetic tape window, and theme-matched shell styling. | Playback state, track metadata | Animated cassette DOM/SVG | Pauses spools when audio is paused | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 15 | R5 Lyrics | MiniLyrics Focused Subtitle (`MiniLyricsHUD.tsx`) | Distraction-free typography streaming only the currently active synchronized lyric line with smooth spring/fade transition. | Active lyric line, playback time | Single focused lyric block | Displays subtle placeholder or title if instrumental | `vibesync_implementation_plan.md` |
| 16 | R5 Timer | Customizable Pomodoro Timer | Focus timer with two instant presets: 25/5 (25 min work, 5 min break) and 50/10 (50 min deep work, 10 min break). Allows custom minute adjustments (+/- 1 or 5 min). | User preset selection, start/pause/reset | Formatted time string (MM:SS), progress ring/bar | State preserved across tab focus via wall-clock delta calculation | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 17 | R5 Timer | Wall-Clock Drift-Free State Machine | Pomodoro timer computes remaining time via `Date.now() - startTime` rather than naive decrementing in `setInterval`, preventing timing drift caused by background tab throttling. | System timestamps, interval ticks | Accurate remaining seconds, mode transition | Recovers seamlessly from laptop sleep or tab hibernation | Web standard observation |
| 18 | R5 Timer | Celebratory Confetti Celebration | When a work sprint countdown reaches 0 (`timeLeft === 0`), fires celebratory confetti particles using `canvas-confetti`. Viewport-aware: targets main window or PiP window canvas. | Work session completion event | Multi-colored confetti burst on screen | Handles missing PiP canvas by falling back to main document canvas | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 19 | R5 Timer | Web Audio Session Bell/Chime | Procedural gentle chime synthesized via Web Audio `OscillatorNode` (e.g. 528Hz or 880Hz sine tone with exponential decay) on Pomodoro completion. | Timer phase completion | Audible pleasant bell sound | Plays only if AudioContext is active and not muted | `ORIGINAL_REQUEST.md` |
| 20 | R5 Audio | Procedural Vinyl Crackle Generator | Web Audio engine generating warm vinyl surface hiss and stochastic needle dust pops/crackles. Uses looping white noise buffer + random impulse clicks with bandpass/highpass filtering. Individual volume slider (0–100%). | Volume slider (0.0 to 1.0) | Real-time procedural audio stream | Auto-suspends/mutes when slider is at 0 | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 21 | R5 Audio | Procedural Rain on Window Generator | Web Audio engine generating gentle rain sounds using filtered white noise (dual lowpass at 900Hz and highpass at 150Hz) modulated by a 0.15Hz LFO (wind gusts) and droplet taps. Individual volume slider (0–100%). | Volume slider (0.0 to 1.0) | Real-time procedural audio stream | Auto-suspends/mutes when slider is at 0 | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 22 | R5 Audio | Procedural Brown Noise Generator | Web Audio engine generating deep Brownian/1/f² rumble using first-order leaky integration of white noise filtered through a 400Hz Butterworth lowpass filter. Individual volume slider (0–100%). | Volume slider (0.0 to 1.0) | Real-time procedural audio stream | Auto-suspends/mutes when slider is at 0 | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 23 | R5 Audio | Ambient Engine Master Bus & Idle Suspension | Single shared `AudioContext` with master gain node. When all three ambient volume sliders are at 0, bypasses synthesis processing to achieve zero CPU usage. | 3 volume slider levels | Master output to `audioContext.destination` | Automatically awakens and resumes context when any slider moves > 0 | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 24 | R5 PiP | Document PiP Feature Detection & Request | Evaluates `'documentPictureInPicture' in window` and opens window via `window.documentPictureInPicture.requestWindow({ width: 420, height: 520 })`. | User click on "Pop out to PiP" button | Document PiP `Window` object | If unsupported (Firefox, Safari), hides or disables button with explanatory tooltip | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 25 | R5 PiP | Document PiP Stylesheet & Style Cloning | Copies all `<link rel="stylesheet">` and `<style>` elements from main document `<head>` into `pipWindow.document.head`, and copies `html`/`body` class names (`dark bg-[#05050A] text-white`). | Host DOM head and body | Fully styled PiP window head | Prevents unstyled white flash or layout breakdown in both Next.js dev and prod | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 26 | R5 PiP | React 19 Portal Rendering into PiP | Uses `createPortal(<StudyHUD pipWindow={pipWindow} />, pipWindow.document.body)` to mount the interactive HUD inside the floating PiP window while sharing live state with the parent application. | PiP window body, React component | Live interactive PiP viewport | State, timers, and playback controls stay perfectly synchronized | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 27 | R5 PiP | PiP Window Lifecycle & Cleanup | Listens for `pagehide` event on `pipWindow`. When user closes PiP window, resets `isPipActive` to false, cleans up references, and seamlessly restores in-tab HUD mode. | `pagehide` or programmatic close | State update in `useStudyStore` | No orphaned portal nodes or memory leaks | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |
| 28 | R5 Audio | Audio Autoplay Resilience (`NotAllowedError`) | Catches `NotAllowedError` when calling `audio.play()` before user interaction. Sets `autoplayBlocked: true` and displays a non-intrusive pulsing "Click to Unmute / Play" pill. | Failed `audio.play()` promise rejection | Floating pulsing unmute pill overlay | Clicking the pill calls `audio.play()`, resumes `AudioContext`, and dismisses pill | `ORIGINAL_REQUEST.md`, `vibesync_implementation_plan.md` |

---

## 3. Edge Cases

| # | Feature | Input | Observed Behavior |
|---|---------|-------|-------------------|
| 1 | Story Flex Export | User exports card while WebGL shader is actively running | WebGL canvases discard drawing buffer by default (`preserveDrawingBuffer: false`), producing a completely black or transparent rectangle in `<foreignObject>`. **Fix**: WebGL context MUST initialize with `preserveDrawingBuffer: true`, and the snapshot bridge must call `webglCanvas.toDataURL('image/png')` before exporting, passing a static base64 data URL to the card. |
| 2 | Story Flex Export | Remote Spotify album art (`https://i.scdn.co/...`) without CORS proxy | Direct rendering of remote image in card causes SVG `<foreignObject>` canvas draw to taint the canvas, throwing uncatchable `SecurityError: Failed to execute 'toDataURL' on 'HTMLCanvasElement': Tainted canvases may not be exported.` **Fix**: Fetch image through `/api/proxy-image?url=...` returning base64 data URL, and ensure `crossOrigin="anonymous"` on all image tags. |
| 3 | Story Flex Export | User clicks "Download PNG" while custom fonts (e.g. Geist, Space Mono) are still loading over network | `html-to-image` renders DOM immediately using fallback system fonts (Times New Roman / Arial), causing text misalignments and overlapping lines in the exported PNG. **Fix**: Prepend `await document.fonts.ready;` before calling `toPng()`. |
| 4 | Story Flex Export | Lucide icons inside export card rendered using only Tailwind CSS classes (`className="w-5 h-5"`) | SVG elements inside SVG `<foreignObject>` frequently fail to resolve Tailwind rem units (`1.25rem`), collapsing the icon dimensions to 0x0 or expanding to fill parent container. **Fix**: Explicitly provide numeric `size={20}` (or `size={16}`) props to EVERY Lucide icon in all 3 card templates. |
| 5 | Story Flex Export | Display DPI is high (e.g. 2x Retina, 3x mobile) combined with `pixelRatio: 3` | If source DOM node is sized at 1080x1920 and `pixelRatio: 3` is applied, output resolution balloons to 3240x5760 (18.6 megapixels), causing mobile canvas allocation crash (OOM). **Fix**: Base card DOM MUST have dimensions **360px x 640px** so that `pixelRatio: 3` produces exactly `1080 x 1920 px`. |
| 6 | Story Flex Export | Lyric text is very long (e.g. 3 lines of complex phrasing) | Text can overflow card boundaries or push footer off screen. **Fix**: Implement CSS line-clamp (`line-clamp-3` or `line-clamp-4`), responsive font scaling, or allow user to toggle between `storyQuote` (concise curated quote) and active lyric line. |
| 7 | Image Proxy API | User or attacker passes loopback/internal IP to `/api/proxy-image?url=http://169.254.169.254/` | SSRF vulnerability allowing metadata extraction or internal network probing. **Fix**: Validate that protocol is strictly `http:` or `https:`, hostname does not resolve to `localhost`, `127.0.0.1`, `::1`, or private IP ranges (`10.*`, `172.16.*`, `192.168.*`, `169.254.*`). |
| 8 | Image Proxy API | Upstream image server returns 404, 500, or invalid content type (e.g. `text/html`) | Proxy route crashes or sends bad base64 data to frontend. **Fix**: Verify `response.ok` and `content-type.startsWith('image/')`; return 502 Bad Gateway with structured JSON error if upstream fails. |
| 9 | Zen Study HUD | User presses 'S' while typing track name in Spotify search bar or Client ID modal | Study HUD toggles unexpectedly while typing, interrupting user typing flow. **Fix**: In keydown handler, verify `!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable)`. |
| 10 | Zen Study HUD | User presses `Ctrl+S` (Windows) or `Cmd+S` (Mac) to save the web page | Study HUD intercepts browser save shortcut. **Fix**: Explicitly check `!e.ctrlKey && !e.metaKey && !e.altKey`. |
| 11 | Pomodoro Timer | User runs Pomodoro and switches to another browser tab or minimizes window | Chromium/Safari aggressively throttle `setInterval` in inactive tabs to once every 1000ms–4000ms, causing a 25-minute timer to take 35+ minutes if naive decrementing `timeLeft -= 1` is used. **Fix**: Implement wall-clock delta calculation: store `startTime = Date.now()` and compute `remaining = totalSeconds - Math.floor((Date.now() - startTime) / 1000)`. |
| 12 | Pomodoro Confetti | Pomodoro completes while floating inside Document Picture-in-Picture window | Standard `confetti()` call appends canvas to main background document body, making confetti invisible to the user looking at the PiP window. **Fix**: Target the PiP window's document: dynamically create canvas in `pipWindow.document.body` and call `confetti.create(pipCanvas)`. |
| 13 | Document PiP | User clicks "Pop out to PiP" in Safari or Mozilla Firefox | Neither browser supports Document Picture-in-Picture API (`window.documentPictureInPicture` is undefined), leading to runtime `TypeError: Cannot read properties of undefined`. **Fix**: Feature-detect `typeof window !== 'undefined' && 'documentPictureInPicture' in window`; hide or disable button and show informative tooltip. |
| 14 | Document PiP | User opens PiP window; PiP window displays unstyled plain HTML on white background | The new PiP window has an empty `<head>` without Tailwind styles or CSS variables, and default body background is `#ffffff`. **Fix**: Clone all `link[rel="stylesheet"], style` nodes from `document.head` to `pipWindow.document.head`, and copy `document.documentElement.className` and `document.body.className` (`dark bg-[#05050A] text-white`). |
| 15 | Document PiP | User opens multiple PiP windows or clicks button repeatedly | W3C specification strictly permits only one Document PiP window per browsing context; calling `requestWindow()` while one is open automatically closes the previous one, which can cause race conditions in React portal state. **Fix**: If `documentPictureInPicture.window` already exists, focus or close it before requesting a new window, and manage `isPipActive` with a mutex/ref flag. |
| 16 | Document PiP | User closes PiP window using the OS window frame close button ('X') | React portal target node is destroyed while React component tree remains mounted, causing dangling event listeners. **Fix**: Listen to `pipWindow.addEventListener('pagehide', ...)` to cleanly unmount portal, reset `isPipActive = false`, and restore in-tab Study HUD view. |
| 17 | Audio Autoplay | Page loads and attempts to auto-play demo track without prior user interaction | Browser blocks audio playback with `NotAllowedError: play() failed because the user didn't interact with the document first.` **Fix**: Catch `NotAllowedError` on `audio.play()` promise; update `autoplayBlocked: true` in store and display prominent pulsing unmute pill overlay. |
| 18 | Web Audio Ambient | User opens Study HUD and drags ambient slider (e.g. Rain), but hears no sound | Web Audio `AudioContext` is created in `'suspended'` state by browser autoplay policy. **Fix**: On any slider interaction or HUD mount, check `if (audioContext.state === 'suspended') { await audioContext.resume(); }`. |
| 19 | Web Audio Ambient | All 3 ambient volume sliders (Vinyl, Rain, Brown) are dragged to 0% | Audio graph continues processing synthesis buffers in the background, consuming CPU cycles and laptop battery. **Fix**: When all 3 gains equal 0, automatically disconnect nodes or suspend `AudioContext`; resume seamlessly when any slider > 0. |
| 20 | Web Audio Procedural | Vinyl crackle generator clicks repeat in a robotic, obvious 1-second pattern | Short looping noise buffers sound repetitive and artificial. **Fix**: Use a 3-second to 5-second buffer with stochastic Poisson-distributed impulse intervals and random sign flips (`Math.random() > 0.5 ? 1 : -1`) with exponential decay. |

---

## 3. Logic Chain

### 3.1 Requirement R4: 9:16 "Story Flex" Social Export Card Generator
1. **Target Dimensions & Scaling**:
   - Social story platforms (Instagram, TikTok, YouTube Shorts, Snapchat) require a 9:16 aspect ratio at standard 1080x1920 resolution.
   - Sizing the DOM element directly at 1080x1920 creates cumbersome UI preview issues on desktop displays (screens are typically 1080px or 1440px high, so a 1920px element overflows).
   - In `html-to-image`, `pixelRatio: 3` scales the rasterized canvas by a factor of 3.
   - Mathematical deduction: $360 \times 3 = 1080$ and $640 \times 3 = 1920$. Ratio: $360 / 640 = 9 / 16 = 0.5625$.
   - By creating the card container at exactly $360 \times 640$ CSS pixels and setting `pixelRatio: 3`, the generated canvas and PNG are guaranteed to be exactly $1080 \times 1920$ pixels, while fitting cleanly within a modal preview on any desktop or laptop viewport.

2. **Snapshot Bridge & CORS Proxying**:
   - `html-to-image` serializes DOM nodes into an SVG `<foreignObject>` data URI, loads it into an HTML Image element, and draws it onto a canvas before calling `canvas.toDataURL('image/png')`.
   - If ANY resource drawn to the canvas lacks permissive CORS headers, the canvas becomes tainted (`SecurityError`).
   - Spotify CDN images (`i.scdn.co`) do not consistently provide permissive cross-origin headers for SVG `<foreignObject>` rasterization.
   - Furthermore, live `<canvas>` elements (such as the WebGL shader) drawn inside `<foreignObject>` frequently fail or render blank because the WebGL context is detached in the cloned DOM.
   - Deductive solution:
     - 1) Extract WebGL frame via `webglCanvas.toDataURL('image/png')` while `preserveDrawingBuffer: true`.
     - 2) Proxy remote images via `/api/proxy-image?url=...` into base64 data URLs (`data:image/jpeg;base64,...`).
     - Base64 data URLs require zero network requests during SVG rendering and cannot taint the canvas. This guarantees 100% export reliability across all browsers.

3. **Lucide SVG Dimension Collapse Guard**:
   - SVG inside SVG `<foreignObject>` does not inherit CSS rem font sizes consistently across WebKit and Blink when serialized.
   - When Lucide icons are rendered without explicit `size`, they default to `width="24" height="24"` with class overrides. In XML serialization, CSS classes may be stripped or unapplied.
   - Specifying explicit numeric `size={20}` or `size={16}` injects hardcoded `width="20" height="20"` XML attributes directly onto the SVG element, guaranteeing immune rasterization.

### 3.2 Requirement R5: Zen Study HUD Mode & Native Document PiP
1. **Fullscreen Zen Interface**:
   - The user needs an ambient, focused environment with music, visual rhythm, active lyric context, focus timer, and background ambient sounds.
   - Shortcut `'S'` gives instantaneous access. Guarding against input fields and modifier keys prevents hijacking typing or system shortcuts.
   - The spinning vinyl visualizer visually confirms playback state (running vs paused) and sets the aesthetic mood (33 1/3 RPM spin).

2. **Procedural Web Audio Engine**:
   - Downloading MP3 loops for ambient sounds (crackle, rain, brown noise) adds ~10–20MB of network payloads, risks loop seams, and requires external assets.
   - Procedural synthesis using standard Web Audio nodes (`AudioBufferSourceNode`, `BiquadFilterNode`, `GainNode`, `OscillatorNode`) has zero network footprint, infinite non-repeating playback, and instantaneous responsiveness to volume sliders.
   - Vinyl crackle: White noise floor + stochastic impulses (-0.8 to +0.8) with highpass (800Hz) and lowpass (6000Hz).
   - Rain: Filtered noise (150Hz–900Hz) with 0.15Hz LFO gain/cutoff modulation for realistic wind/gust variations.
   - Brown noise: Leaky integrator ($y[i] = (y[i-1] + 0.02 \times x[i]) / 1.02$) with 400Hz lowpass for deep, soothing rumble.

3. **Document PiP & Next.js Stylesheet Cloning**:
   - Standard video PiP can only show `<video>` streams. Document PiP (`window.documentPictureInPicture`) creates a separate OS window with full DOM.
   - In Next.js, CSS is delivered via `<link rel="stylesheet">` (prod) and `<style>` (dev/HMR). The PiP window starts with a bare HTML head.
   - Cloning all `link[rel="stylesheet"], style` nodes and copying body classes (`dark bg-[#05050A] text-white`) ensures 100% visual parity.
   - Mounting via React 19 `createPortal` keeps all Zustand stores, audio controllers, and timer hooks in the same execution context—no cross-window messaging or state synchronization bugs.

4. **Wall-Clock Timer Accuracy & Confetti**:
   - Background tabs throttle timers. Using `Date.now() - startTime` delta ensures the Pomodoro timer stays 100% accurate regardless of tab state.
   - Confetti must target the active viewport (main window vs PiP window) so the celebration is always visible to the user.

---

## 4. Caveats

1. **Document Picture-in-Picture Browser Support**:
   - Document PiP is only supported in Chromium-based browsers (Google Chrome 111+, Microsoft Edge 111+, Opera).
   - It is currently NOT supported in Mozilla Firefox, Apple Safari (macOS/iOS), or mobile Chromium browsers.
   - Caveat handled: In-tab Zen Study HUD must remain fully functional on all browsers. On non-Chromium browsers, the "Pop out to PiP" button should either be hidden or show an educational tooltip explaining Chromium compatibility.
2. **Audio Autoplay Policies**:
   - Browsers will not allow Web Audio or HTMLAudioElement to play without an initial user interaction.
   - Caveat handled: Autoplay failures must be intercepted via `NotAllowedError` catch blocks, displaying a prominent, pulsing unmute pill that prompts user interaction.
3. **html-to-image Memory and Canvas Sizing**:
   - While `pixelRatio: 3` at 360x640 produces 1080x1920 (approx 2 megapixels), setting `pixelRatio: 3` on an already-large element (e.g. 1080x1920) would produce 3240x5760 (18.6 megapixels), risking canvas allocation failure on low-memory devices.
   - Caveat handled: Base container strictly locked at 360x640px.

---

## 5. Conclusion

Requirements R4 and R5 represent rich, high-fidelity user features with clear, deterministic technical boundaries.

### Architectural Blueprint for R4:
- Base card dimensions: **360px x 640px** (`aspect-[9/16]`).
- Three Layout Components:
  1. `GlassAppleCard.tsx` (frosted glass, backdrop blur, ambient WebGL glow, scrub bar, Apple Music vibe pill).
  2. `BrutalistSwissCard.tsx` (monochrome/acid yellow high contrast, 2px architectural grid, massive typography, technical stamps, barcode).
  3. `VinylReceiptCard.tsx` (thermal paper off-white, perforated zig-zag edge, monospace typography, itemized metadata list, thermal barcode).
- `StoryFlexModal.tsx`:
  - Captures WebGL shader snapshot via `webglCanvas.toDataURL('image/png')`.
  - Proxies remote album art via `/api/proxy-image?url=...`.
  - Runs `await document.fonts.ready;`.
  - Executes `toPng(cardRef.current, { pixelRatio: 3, width: 360, height: 640 })`.
  - Programmatically downloads `vibesync-[track]-story.png`.
- All Lucide icons have explicit numeric `size={...}` props. All `<img>` tags have `crossOrigin="anonymous"`.

### Architectural Blueprint for R5:
- `StudyHUD.tsx`: Fullscreen Zen overlay triggered by key `'S'` or button.
- Spinning vinyl/cassette: CSS rotation synced with `isPlaying`.
- Pomodoro timer: 25/5 and 50/10 presets, wall-clock delta calculation, state machine (`work`/`break`, `idle`/`running`/`paused`), firing `canvas-confetti` and gentle bell chime.
- `AmbientAudioEngine.ts`: Zero-asset procedural Web Audio synthesizer:
  - Vinyl crackle: stochastic impulse AudioBuffer + dual filtering.
  - Rain: filtered white noise + 0.15Hz LFO wind modulation.
  - Brown noise: leaky integrator algorithm + 400Hz lowpass.
  - Sliders for Vinyl, Rain, Brown noise (0-100%). Context auto-suspends when all gains are 0.
- `useDocumentPip.ts`:
  - Checks `'documentPictureInPicture' in window`.
  - `window.documentPictureInPicture.requestWindow({ width: 420, height: 520 })`.
  - Deep-clones all `link[rel="stylesheet"], style` nodes and body classes.
  - Mounts via `createPortal(<StudyHUD pipWindow={pipWindow} />, pipWindow.document.body)`.
  - Cleans up on `pagehide` event.
- Autoplay resilience: Catch `NotAllowedError` on `audio.play()`, display pulsing unmute pill, resume `AudioContext` on interaction.

---

## 6. Verification Method

### 6.1 Independent Verification Steps
1. **Type Safety & Build Verification**:
   ```powershell
   npm run build
   ```
   Verifies Next.js 15 build passes with zero TypeScript errors and zero missing exports.

2. **R4 Story Flex Export Verification**:
   - Launch dev server: `npm run dev`.
   - Open app at `http://localhost:3000`.
   - Open Story Flex modal. Switch across all 3 layouts (`GlassAppleCard`, `BrutalistSwissCard`, `VinylReceiptCard`).
   - Click "Download PNG" for each layout.
   - Inspect downloaded images:
     - Verify dimensions are exactly **1080 x 1920 pixels**.
     - Verify no collapsed Lucide icons (all icons visible at crisp resolution).
     - Verify fonts are fully loaded (no Times New Roman fallback).
     - Verify no CORS taint errors in browser DevTools Console.
   - Test `/api/proxy-image?url=https%3A%2F%2Fimages.unsplash.com%2Fphoto-1514525253161-7a46d19cd819`:
     - Verify endpoint returns HTTP 200 with `{ dataUrl: "data:image/...;base64,..." }`.
     - Test invalid URL: `/api/proxy-image?url=invalid`: verify HTTP 400 Bad Request.

3. **R5 Zen Study HUD & Shortcuts Verification**:
   - Press `'S'` anywhere on the main page: verify Study HUD opens immediately.
   - Press `'S'` while typing in an input field: verify Study HUD does NOT open.
   - Press `Escape`: verify Study HUD closes.
   - Verify vinyl record spins when audio is playing, and halts when paused.

4. **R5 Procedural Ambient Sound Engine Verification**:
   - In Study HUD, drag Vinyl Crackle slider to 50%: verify audible authentic record crackle and dust pops.
   - Drag Rain slider to 50%: verify gentle rain patter and undulating wind gusts.
   - Drag Brown Noise slider to 50%: verify deep, soothing low-frequency rumble.
   - Drag all sliders to 0%: verify audio processing suspends with zero CPU usage.

5. **R5 Pomodoro & Confetti Verification**:
   - Select 25/5 preset; switch to 50/10 preset; verify timers update accordingly.
   - Set timer to test duration (e.g. 5 seconds for testing), start countdown:
     - Verify countdown reaches 00:00.
     - Verify multi-colored confetti particles explode on screen.
     - Verify timer automatically transitions from Work to Break mode.

6. **R5 Document Picture-in-Picture Verification (Chrome/Edge)**:
   - Click "Pop out to PiP" button:
     - Verify native floating Document PiP window opens.
     - Verify all Tailwind styles, dark theme colors, fonts, and controls match the parent application (no unstyled white flash).
     - Verify Pomodoro timer and spinning vinyl remain active and synchronized inside PiP.
     - Click 'X' on PiP window: verify PiP closes and in-tab HUD seamlessly resumes without state loss.
   - Test in Firefox or Safari: verify graceful fallback (PiP button disabled/hidden with informative tooltip).

7. **R5 Autoplay Resilience Verification**:
   - In Chrome, set Site Settings -> Sound to "Block", reload page:
     - Verify `audio.play()` rejects with `NotAllowedError`.
     - Verify pulsing "Audio paused by browser. Click anywhere to unmute" pill appears.
     - Click pill: verify audio starts and pill disappears.
