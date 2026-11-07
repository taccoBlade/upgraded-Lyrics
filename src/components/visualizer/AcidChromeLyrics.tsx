'use client';

import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { LyricLine } from '@/lib/lrclib';
import { analyzeLyricLine, TokenizedWord } from '@/components/visualizer/keywordPuncher';

export interface AcidChromeLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
}

const GRID_VS = `
attribute vec3 a_position;
uniform mat4 u_mvp;
varying float v_depth;

void main() {
  gl_Position = u_mvp * vec4(a_position, 1.0);
  v_depth = gl_Position.z / gl_Position.w;
}
`;

const GRID_FS = `
precision mediump float;
varying float v_depth;
uniform float u_time;

void main() {
  float fade = clamp(1.0 - v_depth * 0.4, 0.0, 1.0);
  // Acid chromatic tint: cyan-mercury shifting to acid violet
  vec3 acidColor = mix(vec3(0.0, 0.95, 1.0), vec3(0.9, 0.0, 1.0), sin(u_time * 0.5) * 0.5 + 0.5);
  gl_FragColor = vec4(acidColor, fade * 0.55);
}
`;

export function AcidChromeLyrics({
  className = '',
  customLyrics,
  onLineClick,
}: AcidChromeLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const lyrics = customLyrics || storeLyrics;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const [hasImpactFlare, setHasImpactFlare] = useState(false);
  const prevLineIndexRef = useRef(-1);

  // Trigger oil-slick chromatic dispersion flare on punchline
  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIndexRef.current) {
      prevLineIndexRef.current = activeLineIndex;
      setHasImpactFlare(true);
      const timer = setTimeout(() => {
        setHasImpactFlare(false);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [activeLineIndex]);

  // WebGL undulating perspective wireframe floor grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', { antialias: true, alpha: true });
    } catch {
      gl = null;
    }
    if (!gl) return;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) return;

    gl.shaderSource(vs, GRID_VS);
    gl.compileShader(vs);
    gl.shaderSource(fs, GRID_FS);
    gl.compileShader(fs);

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('AcidChrome wireframe shader link failed');
      return;
    }

    // Generate 3D grid line segments
    const COLS = 24;
    const ROWS = 24;
    const lineIndices: number[] = [];
    const baseGrid: { x: number; z: number }[] = [];

    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const x = (c / COLS - 0.5) * 16.0;
        const z = (r / ROWS) * 18.0 + 1.5;
        baseGrid.push({ x, z });
      }
    }

    // Horizontal line segments
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i1 = r * (COLS + 1) + c;
        const i2 = i1 + 1;
        lineIndices.push(i1, i2);
      }
    }

    // Vertical line segments
    for (let c = 0; c <= COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const i1 = r * (COLS + 1) + c;
        const i2 = (r + 1) * (COLS + 1) + c;
        lineIndices.push(i1, i2);
      }
    }

    const posBuffer = gl.createBuffer();
    const idxBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lineIndices), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_position');
    const uMvp = gl.getUniformLocation(prog, 'u_mvp');
    const uTime = gl.getUniformLocation(prog, 'u_time');

    // Perspective matrix helper
    const createPerspectiveMVP = (aspect: number) => {
      const fov = 60 * (Math.PI / 180);
      const near = 0.1;
      const far = 100.0;
      const f = 1.0 / Math.tan(fov / 2);

      // Simple perspective projection with camera tilt
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f * 0.85, 0.52, 0.45,
        0, -0.45, f * 0.9, 1.0,
        0, 1.8, -4.5, 5.0,
      ]);
    };

    let startTime = performance.now();

    const renderLoop = (time: number) => {
      if (!gl || !prog) return;
      const t = (time - startTime) * 0.001;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Undulate grid Y based on continuous sine/cosine waves
      const vertices = new Float32Array(baseGrid.length * 3);
      for (let i = 0; i < baseGrid.length; i++) {
        const pt = baseGrid[i];
        const wave = Math.sin(pt.x * 0.4 + t * 1.8) * Math.cos(pt.z * 0.35 + t * 1.2) * 0.65;
        vertices[i * 3] = pt.x;
        vertices[i * 3 + 1] = -1.2 + wave;
        vertices[i * 3 + 2] = pt.z;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);

      gl.useProgram(prog);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

      const aspect = canvas.width / canvas.height;
      gl.uniformMatrix4fv(uMvp, false, createPerspectiveMVP(aspect));
      gl.uniform1f(uTime, t);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuffer);
      gl.drawElements(gl.LINES, lineIndices.length, gl.UNSIGNED_SHORT, 0);

      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (gl && prog) {
        gl.deleteProgram(prog);
      }
    };
  }, []);

  const currentLine = useMemo(() => {
    if (activeLineIndex < 0 || activeLineIndex >= lyrics.length) return null;
    return analyzeLyricLine(lyrics[activeLineIndex].text);
  }, [lyrics, activeLineIndex]);

  const prevLine = useMemo(() => {
    if (activeLineIndex <= 0 || activeLineIndex - 1 >= lyrics.length) return null;
    return lyrics[activeLineIndex - 1].text;
  }, [lyrics, activeLineIndex]);

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#050508] flex items-center justify-center select-none ${className}`}
    >
      {/* 1. Undulating WebGL Wireframe Floor Grid */}
      <canvas
        ref={canvasRef}
        width={720}
        height={480}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0"
      />

      {/* 2. Iridescent Oil-Slick Chromatic Dispersion Flare */}
      <AnimatePresence>
        {hasImpactFlare && (
          <motion.div
            initial={{ scale: 0.3, opacity: 0.85, rotate: 0 }}
            animate={{ scale: 2.2, opacity: 0, rotate: 45 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="absolute rounded-full pointer-events-none z-10"
            style={{
              width: '45vmax',
              height: '45vmax',
              background:
                'conic-gradient(from 0deg, #FF007F, #00F0FF, #39FF14, #FFE600, #9400D3, #FF007F)',
              filter: 'blur(45px)',
            }}
          />
        )}
      </AnimatePresence>

      {/* 3. Acid Chrome Typographic Stage */}
      <div className="relative z-20 max-w-5xl px-6 py-12 flex flex-col items-center justify-center text-center">
        {/* Previous Lyric Line (Fading Mercury Reflection) */}
        {prevLine && (
          <motion.div
            initial={{ opacity: 0.5, y: 0 }}
            animate={{ opacity: 0.2, y: -10 }}
            transition={{ duration: 0.3 }}
            className="mb-6 pointer-events-none select-none"
          >
            <span className="font-mono text-xs sm:text-sm uppercase tracking-[0.25em] text-cyan-200/50">
              {prevLine}
            </span>
          </motion.div>
        )}

        {/* Active Line (Pseudo-Matcap Liquid Chrome / Specular Mercury) */}
        <AnimatePresence mode="wait">
          {currentLine && currentLine.words.length > 0 ? (
            <motion.div
              key={`chrome-${activeLineIndex}`}
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.1, y: -20 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 md:gap-6 max-w-4xl"
            >
              {currentLine.words.map((w: TokenizedWord, idx: number) => {
                const isPunch = w.isPunch;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, scale: 0.7, y: 15 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{
                      delay: idx * 0.04,
                      type: 'spring',
                      stiffness: 380,
                      damping: 18,
                    }}
                    onClick={() => {
                      if (onLineClick && activeLineIndex >= 0) {
                        onLineClick(lyrics[activeLineIndex].timeMs);
                      }
                    }}
                    className={`cursor-pointer pointer-events-auto transition-transform hover:scale-105 active:scale-95 ${
                      isPunch
                        ? 'text-4xl sm:text-6xl md:text-8xl font-black uppercase tracking-tighter'
                        : 'text-3xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-tight'
                    }`}
                    style={{
                      // Liquid Chrome Multi-Specular Reflection Gradient
                      background:
                        'linear-gradient(135deg, #1A1A24 0%, #FFFFFF 22%, #64748B 38%, #FFFFFF 52%, #1E1B4B 68%, #00F0FF 82%, #FFFFFF 100%)',
                      backgroundSize: '200% 200%',
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                      filter: isPunch
                        ? 'drop-shadow(0 0 25px rgba(0,240,255,0.6)) drop-shadow(0 0 50px rgba(255,0,128,0.4))'
                        : 'drop-shadow(0 0 15px rgba(255,255,255,0.3)) drop-shadow(0 0 30px rgba(0,240,255,0.2))',
                    }}
                  >
                    <span>{w.raw}</span>
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="font-mono text-xs uppercase tracking-[0.3em] text-cyan-300 bg-black/80 px-4 py-2 border border-cyan-400/30 shadow-[0_0_25px_rgba(0,240,255,0.3)]">
              [ ACID CHROME // SPECULAR ENGINE ]
            </div>
          )}
        </AnimatePresence>

        {/* Tactical Liquid Chrome Sub-Badge */}
        <div className="mt-8 flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.3em] text-cyan-400/60">
          <span>MATCAP: MERCURY SPECULAR</span>
          <span>•</span>
          <span>DISPERSION: OIL-SLICK</span>
          <span>•</span>
          <span>GRID: 24x24 PERSPECTIVE</span>
        </div>
      </div>
    </div>
  );
}

export default AcidChromeLyrics;
