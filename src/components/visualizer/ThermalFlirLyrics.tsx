'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';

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
uniform sampler2D u_album_texture;
uniform float u_has_album;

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

// Pseudo-random microbolometer sensor noise
float sensorNoise(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = v_uv;
  
  // Convective atmospheric currents & thermal ripples
  float wave1 = sin(uv.x * 7.0 + u_time * 1.6) * cos(uv.y * 6.0 - u_time * 1.3);
  float wave2 = sin(uv.y * 12.0 + u_time * 2.2 + wave1) * 0.5 + 0.5;
  
  // Radial thermal dissipation shockwave from vocal attacks
  float dist = distance(uv, u_shockwave.xy);
  float waveRadius = u_shockwave.z * 1.5;
  float shockEffect = 0.0;
  if (u_shockwave.z > 0.0 && u_shockwave.z < 1.0) {
    float diff = abs(dist - waveRadius);
    if (diff < 0.18) {
      shockEffect = (1.0 - diff / 0.18) * (1.0 - u_shockwave.z) * 0.85;
    }
  }

  // Base heat field calculation
  float baseHeat = (0.15 + uv.y * 0.18 + wave2 * 0.28 + shockEffect) * u_heat_intensity;
  baseHeat += sin(dist * 14.0 - u_time * 3.5) * 0.06;

  // Thermal Album Artwork integration if enabled
  if (u_has_album > 0.5) {
    vec2 albumUv = (uv - 0.5) * vec2(1.0, u_resolution.y / u_resolution.x) + 0.5;
    albumUv += vec2(sin(uv.y * 20.0 + u_time * 2.0), cos(uv.x * 20.0 + u_time * 2.0)) * 0.008;

    if (albumUv.x >= 0.22 && albumUv.x <= 0.78 && albumUv.y >= 0.20 && albumUv.y <= 0.80) {
      vec2 sampleUv = (albumUv - vec2(0.22, 0.20)) / vec2(0.56, 0.60);
      vec4 texColor = texture2D(u_album_texture, sampleUv);
      float lum = dot(texColor.rgb, vec3(0.299, 0.587, 0.114));
      float objectHeat = lum * 0.65 + 0.25;
      baseHeat = mix(baseHeat, objectHeat * u_heat_intensity, 0.72);
    }
  }

  // Isothermal stepping / thermal contour lines
  float contours = sin(baseHeat * 32.0);
  if (abs(contours) < 0.08) {
    baseHeat += 0.04;
  }

  // Microbolometer sensor fixed-pattern noise
  float noise = (sensorNoise(uv + u_time * 0.01) - 0.5) * 0.035;
  baseHeat += noise;

  // Horizontal scanline sweep
  float scanline = sin(uv.y * u_resolution.y * 0.8 + u_time * 8.0) * 0.02;
  baseHeat += scanline;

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
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isThermalAlbumArtMode = usePlayerStore((s) => s.isThermalAlbumArtMode);
  const visualIntensity = usePlayerStore((s) => s.visualIntensity);

  const lyrics = customLyrics || storeLyrics;
  const currentLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const prevLine = activeLineIndex > 0 ? lyrics[activeLineIndex - 1]?.text : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  // High-frequency 60fps word sync state
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));

  useEffect(() => {
    let animId: number;
    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;
      setSyncState(resolveWordSyncState(lineWords, effectiveMs));
      animId = requestAnimationFrame(updateSync);
    };
    animId = requestAnimationFrame(updateSync);
    return () => cancelAnimationFrame(animId);
  }, [lineWords]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const albumTextureRef = useRef<WebGLTexture | null>(null);

  // Dynamic heat intensity & shockwave state
  const heatIntensityRef = useRef<number>(1.0);
  const [shockwave, setShockwave] = useState<{ x: number; y: number; progress: number }>({
    x: 0.5,
    y: 0.5,
    progress: 0,
  });
  const shockwaveRef = useRef(shockwave);
  shockwaveRef.current = shockwave;

  // Pulse heat intensity on word changes
  const prevWordIdxRef = useRef(-1);
  useEffect(() => {
    if (syncState.activeWordIndex >= 0 && syncState.activeWordIndex !== prevWordIdxRef.current) {
      prevWordIdxRef.current = syncState.activeWordIndex;
      const boost = visualIntensity === 'high' ? 0.35 : visualIntensity === 'low' ? 0.15 : 0.25;
      heatIntensityRef.current = Math.min(1.8, heatIntensityRef.current + boost);
    }
  }, [syncState.activeWordIndex, visualIntensity]);

  // Trigger shockwave on line transitions
  const prevLineIdxRef = useRef(-1);
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIdxRef.current) {
      prevLineIdxRef.current = activeLineIndex;
      heatIntensityRef.current = visualIntensity === 'high' ? 1.6 : visualIntensity === 'low' ? 1.1 : 1.35;

      const startTime = performance.now();
      const duration = visualIntensity === 'high' ? 800 : visualIntensity === 'low' ? 450 : 620;

      const animateShock = (now: number) => {
        const elapsed = now - startTime;
        const p = Math.min(1, elapsed / duration);
        setShockwave({ x: 0.5, y: 0.5, progress: p });
        if (p < 1) {
          requestAnimationFrame(animateShock);
        } else {
          setShockwave({ x: 0.5, y: 0.5, progress: 0 });
        }
      };
      requestAnimationFrame(animateShock);
    }
  }, [activeLineIndex, visualIntensity]);

  // Load Album Texture if enabled
  useEffect(() => {
    const gl = glRef.current;
    if (!gl || !isThermalAlbumArtMode || !currentTrack.albumArt) {
      if (gl && albumTextureRef.current) {
        gl.deleteTexture(albumTextureRef.current);
        albumTextureRef.current = null;
      }
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = currentTrack.albumArt;
    img.onload = () => {
      if (!glRef.current) return;
      const curGl = glRef.current;
      const tex = curGl.createTexture();
      curGl.bindTexture(curGl.TEXTURE_2D, tex);
      curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_WRAP_S, curGl.CLAMP_TO_EDGE);
      curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_WRAP_T, curGl.CLAMP_TO_EDGE);
      curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_MIN_FILTER, curGl.LINEAR);
      curGl.texParameteri(curGl.TEXTURE_2D, curGl.TEXTURE_MAG_FILTER, curGl.LINEAR);
      curGl.texImage2D(curGl.TEXTURE_2D, 0, curGl.RGBA, curGl.RGBA, curGl.UNSIGNED_BYTE, img);
      albumTextureRef.current = tex;
    };
  }, [isThermalAlbumArtMode, currentTrack.albumArt]);

  // Initialize WebGL
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { alpha: false, depth: false, antialias: false });
    if (!gl) return;
    glRef.current = gl;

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

    const renderLoop = (timeMs: number) => {
      heatIntensityRef.current = Math.max(0.75, heatIntensityRef.current - 0.008);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uTime, timeMs * 0.001);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform3f(
        uShock,
        shockwaveRef.current.x,
        shockwaveRef.current.y,
        shockwaveRef.current.progress
      );
      gl.uniform1f(uHeat, heatIntensityRef.current);

      if (albumTextureRef.current) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, albumTextureRef.current);
        gl.uniform1i(uAlbum, 0);
        gl.uniform1f(uHasAlbum, 1.0);
      } else {
        gl.uniform1f(uHasAlbum, 0.0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      window.removeEventListener('resize', updateCanvasSize);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (gl && prog) {
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
      }
      if (albumTextureRef.current) {
        gl.deleteTexture(albumTextureRef.current);
      }
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#02021A] flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* 1. WebGL Thermal Ironbow Shader Canvas */}
      <canvas
        ref={canvasRef}
        width={560}
        height={360}
        className="absolute inset-0 w-full h-full object-cover opacity-85 filter saturate-150 pointer-events-none"
      />

      {/* Prominent High-Contrast Thermal Album Art Centerpiece */}
      {Boolean(currentTrack?.albumArt) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
          <div className="relative w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-3xl overflow-hidden opacity-30 filter contrast-200 brightness-95 shadow-[0_0_100px_rgba(255,120,0,0.35)] border border-orange-500/30">
            <img
              src={currentTrack.albumArt}
              alt=""
              crossOrigin="anonymous"
              className="w-full h-full object-cover filter contrast-175"
            />
            {/* Deep thermal flir color grade overlay */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at center, transparent 35%, rgba(2,2,26,0.65) 75%, #02021A 100%)',
                mixBlendMode: 'color',
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-orange-600/30 via-purple-600/20 to-transparent mix-blend-screen" />
          </div>
        </div>
      )}

      {/* 2. Expanding Thermal Dissipation Shockwave Ring */}
      {shockwave.progress > 0 && (
        <div
          className="absolute rounded-full border-2 border-orange-500/80 pointer-events-none shadow-[0_0_35px_#ff7800]"
          style={{
            top: '50%',
            left: '50%',
            width: `${shockwave.progress * 140}vmax`,
            height: `${shockwave.progress * 140}vmax`,
            transform: 'translate(-50%, -50%)',
            opacity: (1 - shockwave.progress) * 0.85,
            filter: 'blur(2px)',
          }}
        />
      )}

      {/* 3. Thermal Kinetic Typography Stage with High-Contrast White-Hot Core */}
      <div className="relative z-20 max-w-5xl px-6 flex flex-col items-center justify-center text-center">
        {/* Previous Line Cooling in Bruised Crimson */}
        {prevLine && (
          <motion.div
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 0.25 }}
            transition={{ duration: 0.4 }}
            className="mb-6 pointer-events-none select-none"
          >
            <span className="font-mono text-sm sm:text-base uppercase tracking-wider text-[#D8B4FE] drop-shadow-[0_0_8px_#9333EA]">
              {prevLine}
            </span>
          </motion.div>
        )}

        {/* Active Line with Synchronized White-Hot Plasma Vocal Heat */}
        <AnimatePresence mode="wait">
          {lineWords.length > 0 ? (
            <motion.div
              key={`thermal-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.08, filter: 'blur(12px)' }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 md:gap-6 max-w-4xl"
            >
              {lineWords.map((w, idx) => {
                const isCurrent = idx === syncState.activeWordIndex;
                const isPast = syncState.activeWordIndex >= 0 && idx < syncState.activeWordIndex;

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
                    <span>{w.text}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-[#FF7800]/60">
              —
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default ThermalFlirLyrics;