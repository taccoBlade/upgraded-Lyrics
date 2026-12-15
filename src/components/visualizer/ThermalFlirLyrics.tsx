'use client';

import React, { useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { getCurrentFlowVisualFrame, useThemeTransition } from './ThemeTransitionOrchestrator';
import { FlowArtworkMorph } from './flow/FlowArtworkMorph';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { getDailyVariation } from '@/engine/director';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { resolveHiddenWorldScene, clamp01, smoothstep } from '@/engine/hiddenWorlds';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';

export interface ThermalFlirLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;

void main() {
  v_uv = (a_position + 1.0) * 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec3 u_shockwave; // x, y, progress (0..1)
uniform float u_heat_intensity;
uniform sampler2D u_album_texture;
uniform float u_has_album;
uniform float u_hw_active;
uniform float u_hw_progress;
uniform float u_hw_chapter;
uniform float u_hw_handoff;
uniform float u_hw_angle;
uniform float u_hw_reduced;

// Genuine Ironbow thermal gradient mapping:
// 0.0: deep midnight navy/purple -> 0.25: bruised crimson -> 0.50: vibrant orange -> 0.75: vivid yellow -> 1.0: white-hot
vec3 ironbow(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.01, 0.01, 0.14); // deep navy
  vec3 c1 = vec3(0.26, 0.0, 0.42);  // bruised violet
  vec3 c2 = vec3(0.85, 0.08, 0.12); // crimson
  vec3 c3 = vec3(1.0, 0.55, 0.0);   // electric orange
  vec3 c4 = vec3(1.0, 0.95, 0.35);  // vibrant yellow
  vec3 c5 = vec3(1.0, 1.0, 1.0);    // hot white

  if (t < 0.20) return mix(c0, c1, t / 0.20);
  if (t < 0.40) return mix(c1, c2, (t - 0.20) / 0.20);
  if (t < 0.65) return mix(c2, c3, (t - 0.40) / 0.25);
  if (t < 0.85) return mix(c3, c4, (t - 0.65) / 0.20);
  return mix(c4, c5, (t - 0.85) / 0.15);
}

// Mobile fp16-safe trig-free microbolometer sensor noise (prevents mobile GPU sin/43758 quantization pixelation)
float sensorNoise(vec2 co) {
  vec2 p = fract(co * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

void main() {
  vec2 uv = v_uv;
  
  // Convective atmospheric currents & thermal ripples (smooth, gentle)
  float wave1 = sin(uv.x * 6.0 + u_time * 1.1) * cos(uv.y * 5.0 - u_time * 0.9);
  float wave2 = sin(uv.y * 9.0 + u_time * 1.4 + wave1) * 0.5 + 0.5;
  
  // Base procedural heat field
  float baseHeat = 0.22 + uv.y * 0.12 + wave2 * 0.32;
  baseHeat += sin(length(uv - 0.5) * 10.0 - u_time * 1.8) * 0.03;

  // Atmospheric convective thermal circulation
  float thermalRipples = sin(uv.y * 14.0 + u_time * 1.6) * cos(uv.x * 12.0 - u_time * 1.2) * 0.04;
  baseHeat += thermalRipples;

  // Isothermal stepping / thermal contour lines
  float contours = sin(baseHeat * 28.0);
  if (abs(contours) < 0.07) {
    baseHeat += 0.03;
  }

  // Microbolometer sensor fixed-pattern noise (pixel-space bounded for smooth mobile grain)
  vec2 noiseCoord = floor(gl_FragCoord.xy * 0.5) + mod(u_time, 60.0) * 1.7;
  float noise = (sensorNoise(noiseCoord) - 0.5) * 0.022;
  baseHeat += noise;

  // Bounded horizontal scanline sweep (avoids large u_resolution * uv overflow on fp16 GPUs)
  float scanPhase = mod(gl_FragCoord.y * 0.45 + mod(u_time, 62.83185) * 3.0, 6.2831853);
  float scanline = sin(scanPhase) * 0.014;
  baseHeat += scanline;

  if (u_hw_active > 0.5) {
    // Film-under-heat emulsion chapters: edge leak -> slow exposure boundary -> cooling emulsion -> vocal horizon
    vec2 dir = vec2(cos(u_hw_angle), sin(u_hw_angle));
    float proj = dot(uv - 0.5, dir) + 0.5;
    float sweepPos = mix(-0.18, 1.18, clamp(u_hw_progress, 0.0, 1.0));
    float boundary = smoothstep(sweepPos - 0.22, sweepPos + 0.06, proj);
    float crest = exp(-pow((proj - sweepPos) * 7.5, 2.0));

    // Chapter thermal modulation (ignition -> saturation -> exhausted emulsion -> cooling)
    float chIgnition = 1.0 - step(0.5, u_hw_chapter);
    float chSat = step(0.5, u_hw_chapter) * (1.0 - step(1.5, u_hw_chapter));
    float chExh = step(1.5, u_hw_chapter) * (1.0 - step(2.5, u_hw_chapter));
    float chCool = step(2.5, u_hw_chapter);

    float leak = smoothstep(0.32, 0.0, uv.x) * (0.18 + 0.14 * sin(uv.y * 3.1 + u_time * 0.45));
    float filmHeat = 0.16 + wave2 * 0.14;
    filmHeat += chIgnition * (leak + crest * 0.34);
    filmHeat += chSat * ((1.0 - boundary) * 0.22 + crest * 0.44 + leak * 0.5);
    filmHeat += chExh * (boundary * 0.12 + crest * 0.26);
    filmHeat += chCool * (0.08 * (1.0 - uv.y) + crest * 0.14);

    // Clamp brightness well below white-flash levels
    filmHeat = clamp(filmHeat, 0.05, 0.79);

    // Handoff narrows bright heat cleanly into a subtle horizontal backlight band behind incoming vocals
    float band = exp(-pow((uv.y - 0.5) * 4.2, 2.0));
    float targetHeat = 0.14 + band * 0.34;
    float finalFilmHeat = mix(filmHeat, targetHeat, clamp(u_hw_handoff, 0.0, 1.0));
    if (u_hw_reduced > 0.5) {
      finalFilmHeat = mix(0.22, 0.42, band);
    }
    baseHeat = mix(baseHeat * u_heat_intensity, finalFilmHeat + noise * 0.4, u_hw_active);
  } else {
    baseHeat = clamp(baseHeat * u_heat_intensity, 0.0, 1.0);
  }

  vec3 color = ironbow(clamp(baseHeat, 0.0, 1.0));
  gl_FragColor = vec4(color, 1.0);
}
`;

export function ThermalFlirLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: ThermalFlirLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const phase = transition.phase;

  const rawLyrics = customLyrics || storeLyrics;
  const flirRootRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld(
    'thermal-flir',
    rawLyrics,
    flirRootRef
  );
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 1);
  const currentLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const prevLine = localActiveIndex > 0 ? visibleLyrics[localActiveIndex - 1]?.text : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // Selective word sync: only re-renders when active word advances
  const activeWordIndex = usePlayerStore((s) =>
    resolveWordSyncState(lineWords, s.currentTimeMs + s.syncOffsetMs).activeWordIndex
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const albumTextureRef = useRef<WebGLTexture | null>(null);
  const loadTextureRef = useRef<((url?: string | null) => void) | null>(null);

  // Stable thermal heat intensity + Director drop/outro modulation
  const heatIntensityRef = useRef<number>(1.0);
  const shockProgressRef = useRef<number>(0.0);
  const dailyFlir = useMemo(
    () => getDailyVariation('thermal-flir', activeTrack?.id || 'default'),
    [activeTrack?.id]
  );

  useThemeLifecycle({
    onFrame: (snap) => {
      const flow = getCurrentFlowVisualFrame();
      if (flow.isActive && flow.activeThemeId === 'thermal-flir') {
        const quench = flow.depart * 0.45 + Math.sin(flow.blend * Math.PI) * 0.65;
        const bloom = flow.arrive * 0.55 + Math.max(0, flow.blend - 0.55) * 0.7;
        heatIntensityRef.current = Math.max(0.22, Math.min(2.1, 1.0 - quench + bloom * flow.intensityScalar));
        shockProgressRef.current = Math.max(0, Math.min(1, flow.blend));
        return;
      }
      const d = snap.director;
      if (!d) return;
      if (d.outroProgress > 0.01) {
        heatIntensityRef.current = Math.max(0.18, 1.0 - d.outroProgress * 0.82);
      } else if (d.dropRelease > 0.05) {
        heatIntensityRef.current = 1.0 + d.dropRelease * 0.65;
        shockProgressRef.current = Math.min(1, (1 - d.dropRelease) * 1.15);
      } else if (d.dropTension > 0.05) {
        heatIntensityRef.current = 1.0 - d.dropTension * 0.35;
        shockProgressRef.current = 0;
      } else {
        heatIntensityRef.current = 1.0;
        shockProgressRef.current = 0;
      }
    },
  });

  // Synchronize album artwork texture and heat bloom when track changes
  useEffect(() => {
    if (loadTextureRef.current) {
      loadTextureRef.current(activeTrack.albumArt);
    }
  }, [activeTrack.albumArt]);

  // Dynamic heat bloom modulation during track transition
  useEffect(() => {
    if (phase === 'exit') {
      heatIntensityRef.current = 2.4;
      const t = setTimeout(() => {
        heatIntensityRef.current = 0.2;
      }, 350);
      return () => clearTimeout(t);
    } else if (phase === 'enter') {
      heatIntensityRef.current = 0.3;
      const startTime = performance.now();
      let reqId: number;
      const ramp = (now: number) => {
        const elapsed = (now - startTime) / 900;
        if (elapsed < 1) {
          heatIntensityRef.current = 0.3 + elapsed * 0.7;
          reqId = requestAnimationFrame(ramp);
        } else {
          heatIntensityRef.current = 1.0;
        }
      };
      reqId = requestAnimationFrame(ramp);
      return () => cancelAnimationFrame(reqId);
    } else {
      heatIntensityRef.current = 1.0;
    }
  }, [phase]);

  // Initialize WebGL
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { alpha: false, depth: false, antialias: false });
    if (!gl) return;
    glRef.current = gl;

    let destroyed = false;

    const updateTexture = (url?: string | null) => {
      if (!glRef.current) return;
      const curGl = glRef.current;

      if (albumTextureRef.current) {
        curGl.deleteTexture(albumTextureRef.current);
        albumTextureRef.current = null;
      }

      if (!url) return;

      const img = new Image();
      img.crossOrigin = 'anonymous';

      let applied = false;
      const applyTexture = (imageSource: HTMLImageElement) => {
        if (applied || destroyed || !glRef.current || glRef.current !== curGl) return;
        applied = true;

        if (albumTextureRef.current) {
          curGl.deleteTexture(albumTextureRef.current);
          albumTextureRef.current = null;
        }

        const tex = curGl.createTexture();
        if (!tex) return;
        curGl.bindTexture(curGl.TEXTURE_2D, tex);
        curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_WRAP_S, curGl.CLAMP_TO_EDGE);
        curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_WRAP_T, curGl.CLAMP_TO_EDGE);
        curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_MIN_FILTER, curGl.LINEAR);
        curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_MAG_FILTER, curGl.LINEAR);
        try {
          curGl.texImage2D(curGl.TEXTURE_2D, 0, curGl.RGBA, curGl.RGBA, curGl.UNSIGNED_BYTE, imageSource);
          albumTextureRef.current = tex;
        } catch {
          curGl.deleteTexture(tex);
        }
      };

      img.onload = () => applyTexture(img);
      img.onerror = () => {
        if (img.crossOrigin) {
          const fallback = new Image();
          fallback.onload = () => applyTexture(fallback);
          fallback.src = url;
        }
      };

      img.src = url;
      if (img.complete && img.naturalWidth > 0) {
        applyTexture(img);
      }
    };

    loadTextureRef.current = updateTexture;
    if (currentTrack.albumArt) {
      updateTexture(currentTrack.albumArt);
    }

    const createShader = (type: number, src: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = createShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = createShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }
    gl.useProgram(prog);
    programRef.current = prog;

    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_position');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uRes = gl.getUniformLocation(prog, 'u_resolution');
    const uShock = gl.getUniformLocation(prog, 'u_shockwave');
    const uHeat = gl.getUniformLocation(prog, 'u_heat_intensity');
    const uAlbum = gl.getUniformLocation(prog, 'u_album_texture');
    const uHasAlbum = gl.getUniformLocation(prog, 'u_has_album');
    const uHwActive = gl.getUniformLocation(prog, 'u_hw_active');
    const uHwProgress = gl.getUniformLocation(prog, 'u_hw_progress');
    const uHwChapter = gl.getUniformLocation(prog, 'u_hw_chapter');
    const uHwHandoff = gl.getUniformLocation(prog, 'u_hw_handoff');
    const uHwAngle = gl.getUniformLocation(prog, 'u_hw_angle');
    const uHwReduced = gl.getUniformLocation(prog, 'u_hw_reduced');

    const updateCanvasSize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || window.innerWidth || 800;
      const cssH = canvas.clientHeight || window.innerHeight || 600;
      const w = Math.floor(cssW * dpr);
      const h = Math.floor(cssH * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = Math.max(320, w);
        canvas.height = Math.max(240, h);
      }
    };
    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateCanvasSize) : null;
    resizeObserver?.observe(canvas);

    let firstFrameDrawn = false;
    const renderLoop = (timeMs: number) => {
      if (!glRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        animFrameRef.current = requestAnimationFrame(renderLoop);
        return;
      }

      const store = usePlayerStore.getState();
      const hw =
        store.isHiddenWorldsEnabled && isFeatureEntitledForCurrentIdentity('hiddenWorlds')
          ? resolveHiddenWorldScene({
            trackKey: store.currentTrack.id || store.currentTrack.title || 'unselected',
            playbackPositionMs: store.currentTimeMs,
            durationMs: store.durationMs || store.currentTrack.durationMs || 0,
            syncOffsetMs: store.syncOffsetMs,
            lyrics: store.lyrics,
            lyricsStatus: store.lyricsStatus,
            viewport: { width: window.innerWidth, height: window.innerHeight },
            reducedMotion:
              typeof window !== 'undefined' &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            isPlaying: store.isPlaying,
          })
        : null;
      const inHiddenWorld = Boolean(hw && hw.mode !== 'LYRICS_ACTIVE' && (store.currentTrack.id || store.currentTrack.title));
      const rawShaderTime = inHiddenWorld
        ? hw!.effectiveTimeMs * 0.00055
        : timeMs * 0.001 * dailyFlir.rippleFreqBias;
      // Keep shader time bounded so mobile GPUs never suffer fp16 trig drift
      const effectiveShaderTime = rawShaderTime % 628.31853;

      gl.viewport(0, 0, canvas.width, canvas.height);
      if (uTime) gl.uniform1f(uTime, effectiveShaderTime);
      if (uRes) gl.uniform2f(uRes, canvas.width, canvas.height);
      if (uShock) gl.uniform3f(uShock, 0.5, 0.5, shockProgressRef.current);
      if (uHeat) gl.uniform1f(uHeat, heatIntensityRef.current);
      if (uHwActive) gl.uniform1f(uHwActive, inHiddenWorld ? 1.0 : 0.0);
      if (uHwProgress) gl.uniform1f(uHwProgress, hw ? hw.normalizedProgress : 0.0);
      if (uHwChapter) gl.uniform1f(uHwChapter, hw ? hw.chapter : 0.0);
      if (uHwHandoff) gl.uniform1f(uHwHandoff, hw ? hw.handoffProgress : 0.0);
      if (uHwAngle) {
        const wipeAngles = [0.22, -0.58, 2.35, -2.55];
        const chIdx = hw ? hw.chapter : 0;
        gl.uniform1f(uHwAngle, wipeAngles[chIdx % wipeAngles.length] + ((hw?.seed ?? 0) % 100) * 0.002);
      }
      if (uHwReduced) gl.uniform1f(uHwReduced, hw?.reducedMotion ? 1.0 : 0.0);

      if (albumTextureRef.current) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, albumTextureRef.current);
        gl.uniform1i(uAlbum, 0);
        gl.uniform1f(uHasAlbum, 1.0);
      } else {
        gl.uniform1f(uHasAlbum, 0.0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        // opacity gating could be handled via CSS class change if needed
      }
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      destroyed = true;
      loadTextureRef.current = null;
      window.removeEventListener('resize', updateCanvasSize);
      resizeObserver?.disconnect();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (gl) {
        if (buf) gl.deleteBuffer(buf);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        if (prog) gl.deleteProgram(prog);
        if (albumTextureRef.current) {
          gl.deleteTexture(albumTextureRef.current);
          albumTextureRef.current = null;
        }
      }
      glRef.current = null;
      programRef.current = null;
    };
  }, []);

  const imprintOpacity = useMemo(() => {
    if (!isHiddenWorldActive || !hwScene.previousLyric) return 0;
    const sec = hwScene.elapsedMs / 1000;
    if (sec >= 2.2) return 0;
    return clamp01((1 - smoothstep(0.35, 2.0, sec)) * 0.42);
  }, [isHiddenWorldActive, hwScene.previousLyric, hwScene.elapsedMs]);

  return (
    <div
      ref={flirRootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#02021A] flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. Seamless Anti-Thermal Radiometric Square Anomaly (Pure, Clean Blend without pill headers) */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <motion.div
            key={activeTrack.albumArt}
            initial={{ scale: 0.8, opacity: 0, filter: 'blur(10px) brightness(2.5)' }}
            animate={{ scale: 1, opacity: 1, filter: 'blur(0px) brightness(1)' }}
            exit={{
              scale: 0.75,
              opacity: 0,
              filter: 'brightness(4) hue-rotate(180deg) blur(12px)',
              transition: { duration: 0.32, ease: 'easeIn' },
            }}
            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
            className="absolute top-14 right-4 sm:top-18 sm:right-8 md:top-20 md:right-14 z-30 pointer-events-auto select-none"
          >
            {/* Square Radiometric Anomaly Node - Seamlessly Blends with Heatfield */}
            <div className="relative w-36 sm:w-44 md:w-52 aspect-square flex items-center justify-center group transition-transform duration-500 hover:scale-105">
              
              {/* Soft Ambient Radiance Bleeding Outward */}
              <div className="absolute -inset-4 rounded-3xl bg-cyan-400/20 blur-2xl pointer-events-none mix-blend-screen" />

              {/* The Seamless Cover Image Core with Square Vignetted / Feathered Edge Mask */}
              <div
                className="relative w-full h-full overflow-hidden transition-transform duration-500"
                style={{
                  maskImage: `
                    linear-gradient(to bottom, transparent, black 15%, black 85%, transparent),
                    linear-gradient(to right, transparent, black 15%, black 85%, transparent)
                  `,
                  WebkitMaskImage: `
                    linear-gradient(to bottom, transparent, black 15%, black 85%, transparent),
                    linear-gradient(to right, transparent, black 15%, black 85%, transparent)
                  `,
                  maskComposite: 'intersect',
                  WebkitMaskComposite: 'destination-in',
                }}
              >
                {/* Cryogenic Inverted Heat-Sink Filter Bleeding Directly into Background */}
                <FlowArtworkMorph
                  mode="thermal-flir"
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover filter invert hue-rotate-[185deg] contrast-[175%] saturate-[150%] brightness-[1.05] mix-blend-screen transition-all duration-700"
                  alt={activeTrack.album || activeTrack.title}
                />

                {/* Sub-Zero Cryogenic Core Glow */}
                <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/25 via-transparent to-blue-600/30 mix-blend-color-dodge pointer-events-none" />

                {/* Precision Crosshair Target Reticle directly over core */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40 group-hover:opacity-80 transition-opacity">
                  <div className="w-7 h-7 border border-cyan-400/60 rounded-full flex items-center justify-center">
                    <span className="w-2.5 h-[1px] bg-cyan-300" />
                    <span className="h-2.5 w-[1px] bg-cyan-300 absolute" />
                  </div>
                </div>

                {/* Sweeping Microbolometer Laser Line */}
                <motion.div
                  initial={{ top: '-10%' }}
                  animate={{ top: '110%' }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-x-0 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_10px_#00F0FF] pointer-events-none opacity-70"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. WebGL Thermal Ironbow Shader Canvas */}
      <canvas
        ref={canvasRef}
        width={560}
        height={360}
        className="absolute inset-0 w-full h-full object-cover opacity-90 filter saturate-150 pointer-events-none"
      />

      {/* 2. Thermal Kinetic Typography Stage OR Film-Exposure Imprint */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center font-rajdhani">
        {isHiddenWorldActive ? (
          hwScene.previousLyric && imprintOpacity > 0.01 ? (
            <div
              className="pointer-events-none select-none transition-all duration-300"
              style={{
                opacity: imprintOpacity,
                transform: `translateX(${((hwScene.elapsedMs / 1000) * 14).toFixed(1)}px)`,
                filter: `blur(${((hwScene.elapsedMs / 1000) * 1.8).toFixed(1)}px)`,
              }}
            >
              <span className="text-3xl sm:text-5xl md:text-6xl font-bold uppercase tracking-wider text-[#FFB870]">
                <MultilingualText text={hwScene.previousLyric.text} mode="thermal-flir" />
              </span>
            </div>
          ) : null
        ) : (
          <>
            {/* Previous Line Cooling in Bruised Crimson */}
            {prevLine && (
              <motion.div
                initial={{ opacity: 0.6 }}
                animate={{ opacity: 0.25 }}
                transition={{ duration: 0.4 }}
                className="mb-6 pointer-events-none select-none font-roboto-mono"
              >
                <span className="text-sm sm:text-base uppercase tracking-wider text-[#D8B4FE] drop-shadow-[0_0_8px_#9333EA]">
                  <MultilingualText text={prevLine} mode="thermal-flir" />
                </span>
              </motion.div>
            )}

            {/* Active Line with Synchronized White-Hot Plasma Vocal Heat */}
            <AnimatePresence mode="popLayout">
              {lineWords.length > 0 ? (
                <motion.div
                  key={`thermal-${activeLineIndex}`}
                  initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 1.08, filter: 'blur(12px)' }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 md:gap-6 max-w-4xl font-rajdhani"
                >
                  {lineWords.map((w, idx) => {
                    const isCurrent = idx === activeWordIndex;
                    const isPast = activeWordIndex >= 0 && idx < activeWordIndex;

                    return (
                      <motion.div
                        data-lyric-word={isCurrent} key={w.id}
                        onClick={() => {
                          if (onLineClick && activeLineIndex >= 0) {
                            onLineClick(w.startMs);
                          }
                        }}
                        className={`cursor-pointer pointer-events-auto transition-transform leading-tight ${
                          isCurrent
                            ? 'text-4xl sm:text-6xl md:text-7xl font-black uppercase tracking-tight text-white scale-110 drop-shadow-[0_0_35px_#FFFFFF]'
                            : isPast
                            ? 'text-3xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-tight text-[#FFDE38] opacity-85 drop-shadow-[0_0_15px_#FF7800]'
                            : 'text-3xl sm:text-5xl md:text-6xl font-medium uppercase tracking-tight text-[#C026D3] opacity-40'
                        }`}
                        style={{
                          textShadow: isCurrent
                            ? '0 0 15px #FFFFFF, 0 0 35px #FF7800, 0 0 65px #C80032'
                            : isPast
                            ? '0 0 10px #FF7800, 0 0 20px #C80032'
                            : 'none',
                        }}
                      >
                        <MultilingualText text={w.text} mode="thermal-flir" />
                      </motion.div>
                    );
                  })}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  );
}

export default ThermalFlirLyrics;
