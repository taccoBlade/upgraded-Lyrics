'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { LyricLine } from '@/lib/lrclib';
import { useThemeTransition } from './ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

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
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec3 u_shockwave; // x, y, progress (0..1)
uniform float u_heat_intensity;

// Genuine Ironbow thermal gradient mapping:
// 0.0: deep midnight navy/purple -> 0.25: bruised crimson -> 0.50: vibrant orange -> 0.75: vivid yellow -> 1.0: white-hot
vec3 ironbow(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.02, 0.01, 0.16); // deep midnight navy
  vec3 c1 = vec3(0.35, 0.02, 0.48); // bruised violet
  vec3 c2 = vec3(0.88, 0.06, 0.10); // crimson red
  vec3 c3 = vec3(1.0, 0.48, 0.0);   // electric fiery orange
  vec3 c4 = vec3(1.0, 0.88, 0.15);  // radiant golden yellow
  vec3 c5 = vec3(1.0, 1.0, 1.0);    // white-hot

  if (t < 0.20) return mix(c0, c1, t / 0.20);
  if (t < 0.40) return mix(c1, c2, (t - 0.20) / 0.20);
  if (t < 0.65) return mix(c2, c3, (t - 0.40) / 0.25);
  if (t < 0.85) return mix(c3, c4, (t - 0.65) / 0.20);
  return mix(c4, c5, (t - 0.85) / 0.15);
}

// Pseudo-random microbolometer sensor noise
float sensorNoise(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = v_uv;
  
  // Smooth convective atmospheric currents & thermal ripples
  float wave1 = sin(uv.x * 4.5 + u_time * 0.9) * cos(uv.y * 3.8 - u_time * 0.7);
  float wave2 = sin(uv.y * 7.0 + u_time * 1.2 + wave1) * 0.5 + 0.5;
  
  // Authentic Ironbow Thermal Heat Field (Crimson Red Top -> Radiant Golden Yellow Center -> Deep Purple Bottom)
  float baseHeat = 0.28 + 0.40 * sin(uv.y * 3.14159) + wave2 * 0.08;
  baseHeat += sin(length(uv - 0.5) * 8.0 - u_time * 1.2) * 0.02;

  // Atmospheric convective thermal circulation
  float thermalRipples = sin(uv.y * 12.0 + u_time * 1.4) * cos(uv.x * 10.0 - u_time * 1.1) * 0.02;
  baseHeat += thermalRipples;

  // Dissipation shockwave pulse
  if (u_shockwave.z > 0.0 && u_shockwave.z < 1.0) {
    float dist = length(uv - u_shockwave.xy);
    float ring = exp(-abs(dist - u_shockwave.z * 0.7) * 24.0) * (1.0 - u_shockwave.z);
    baseHeat += ring * 0.12;
  }

  // Microbolometer sensor fixed-pattern noise
  float noise = (sensorNoise(uv + u_time * 0.008) - 0.5) * 0.015;
  baseHeat += noise;

  // Horizontal scanline sweep
  float scanline = sin(uv.y * u_resolution.y * 0.75 + u_time * 5.0) * 0.01;
  baseHeat += scanline;

  // Strict clamp: [0.22, 0.78] guarantees rich fiery crimson, vibrant orange and golden yellow (never reaches >= 0.85 white washout)
  float intensity = clamp(u_heat_intensity, 0.8, 1.2);
  baseHeat = clamp(baseHeat * intensity, 0.22, 0.78);
  vec3 color = ironbow(baseHeat);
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
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 1);
  const currentLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const prevLine = localActiveIndex > 0 ? visibleLyrics[localActiveIndex - 1]?.text : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // Milestone 10: 60 FPS FrameBus subscription for selective word sync
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const latestSnapshotRef = useThemeLifecycle({
    onFrame: (snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + usePlayerStore.getState().syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));
    },
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const [webglReady, setWebglReady] = useState(false);

  // Stable thermal heat intensity without aggressive flashing
  const heatIntensityRef = useRef<number>(1.0);

  // Dynamic heat bloom modulation during track transition
  useEffect(() => {
    if (phase === 'exit') {
      heatIntensityRef.current = 1.3;
      const t = setTimeout(() => {
        heatIntensityRef.current = 0.8;
      }, 350);
      return () => clearTimeout(t);
    } else if (phase === 'enter') {
      heatIntensityRef.current = 0.8;
      const startTime = performance.now();
      let reqId: number;
      const ramp = (now: number) => {
        const elapsed = (now - startTime) / 600;
        if (elapsed < 1) {
          heatIntensityRef.current = 0.8 + elapsed * 0.2;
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

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        depth: false,
        stencil: false,
        antialias: false,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }

    if (!gl || gl.isContextLost()) {
      setWebglReady(false);
      return;
    }
    glRef.current = gl;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglReady(false);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const createShader = (type: number, src: string) => {
      if (!gl || gl.isContextLost()) return null;
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        if (info) console.error('FLIR shader compile error:', info);
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = createShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = createShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setWebglReady(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      if (info) console.error('FLIR program link error:', info);
      gl.deleteProgram(prog);
      setWebglReady(false);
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

    const updateCanvasSize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor((window.innerWidth || 800) * dpr);
      const h = Math.floor((window.innerHeight || 600) * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = Math.max(320, w);
        canvas.height = Math.max(240, h);
      }
    };
    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);

    let firstFrameDrawn = false;
    const renderLoop = (timeMs: number) => {
      if (!glRef.current || gl.isContextLost()) {
        setWebglReady(false);
        return;
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.02, 0.01, 0.16, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (uTime) gl.uniform1f(uTime, timeMs * 0.001);
      if (uRes) gl.uniform2f(uRes, canvas.width, canvas.height);
      if (uShock) gl.uniform3f(uShock, 0.5, 0.5, 0.0);
      if (uHeat) gl.uniform1f(uHeat, heatIntensityRef.current || 1.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        setWebglReady(true);
      }

      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      window.removeEventListener('resize', updateCanvasSize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (gl && !gl.isContextLost()) {
        if (buf) gl.deleteBuffer(buf);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        if (prog) gl.deleteProgram(prog);
      }
      glRef.current = null;
      programRef.current = null;
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#0A0208] flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
      style={{
        background: 'radial-gradient(ellipse at 50% 50%, #FF5500 0%, #B80020 40%, #250030 75%, #080010 100%)',
      }}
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
                <img
                  src={activeTrack.albumArt}
                  alt={activeTrack.album || activeTrack.title}
                  className="w-full h-full object-cover filter invert hue-rotate-[185deg] contrast-[175%] saturate-[150%] brightness-[1.05] mix-blend-screen transition-all duration-700"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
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
        className={`absolute inset-0 w-full h-full object-cover pointer-events-none z-0 transition-opacity duration-500 ${
          webglReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* 2. Thermal Kinetic Typography Stage with High-Contrast White-Hot Core */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center font-rajdhani">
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
                    key={w.id}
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
                        : 'text-3xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-tight text-[#FFDE38] opacity-70 drop-shadow-[0_0_10px_#FF7800]'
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
          ) : (
            <div className="flex flex-col items-center gap-2 font-mono text-[10px] sm:text-xs uppercase tracking-[0.35em] text-[#FF7800]/70 select-none">
              <div className="flex items-center gap-2 px-3 py-1 rounded border border-[#FF7800]/30 bg-black/40 backdrop-blur-md">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF7800] animate-ping" />
                <span>PYRAXIS SENSOR ONLINE // AWAITING VOCAL</span>
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default ThermalFlirLyrics;