# Survey Handoff Report: Requirement R2 & Requirement R3

**Agent**: Explorer 2 (`explorer_survey_2`)  
**Mission**: Technical Survey & Architectural Specification for R2 (LRC Synced Lyrics Pipeline & Kinetic Typography Viewport) and R3 (WebGL Ambient Fluid Shader)  
**Date**: 2026-11-06T19:45:00Z  

---

## 1. Observation

### 1.1 Existing Codebase & Environment
- **Project Structure**: Next.js 15.1.7 (App Router), React 19.0.0, Framer Motion 12.4.7, Zustand 5.0.3, Lucide React 1.16.0, Tailwind CSS 3.4.17 (`package.json`, lines 11-22).
- **Typecheck Status**: Executed `npx tsc --noEmit` synchronously; exited with code 0 with zero errors.
- **Rules & Constraints**:
  - `.cursorrules` (line 1):
    > `"Prefer raw Tailwind + Framer Motion springs (stiffness: 180, damping: 25) over heavy component libraries, and ensure all <img /> tags use crossOrigin=\"anonymous\" so Canvas color extraction and html-to-image exports never hit CORS taint errors."`
  - `.antigravity/rules.md` (line 1): Matches `.cursorrules`.

### 1.2 Existing LRCLIB Parser (`src/lib/lrclib.ts`)
Lines 22-40 of `src/lib/lrclib.ts` currently state:
```typescript
export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText) return [];

  const lineRegex = /^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$/;
  return lrcText
    .split('\n')
    .map((line) => {
      const match = line.trim().match(lineRegex);
      if (!match) return null;
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const sub = match[3] ? match[3].padEnd(3, '0').slice(0, 3) : '000';
      const timeMs = min * 60000 + sec * 1000 + parseInt(sub, 10);
      const text = match[4].trim();
      return { timeMs, text };
    })
    .filter((item): item is LyricLine => item !== null && item.text.length > 0)
    .sort((a, b) => a.timeMs - b.timeMs);
}
```

### 1.3 Existing Demo Track Models (`src/data/demoTracks.ts`)
Lines 1-14 define the `DemoTrack` interface:
```typescript
export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  themeSlug: 'neo-tokyo' | 'solaris-74' | 'supernova-zero';
  durationMs: number;
  audioSrc: string;
  albumArt: string;
  palette: [string, string, string, string]; // Hex codes for WebGL shader
  lyrics: { timeMs: number; text: string }[];
  vibeTag: string;
  storyQuote: string;
}
```
All 3 tracks (`demo-1`, `demo-2`, `demo-3`) provide curated 4-color hex palettes, accurate lyric timestamp arrays, and aesthetic story quotes.

### 1.4 Color Utility (`src/lib/utils.ts`)
Lines 15-21 provide `hexToRgb(hex: string): [number, number, number]` which normalizes hex values (`#RRGGBB`) to $[0.0, 1.0]^3$ floats suitable for WebGL uniforms.

---

## 2. Logic Chain

### 2.1 Requirement R2: LRC Synced Lyrics Pipeline

#### A. Parser Analysis & Necessary Enhancements
1. **Timestamp Varieties**:
   - `[mm:ss.xx]`: 2-digit centiseconds (e.g., `[01:23.45]` $\rightarrow 83450\text{ ms}$). Current `padEnd(3, '0').slice(0, 3)` yields `"450"`, which is mathematically accurate.
   - `[mm:ss.xxx]`: 3-digit milliseconds (e.g., `[01:23.456]` $\rightarrow 83456\text{ ms}$).
   - `[mm:ss]`: Zero subseconds (e.g., `[01:23]` $\rightarrow 83000\text{ ms}$).
2. **Multi-Timestamp Lines**:
   - Standard LRC syntax frequently condenses repeated choruses into lines with multiple timestamp prefixes:
     `[00:12.34][00:45.67]We burned the skyline just to feel the heat`
   - In the existing implementation, `^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$` consumes only the first timestamp. The second timestamp `[00:45.67]` is captured in `match[4]`, polluting the lyric text and missing the second sync point.
   - **Remediation**: Use global matching (`matchAll(tagRegex)`) to unpack all timestamp tags on a line into separate `LyricLine` objects, stripping all tags from the lyric text.
3. **Metadata Filtering**:
   - Standard tags like `[ar:...]`, `[al:...]`, `[ti:...]`, `[au:...]`, `[length:...]`, `[by:...]`, `[offset:...]` must be cleanly ignored.
