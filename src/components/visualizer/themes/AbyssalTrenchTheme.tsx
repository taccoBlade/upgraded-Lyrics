'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

import React, { useEffect, useRef, useMemo, useState, useCallback, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import { getDailyVariation } from '@/engine/director';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import {
  resolveHiddenWorldScene,
  clamp01,
  smoothstep,
  easeInOutSine,
  easeOutCubic,
  type HiddenWorldSceneState,
} from '@/engine/hiddenWorlds';

// =========================================================================
// GLSL Shaders for Cinematic Volumetric Deep-Ocean Atmosphere
// =========================================================================

const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
varying vec2 v_uv;

void main() {
  v_uv = (a_position + 1.0) * 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `
precision highp float;

varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_pulse;

// Modulo 289 for Ashima Simplex Noise
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

// Ashima Arts Simplex Noise 2D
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

// Multi-octave Fractal Brownian Motion (FBM)
float fbm(vec2 p) {
  float f = 0.0;
  f += 0.5000 * snoise(p); p *= 2.02;
  f += 0.2500 * snoise(p); p *= 2.03;
  f += 0.1250 * snoise(p);
  return f;
}

// Pseudo-random hash for micro film dither
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = v_uv;
  vec2 aspect = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect;

  float t = u_time * 0.035;

  // Strict Hadal Depth Color Palette
  vec3 colAbyss = vec3(0.0078, 0.0314, 0.0549); // #02080E
  vec3 colDeep  = vec3(0.0275, 0.1137, 0.1451); // #071D25
  vec3 colTeal  = vec3(0.0392, 0.2510, 0.2706); // #0A4045
  vec3 colCyan  = vec3(0.0000, 0.8353, 0.8471); // #00D5D8
  vec3 colSoft  = vec3(0.2235, 0.7255, 0.7098); // #39B9B5

  // 1. Natural Vertical Ocean Depth Absorption Gradient
  float depthFactor = clamp(1.0 - uv.y, 0.0, 1.0);
  vec3 waterColor = mix(colDeep * 0.85, colAbyss, pow(depthFactor, 1.3));

  // 2. Volumetric Deep-Sea God Rays / Light Shafts (Subtle, Atmospheric)
  vec2 rayCoord = vec2(p.x * 1.5 + p.y * 0.4, p.y * 0.55 - t * 0.32);
  float rayNoise1 = snoise(rayCoord * 2.0);
  float rayNoise2 = snoise(rayCoord * 4.0 + vec2(1.8, 3.2));
  float shafts = pow(max(0.0, rayNoise1 * 0.65 + rayNoise2 * 0.35), 2.2);

  // Depth attenuation: visible only in upper water column, smoothly fading into the abyss
  shafts *= smoothstep(-0.1, 0.95, uv.y) * 0.22;
  waterColor += colTeal * shafts;
  waterColor += colCyan * (shafts * shafts * 0.08);

  // 3. Subtle Caustic Refraction in Upper Waters
  vec2 causticUv = p * 3.5 + vec2(t * 0.15, -t * 0.10);
  float c1 = fbm(causticUv);
  float c2 = fbm(causticUv + vec2(c1 * 0.6, -c1 * 0.4) + t * 0.06);
  float caustics = pow(max(0.0, c2), 3.0) * smoothstep(0.25, 0.95, uv.y) * 0.06;
  waterColor += colSoft * caustics * (1.0 + u_pulse * 0.25);

  // 4. Subtle Ambient Bioluminescent Surge (Vocal reactive, delicate)
  float vocalGlow = u_pulse * 0.035 * smoothstep(0.7, 0.0, length(p - vec2(0.0, 0.02)));
  waterColor += colCyan * vocalGlow;

  // 5. Cinematic Vignette (Preserves pitch-dark edges)
  float vignette = smoothstep(1.35, 0.28, length(p * vec2(0.85, 1.08)));
  waterColor *= vignette;

  // 6. Anti-banding Micro Film Dither
  float dither = (hash(gl_FragCoord.xy + fract(u_time * 1.3)) - 0.5) * (1.4 / 255.0);
  waterColor += vec3(dither);

  // Atmospheric caustic light accumulation for composite over ocean video
  vec3 overlayLight = colTeal * (shafts * 1.3) + colCyan * (shafts * shafts * 0.2) + colSoft * (caustics * 1.5) * (1.0 + u_pulse * 0.3) + colCyan * vocalGlow;
  overlayLight *= vignette;
  float alpha = clamp(length(overlayLight) * 1.6 + (1.0 - vignette) * 0.35 + 0.12, 0.0, 0.75);

  gl_FragColor = vec4(overlayLight + waterColor * 0.15, alpha);
}
`;

// =========================================================================
// Entity Interfaces for Deep Mariana Hadal Trench Pelagic Simulation
// =========================================================================

interface MarineSnowParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  opacity: number;
  glow: boolean;
  depthTier: number;
}

interface VentBubble {
  baseX: number;
  x: number;
  y: number;
  r: number;
  speed: number;
  wobbleSpeed: number;
  wobbleAmp: number;
  phase: number;
  opacity: number;
  isPopping: boolean;
  popProgress: number;
}

interface HydrothermalPlumeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  maxLife: number;
  life: number;
  color: string;
}

interface Lanternfish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  baseSpeed: number;
  size: number;
  depth: number;
  angle: number;
  tailPhase: number;
  tailFreq: number;
  scatterTimer: number;
}

interface AnglerfishStalkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface AnglerfishEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  facing: number;
  currentFacing: number;
  scale: number;
  tailPhase: number;
  finPhase: number;
  mouthOpen: number;
  stalkNodes: AnglerfishStalkNode[];
  escaGlow: number;
  burstTimer: number;
}

interface JellyTentacleJoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface JellyfishEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  depth: number;
  phase: number;
  propulsionSpeed: number;
  tentacles: JellyTentacleJoint[][];
  glowHue: number;
  pulseGlow: number;
  flankSide: 'left' | 'right';
}

interface SiphonophoreNode {
  x: number;
  y: number;
  baseX: number;
  size: number;
  phase: number;
  pulseTimer: number;
}

interface PointerRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
}

interface SubmarineSearchlight {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  originX: number;
  originY: number;
  spread: number;
  intensity: number;
}

