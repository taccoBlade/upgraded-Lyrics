'use client';

import React, { useEffect, useRef, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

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
}

interface SiphonophoreNode {
  x: number;
  y: number;
  baseX: number;
  size: number;
  phase: number;
  pulseTimer: number;
}

interface Shockwave {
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

export function AbyssalTrenchTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const durationMs = usePlayerStore((s) => s.currentTrack.durationMs);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const transition = useThemeTransition();

  const activeTrack = transition?.displayedTrack || currentTrack;
  const phase = transition?.phase || 'idle';
  const rawLyrics = propLyrics || storeLyrics;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 7);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hydroPressure, setHydroPressure] = useState(1086);

  const shockwavesRef = useRef<Shockwave[]>([]);
  const wakeParticlesRef = useRef<WakeParticle[]>([]);
  const mouseRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const lastActiveWordRef = useRef(-1);

  // Compute word timings for the active line
  const activeLine = rawLyrics[activeLineIndex];
  const nextLineTime = rawLyrics[activeLineIndex + 1]?.timeMs;
  const wordTimings = useMemo(() => {
    return computeLineWordTimings(activeLine, nextLineTime, durationMs);
  }, [activeLine, nextLineTime, durationMs]);

  const activeSyncState = useMemo(() => {
    return resolveWordSyncState(wordTimings, currentTimeMs + syncOffsetMs);
  }, [wordTimings, currentTimeMs, syncOffsetMs]);

  // Trigger hydrodynamic shockwave on active sung word change
  useEffect(() => {
    if (activeSyncState.activeWordIndex !== lastActiveWordRef.current) {
      lastActiveWordRef.current = activeSyncState.activeWordIndex;
      if (activeSyncState.activeWordIndex >= 0 && typeof window !== 'undefined') {
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight * 0.48;
        shockwavesRef.current.push({
          x: cx,
          y: cy,
          radius: 12,
          maxRadius: Math.min(window.innerWidth, window.innerHeight) * 0.65,
          alpha: 0.85,
        });
      }
    }
  }, [activeSyncState.activeWordIndex]);

  const triggerSonarPing = () => {
    if (typeof window === 'undefined') return;
    setHydroPressure((p) => p + 2);
    shockwavesRef.current.push({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      radius: 15,
      maxRadius: Math.max(window.innerWidth, window.innerHeight) * 0.9,
      alpha: 1.0,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    mouseRef.current.x = e.clientX;
    mouseRef.current.y = e.clientY;
    mouseRef.current.active = true;

    // Mechanoluminescence: Spawn glowing bioluminescent micro-plankton at cursor
    if (wakeParticlesRef.current.length < 100) {
      for (let i = 0; i < 2; i++) {
        wakeParticlesRef.current.push({
          x: e.clientX + (Math.random() - 0.5) * 12,
          y: e.clientY + (Math.random() - 0.5) * 12,
          vx: (Math.random() - 0.5) * 0.7,
          vy: (Math.random() - 0.5) * 0.7 - 0.2,
          size: Math.random() * 2.2 + 0.8,
          alpha: 0.8,
          color: Math.random() > 0.5 ? 'rgba(0, 245, 255, ALPHA)' : 'rgba(0, 255, 170, ALPHA)',
        });
      }
    }
  };

  // Dynamic hydrostatic pressure variance with playback
  useEffect(() => {
    const timer = setInterval(() => {
      setHydroPressure(1086 + Math.floor(Math.sin(Date.now() / 3000) * 8));
    }, 1200);
    return () => clearInterval(timer);
  }, []);

  // Bioluminescent Mariana Trench Pelagic Simulation (Marine Snow, Siphonophores & Comb Jellies)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    // 1. Initialize Marine Snow Field
    const snowCount = 65;
    const snowParticles: MarineSnowParticle[] = Array.from({ length: snowCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 2.4 + 0.6,
      speedY: Math.random() * 0.4 + 0.2,
      swayAmp: Math.random() * 1.8 + 0.5,
      swayFreq: Math.random() * 0.02 + 0.005,
      phase: Math.random() * Math.PI * 2,
      opacity: Math.random() * 0.5 + 0.25,
      glow: Math.random() > 0.65,
    }));

    // 2. Siphonophore Colonial Chain Nodes
    const siphonophoreCount = 28;
    const siphonophoreNodes: SiphonophoreNode[] = Array.from({ length: siphonophoreCount }, (_, i) => ({
      x: width * 0.82 + Math.sin(i * 0.4) * 20,
      y: (height / siphonophoreCount) * i,
      baseX: width * 0.82,
      size: 5 + Math.sin(i * 0.5) * 3,
      phase: i * 0.25,
      pulseTimer: 0,
    }));

    // 3. Comb Jelly (Ctenophore)
    let ctenophoreX = width * 0.18;
    let ctenophoreY = height * 0.45;
    let ctenophoreTargetY = height * 0.45;

    let time = 0;

    const render = () => {
      time += 0.02;
      ctx.clearRect(0, 0, width, height);

      // Deep Ocean Hadal Depth Water Gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, 'rgba(2, 8, 22, 0.95)');
      bgGrad.addColorStop(0.5, 'rgba(1, 4, 14, 0.98)');
      bgGrad.addColorStop(1, 'rgba(0, 2, 6, 1.0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Deep Pelagic Volumetric Light Caustics
      const causticGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.35,
        50,
        width * 0.5,
        height * 0.4,
        width * 0.75
      );
      causticGlow.addColorStop(0, 'rgba(0, 245, 255, 0.05)');
      causticGlow.addColorStop(0.5, 'rgba(0, 255, 157, 0.02)');
      causticGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = causticGlow;
      ctx.fillRect(0, 0, width, height);

      // Draw & Animate Marine Snow
      for (const p of snowParticles) {
        p.y += p.speedY;
        p.x += Math.sin(time * p.swayFreq * 10 + p.phase) * (p.swayAmp * 0.2);

        if (p.y > height + 10) {
          p.y = -10;
          p.x = Math.random() * width;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);

        if (p.glow) {
          ctx.fillStyle = `rgba(0, 245, 255, ${p.opacity * 0.8})`;
          ctx.shadowColor = '#00F5FF';
          ctx.shadowBlur = 8;
        } else {
          ctx.fillStyle = `rgba(200, 235, 255, ${p.opacity * 0.45})`;
          ctx.shadowBlur = 0;
        }
        ctx.fill();
      }

      // Draw Siphonophore Colonial Chain (Bioluminescent Pelagic Organism)
      ctx.beginPath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 245, 255, 0.25)';
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 12;

      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        node.x = node.baseX + Math.sin(time + node.phase) * 35 + Math.sin(time * 0.5 + i * 0.3) * 15;
        node.y = ((node.y + 0.3) % (height + 40)) - 20;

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

      // Siphonophore Nectophore Bells (Pulsing nodes)
      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        const pulse = Math.sin(time * 2 + node.phase) * 0.5 + 0.5;

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.size * (0.8 + pulse * 0.4), 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? `rgba(0, 255, 180, ${0.4 + pulse * 0.4})` : `rgba(0, 220, 255, ${0.4 + pulse * 0.4})`;
        ctx.shadowColor = i % 2 === 0 ? '#00FF9D' : '#00F5FF';
        ctx.shadowBlur = 10 + pulse * 14;
        ctx.fill();

        // Trailing delicate tentacles
        if (i % 3 === 0) {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(
            node.x + Math.sin(time * 1.5 + i) * 20 - 15,
            node.y + 25 + Math.cos(time + i) * 10
          );
          ctx.strokeStyle = 'rgba(0, 255, 200, 0.18)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      // Draw Comb Jelly (Ctenophore) with Chromatic Iridescent Comb Rows
      if (Math.random() < 0.01) {
        ctenophoreTargetY = height * 0.2 + Math.random() * (height * 0.5);
      }
      ctenophoreY += (ctenophoreTargetY - ctenophoreY) * 0.01;
      ctenophoreX = width * 0.16 + Math.sin(time * 0.7) * 40;

      const ctenoSize = 36;
      ctx.save();
      ctx.translate(ctenophoreX, ctenophoreY);

      // Translucent Bell
      ctx.beginPath();
      ctx.ellipse(0, 0, ctenoSize, ctenoSize * 1.35, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 245, 255, 0.08)';
      ctx.strokeStyle = 'rgba(0, 255, 200, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.stroke();

      // 4 Chromatic Cilia Comb Rows (Refractive Rainbow Diffraction)
      const combRows = [-20, -7, 7, 20];
      for (let r = 0; r < combRows.length; r++) {
        const offset = combRows[r];
        const hue = ((time * 120 + r * 60) % 360);
        ctx.beginPath();
        ctx.moveTo(offset * 0.7, -ctenoSize * 1.1);
        ctx.quadraticCurveTo(offset * 1.1, 0, offset * 0.7, ctenoSize * 1.1);
        ctx.strokeStyle = `hsla(${hue}, 100%, 70%, 0.8)`;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = `hsla(${hue}, 100%, 65%, 1)`;
        ctx.shadowBlur = 14;
        ctx.stroke();
      }

      // Comb jelly gently reacts to mouse position when active
      if (mouseRef.current.active && Math.random() < 0.02) {
        ctenophoreTargetY = Math.max(height * 0.2, Math.min(height * 0.75, mouseRef.current.y));
      }

      ctx.restore();

      // Draw Bioluminescent Sonic Shockwaves (Active Sung Word & Sonar Ping)
      for (let s = shockwavesRef.current.length - 1; s >= 0; s--) {
        const sw = shockwavesRef.current[s];
        sw.radius += 4.5;
        sw.alpha *= 0.962;
        if (sw.alpha < 0.02 || sw.radius > sw.maxRadius) {
          shockwavesRef.current.splice(s, 1);
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0, 245, 255, ${sw.alpha * 0.75})`;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = '#00F5FF';
        ctx.shadowBlur = 18;
        ctx.stroke();
        ctx.restore();
      }

      // Draw Cursor Mechanoluminescent Micro-plankton
      for (let w = wakeParticlesRef.current.length - 1; w >= 0; w--) {
        const wp = wakeParticlesRef.current[w];
        wp.x += wp.vx;
        wp.y += wp.vy;
        wp.alpha *= 0.955;
        if (wp.alpha < 0.02) {
          wakeParticlesRef.current.splice(w, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, wp.size, 0, Math.PI * 2);
        ctx.fillStyle = wp.color.replace('ALPHA', wp.alpha.toFixed(2));
        ctx.shadowColor = '#00F5FF';
        ctx.shadowBlur = 8;
        ctx.fill();
      }

      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div
      onPointerMove={handlePointerMove}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#01040A] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* SVG Caustic Ripple Filter with Dynamic Living Water Turbulence */}
      <svg className="absolute w-0 h-0" aria-hidden="true">
        <filter id="abyssal-caustic-displacement">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.015 0.03"
            numOctaves="3"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="18s"
              values="0.012 0.025;0.018 0.036;0.012 0.025"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="4.5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      {/* Curated Online Visual Library Depth Layers */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        {/* Layer 1: High-res Pelagic Bioluminescent Siphonophore Depth (Unsplash Public Library) */}
        <img
          src="https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => { (e.currentTarget.style.display = 'none'); }}
          className="w-full h-full object-cover scale-105 blur-[2px] opacity-25 mix-blend-screen transition-opacity duration-1000"
        />
        {/* Layer 2: Deep Sea Caustic Water Rays (Unsplash Public Library) */}
        <img
          src="https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => { (e.currentTarget.style.display = 'none'); }}
          className="absolute inset-0 w-full h-full object-cover blur-[3px] opacity-15 mix-blend-color-dodge transition-opacity duration-1000 pointer-events-none"
        />
        {/* Layer 3: Hadal Micro-plankton Deep Abyss Field (Unsplash Public Library) */}
        <img
          src="https://images.unsplash.com/photo-1551244072-5d12893278ab?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => { (e.currentTarget.style.display = 'none'); }}
          className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen pointer-events-none"
        />
      </div>

      {/* Interactive Bioluminescent Pelagic Simulation Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-0"
      />

      {/* Bespoke Cover Transition Dynamic Fluid Droplet / Singularity */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            {phase === 'enter' && (
              <motion.div
                initial={{ scale: 0, opacity: 0.9 }}
                animate={{ scale: [0, 3.8], opacity: [0.8, 0] }}
                transition={{ duration: 1.4, ease: [0.1, 0.8, 0.2, 1] }}
                className="absolute w-56 h-56 rounded-full border border-cyan-400/50 shadow-[0_0_90px_rgba(0,245,255,0.6)] pointer-events-none"
              />
            )}

            <motion.div
              key={activeTrack.albumArt}
              initial={{ scale: 0.15, opacity: 0, scaleY: 2.2, y: 80 }}
              animate={{ scale: 1, opacity: 0.28, scaleY: 1.0, y: 0 }}
              exit={{
                scale: 0.05,
                opacity: 0,
                scaleY: 2.2,
                y: 80,
                transition: { duration: 0.6, ease: [0.4, 0, 1, 1] },
              }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-80 h-80 sm:w-96 sm:h-96 rounded-full overflow-hidden blur-[35px] border border-cyan-500/20"
            >
              <img
                src={activeTrack.albumArt}
                alt=""
                crossOrigin="anonymous"
                className="w-full h-full object-cover"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mariana Hadal Trench Telemetry HUD Headers with Interactive Sonar Ping */}
      <div className="absolute top-16 left-6 right-6 flex items-center justify-between text-[10px] font-mono tracking-[0.25em] text-cyan-300/60 uppercase pointer-events-auto z-10 border-b border-cyan-500/10 pb-2">
        <button
          onClick={triggerSonarPing}
          className="flex items-center gap-2 group cursor-pointer hover:text-cyan-200 transition-colors"
          title="Click to emit active bathymetric sonar ping"
        >
          <span className="w-2 h-2 rounded-full bg-cyan-400 group-hover:scale-125 animate-pulse shadow-[0_0_8px_#00F5FF] transition-transform" />
          <span>HADAL ZONE // MARIANA TRENCH</span>
          <span className="text-cyan-400/90 font-bold">• 10,928M DEPTH</span>
          <span className="hidden md:inline px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/20 text-[8px] text-cyan-300">PING SONAR</span>
        </button>
        <div className="hidden sm:flex items-center gap-4 text-cyan-200/50 pointer-events-none">
          <span>PRESSURE: {hydroPressure} BAR</span>
          <span>SALINITY: 34.8 PSU</span>
          <span>TEMP: 1.4°C</span>
        </div>
      </div>

      {/* Main Kinetic Pelagic Lyrics Container */}
      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center justify-center text-center gap-6 sm:gap-8 px-4">
        {visibleLyrics.map((item, idx) => {
          const isCurrent = idx === localActiveIndex;
          const dist = Math.abs(idx - localActiveIndex);

          if (isCurrent) {
            return (
              <motion.div
                key={`${item.timeMs}-${idx}`}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -18, scale: 0.95 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => onLineClick?.(item.timeMs)}
                className="group relative cursor-pointer py-2 px-4 rounded-2xl transition-all duration-300"
              >
                {/* Bioluminescent Halo Backdrop on Active Sung Line */}
                <div
                  className="absolute inset-0 rounded-2xl bg-gradient-to-r from-cyan-500/10 via-emerald-500/15 to-cyan-500/10 blur-xl opacity-90 -z-10 group-hover:opacity-100 transition-opacity"
                  aria-hidden="true"
                />

                {/* Hydrodynamic Fluid Distortion Filter applied to Active Text */}
                <div
                  style={{ filter: 'url(#abyssal-caustic-displacement)' }}
                  className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_0_24px_rgba(0,245,255,0.7)] drop-shadow-[0_0_48px_rgba(0,255,157,0.4)] leading-snug"
                >
                  {wordTimings.length > 0 ? (
                    <div className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                      {wordTimings.map((w, wIdx) => {
                        const isWordSung = wIdx <= activeSyncState.activeWordIndex;
                        const isWordActive = wIdx === activeSyncState.activeWordIndex;

                        return (
                          <span
                            key={wIdx}
                            className={`transition-all duration-200 inline-block ${
                              isWordActive
                                ? 'text-[#00F5FF] scale-110 drop-shadow-[0_0_20px_#00F5FF]'
                                : isWordSung
                                ? 'text-white drop-shadow-[0_0_12px_rgba(0,255,180,0.6)]'
                                : 'text-white/60'
                            }`}
                          >
                            <MultilingualText text={w.text} />
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <MultilingualText text={item.text} />
                  )}
                </div>

                {/* Submerged Active Word Underline Wave */}
                <div className="w-24 sm:w-36 h-[2px] mx-auto mt-3 rounded-full bg-gradient-to-r from-transparent via-[#00F5FF] to-transparent shadow-[0_0_12px_#00F5FF]" />
              </motion.div>
            );
          }

          // Inactive / Surrounding Lines (Floating Weightlessly in Deep Ocean)
          const opacity = dist === 1 ? 0.45 : dist === 2 ? 0.25 : 0.12;
          const scale = dist === 1 ? 0.94 : 0.88;

          return (
            <motion.div
              key={`${item.timeMs}-${idx}`}
              layout
              onClick={() => onLineClick?.(item.timeMs)}
              className={`cursor-pointer transition-all duration-300 select-none text-cyan-100/70 hover:text-cyan-200 hover:opacity-80 ${
                dist === 1
                  ? 'text-lg sm:text-2xl font-semibold'
                  : 'text-sm sm:text-lg font-medium'
              }`}
              style={{
                opacity,
                transform: `scale(${scale})`,
              }}
            >
              <MultilingualText text={item.text} />
            </motion.div>
          );
        })}
      </div>

      {/* Bottom Pelagic Abyss Status Footer */}
      <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between text-[9px] font-mono tracking-[0.2em] text-cyan-400/40 uppercase pointer-events-none z-10 border-t border-cyan-500/10 pt-2">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            <span>SIPHONOPHORE COLONY DETECTED</span>
          </span>
          <span className="hidden sm:inline">•</span>
          <span className="hidden sm:inline">CTENOPHORE DIFFRACTION ACTIVE</span>
        </div>
        <div className="text-cyan-300/60 font-semibold">
          PRESS [T] TO CYCLE THEMES
        </div>
      </div>
    </div>
  );
}

export default AbyssalTrenchTheme;