4. **Enhanced Parser Code Blueprint**:
```typescript
export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText) return [];

  const lines: LyricLine[] = [];
  const tagRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g;

  for (const rawLine of lrcText.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\[[a-zA-Z]+:/.test(trimmed)) continue;

    const matches = Array.from(trimmed.matchAll(tagRegex));
    if (matches.length === 0) continue;

    const text = trimmed.replace(tagRegex, '').trim();
    if (!text) continue;

    for (const match of matches) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const sub = match[3] ? match[3].padEnd(3, '0').slice(0, 3) : '000';
      const timeMs = min * 60000 + sec * 1000 + parseInt(sub, 10);
      lines.push({ timeMs, text });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}
```

#### B. Active Line Detection & Synchronization Algorithm
- **Offset Application**:
  $$\text{effectivePlaybackTimeMs} = \text{currentTimeMs} + \text{manualOffsetMs}$$
  Where $\text{manualOffsetMs} \in [-500, +500]$.
- **Lookup Performance**:
  Lyrics typically span 20 to 120 lines. Sequential search takes $O(N)$, but binary search guarantees $O(\log N)$ ($< 7$ operations), executing in $< 0.001\text{ ms}$ inside the 60fps rAF loop:
```typescript
export function findActiveLyricIndex(lyrics: LyricLine[], effectiveTimeMs: number): number {
  if (!lyrics || lyrics.length === 0 || effectiveTimeMs < lyrics[0].timeMs) {
    return -1;
  }
  let low = 0;
  let high = lyrics.length - 1;
  let active = -1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (lyrics[mid].timeMs <= effectiveTimeMs) {
      active = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return active;
}
```

#### C. Kinetic Typography & Framer Motion Spring Dynamics
1. **Spring Configuration**:
   ```typescript
   export const LYRIC_SPRING_CONFIG = {
     type: 'spring' as const,
     stiffness: 180,
     damping: 25,
     mass: 1,
   };
   ```
   *Rationale*: Stiffness 180 and damping 25 produce a critical damping ratio $\zeta = \frac{c}{2\sqrt{km}} = \frac{25}{2\sqrt{180 \times 1}} \approx 0.93$. This represents an exquisitely fast, near-critically damped response: immediate snappy settling into position without jarring oscillatory bounce.
2. **Progressive Visual Hierarchy based on Distance $d = i - \text{activeIndex}$**:
   - $d = 0$ (**Active Line**):
     - `scale: 1.04`
     - `opacity: 1.0`
     - `filter: blur(0px)`
     - `drop-shadow-[0_0_25px_rgba(255,255,255,0.7)]`
     - Typography: `font-extrabold text-3xl md:text-5xl tracking-tight text-white`
   - $|d| = 1$ (**Immediate Neighbor**):
     - `scale: 0.98`
     - `opacity: 0.55`
     - `filter: blur(1px)`
     - Typography: `font-semibold text-2xl md:text-4xl text-white/70`
   - $|d| = 2$ (**Secondary Neighbor**):
     - `scale: 0.95`
     - `opacity: 0.35`
     - `filter: blur(3px)`
     - Typography: `font-medium text-xl md:text-3xl text-white/40`
   - $|d| \ge 3$ (**Distant Line**):
     - `scale: 0.92`
     - `opacity: 0.15`
     - `filter: blur(6px)`
     - Typography: `font-normal text-lg md:text-2xl text-white/20`
3. **Viewport Scroll Orchestration**:
   - Viewport container uses vertical masking:
     `mask-image: linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)`
   - When `activeIndex` updates and `isUserScrolling === false`:
     `lineRefs.current[activeIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' })`
   - If user triggers wheel or touch scroll, set `isUserScrolling = true` with a debounced 3500ms timeout. Once idle, auto-scrolling smoothly re-engages.
   - A floating "Sync to Playhead" pill appears while user is scrolled away.
4. **Click-to-Seek**:
   - Each line has `onClick={() => seek(line.timeMs)}` and `cursor-pointer hover:opacity-90 transition-opacity`.

---

### 2.2 Requirement R3: WebGL Ambient Fluid Shader

#### A. WebGL Pipeline & Context Attributes
- Canvas: `<canvas ref={canvasRef} className="fixed inset-0 -z-10 w-full h-full pointer-events-none" />`
- Context initialization:
  ```typescript
  const gl = canvas.getContext('webgl', {
    preserveDrawingBuffer: true, // CRITICAL: Retains buffer for R4 .toDataURL() snapshot
    alpha: false,                // Optimization: Opaque canvas avoids compositor overhead
    antialias: false,            // Optimization: Bilinear CSS stretch provides smooth blur
    depth: false,                // Optimization: 2D fullscreen quad does not require depth buffer
    stencil: false,              // Optimization: No stencil buffer allocation
    powerPreference: 'high-performance',
  });
  ```