// =========================================================================
// Main Abyssal Trench Theme Component
// =========================================================================
export function AbyssalTrenchTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.currentTrack.durationMs);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const transition = useThemeTransition();

  const activeTrack = transition?.displayedTrack || currentTrack;
  const cover = useCoverDissolve(activeTrack.albumArt);
  const phase = transition?.phase || 'idle';
  const rawLyrics = propLyrics || storeLyrics;

  // Strictly ±1 window size: 1 previous line, 1 active line, 1 upcoming line (3 lines max)
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 1);
  const abyssStageRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('abyssal-trench', rawLyrics, abyssStageRef);
  const dailyAbyss = useMemo(
    () => getDailyVariation('abyssal-trench', activeTrack?.id || 'default'),
    [activeTrack?.id]
  );

  useThemeLifecycle({
    onFrame: (snap) => {
      const el = abyssStageRef.current;
      const d = snap.director;
      if (!el || !d) return;
      const outroDarkness = 1 - d.outroProgress * 0.85;
      const dropLuminance = 1 - d.dropTension * 0.25 + d.dropRelease * 0.35;
      const brightness = Math.max(0.08, Math.min(1.4, outroDarkness * dropLuminance));
      el.style.filter = `brightness(${brightness.toFixed(3)})`;
    },
  });

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglAvailable, setWebglAvailable] = useState(true);

  const ripplesRef = useRef<PointerRipple[]>([]);
  const wakeParticlesRef = useRef<WakeParticle[]>([]);
  const bubblesRef = useRef<VentBubble[]>([]);
  const mouseRef = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    active: boolean;
    lastMoveTime: number;
  }>({
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
    active: false,
    lastMoveTime: 0,
  });
  const lastActiveWordRef = useRef(-1);
  const lyricPulseRef = useRef(0);

  // Compute word timings for the active line
  const activeLine = rawLyrics[activeLineIndex];
  const nextLineTime = rawLyrics[activeLineIndex + 1]?.timeMs;
  const wordTimings = useMemo(() => {
    return computeLineWordTimings(activeLine, nextLineTime, durationMs);
  }, [activeLine, nextLineTime, durationMs]);

  const activeSyncState = useMemo(() => {
    return resolveWordSyncState(wordTimings, currentTimeMs + syncOffsetMs);
  }, [wordTimings, currentTimeMs, syncOffsetMs]);

  // Trigger subtle bioluminescent surge on word transition
  useEffect(() => {
    if (activeSyncState.activeWordIndex !== lastActiveWordRef.current) {
      lastActiveWordRef.current = activeSyncState.activeWordIndex;
      if (activeSyncState.activeWordIndex >= 0) {
        lyricPulseRef.current = 1.0;
      }
    }
  }, [activeSyncState.activeWordIndex]);

  // Handle pointer movements
  const handlePointerMove = (e: React.PointerEvent) => {
    const prevX = mouseRef.current.x;
    const prevY = mouseRef.current.y;
    mouseRef.current.lastX = prevX;
    mouseRef.current.lastY = prevY;
    mouseRef.current.x = e.clientX;
    mouseRef.current.y = e.clientY;
    mouseRef.current.active = true;
    mouseRef.current.lastMoveTime = Date.now();

    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    const swipeDist = Math.hypot(dx, dy);

    if (swipeDist > 40 && ripplesRef.current.length < 4) {
      ripplesRef.current.push({
        x: e.clientX,
        y: e.clientY,
        radius: 6,
        maxRadius: 100,
        alpha: 0.35,
      });
    }

    if (bubblesRef.current.length > 0) {
      for (const b of bubblesRef.current) {
        if (!b.isPopping) {
          const dist = Math.hypot(e.clientX - b.x, e.clientY - b.y);
          if (dist < b.r + 16) {
            b.isPopping = true;
            b.popProgress = 0;
          }
        }
      }
    }

    if (wakeParticlesRef.current.length < 30) {
      wakeParticlesRef.current.push({
        x: e.clientX + (Math.random() - 0.5) * 10,
        y: e.clientY + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4 - 0.1,
        size: Math.random() * 1.5 + 0.5,
        alpha: 0.5,
        color: Math.random() > 0.4 ? 'rgba(0, 213, 216, ALPHA)' : 'rgba(57, 185, 181, ALPHA)',
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    ripplesRef.current.push({
      x: e.clientX,
      y: e.clientY,
      radius: 8,
      maxRadius: 160,
      alpha: 0.5,
    });
    lyricPulseRef.current = Math.max(lyricPulseRef.current, 0.4);

    if (bubblesRef.current.length > 0) {
      for (const b of bubblesRef.current) {
        if (!b.isPopping) {
          const dist = Math.hypot(e.clientX - b.x, e.clientY - b.y);
          if (dist < b.r + 20) {
            b.isPopping = true;
            b.popProgress = 0;
          }
        }
      }
    }
  };

  // =========================================================================
  // WebGL Volumetric Ocean Background Shader Engine
  // =========================================================================
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;

    const gl =
      canvas.getContext('webgl2', { alpha: true, depth: false, antialias: false }) ||
      canvas.getContext('webgl', { alpha: true, depth: false, antialias: false });

    if (!gl || gl.isContextLost()) {
      setWebglAvailable(false);
      return;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const compileShader = (type: number, src: string) => {
      if (!gl || gl.isContextLost()) return null;
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(s);
        if (info) console.error('Thalassion shader compile error:', info);
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    if (!vs || !fs) {
      setWebglAvailable(false);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglAvailable(false);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      if (info) console.error('Thalassion program link error:', info);
      gl.deleteProgram(program);
      setWebglAvailable(false);
      return;
    }

    gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uResLoc = gl.getUniformLocation(program, 'u_resolution');
    const uTimeLoc = gl.getUniformLocation(program, 'u_time');
    const uMouseLoc = gl.getUniformLocation(program, 'u_mouse');
    const uPulseLoc = gl.getUniformLocation(program, 'u_pulse');

    let animId: number;
    let firstFrameDrawn = false;
    const startTime = performance.now();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.floor(window.innerWidth * dpr);
      const h = Math.floor(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const renderGL = (now: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        animId = requestAnimationFrame(renderGL);
        return;
      }
      if (!gl || gl.isContextLost()) {
        setWebglAvailable(false);
        return;
      }
      const isPlaying = usePlayerStore.getState().isPlaying;
      const speedMultiplier = reducedMotion ? 0.1 : isPlaying ? 1.0 : 0.15;
      const elapsed = (now - startTime) * 0.001 * speedMultiplier;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.0078, 0.0314, 0.0549, 0.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(program);
      gl.uniform2f(uResLoc, canvas.width, canvas.height);
      gl.uniform1f(uTimeLoc, elapsed);
      gl.uniform2f(
        uMouseLoc,
        mouseRef.current.x / Math.max(window.innerWidth, 1),
        1.0 - mouseRef.current.y / Math.max(window.innerHeight, 1)
      );
      gl.uniform1f(uPulseLoc, lyricPulseRef.current);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        setWebglAvailable(true);
      }

      animId = requestAnimationFrame(renderGL);
    };

    animId = requestAnimationFrame(renderGL);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(animId);
      setWebglAvailable(false);
    };

    const handleContextRestored = () => {
      setWebglAvailable(true);
    };

    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      if (gl && !gl.isContextLost()) {
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.deleteBuffer(positionBuffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    };
  }, []);

  // =========================================================================
  // Canvas 2D Mariana Hadal Pelagic Simulation
  // =========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const handleResize = () => {
      if (!canvas) return;
      const newDpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * newDpr);
      canvas.height = Math.floor(height * newDpr);
    };
    window.addEventListener('resize', handleResize);

    // 1. Marine Snow Particulate Field (Multi-tier Depth)
    const snowCount = 50;
    const snowParticles: MarineSnowParticle[] = Array.from({ length: snowCount }, () => {
      const depthTier = Math.random() < 0.5 ? 0 : Math.random() < 0.85 ? 1 : 2;
      const baseSize = depthTier === 0 ? 0.6 : depthTier === 1 ? 1.1 : 1.8;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        size: baseSize + Math.random() * 0.6,
        speedY: (0.10 + depthTier * 0.08) * (0.8 + Math.random() * 0.4),
        swayAmp: 0.4 + depthTier * 0.5,
        swayFreq: 0.006 + Math.random() * 0.008,
        phase: Math.random() * Math.PI * 2,
        opacity: depthTier === 0 ? 0.14 : depthTier === 1 ? 0.28 : 0.45,
        glow: depthTier === 2 && Math.random() > 0.75,
        depthTier,
      };
    });

    // 2. Rising Hydrothermal Vent Micro-Bubbles
    const bubbleCount = 10;
    const ventXPositions = [width * 0.16, width * 0.50, width * 0.84];
    const bubbles: VentBubble[] = Array.from({ length: bubbleCount }, () => {
      const ventX = ventXPositions[Math.floor(Math.random() * ventXPositions.length)];
      const initX = ventX + (Math.random() - 0.5) * 28;
      return {
        baseX: initX,
        x: initX,
        y: height * 0.55 + Math.random() * (height * 0.45),
        r: Math.random() * 2.2 + 1.2,
        speed: Math.random() * 0.65 + 0.45,
        wobbleSpeed: Math.random() * 0.025 + 0.012,
        wobbleAmp: Math.random() * 0.8 + 0.3,
        phase: Math.random() * Math.PI * 2,
        opacity: Math.random() * 0.25 + 0.15,
        isPopping: false,
        popProgress: 0,
      };
    });
    bubblesRef.current = bubbles;

    // 3. Basalt Vents & Faint Plumes
    const ventPlumes: HydrothermalPlumeParticle[] = [];
    const spawnVentParticle = (sourceX: number, sourceY: number) => {
      ventPlumes.push({
        x: sourceX + (Math.random() - 0.5) * 8,
        y: sourceY,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -Math.random() * 0.8 - 0.4,
        size: Math.random() * 3.5 + 2.0,
        alpha: 0.15,
        maxLife: 60 + Math.random() * 25,
        life: 0,
        color: 'rgba(7, 29, 37, ALPHA)',
      });
    };

    // 4. Siphonophore Colonial Chain (Bioluminescent Pelagic Organism)
    // Curving graceful colony along the lateral edge
    const siphonophoreCount = 20;
    const siphonophoreBaseX = width * 0.90;
    const siphonophoreNodes: SiphonophoreNode[] = Array.from({ length: siphonophoreCount }, (_, i) => ({
      x: siphonophoreBaseX + Math.sin(i * 0.35) * 14,
      y: (height / siphonophoreCount) * i,
      baseX: siphonophoreBaseX,
      size: 2.5 + Math.sin(i * 0.45) * 1.2,
      phase: i * 0.26,
      pulseTimer: 0,
    }));

    // 5. Deep-Sea Anglerfish (Melanocetus johnsonii)
    // Constrained to the deep benthic abyss below lyrics safe zone
    const anglerfish: AnglerfishEntity = {
      x: width * 0.20,
      y: height * 0.82,
      vx: 0.45,
      vy: 0,
      targetY: height * 0.82,
      facing: 1,
      currentFacing: 1,
      scale: 0.78,
      tailPhase: 0,
      finPhase: 0,
      mouthOpen: 0.06,
      stalkNodes: [
        { x: 22, y: -14, vx: 0, vy: 0 },
        { x: 10, y: -38, vx: 0, vy: 0 },
        { x: 30, y: -24, vx: 0, vy: 0 },
      ],
      escaGlow: 0.85,
      burstTimer: 0,
    };

    // 6. Deep-Sea Medusa Jellies
    // Placed strictly on the left/right pelagic flanks to keep lyrics corridor quiet
    const jellyfishList: JellyfishEntity[] = [
      {
        x: width * 0.88,
        y: height * 0.32,
        vx: -0.08,
        vy: -0.16,
        size: 22,
        depth: 0.82,
        phase: 0,
        propulsionSpeed: 0.016,
        tentacles: Array.from({ length: 5 }, () =>
          Array.from({ length: 8 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
        ),
        glowHue: 40,
        pulseGlow: 0,
        flankSide: 'right',
      },
      {
        x: width * 0.12,
        y: height * 0.38,
        vx: 0.06,
        vy: -0.14,
        size: 16,
        depth: 0.65,
        phase: Math.PI * 0.75,
        propulsionSpeed: 0.018,
        tentacles: Array.from({ length: 4 }, () =>
          Array.from({ length: 6 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
        ),
        glowHue: 36,
        pulseGlow: 0,
        flankSide: 'left',
      },
    ];

    for (const jelly of jellyfishList) {
      const bellWidth = jelly.size;
      const tentacleSpacing = (bellWidth * 1.4) / (jelly.tentacles.length - 1 || 1);
      for (let t = 0; t < jelly.tentacles.length; t++) {
        const rootX = -bellWidth * 0.7 + t * tentacleSpacing;
        for (let p = 0; p < jelly.tentacles[t].length; p++) {
          jelly.tentacles[t][p].x = rootX;
          jelly.tentacles[t][p].y = (p + 1) * (jelly.size * 0.42);
        }
      }
    }

    // 7. Distant Lanternfish School (Upper quadrant, high background)
    const lanternfishCount = 9;
    const schoolCenter = {
      x: width * 0.28,
      y: height * 0.18,
      vx: 0.65,
      vy: 0.06,
    };
    const lanternfishSchool: Lanternfish[] = Array.from({ length: lanternfishCount }, (_, i) => ({
      x: schoolCenter.x + (Math.random() - 0.5) * 120,
      y: schoolCenter.y + (Math.random() - 0.5) * 50,
      vx: 0.6,
      vy: (Math.random() - 0.5) * 0.15,
      speed: 0.75 + Math.random() * 0.25,
      baseSpeed: 0.75 + Math.random() * 0.25,
      size: 8 + (i % 3) * 2,
      depth: 0.45 + (i % 3) * 0.12,
      angle: 0,
      tailPhase: Math.random() * Math.PI * 2,
      tailFreq: 0.10 + Math.random() * 0.02,
      scatterTimer: 0,
    }));

    // 8. Restrained Submarine Exploration Beam
    // Sweeps gently along the lower abyss, away from lyrics and player dock
    const searchlight: SubmarineSearchlight = {
      x: width * 0.35,
      y: height * 0.85,
      targetX: width * 0.35,
      targetY: height * 0.85,
      originX: width * 0.05,
      originY: height * 0.45,
      spread: 0.16,
      intensity: 0.38,
    };

    let time = 0;

    const drawFirstContactNode = (
      x: number,
      y: number,
      radius: number,
      coreColor: string,
      auraColor: string,
      alpha: number
    ) => {
      if (alpha <= 0.01) return;
      ctx.save();
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius * 5.2);
      grad.addColorStop(0, coreColor);
      grad.addColorStop(0.22, auraColor);
      grad.addColorStop(0.6, `rgba(10, 64, 69, ${(alpha * 0.35).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(2, 8, 14, 0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius * 5.2, 0, Math.PI * 2);
      ctx.fill();

      // Clean vector inner filament ring
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = alpha * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
      ctx.stroke();

      // Core point
      ctx.fillStyle = '#E2EBE9';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.8, radius * 0.55), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawFirstContactScene = (hw: HiddenWorldSceneState) => {
      const sec = hw.elapsedMs / 1000;
      const handoff = hw.phase === 'handoff' ? easeInOutSine(hw.handoffProgress) : 0;
      const isFullTrack = hw.mode !== 'GAP';

      // Deterministic encounter arc: Form A (cyan resident presence) & Form B (pale teal visitor)
      const isReduced = hw.reducedMotion;
      let ax = width * 0.34;
      let ay = height * 0.4;
      let bx = width * 0.68;
      let by = height * 0.46;
      let aAlpha = smoothstep(0.0, 1.1, sec) * 0.88;
      let bAlpha = 0;
      let filamentStrength = 0;

      if (isReduced) {
        bAlpha = 0.78;
        filamentStrength = 0.75;
      } else if (isFullTrack) {
        const p = hw.trackProgress;
        if (hw.chapter === 0) {
          // Chapter 0 (0-20%): Form A holds distance, Form B slowly enters outer rim
          const approachT = easeOutCubic(p / 0.2);
          ax = width * (0.28 + approachT * 0.08);
          ay = height * (0.36 + Math.sin(approachT * 1.4) * 0.04);
          bx = width * (0.88 - approachT * 0.24);
          by = height * (0.62 - approachT * 0.14);
          aAlpha = 0.85;
          bAlpha = smoothstep(0.04, 0.16, p) * 0.82;
          filamentStrength = smoothstep(0.15, 0.2, p) * 0.45;
        } else if (hw.chapter === 1) {
          // Chapter 1 (20-50%): Recognition & curved equilibrium + delicate filament bridge
          const t = (p - 0.2) / 0.3;
          ax = width * (0.36 + Math.sin(t * Math.PI) * 0.06);
          ay = height * (0.4 + Math.cos(t * Math.PI) * 0.05);
          bx = width * (0.64 - Math.sin(t * Math.PI) * 0.06);
          by = height * (0.48 - Math.cos(t * Math.PI) * 0.04);
          aAlpha = 0.92;
          bAlpha = 0.9;
          filamentStrength = 0.85;
        } else if (hw.chapter === 2) {
          // Chapter 2 (50-80%): Parallel drift followed by cautious separation
          const t = (p - 0.5) / 0.3;
          const sep = smoothstep(0.55, 0.98, t);
          ax = width * (0.42 - sep * 0.14);
          ay = height * (0.45 - t * 0.09);
          bx = width * (0.58 + sep * 0.16);
          by = height * (0.45 + t * 0.08);
          aAlpha = 0.88;
          bAlpha = 0.84;
          filamentStrength = (1 - smoothstep(0.5, 0.78, t)) * 0.8;
        } else {
          // Chapter 3 (80-100%): Descent into Mariana dark negative space
          const t = easeInOutSine((p - 0.8) / 0.2);
          ax = width * (0.28 - t * 0.1);
          ay = height * (0.36 + t * 0.18);
          bx = width * (0.74 + t * 0.1);
          by = height * (0.53 + t * 0.16);
          aAlpha = (1 - t * 0.85) * 0.85;
          bAlpha = (1 - t * 0.9) * 0.8;
          filamentStrength = 0;
        }
      } else {
        // Short/Developed/Extended Gap between timed lyrics
        const gapSec = Math.max(2.0, (hw.gapDurationMs ?? 8000) / 1000);
        const approachT = easeOutCubic(sec / Math.min(4.8, gapSec * 0.55));
        ax = width * (0.32 + approachT * 0.09);
        ay = height * (0.41 - Math.sin(approachT * Math.PI) * 0.05);
        bx = width * (0.8 - approachT * 0.21);
        by = height * (0.54 - approachT * 0.09);
        bAlpha = smoothstep(0.8, 2.2, sec) * 0.88;
        const distNorm = Math.hypot(bx - ax, by - ay) / Math.max(width, 1);
        filamentStrength = distNorm < 0.26 ? smoothstep(0.26, 0.17, distNorm) * bAlpha : 0;

        // Subtle horizontal framing alignment on return to vocals
        if (handoff > 0.01) {
          ax = ax + (width * 0.3 - ax) * handoff;
          ay = ay + (height * 0.49 - ay) * handoff;
          bx = bx + (width * 0.7 - bx) * handoff;
          by = by + (height * 0.49 - by) * handoff;
        }
      }

      const fade = 1 - handoff;
      aAlpha *= fade;
      bAlpha *= fade;

      // Delicate connecting filament strictly revealed when the two forms meet
      if (filamentStrength > 0.02 && bAlpha > 0.05) {
        const ctrlX = (ax + bx) * 0.5;
        const ctrlY = (ay + by) * 0.5 - Math.sin((sec * 0.7) + 0.5) * (isReduced ? 0 : 18);
        ctx.save();
        ctx.strokeStyle = `rgba(0, 213, 216, ${(filamentStrength * 0.55 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(ctrlX, ctrlY, bx, by);
        ctx.stroke();

        // Single traveling recognition mote along filament (strictly time-driven, not audio beat)
        if (!isReduced) {
          const tMote = 0.5 + 0.42 * Math.sin(sec * 1.15);
          const inv = 1 - tMote;
          const mx = inv * inv * ax + 2 * inv * tMote * ctrlX + tMote * tMote * bx;
          const my = inv * inv * ay + 2 * inv * tMote * ctrlY + tMote * tMote * by;
          ctx.fillStyle = '#E2EBE9';
          ctx.globalAlpha = filamentStrength * 0.85 * fade;
          ctx.beginPath();
          ctx.arc(mx, my, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      drawFirstContactNode(ax, ay, width < 640 ? 4.2 : 5.2, '#00F5FF', 'rgba(0, 213, 216, 0.45)', aAlpha);
      drawFirstContactNode(bx, by, width < 640 ? 3.8 : 4.6, '#E2EBE9', 'rgba(57, 185, 181, 0.42)', bAlpha);
    };

    const render = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        animationId = requestAnimationFrame(render);
        return;
      }
      const store = usePlayerStore.getState();
      const dt = reducedMotion ? 0.005 : store.isPlaying ? 0.016 : 0;
      time += dt;
      lyricPulseRef.current *= 0.94;

      const currentDpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.save();
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const activePulse = lyricPulseRef.current;

      // Safe Zone boundary checks: keep central lyrics region completely clear
      const lyricSafeTop = height * 0.35;
      const lyricSafeBottom = height * 0.65;
      const lyricSafeLeft = width * 0.20;
      const lyricSafeRight = width * 0.80;

      const isMouseRecentlyActive =
        mouseRef.current.active && Date.now() - mouseRef.current.lastMoveTime < 2000;

      if (isMouseRecentlyActive) {
        searchlight.targetX = mouseRef.current.x;
        searchlight.targetY = mouseRef.current.y;
      } else {
        // Sweep across lower benthic floor, avoiding the lyrics safe zone
        searchlight.targetX = width * 0.40 + Math.sin(time * 0.24) * (width * 0.30);
        searchlight.targetY = height * 0.82 + Math.cos(time * 0.32) * (height * 0.08);
      }

      searchlight.x += (searchlight.targetX - searchlight.x) * 0.035;
      searchlight.y += (searchlight.targetY - searchlight.y) * 0.035;
      searchlight.originX = width * 0.04;
      searchlight.originY = height * 0.40;

      const beamAngle = Math.atan2(
        searchlight.y - searchlight.originY,
        searchlight.x - searchlight.originX
      );
      const beamDist = Math.hypot(
        searchlight.x - searchlight.originX,
        searchlight.y - searchlight.originY
      );
      const maxBeamLength = Math.max(beamDist * 1.25, 700);

      const getSearchlightIllumination = (px: number, py: number): number => {
        // Do not illuminate inside lyrics safe zone to ensure perfect text contrast
        if (
          px > lyricSafeLeft &&
          px < lyricSafeRight &&
          py > lyricSafeTop &&
          py < lyricSafeBottom
        ) {
          return 0;
        }

        const focalDist = Math.hypot(px - searchlight.x, py - searchlight.y);
        let focalIllum = 0;
        if (focalDist < 130) {
          focalIllum = (1 - focalDist / 130) * 0.3;
        }

        const dx = px - searchlight.originX;
        const dy = py - searchlight.originY;
        const dist = Math.hypot(dx, dy);
        let beamIllum = 0;
        if (dist > 30 && dist < maxBeamLength) {
          const angle = Math.atan2(dy, dx);
          let diff = Math.abs(angle - beamAngle);
          if (diff > Math.PI) diff = 2 * Math.PI - diff;
          if (diff < searchlight.spread) {
            const spreadFactor = 1 - diff / searchlight.spread;
            const distFactor = Math.max(0, 1 - dist / maxBeamLength);
            beamIllum = spreadFactor * distFactor * 0.25;
          }
        }

        return Math.min(1.0, focalIllum + beamIllum);
      };

      const RENDER_CARTOON_OVERLAYS = false;

      if (RENDER_CARTOON_OVERLAYS) {
      // ---------------------------------------------------------------------
      // LAYER 1: Deep Basalt Seabed & Hydrothermal Vent Chimneys
      // ---------------------------------------------------------------------
      if (Math.random() < (reducedMotion ? 0.05 : 0.18)) {
        spawnVentParticle(width * 0.16, height - 38);
        spawnVentParticle(width * 0.50, height - 46);
        spawnVentParticle(width * 0.84, height - 40);
      }

      for (let p = ventPlumes.length - 1; p >= 0; p--) {
        const vp = ventPlumes[p];
        vp.x += vp.vx;
        vp.y += vp.vy;
        vp.size += 0.05;
        vp.life += 1;
        const currentAlpha = vp.alpha * (1 - vp.life / vp.maxLife);

        if (vp.life >= vp.maxLife) {
          ventPlumes.splice(p, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(vp.x, vp.y, vp.size, 0, Math.PI * 2);
        ctx.fillStyle = vp.color.replace('ALPHA', currentAlpha.toFixed(3));
        ctx.fill();
      }

      // Natural irregular ocean trench seabed
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height - 60);
      ctx.lineTo(width * 0.11, height - 48);
      ctx.lineTo(width * 0.15, height - 42);
      ctx.lineTo(width * 0.16, height - 58); // Vent 1
      ctx.lineTo(width * 0.17, height - 44);
      ctx.lineTo(width * 0.36, height - 38);
      ctx.lineTo(width * 0.49, height - 48);
      ctx.lineTo(width * 0.50, height - 68); // Vent 2
      ctx.lineTo(width * 0.51, height - 46);
      ctx.lineTo(width * 0.70, height - 36);
      ctx.lineTo(width * 0.83, height - 42);
      ctx.lineTo(width * 0.84, height - 58); // Vent 3
      ctx.lineTo(width * 0.85, height - 40);
      ctx.lineTo(width, height - 54);
      ctx.lineTo(width, height);
      ctx.closePath();

      const seabedGrad = ctx.createLinearGradient(0, height - 68, 0, height);
      seabedGrad.addColorStop(0, 'rgba(4, 18, 26, 0.96)');
      seabedGrad.addColorStop(1, '#02080E');
      ctx.fillStyle = seabedGrad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(10, 64, 69, 0.35)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      const ventChimneys = [
        { x: width * 0.16, y: height - 58 },
        { x: width * 0.50, y: height - 68 },
        { x: width * 0.84, y: height - 58 },
      ];
      for (const vc of ventChimneys) {
        const fissureGlow = ctx.createRadialGradient(vc.x, vc.y, 1, vc.x, vc.y, 12);
        fissureGlow.addColorStop(0, `rgba(0, 213, 216, ${0.25 + activePulse * 0.18})`);
        fissureGlow.addColorStop(0.5, 'rgba(10, 64, 69, 0.10)');
        fissureGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fissureGlow;
        ctx.beginPath();
        ctx.arc(vc.x, vc.y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 2: Distant School of Lanternfish (Myctophidae)
      // High water column, subtle organic movement
      // ---------------------------------------------------------------------
      schoolCenter.x += schoolCenter.vx;
      schoolCenter.y += schoolCenter.vy;
      if (schoolCenter.x > width + 70) schoolCenter.x = -70;
      if (schoolCenter.x < -70) schoolCenter.x = width + 70;
      if (schoolCenter.y < height * 0.12) schoolCenter.vy = Math.abs(schoolCenter.vy);
      if (schoolCenter.y > height * 0.28) schoolCenter.vy = -Math.abs(schoolCenter.vy);

      for (let i = 0; i < lanternfishSchool.length; i++) {
        const fish = lanternfishSchool[i];

        for (const rip of ripplesRef.current) {
          const distToShock = Math.hypot(fish.x - rip.x, fish.y - rip.y);
          if (Math.abs(distToShock - rip.radius) < 20 && rip.alpha > 0.2) {
            fish.scatterTimer = 25;
            const shockAngle = Math.atan2(fish.y - rip.y, fish.x - rip.x);
            fish.angle = shockAngle;
            fish.speed = fish.baseSpeed * 2.0;
            break;
          }
        }

        if (fish.scatterTimer > 0) {
          fish.scatterTimer--;
          fish.speed += (fish.baseSpeed - fish.speed) * 0.05;
          fish.vx = Math.cos(fish.angle) * fish.speed;
          fish.vy = Math.sin(fish.angle) * fish.speed;
        } else {
          const dx = schoolCenter.x - fish.x;
          const dy = schoolCenter.y - fish.y;
          const targetAngle = Math.atan2(dy, dx);
          fish.angle += (targetAngle - fish.angle) * 0.025;
          fish.vx = Math.cos(fish.angle) * fish.speed + Math.sin(time + i) * 0.10;
          fish.vy = Math.sin(fish.angle) * fish.speed * 0.30 + Math.cos(time + i) * 0.08;
        }

        fish.x += fish.vx;
        fish.y += fish.vy;
        fish.tailPhase += fish.tailFreq * (fish.speed / fish.baseSpeed);

        if (fish.x > width + 50) fish.x = -40;
        if (fish.x < -50) fish.x = width + 40;

        const fishIllum = getSearchlightIllumination(fish.x, fish.y);

        ctx.save();
        ctx.translate(fish.x, fish.y);
        ctx.scale(fish.depth, fish.depth);
        ctx.rotate(Math.atan2(fish.vy, fish.vx));

        const tailWag = Math.sin(fish.tailPhase) * 2.2;

        ctx.beginPath();
        ctx.moveTo(fish.size, 0);
        ctx.quadraticCurveTo(fish.size * 0.25, -fish.size * 0.20, -fish.size * 0.6, -fish.size * 0.1);
        ctx.quadraticCurveTo(-fish.size, tailWag, -fish.size * 1.25, tailWag * 1.2);
        ctx.quadraticCurveTo(-fish.size, tailWag, -fish.size * 0.6, fish.size * 0.1);
        ctx.quadraticCurveTo(fish.size * 0.25, fish.size * 0.20, fish.size, 0);
        ctx.closePath();

        ctx.fillStyle = `rgba(${Math.floor(48 + fishIllum * 40)}, ${Math.floor(28 + fishIllum * 30)}, ${Math.floor(8 + fishIllum * 16)}, ${0.72 + fishIllum * 0.22})`;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-fish.size * 1.2, tailWag);
        ctx.lineTo(-fish.size * 1.45, tailWag - 2.8);
        ctx.lineTo(-fish.size * 1.32, tailWag);
        ctx.lineTo(-fish.size * 1.45, tailWag + 2.8);
        ctx.closePath();
        ctx.fillStyle = 'rgba(180, 110, 25, 0.45)';
        ctx.fill();

        // Photophores along the ventral line
        const photophoreCount = 4;
        for (let p = 0; p < photophoreCount; p++) {
          const px = -fish.size * 0.32 + p * (fish.size * 0.18);
          const py = fish.size * 0.10;
          ctx.beginPath();
          ctx.arc(px, py, 0.75, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 205, 75, 0.90)';
          ctx.shadowColor = '#FFA826';
          ctx.shadowBlur = 3 + fishIllum * 2;
          ctx.fill();
        }

        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 3: Siphonophore Colonial Chain (Bioluminescent Hydrozoan)
      // Undulating gracefully along lateral perimeter
      // ---------------------------------------------------------------------
      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = `rgba(255, 175, 45, ${0.16 + activePulse * 0.14})`;

      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        node.x = node.baseX + Math.sin(time * 0.55 + node.phase) * 14;
        node.y = ((node.y + 0.15) % (height + 26)) - 13;

        if (i === 0) {
          ctx.moveTo(node.x, node.y);
        } else {
          const prev = siphonophoreNodes[i - 1];
          const cx = (prev.x + node.x) / 2;
          const cy = (prev.y + node.y) / 2;
          ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
        }
      }
      ctx.stroke();

      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        const pulse = Math.sin(time * 1.3 + node.phase) * 0.5 + 0.5 + activePulse * 0.28;

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.size * (0.85 + pulse * 0.20), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 190, 50, ${0.28 + pulse * 0.25})`;
        ctx.shadowColor = '#FFA826';
        ctx.shadowBlur = 4 + pulse * 4;
        ctx.fill();

        if (i % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(
            node.x + Math.sin(time * 0.9 + i) * 8 - 5,
            node.y + 12 + Math.cos(time * 0.65 + i) * 4
          );
          ctx.strokeStyle = 'rgba(255, 160, 40, 0.15)';
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 4: Deep-Sea Medusa Jellies
      // Kept on the pelagic flanks (left / right) to NEVER obscure lyrics
      // ---------------------------------------------------------------------
      for (const jelly of jellyfishList) {
        jelly.phase += jelly.propulsionSpeed;
        const contraction = Math.sin(jelly.phase);

        if (contraction > 0.45) {
          jelly.vy -= 0.015 * jelly.depth;
        } else {
          jelly.vy += 0.007;
        }
        jelly.vy = Math.max(-0.75, Math.min(0.30, jelly.vy));
        jelly.y += jelly.vy;
        jelly.x += jelly.vx + Math.sin(time * 0.45 + jelly.phase) * 0.14;

        // Keep strictly on lateral flanks
        if (jelly.flankSide === 'left') {
          if (jelly.x > width * 0.22) jelly.vx = -Math.abs(jelly.vx || 0.06);
          if (jelly.x < width * 0.04) jelly.vx = Math.abs(jelly.vx || 0.06);
        } else {
          if (jelly.x < width * 0.78) jelly.vx = Math.abs(jelly.vx || 0.08);
          if (jelly.x > width * 0.96) jelly.vx = -Math.abs(jelly.vx || 0.08);
        }

        if (jelly.y < -jelly.size * 2) {
          jelly.y = height + jelly.size;
          jelly.x =
            jelly.flankSide === 'left'
              ? width * (0.05 + Math.random() * 0.12)
              : width * (0.83 + Math.random() * 0.12);
        }

        const bellWidth = jelly.size * (1 - contraction * 0.16);
        const bellHeight = jelly.size * (1.05 + contraction * 0.20);
        const jellyIllum = getSearchlightIllumination(jelly.x, jelly.y);
        const jellyPulse = Math.max(0, contraction) * 0.30 + activePulse * 0.35 + jellyIllum * 0.25;

        ctx.save();
        ctx.translate(jelly.x, jelly.y);
        ctx.scale(jelly.depth, jelly.depth);

        ctx.beginPath();
        ctx.moveTo(-bellWidth, 0);
        ctx.bezierCurveTo(-bellWidth, -bellHeight * 1.2, bellWidth, -bellHeight * 1.2, bellWidth, 0);
        ctx.quadraticCurveTo(0, -bellHeight * 0.15, -bellWidth, 0);
        ctx.closePath();

        const bellGrad = ctx.createRadialGradient(0, -bellHeight * 0.4, 2, 0, 0, bellWidth);
        bellGrad.addColorStop(0, `rgba(255, 188, 55, ${0.22 + jellyPulse * 0.22})`);
        bellGrad.addColorStop(0.65, `rgba(150, 85, 18, ${0.08 + jellyPulse * 0.10})`);
        bellGrad.addColorStop(1, 'rgba(2, 8, 14, 0.02)');
        ctx.fillStyle = bellGrad;
        ctx.shadowColor = '#FFA826';
        ctx.shadowBlur = 5 + jellyPulse * 6;
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 195, 60, ${0.32 + jellyPulse * 0.25})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Radial canal organs
        for (let g = 0; g < 4; g++) {
          const gAngle = (g * Math.PI) / 2 + time * 0.25;
          const gx = Math.cos(gAngle) * (bellWidth * 0.2);
          const gy = -bellHeight * 0.35 + Math.sin(gAngle) * (bellHeight * 0.10);
          ctx.beginPath();
          ctx.arc(gx, gy, bellWidth * 0.07, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 210, 70, ${0.35 + jellyPulse * 0.25})`;
          ctx.shadowColor = '#FFA826';
          ctx.shadowBlur = 4;
          ctx.fill();
        }

        // Flowing fluid drag tentacles
        const tentacleSpacing = (bellWidth * 1.4) / (jelly.tentacles.length - 1 || 1);
        for (let t = 0; t < jelly.tentacles.length; t++) {
          const rootX = -bellWidth * 0.7 + t * tentacleSpacing;
          const rootY = 0;
          const pts = jelly.tentacles[t];

          ctx.beginPath();
          ctx.moveTo(rootX, rootY);

          for (let p = 0; p < pts.length; p++) {
            const joint = pts[p];
            const prevX = p === 0 ? rootX : pts[p - 1].x;
            const prevY = p === 0 ? rootY : pts[p - 1].y;

            const segDist = bellHeight * 0.32;
            const sway = Math.sin(time * 1.5 + t * 0.6 + p * 0.4) * (p * 1.3 + 0.9);
            const targetX = prevX + sway * 0.25;
            const targetY = prevY + segDist;

            joint.vx = (joint.vx + (targetX - joint.x) * 0.16 - jelly.vx * 0.12) * 0.76;
            joint.vy = (joint.vy + (targetY - joint.y) * 0.16 - jelly.vy * 0.16) * 0.76;
            joint.x += joint.vx;
            joint.y += joint.vy;

            ctx.lineTo(joint.x, joint.y);
          }

          ctx.strokeStyle = `rgba(255, 175, 45, ${0.22 + jellyPulse * 0.18})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }

        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 5: Deep-Sea Anglerfish (Melanocetus johnsonii)
      // Authentic benthopelagic predator anatomy, swimming deep near seabed
      // ---------------------------------------------------------------------
      anglerfish.x += anglerfish.vx;
      anglerfish.y += (anglerfish.targetY - anglerfish.y) * 0.012;
      anglerfish.tailPhase += 0.055;
      anglerfish.finPhase += 0.08;

      if (anglerfish.x > width + 90 && anglerfish.facing === 1) {
        anglerfish.facing = -1;
        anglerfish.targetY = height * 0.78 + Math.random() * (height * 0.10);
      } else if (anglerfish.x < -90 && anglerfish.facing === -1) {
        anglerfish.facing = 1;
        anglerfish.targetY = height * 0.78 + Math.random() * (height * 0.10);
      }
      anglerfish.vx = anglerfish.facing * 0.55;
      anglerfish.currentFacing += (anglerfish.facing - anglerfish.currentFacing) * 0.05;

      const anglerIllum = getSearchlightIllumination(anglerfish.x, anglerfish.y);
      anglerfish.escaGlow = 0.85 + activePulse * 0.45 + anglerIllum * 0.3;
      anglerfish.mouthOpen = 0.06 + activePulse * 0.10;

      ctx.save();
      ctx.translate(anglerfish.x, anglerfish.y);
      ctx.scale(anglerfish.currentFacing * anglerfish.scale, anglerfish.scale);

      const tailAngle = Math.sin(anglerfish.tailPhase) * 0.18;
      const finAngle = Math.sin(anglerfish.finPhase) * 0.16;
      const jawDrop = anglerfish.mouthOpen * 12;

      // Realistic deep-sea predator body silhouette
      ctx.beginPath();
      ctx.moveTo(28, -4);
      ctx.quadraticCurveTo(14, -24, -22, -18);
      ctx.quadraticCurveTo(-50, -12, -64, 0);
      ctx.quadraticCurveTo(-46, 20, -18, 24);
      ctx.quadraticCurveTo(18, 22 + jawDrop * 0.4, 32, 8 + jawDrop);
      ctx.quadraticCurveTo(14, 2 + jawDrop * 0.5, 28, -4);
      ctx.closePath();

      const anglerGrad = ctx.createRadialGradient(0, 0, 8, -6, 0, 58);
      anglerGrad.addColorStop(0, `rgba(32, 20, 10, ${0.92 + anglerIllum * 0.08})`);
      anglerGrad.addColorStop(0.7, 'rgba(18, 10, 5, 0.98)');
      anglerGrad.addColorStop(1, '#02080E');
      ctx.fillStyle = anglerGrad;
      ctx.fill();

      ctx.strokeStyle = `rgba(130, 80, 25, ${0.35 + anglerIllum * 0.30})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      // Sharp fine needle teeth (upperTeeth token)
      ctx.strokeStyle = anglerIllum > 0.15 ? '#FFF5E0' : 'rgba(255, 235, 210, 0.65)';
      ctx.lineWidth = 0.85;
      const upperTeeth = [
        [24, -5, 21, 2],
        [19, -7, 16, 3],
        [14, -9, 12, 2],
        [10, -10, 9, 2],
      ];
      for (const [x1, y1, x2, y2] of upperTeeth) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Milky deep-sea eye
      ctx.beginPath();
      ctx.arc(12, -12, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = anglerIllum > 0.2 ? '#FFF5D0' : 'rgba(255, 220, 150, 0.65)';
      ctx.shadowColor = '#FFA826';
      ctx.shadowBlur = 3 + anglerIllum * 3;
      ctx.fill();

      // Pectoral Fin
      ctx.save();
      ctx.translate(-10, 5);
      ctx.rotate(finAngle);
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 5, 0.30, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(75, 45, 15, 0.35)';
      ctx.strokeStyle = 'rgba(255, 175, 45, 0.35)';
      ctx.lineWidth = 0.65;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Caudal Fin
      ctx.save();
      ctx.translate(-64, 0);
      ctx.rotate(tailAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-22, -15);
      ctx.quadraticCurveTo(-14, 0, -22, 15);
      ctx.closePath();
      ctx.fillStyle = 'rgba(75, 45, 15, 0.35)';
      ctx.strokeStyle = 'rgba(255, 175, 45, 0.35)';
      ctx.lineWidth = 0.75;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Spring-damped Illicium stalk
      const stalkBaseX = 18;
      const stalkBaseY = -14;
      const node1 = anglerfish.stalkNodes[1];
      const node2 = anglerfish.stalkNodes[2];

      const dragLag = -anglerfish.vx * 8;
      const targetMidX = 10 + dragLag * 0.4;
      const targetMidY = -35 + Math.sin(time * 1.8) * 2.0;
      const targetTipX = 28 + dragLag * 0.7;
      const targetTipY = -22 + Math.sin(time * 2.2) * 3.5 + activePulse * 3;

      const springK = 0.14;
      const springDamp = 0.84;

      node1.vx = (node1.vx + (targetMidX - node1.x) * springK) * springDamp;
      node1.vy = (node1.vy + (targetMidY - node1.y) * springK) * springDamp;
      node1.x += node1.vx;
      node1.y += node1.vy;

      node2.vx = (node2.vx + (targetTipX - node2.x) * springK) * springDamp;
      node2.vy = (node2.vy + (targetTipY - node2.y) * springK) * springDamp;
      node2.x += node2.vx;
      node2.y += node2.vy;

      ctx.beginPath();
      ctx.moveTo(stalkBaseX, stalkBaseY);
      ctx.quadraticCurveTo(node1.x, node1.y, node2.x, node2.y);
      ctx.strokeStyle = 'rgba(255, 185, 50, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Restrained Esca lure photophore
      const escaX = node2.x;
      const escaY = node2.y;
      const escaRadius = 14 * anglerfish.escaGlow;
      const escaGrad = ctx.createRadialGradient(escaX, escaY, 1, escaX, escaY, escaRadius);
      escaGrad.addColorStop(0, '#FFFDF0');
      escaGrad.addColorStop(0.35, `rgba(255, 185, 40, ${0.65 * anglerfish.escaGlow})`);
      escaGrad.addColorStop(0.75, `rgba(150, 80, 15, ${0.18 * anglerfish.escaGlow})`);
      escaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = escaGrad;
      ctx.beginPath();
      ctx.arc(escaX, escaY, escaRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(escaX, escaY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = '#FFA826';
      ctx.shadowBlur = 6 * anglerfish.escaGlow;
      ctx.fill();

      ctx.restore();

      }

      // ---------------------------------------------------------------------
      // LAYER 6: Marine Snow Particulates
      // ---------------------------------------------------------------------
      // Subtle calm marine snow (step only when actively playing; First Contact renders when in Hidden World)
      for (const p of snowParticles) {
        if (store.isPlaying) {
          p.y += p.speedY;
          p.x += Math.sin(time * p.swayFreq * 8 + p.phase) * (p.swayAmp * 0.18);
          if (p.y > height + 6) {
            p.y = -6;
            p.x = Math.random() * width;
          }
        }

        const snowIllum = getSearchlightIllumination(p.x, p.y);
        const inLightBeam = snowIllum > 0.05;
        const currentOpacity = inLightBeam ? Math.min(0.80, p.opacity * 1.6 + snowIllum * 0.25) : p.opacity;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (inLightBeam ? 1.15 : 1.0), 0, Math.PI * 2);

        if (p.glow || inLightBeam) {
          ctx.fillStyle = `rgba(0, 213, 216, ${currentOpacity * 0.70})`;
          ctx.shadowColor = '#00D5D8';
          ctx.shadowBlur = inLightBeam ? 5 : 2.5;
        } else {
          ctx.fillStyle = `rgba(226, 235, 233, ${currentOpacity * 0.28})`;
          ctx.shadowBlur = 0;
        }
        ctx.fill();
      }

      if (
        store.isHiddenWorldsEnabled &&
        isFeatureEntitledForCurrentIdentity('hiddenWorlds') &&
        (store.currentTrack.id || store.currentTrack.title)
      ) {
        const hw = resolveHiddenWorldScene({
          trackKey: store.currentTrack.id || store.currentTrack.title || 'unselected',
          playbackPositionMs: store.currentTimeMs,
          durationMs: store.durationMs || store.currentTrack.durationMs || 0,
          syncOffsetMs: store.syncOffsetMs,
          lyrics: store.lyrics,
          lyricsStatus: store.lyricsStatus,
          viewport: { width, height, isMobile: width < 640 },
          reducedMotion,
          isPlaying: store.isPlaying,
        });
        if (hw.mode !== 'LYRICS_ACTIVE') {
          drawFirstContactScene(hw);
        }
      }

      if (RENDER_CARTOON_OVERLAYS) {
      // ---------------------------------------------------------------------
      // LAYER 7: Rising Hydrothermal Vent Micro-Bubbles
      // ---------------------------------------------------------------------
      for (let b = 0; b < bubbles.length; b++) {
        const bubble = bubbles[b];

        if (bubble.isPopping) {
          bubble.popProgress += 0.14;
          if (bubble.popProgress >= 1.0) {
            const ventX = ventXPositions[Math.floor(Math.random() * ventXPositions.length)];
            const newBaseX = ventX + (Math.random() - 0.5) * 26;
            bubble.baseX = newBaseX;
            bubble.x = newBaseX;
            bubble.y = height + 6;
            bubble.isPopping = false;
            bubble.popProgress = 0;
          } else {
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.r * (1 + bubble.popProgress * 1.2), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(0, 213, 216, ${(1 - bubble.popProgress) * 0.50})`;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
          continue;
        }

        bubble.phase += bubble.wobbleSpeed;
        bubble.y -= bubble.speed;
        bubble.x = bubble.baseX + Math.sin(bubble.phase) * bubble.wobbleAmp * 7;

        if (bubble.y < height * 0.12) {
          bubble.isPopping = true;
          continue;
        }

        const bubbleIllum = getSearchlightIllumination(bubble.x, bubble.y);

        ctx.save();
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 213, 216, ${0.03 + bubbleIllum * 0.06})`;
        ctx.strokeStyle = `rgba(57, 185, 181, ${0.30 + bubbleIllum * 0.22})`;
        ctx.lineWidth = 0.70 + bubbleIllum * 0.30;
        ctx.shadowColor = '#00D5D8';
        ctx.shadowBlur = 2.5 + bubbleIllum * 4;
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(
          bubble.x - bubble.r * 0.3,
          bubble.y - bubble.r * 0.3,
          bubble.r * 0.20,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = '#E2EBE9';
        ctx.fill();
        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 8: Submarine Exploration Searchlight Beam
      // Restrained, soft, angled towards lower seabed, away from lyrics
      // ---------------------------------------------------------------------
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(searchlight.originX, searchlight.originY);
      ctx.arc(
        searchlight.originX,
        searchlight.originY,
        maxBeamLength,
        beamAngle - searchlight.spread,
        beamAngle + searchlight.spread
      );
      ctx.closePath();

      const beamGrad = ctx.createRadialGradient(
        searchlight.originX,
        searchlight.originY,
        15,
        searchlight.originX,
        searchlight.originY,
        maxBeamLength
      );
      beamGrad.addColorStop(0, 'rgba(57, 185, 181, 0.12)');
      beamGrad.addColorStop(0.30, 'rgba(10, 64, 69, 0.05)');
      beamGrad.addColorStop(0.70, 'rgba(7, 29, 37, 0.015)');
      beamGrad.addColorStop(1, 'rgba(2, 8, 14, 0.0)');
      ctx.fillStyle = beamGrad;
      ctx.fill();

      // Subtle inspection spotlight pool at cursor / benthic target
      const focalSpotGrad = ctx.createRadialGradient(
        searchlight.x,
        searchlight.y,
        6,
        searchlight.x,
        searchlight.y,
        130
      );
      focalSpotGrad.addColorStop(0, 'rgba(0, 213, 216, 0.08)');
      focalSpotGrad.addColorStop(0.50, 'rgba(10, 64, 69, 0.02)');
      focalSpotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = focalSpotGrad;
      ctx.beginPath();
      ctx.arc(searchlight.x, searchlight.y, 130, 0, Math.PI * 2);
      ctx.fill();

      // Submersible emitter lens
      ctx.beginPath();
      ctx.arc(searchlight.originX, searchlight.originY, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(226, 235, 233, 0.45)';
      ctx.shadowColor = '#00D5D8';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 9: Pointer Interactive Acoustic Bathymetric Ripples
      // ---------------------------------------------------------------------
      for (let s = ripplesRef.current.length - 1; s >= 0; s--) {
        const rip = ripplesRef.current[s];
        rip.radius += 3.0;
        rip.alpha *= 0.955;

        if (rip.alpha < 0.015 || rip.radius > rip.maxRadius) {
          ripplesRef.current.splice(s, 1);
          continue;
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0, 213, 216, ${rip.alpha * 0.35})`;
        ctx.lineWidth = 1.0;
        ctx.shadowColor = '#00D5D8';
        ctx.shadowBlur = 6;
        ctx.stroke();
        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 10: Pointer Mechanoluminescent Micro-plankton Wake
      // ---------------------------------------------------------------------
      for (let w = wakeParticlesRef.current.length - 1; w >= 0; w--) {
        const wp = wakeParticlesRef.current[w];
        wp.x += wp.vx;
        wp.y += wp.vy;
        wp.alpha *= 0.93;

        if (wp.alpha < 0.02) {
          wakeParticlesRef.current.splice(w, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(wp.x, wp.y, wp.size, 0, Math.PI * 2);
        ctx.fillStyle = wp.color.replace('ALPHA', wp.alpha.toFixed(2));
        ctx.shadowColor = '#00D5D8';
        ctx.shadowBlur = 3.5;
        ctx.fill();
      }

      }

      ctx.restore();
      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
      bubblesRef.current = [];
      ripplesRef.current = [];
      wakeParticlesRef.current = [];
    };
  }, []);

  return (
    <div
      ref={abyssStageRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      className={`fixed inset-0 w-screen h-screen overflow-hidden text-white flex flex-col items-center justify-center select-none pt-20 sm:pt-24 pb-24 sm:pb-28 px-6 bg-[#02080E] ${className}`}
      style={{
        background: 'radial-gradient(ellipse at 50% 30%, #071D25 0%, #04141B 45%, #02080E 80%, #010408 100%)',
        transform: `rotate(${(dailyAbyss.cameraAngleDeg * 0.2).toFixed(3)}deg)`,
      }}
    >
      {/* Framer Liquid Glass Chromatic Dispersion & Refraction Filter (LiquidGlass-Prod) */}
      <svg className="absolute pointer-events-none opacity-0 -top-full -left-full" width="0" height="0" aria-hidden="true">
        <filter
          id="framer-liquid-glass"
          colorInterpolationFilters="sRGB"
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
        >
          {/* Procedural Water Wave Displacement Map */}
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.016 0.024"
            numOctaves="3"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="16s"
              values="0.014 0.020; 0.020 0.030; 0.014 0.020"
              repeatCount="indefinite"
            />
          </feTurbulence>

          {/* Red Channel Displacement */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="B"
            result="dispRed"
          />
          <feColorMatrix
            in="dispRed"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="red"
          />

          {/* Green Channel Displacement */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="7"
            xChannelSelector="R"
            yChannelSelector="B"
            result="dispGreen"
          />
          <feColorMatrix
            in="dispGreen"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="green"
          />

          {/* Blue Channel Displacement */}
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="4"
            xChannelSelector="R"
            yChannelSelector="B"
            result="dispBlue"
          />
          <feColorMatrix
            in="dispBlue"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="blue"
          />

          {/* Screen Blend RGB Channels for Chromatic Aberration */}
          <feBlend in="red" in2="green" mode="screen" result="rg" />
          <feBlend in="rg" in2="blue" mode="screen" result="chromatic" />

          {/* Liquid Specular Sheen on Letter Curves */}
          <feGaussianBlur in="SourceAlpha" stdDeviation="1.8" result="blurAlpha" />
          <feSpecularLighting
            in="blurAlpha"
            surfaceScale="2"
            specularConstant="1.2"
            specularExponent="20"
            lightingColor="#D8F8FF"
            result="specLight"
          >
            <fePointLight x="250" y="-60" z="200">
              <animate attributeName="x" dur="8s" values="100; 500; 100" repeatCount="indefinite" />
            </fePointLight>
          </feSpecularLighting>
          <feComposite in="specLight" in2="SourceAlpha" operator="in" result="specular" />

          <feMerge>
            <feMergeNode in="chromatic" />
            <feMergeNode in="specular" />
          </feMerge>
        </filter>
        <filter id="liquid-glass-water-displacement" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.015 0.022"
            numOctaves="3"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="18s"
              values="0.012 0.018; 0.018 0.028; 0.012 0.018"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="7"
            xChannelSelector="R"
            yChannelSelector="G"
            result="distort"
          />
        </filter>
        <filter id="abyssal-caustic-displacement">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.024"
            numOctaves="3"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="24s"
              values="0.010 0.020;0.015 0.030;0.010 0.020"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="0.0"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      {/* Cinematic Real Deep Ocean Video Background (Hardware accelerated, zero mix-blend lag) */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden select-none will-change-transform translate-z-0">
        <video
          ref={(el) => {
            if (el) {
              el.muted = true;
              el.play().catch(() => {});
            }
          }}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          src="/themes/google-ocean-video.mp4"
          className="w-full h-full object-cover scale-[1.12] origin-[20%_20%] pointer-events-none opacity-85"
        />
        {/* Deep Mariana oceanic darkness gradient overlays (Standard hardware alpha composition, no mix-blend CPU stall) */}
        <div className="absolute inset-0 bg-[#02080E]/30" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#02080E] via-transparent to-[#02080E]/50" />
        {/* Watermark exclusion mask: eliminates bottom-right video logo on all screen sizes */}
        <div className="absolute -bottom-6 -right-6 w-80 h-52 bg-gradient-to-tl from-[#02080E] via-[#02080E]/95 to-transparent pointer-events-none" />
      </div>

      {/* WebGL Volumetric Ocean Background Shader Canvas */}
      <canvas
        ref={glCanvasRef}
        className={`absolute inset-0 w-full h-full pointer-events-none z-[1] mix-blend-screen transition-opacity duration-500 ${
          webglAvailable ? 'opacity-70' : 'opacity-0'
        }`}
      />

      {/* Interactive Deep-Sea Pelagic Simulation Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-[2]"
      />

      {/* Bespoke Cover Transition Ambient Viscous Water Dispersion */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            {phase === 'enter' && (
              <motion.div
                initial={{ scale: 0, opacity: 0.8 }}
                animate={{ scale: [0, 3.2], opacity: [0.7, 0] }}
                transition={{ duration: 1.4, ease: [0.1, 0.8, 0.2, 1] }}
                className="absolute w-48 h-48 rounded-full border border-cyan-400/40 shadow-[0_0_80px_rgba(0,245,255,0.5)] pointer-events-none"
              />
            )}

            <motion.div
              key={cover.key}
              initial={{ scale: 0.15, opacity: 0, scaleY: 2.2, y: 80 }}
              animate={{ scale: 1, opacity: 0.03, scaleY: 1.0, y: 0 }}
              exit={{
                scale: 0.05,
                opacity: 0,
                scaleY: 2.2,
                y: 80,
                transition: { duration: 0.6, ease: [0.4, 0, 1, 1] },
              }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-96 h-96 rounded-full overflow-hidden blur-[120px]"
            >
              <img
                src={cover.source}
                alt=""
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
              {cover.overlay("w-full h-full object-cover")}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Kinetic Pelagic Lyrics Container — Fades smoothly during First Contact Hidden World */}
      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center justify-center text-center gap-6 sm:gap-8 px-6">
        {isHiddenWorldActive ? (
          hwScene.previousLyric && hwScene.elapsedMs < 1600 ? (
            <div
              className="font-super-arcade text-2xl sm:text-4xl tracking-wide text-[#F8FAFC] select-none pointer-events-none transition-opacity duration-500"
              style={{
                opacity: clamp01((1 - smoothstep(0.15, 1.45, hwScene.elapsedMs / 1000)) * 0.45),
              }}
            >
              <MultilingualText
                text={hwScene.previousLyric.text}
                mode="abyssal-trench"
                style={{ fontFamily: "'Super Arcade', sans-serif" }}
              />
            </div>
          ) : null
        ) : (
          visibleLyrics.map((item, idx) => {
          const isCurrent = idx === localActiveIndex;
          const dist = Math.abs(idx - localActiveIndex);

          if (isCurrent) {
            return (
              <motion.div
                key={`${item.timeMs}-${idx}`}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -14, scale: 0.96 }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => onLineClick?.(item.timeMs)}
                className="group relative cursor-pointer py-6 sm:py-8 px-6 sm:px-12 max-w-4xl"
              >
                {/* Soft feathered abyssal contrast aura (no sharp rectangular backdrop box) */}
                <div
                  className="pointer-events-none absolute -inset-12 sm:-inset-20 -z-10 rounded-full"
                  style={{
                    background:
                      'radial-gradient(closest-side at 50% 50%, rgba(2, 8, 14, 0.42) 0%, rgba(2, 8, 14, 0.16) 55%, transparent 100%)',
                  }}
                  aria-hidden="true"
                />

                {/* Active Text: Clean whitish Super Arcade typography without mirror/liquid distortion */}
                <div
                  className="relative font-super-arcade text-3xl sm:text-5xl md:text-6xl tracking-wide text-[#F8FAFC] leading-relaxed select-none"
                  style={{
                    textShadow: '0 0 22px rgba(248, 250, 252, 0.35), 0 2px 14px rgba(2, 8, 14, 0.92)',
                  }}
                >
                  {wordTimings.length > 0 ? (
                    <div className="inline-flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-2">
                      {wordTimings.map((w, wIdx) => {
                        const isWordSung = wIdx <= activeSyncState.activeWordIndex;
                        const isWordActive = wIdx === activeSyncState.activeWordIndex;

                        return (
                          <span
                            key={wIdx}
                            className={`transition-all duration-200 inline-block ${
                              isWordActive
                                ? 'text-white scale-[1.05] drop-shadow-[0_0_20px_rgba(255,255,255,0.85)]'
                                : isWordSung
                                  ? 'text-[#E2E8F0] drop-shadow-[0_0_10px_rgba(241,245,249,0.45)]'
                                  : 'text-[#CBD5E1]/50'
                            }`}
                          >
                            <MultilingualText
                              text={w.text}
                              mode="abyssal-trench"
                              style={{ fontFamily: "'Super Arcade', sans-serif" }}
                            />
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <MultilingualText
                      text={item.text}
                      mode="abyssal-trench"
                      style={{ fontFamily: "'Super Arcade', sans-serif" }}
                    />
                  )}
                </div>
              </motion.div>
            );
          }

          // Supporting Lines: Clean muted off-white Super Arcade context
          const opacity = dist === 1 ? 0.45 : 0.16;
          const scale = dist === 1 ? 0.94 : 0.86;

          return (
            <motion.div
              key={`${item.timeMs}-${idx}`}
              layout
              onClick={() => onLineClick?.(item.timeMs)}
              className="cursor-pointer transition-all duration-300 select-none font-super-arcade text-[#CBD5E1] hover:text-white hover:opacity-85 text-xl sm:text-2xl md:text-3xl tracking-wide drop-shadow-[0_2px_12px_rgba(2,8,14,0.9)]"
              style={{
                opacity,
                transform: `scale(${scale})`,
              }}
            >
              <MultilingualText
                text={item.text}
                mode="abyssal-trench"
                style={{ fontFamily: "'Super Arcade', sans-serif" }}
              />
            </motion.div>
          );
        })
        )}
      </div>
    </div>
  );
}

export default AbyssalTrenchTheme;
