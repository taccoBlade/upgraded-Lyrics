'use client';

import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { VisualizerMode, usePlayerStore } from '@/stores/usePlayerStore';
import { getThemeMeta } from './themes/ThemeRegistry';
import { playModeWhoosh } from '@/lib/soundFx';

interface ThemeScreamOverlayProps {
  currentMode: VisualizerMode;
}

export function ThemeScreamOverlay({ currentMode }: ThemeScreamOverlayProps) {
  const [screamTheme, setScreamTheme] = useState<VisualizerMode | null>(null);
  const prevModeRef = useRef<VisualizerMode | null>(null);
  const isFirstMount = useRef(true);

  useEffect(() => {
    // Trigger scream splash on every theme change or initial selection
    if (prevModeRef.current !== currentMode) {
      prevModeRef.current = currentMode;

      // Avoid intrusive flash on cold page load, but trigger whenever theme is applied
      if (!isFirstMount.current) {
        setScreamTheme(currentMode);
        try {
          playModeWhoosh();
        } catch {
          // audio context guard
        }
        const timer = setTimeout(() => {
          setScreamTheme(null);
        }, 1100);
        return () => clearTimeout(timer);
      } else {
        isFirstMount.current = false;
      }
    }
  }, [currentMode]);

  if (!screamTheme) return null;

  const meta = getThemeMeta(screamTheme);
  const themeName = meta?.name || screamTheme.toUpperCase();
  const accent = meta?.accentColor || '#FFFFFF';

  return (
    <AnimatePresence>
      <motion.div
        key={`scream-${screamTheme}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, scale: 1.05 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center overflow-hidden select-none"
      >
        {/* Bespoke Visual Scream Identity per Theme */}
        {screamTheme === 'swiss-editorial' && (
          <motion.div
            initial={{ scale: 0.88, y: 30 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 1.08, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="w-full h-full bg-[#060606]/95 border-y-8 border-[#FF3B30] p-8 sm:p-16 flex flex-col justify-between"
            style={{
              backgroundImage: 'linear-gradient(to right, rgba(255,59,48,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '8.333% 80px',
            }}
          >
            <div className="flex items-center justify-between text-xs font-mono tracking-widest text-[#FF3B30] uppercase font-bold border-b-2 border-[#FF3B30] pb-3">
              <span>✚ INTERNATIONALE TYPOGRAPHIE // ZÜRICH 1957</span>
              <span>RASTER: 12 SPALTEN</span>
            </div>
            <div className="my-auto">
              <span className="bg-[#FF3B30] text-black text-xs font-mono font-black px-2 py-1 uppercase tracking-widest inline-block mb-3">
                THEME ACTIVATED
              </span>
              <h1 className="text-7xl sm:text-9xl md:text-[11vw] font-black uppercase tracking-tighter leading-none text-white">
                SWISS <span className="text-[#FF3B30]">EDITORIAL</span>
              </h1>
              <p className="mt-3 text-sm sm:text-lg font-mono text-neutral-300 tracking-wider uppercase">
                Maximalist Josef Müller-Brockmann Vermillion Grid &amp; Akzidenz-Grotesk
              </p>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono tracking-widest text-neutral-400 uppercase border-t border-white/20 pt-3">
              <span>FIG. 01 // BRUTALIST ARCHITECTURE</span>
              <span>MASSSTAB 1:1</span>
            </div>
          </motion.div>
        )}

        {screamTheme === 'js-terminal' && (
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.04, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full bg-[#080C14]/95 border-y-4 border-[#00FF66] p-8 sm:p-14 flex flex-col justify-between font-mono text-[#00FF66]"
            style={{
              backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0,255,102,0.15) 0%, transparent 70%)',
            }}
          >
            <div className="flex items-center justify-between text-xs border-b border-[#00FF66]/30 pb-3">
              <span>&gt; V8 ENGINE RUNTIME INITIALIZED</span>
              <span className="text-white bg-[#00FF66]/20 px-2 py-0.5 border border-[#00FF66]/40">JIT READY</span>
            </div>
            <div className="my-auto text-center sm:text-left">
              <div className="text-xs text-emerald-400 mb-2">node --experimental-vocal-ast</div>
              <h1 className="text-5xl sm:text-8xl md:text-[9vw] font-black uppercase tracking-tight text-white drop-shadow-[0_0_30px_#00FF66]">
                JS <span className="text-[#00FF66]">TERMINAL</span>
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-emerald-300/80">
                Live Developer Console // AST Token Execution &amp; Memory Heap Monitor
              </p>
            </div>
            <div className="flex items-center justify-between text-[11px] text-neutral-400 border-t border-[#00FF66]/30 pt-3">
              <span>STDOUT LOG: ATTACHED</span>
              <span>HEAP: 64.2 MB // GC: 0.1ms</span>
            </div>
          </motion.div>
        )}

        {screamTheme === 'thermal-flir' && (
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full bg-[#02021A]/95 border-y-4 border-[#FF7800] p-8 sm:p-14 flex flex-col justify-between font-mono text-[#FF7800]"
          >
            <div className="flex items-center justify-between text-xs border-b border-[#FF7800]/40 pb-3">
              <span className="bg-[#1F0038] px-2 py-0.5 border border-purple-500/40">INFRARED THERMAL SCAN</span>
              <span className="text-white bg-orange-600 px-2 py-0.5 font-bold">SPECTRUM READY</span>
            </div>
            <div className="my-auto text-center">
              <h1 className="text-6xl sm:text-9xl md:text-[10vw] font-black uppercase tracking-tight text-white drop-shadow-[0_0_35px_#FF7800]">
                THERMAL <span className="text-[#FF7800]">FLIR</span>
              </h1>
              <p className="mt-3 text-xs sm:text-sm uppercase tracking-widest text-orange-200">
                Ironbow Luma WebGL Shader &amp; Dynamic Plasma Dissipation
              </p>
            </div>
            <div className="flex items-center justify-between text-[11px] text-neutral-400 border-t border-[#FF7800]/40 pt-3">
              <span>EMISSIVITY: 0.96</span>
              <span>RANGE: 18°C — 150°C</span>
            </div>
          </motion.div>
        )}

        {screamTheme === 'constellation' && (
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full bg-[#030308]/95 border-y-2 border-amber-400/40 p-8 sm:p-14 flex flex-col justify-between font-serif text-amber-200"
          >
            <div className="flex items-center justify-between font-mono text-xs text-amber-400/70 border-b border-amber-400/20 pb-3">
              <span>★ CELESTIAL STARGUIDE // ASTRONOMICAL CARTOGRAPHY</span>
              <span>VERSED ACCUMULATION ACTIVE</span>
            </div>
            <div className="my-auto text-center">
              <h1 className="text-6xl sm:text-9xl md:text-[10vw] font-normal tracking-wide text-white drop-shadow-[0_0_30px_#E2B857]">
                Constellation
              </h1>
              <p className="mt-3 font-mono text-xs sm:text-sm uppercase tracking-[0.3em] text-amber-300/80">
                Persistent Celestial Star Maps &amp; Stardust Trajectory Trails
              </p>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-amber-400/60 border-t border-amber-400/20 pt-3">
              <span>ORBIT: URSA MAJOR // ORION</span>
              <span>GEOMETRIC HAIRLINES PERSISTENT</span>
            </div>
          </motion.div>
        )}

        {screamTheme === 'spotify-card-3d' && (
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full bg-[#0A0A0A]/95 border-y-4 border-[#1DB954] p-8 sm:p-14 flex flex-col justify-between text-white"
          >
            <div className="flex items-center justify-between font-mono text-xs text-[#1DB954] border-b border-white/10 pb-3">
              <span>● SPOTIFY SPATIAL ENGINE</span>
              <span className="bg-[#1DB954] text-black font-bold px-2 py-0.5 rounded-full">3D DEPTH</span>
            </div>
            <div className="my-auto text-center">
              <h1 className="text-6xl sm:text-9xl md:text-[10vw] font-black uppercase tracking-tight text-white drop-shadow-[0_0_35px_#1DB954]">
                3D <span className="text-[#1DB954]">SPOTIFY</span> CARD
              </h1>
              <p className="mt-3 font-mono text-xs sm:text-sm uppercase tracking-widest text-neutral-300">
                Perspective Tilt Physics, Specular Gloss &amp; Waveforms
              </p>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-t border-white/10 pt-3">
              <span>AUDIO-REACTIVE PARALLAX</span>
              <span>1200PX PERSPECTIVE</span>
            </div>
          </motion.div>
        )}

        {/* Fallback scream banner for all other registered themes */}
        {![
          'swiss-editorial',
          'js-terminal',
          'thermal-flir',
          'constellation',
          'spotify-card-3d',
        ].includes(screamTheme) && (
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.04, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full bg-black/90 border-y-4 p-8 sm:p-14 flex flex-col justify-between text-white"
            style={{ borderColor: accent }}
          >
            <div className="flex items-center justify-between font-mono text-xs text-neutral-400 border-b border-white/10 pb-3">
              <span>KINETIC VISUALIZER ENGINE</span>
              <span className="px-2 py-0.5 rounded text-black font-bold uppercase" style={{ backgroundColor: accent }}>
                {meta?.category || 'THEME'}
              </span>
            </div>
            <div className="my-auto text-center">
              <h1 className="text-6xl sm:text-8xl md:text-[9vw] font-black uppercase tracking-tight text-white" style={{ textShadow: `0 0 40px ${accent}` }}>
                {themeName}
              </h1>
              <p className="mt-3 font-mono text-xs sm:text-sm uppercase tracking-widest text-neutral-300">
                {meta?.tagline}
              </p>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-500 border-t border-white/10 pt-3">
              <span>VIBESYNC THEME REGISTRY</span>
              <span>AUDIO SYNCHRONIZED</span>
            </div>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