#### B. Low-Res Internal Buffer with Bilinear CSS Stretch
- High-resolution rendering at native 4K ($3840 \times 2160 = 8.3\text{M pixels}$) with multi-octave FBM and domain warping causes GPU thermal throttling and dropped frames.
- Downsampling to $0.25\times$ resolution:
  ```typescript
  const DOWNSCALE = 0.25;
  const bufferWidth = Math.max(320, Math.floor(window.innerWidth * DOWNSCALE));
  const bufferHeight = Math.max(180, Math.floor(window.innerHeight * DOWNSCALE));
  canvas.width = bufferWidth;
  canvas.height = bufferHeight;
  ```
- CSS presentation:
  ```css
  canvas {
    width: 100vw;
    height: 100vh;
    image-rendering: auto; /* Hardware GPU bilinear texture interpolation */
  }
  ```
- *Aesthetic Benefit*: The hardware bilinear upscaling naturally blurs high-frequency noise artifacts, yielding an ultra-soft, organic bokeh bloom identical to Apple Music's ambient visualizer while reducing GPU fragment shader invocations by $93.75\%$.

#### C. Fullscreen Quad Geometry & Vertex Shader
- 6 vertices forming 2 triangles in Normalized Device Coordinates (NDC):
  ```glsl
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = (a_position + 1.0) * 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
  ```

#### D. Procedural GLSL Fragment Shader
The fragment shader incorporates:
1. **Ashima Arts Simplex Noise + FBM**: Domain-warped multi-octave swirl.
2. **4-Color Palette Blending**: Continuous spatial interpolation across `u_color0` through `u_color3`.
3. **Vignette**: Soft radial darkening focused toward the periphery to maintain legibility of kinetic text.
4. **Procedural Film Grain / Dither Hash**: High-frequency pseudo-random noise $(hash - 0.5) \times 0.035$ with subtle temporal drift, completely eliminating 8-bit gradient banding.

```glsl
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_color0;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float fbm(vec2 p) {
  float f = 0.0;
  f += 0.5000 * snoise(p); p *= 2.02;
  f += 0.2500 * snoise(p); p *= 2.03;
  f += 0.1250 * snoise(p);
  return f;
}

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = v_uv;
  float t = u_time * 0.07;

  // Domain warping for fluid motion
  vec2 q = vec2(fbm(uv + vec2(0.0, t * 0.3)), fbm(uv + vec2(5.2, 1.3 - t * 0.2)));
  vec2 r = vec2(fbm(uv + 3.0 * q + vec2(1.7, 9.2) + t * 0.15), fbm(uv + 3.0 * q + vec2(8.3, 2.8) - t * 0.15));
  float f = fbm(uv + 3.5 * r);

  // Liquid color mixing
  vec3 color = mix(u_color0, u_color1, clamp(length(q), 0.0, 1.0));
  color = mix(color, u_color2, clamp(length(r.x) * 1.2, 0.0, 1.0));
  color = mix(color, u_color3, clamp(f * f * 2.2, 0.0, 1.0));

  // Vignette
  vec2 centered = v_uv - 0.5;
  float vignette = 1.0 - dot(centered, centered) * 0.45;
  color *= vignette;

  // Procedural film grain & dither
  float grain = (hash(v_uv * u_resolution + fract(u_time * 0.73)) - 0.5) * 0.032;
  color += grain;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
```

#### E. Liquid LERP Color Crossfading Pipeline
- Uniforms: `u_color0`, `u_color1`, `u_color2`, `u_color3` (each `vec3`).
- Mathematical update per animation frame:
  $$\mathbf{C}_{\text{current}}[i] \mathrel{+}= (\mathbf{C}_{\text{target}}[i] - \mathbf{C}_{\text{current}}[i]) \times 0.05$$
- Convergence characteristics:
  - After 30 frames (0.5s): $1 - (0.95)^{30} \approx 78.5\%$ blended.
  - After 60 frames (1.0s): $1 - (0.95)^{60} \approx 95.4\%$ blended.
  - After 90 frames (1.5s): $1 - (0.95)^{90} \approx 99.0\%$ blended.
- This creates an organic liquid morph between track transitions, completely eliminating visual popping.

#### F. Snapshot Bridge Readiness (For R4 Story Flex Export)
- Because `preserveDrawingBuffer: true` is set, the internal front buffer is retained between frames.
- We expose a singleton ref / getter:
  ```typescript
  export function getVisualizerCanvas(): HTMLCanvasElement | null {
    return activeVisualizerCanvas;
  }

  export function captureVisualizerSnapshot(): string | null {
    if (!activeVisualizerCanvas) return null;
    try {
      return activeVisualizerCanvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }
  ```
- In R4, `StoryFlexModal` calls `captureVisualizerSnapshot()` to generate an instant base64 snapshot image used as the card background, entirely circumventing CORS issues.

#### G. WebGL Context Resilience & Fallback
1. **Context Loss / Restoration**:
   - `canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(rafId); })`
   - `canvas.addEventListener('webglcontextrestored', () => { initWebGL(); })`
2. **CSS Fallback**:
   - If `canvas.getContext('webgl')` is null, the component renders a CSS radial animated gradient:
     `background: radial-gradient(circle at 35% 35%, var(--c0), var(--c1) 45%, var(--c2) 75%, var(--c3) 100%)`
   - Zero crashes on environments without hardware acceleration.

---

## 3. Caveats

1. **React 19 & Next.js App Router Client Directives**:
   Both `KineticLyrics.tsx` and `AmbientShader.tsx` access browser DOM APIs (`window`, `HTMLCanvasElement`, `requestAnimationFrame`, `scrollIntoView`) and use Framer Motion components. Both files **must** begin with `'use client';`.
2. **Framer Motion Hydration Consistency**:
   In Next.js 15 SSR, server-rendered markup must not differ from initial client mount. An `isMounted` state guard (`const [mounted, setMounted] = useState(false)`) prevents hydration mismatch when calculating viewport dimensions.
3. **WebGL Uniform Memory Leaks**:
   When switching between routes or unmounting `AmbientShader`, all allocated buffers, shaders, and programs must be deleted (`gl.deleteProgram`, `gl.deleteShader`, `gl.deleteBuffer`) and the `requestAnimationFrame` loop explicitly cancelled.
4. **LRCLIB Rate Limits**:
   LRCLIB is an open, unauthenticated API. While generous, it requires an explicit `User-Agent` header (`VibeSync/1.0 (https://github.com/vibesync)`). A local cache of fetched lyrics per `trackId` in memory/Zustand prevents redundant network requests.
5. **Mobile Viewport Height (`100dvh`)**:
   On iOS Safari and mobile Chrome, the kinetic lyrics viewport should use `h-[100dvh]` rather than `h-screen` to prevent dynamic address bar jumps from breaking scroll centering.

---

## 4. Conclusion

### Summary of Component Interfaces & File Map

| File Path | Role | Key Exports |
|---|---|---|
| `src/lib/lrclib.ts` | LRC Parser & LRCLIB API Client | `parseLrc(text: string): LyricLine[]`<br>`findActiveLyricIndex(lyrics, timeMs): number`<br>`fetchLyricsFromLrclib(track, artist, duration): Promise<...>` |
| `src/components/visualizer/KineticLyrics.tsx` | Viewport & Framer Motion Typography | `KineticLyrics: React.FC`<br>Spring stiffness 180, damping 25, active glow, progressive blur, click-to-seek, auto-scroll with pause |
| `src/components/visualizer/AmbientShader.tsx` | Fullscreen WebGL Fluid Background | `AmbientShader: React.FC`<br>`captureVisualizerSnapshot(): string \| null`<br>Low-res buffer, GLSL film grain, LERP color morphing |
| `src/components/player/LyricSyncControls.tsx` | Manual Offset Controller | `LyricSyncControls: React.FC`<br>Range [-500ms, +500ms], 50ms nudges, zero reset |
| `src/stores/usePlayerStore.ts` | Playback & Sync State Store | `lyricOffsetMs`, `setLyricOffsetMs`, `currentTimeMs`, `currentTrack` |

All mathematical models, GLSL shader code, spring parameters, and edge-case handling routines are fully mapped and ready for direct implementation in Milestones M2 and M3.

---

## 5. Verification Method

### 5.1 Independent Test Suite Verification
1. **LRC Parser Unit Tests**:
   Create a standalone test script verifying:
   - Centisecond timestamps: `[01:23.45]` $\rightarrow 83450\text{ ms}$
   - Millisecond timestamps: `[01:23.456]` $\rightarrow 83456\text{ ms}$
   - Multi-timestamp unpacking: `[00:10.00][00:20.00]Line` $\rightarrow 2$ distinct entries sorted ascending
   - Metadata tag omission: `[ar:Artist]`, `[al:Album]` are excluded
   ```bash
   node -e "const { parseLrc } = require('./src/lib/lrclib.ts'); ...assert..."
   ```

2. **Active Line Finder Verification**:
   - `findActiveLyricIndex(lyrics, 0)` before first lyric returns `-1`.
   - `findActiveLyricIndex(lyrics, line[i].timeMs)` returns `i`.
   - `findActiveLyricIndex(lyrics, line[i].timeMs + offset)` correctly shifts active index.

3. **WebGL Shader Compilation Test**:
   - In browser environment or headless WebGL test, verify vertex and fragment shaders compile without errors:
     `gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true`.
   - Verify `canvas.toDataURL('image/png')` returns a non-empty base64 string with `preserveDrawingBuffer: true`.

4. **Production Build Integrity**:
   ```bash
   npm run build
   ```
   Must succeed with zero TypeScript or ESLint errors.
