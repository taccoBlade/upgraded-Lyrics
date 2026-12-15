'use client';

import { LyricEffects } from './LyricEffects';
import { linkedTheme } from '@/lib/remix';
import { useRemix } from '@/lib/useRemix';
import { useLiteMode } from '@/lib/lightGraphics';
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { usePlayerStore, VisualizerMode, THEME_MODES, ALL_THEME_MODES } from '@/stores/usePlayerStore';
import { subscribeFlowVisualFrame, useThemeTransition } from './ThemeTransitionOrchestrator';
import { LyricLine } from '@/lib/lrclib';
import { Terminal } from 'lucide-react';

// Remaining registered themes
import { ConstellationTheme } from './themes/Constellation/ConstellationTheme';
const SwissEditorial = React.lazy(() => import('./themes/SwissEditorial').then(module => ({ default: module.SwissEditorial })));
const ThermalFlirLyrics = React.lazy(() => import('./ThermalFlirLyrics').then(module => ({ default: module.ThermalFlirLyrics })));
const Xerox89Lyrics = React.lazy(() => import('./Xerox89Lyrics').then(module => ({ default: module.Xerox89Lyrics })));
const JsTerminalLyrics = React.lazy(() => import('./themes/JsTerminalLyrics').then(module => ({ default: module.JsTerminalLyrics })));
import { SpotifyCard3d } from './themes/SpotifyCard3d';
const VoidTheme = React.lazy(() => import('./themes/VoidTheme').then(module => ({ default: module.VoidTheme })));
const OverworldTheme = React.lazy(() => import('./themes/Overworld/OverworldTheme').then(module => ({ default: module.OverworldTheme })));
const TypeGardenTheme = React.lazy(() => import('./themes/TypeGardenTheme').then(module => ({ default: module.TypeGardenTheme })));
import { DepthFlowTheme } from './themes/DepthFlowTheme';
const UnsentTheme = React.lazy(() => import('./themes/UnsentTheme').then(module => ({ default: module.UnsentTheme })));
const CinematicOglStage = React.lazy(() => import('./director/CinematicOglStage').then(module => ({ default: module.CinematicOglStage })));
import { VocalAnticipationCue } from './VocalAnticipationCue';
import { FlowWorldStageOverlay } from './flow/FlowWorldStageOverlay';
import { FlowLyricBridge } from './flow/FlowLyricBridge';

export const LYRIC_SPRING_CONFIG = {
  type: 'spring' as const,
  stiffness: 180,
  damping: 25,
  mass: 1,
};

export function getLyricVisualHierarchy(
  lineIndex: number,
  activeIndex: number,
  prefersReducedMotion = false
) {
  if (activeIndex === -1) {
    return {
      scale: 1.0,
      opacity: 0.6,
      filter: 'blur(0px)',
      typographyClass: 'font-medium text-xl md:text-3xl text-white/60',
      isActive: false,
    };
  }

  const distance = Math.abs(lineIndex - activeIndex);

  if (distance === 0) {
    return {
      scale: prefersReducedMotion ? 1.0 : 1.04,
      opacity: 1.0,
      filter: 'blur(0px)',
      typographyClass:
        'font-extrabold text-3xl md:text-5xl text-white tracking-tight drop-shadow-[0_0_25px_rgba(255,255,255,0.7)]',
      isActive: true,
    };
  }

  if (distance === 1) {
    return {
      scale: prefersReducedMotion ? 1.0 : 0.98,
      opacity: 0.55,
      filter: prefersReducedMotion ? 'blur(0px)' : 'blur(1px)',
      typographyClass: 'font-semibold text-2xl md:text-4xl text-white/70',
      isActive: false,
    };
  }

  if (distance === 2) {
    return {
      scale: prefersReducedMotion ? 1.0 : 0.95,
      opacity: 0.35,
      filter: prefersReducedMotion ? 'blur(0px)' : 'blur(3px)',
      typographyClass: 'font-medium text-xl md:text-3xl text-white/40',
      isActive: false,
    };
  }

  return {
    scale: prefersReducedMotion ? 1.0 : 0.9,
    opacity: 0.15,
    filter: prefersReducedMotion ? 'blur(0px)' : 'blur(5px)',
    typographyClass: 'font-normal text-lg md:text-2xl text-white/20',
    isActive: false,
  };
}

export interface KineticLyricsProps {
  className?: string;
  customLyrics?: LyricLine[];
  mode?: VisualizerMode;
  onModeChange?: (mode: VisualizerMode) => void;
  showModeSwitcher?: boolean;
  isPreview?: boolean;
}

export function KineticLyrics({
  className = '',
  customLyrics,
  mode: propMode,
  onModeChange,
  showModeSwitcher = false,
  isPreview = false,
}: KineticLyricsProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrackTitle = usePlayerStore((s) => s.currentTrack.title);
  const storeVisualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const vocalStress = useRef(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const transition = useThemeTransition();

  const transitionMode = transition?.displayedMode;
  const rawMode = propMode || transitionMode || storeVisualizerMode || 'constellation';
  const activeMode: VisualizerMode = ALL_THEME_MODES.includes(rawMode as VisualizerMode)
    ? (rawMode as VisualizerMode)
    : 'constellation';
  const remix = useRemix(activeMode);
  const lite = useLiteMode();
  const tint = parseInt(remix.tint.slice(1), 16);
  const luminance = [16, 8, 0].reduce((sum, shift, index) => {
    const channel = ((tint >> shift) & 255) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  const remixStyle = {
    '--remix-contrast': luminance > 0.179 ? '#000' : '#fff',
    '--remix-ink': remix.ink / 100,
    '--remix-scale': remix.scale / 100,
    '--remix-bloom': remix.bloom / 100,
    '--remix-motion': remix.motion / 100,
    '--remix-grain': remix.grain / 100,
    '--remix-tint': remix.tint || 'currentColor',
    '--remix-grade': remix.contrast === 100 && remix.saturation === 100 ? 'none'
      : 'contrast(' + remix.contrast + '%) saturate(' + remix.saturation + '%)',
  } as React.CSSProperties;
  const lyrics = customLyrics || storeLyrics;

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('vibesync_visualizer_mode');
        if (stored && !THEME_MODES.includes(stored as VisualizerMode)) {
          localStorage.setItem('vibesync_visualizer_mode', 'constellation');
          setVisualizerMode('constellation');
        }
      } catch {
        // ignore storage error
      }
    }
  }, [setVisualizerMode]);

  const prevModeRef = useRef(activeMode);
  useEffect(() => {
    if (prevModeRef.current !== activeMode) {
      prevModeRef.current = activeMode;
      if (!isPreview && typeof window !== 'undefined' && activeMode !== linkedTheme()) {
        try {
          localStorage.setItem('vibesync_visualizer_mode', activeMode);
        } catch {
          // ignore storage error
        }
      }
      if (onModeChange) onModeChange(activeMode);
    }
  }, [activeMode, onModeChange, isPreview]);

  useEffect(() => {
    return subscribeFlowVisualFrame((frame) => {
      const el = stageRef.current;
      if (!el) return;
      if (!frame.isActive || transition.flowVisual.prefersReducedMotion) {
        if (el.style.opacity !== '1') el.style.opacity = '1';
        if (el.style.transform) el.style.transform = '';
        if (el.style.filter) el.style.filter = '';
        return;
      }
      if (frame.phase === 'arriving') {
        const t = Math.min(1, frame.arrive * 1.15);
        const ease = t * t * (3 - 2 * t);
        const blur = (1 - ease) * (frame.activeThemeId === 'void' ? 3 : 5);
        el.style.opacity = Math.max(0.08, ease).toFixed(4);
        el.style.transform = `scale(${(0.975 + ease * 0.025).toFixed(4)})`;
        el.style.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : '';
      } else if (frame.phase === 'blending') {
        const b = frame.blend;
        const fade = Math.max(0.18, 1 - Math.max(0, (b - 0.45) / 0.55) * 0.82);
        el.style.opacity = fade.toFixed(4);
        el.style.transform = `scale(${(1 + b * 0.018).toFixed(4)})`;
        el.style.filter = '';
      } else {
        el.style.opacity = '1';
        el.style.transform = '';
        el.style.filter = '';
      }
    });
  }, [transition.flowVisual.prefersReducedMotion]);

  if (!mounted) {
    return (
      <div className={`relative w-full h-full flex flex-col items-center justify-center p-6 ${className}`}>
        <div className="w-8 h-8 rounded-none border-2 border-white/20 border-t-white animate-spin" />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full flex flex-col items-center justify-center ${className}`}>
      {showModeSwitcher && (
        <div className="fixed top-6 right-6 z-40 flex items-center space-x-2 bg-black/60 backdrop-blur-md p-1.5 rounded-none border border-white/10 shadow-2xl">
          <button
            onClick={() => setVisualizerMode('js-terminal')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-none text-xs font-semibold transition-all cursor-pointer ${
              activeMode === 'js-terminal'
                ? 'bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 shadow-lg shadow-emerald-500/20 ring-1 ring-emerald-400/30'
                : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
            title="Terminal Mode"
          >
            <Terminal size={12} />
            <span>Terminal</span>
          </button>
        </div>
      )}

      {/* Seamless Cinematic Crossfade (Zero Snapping, Overlapping Dissolve) */}
      <div ref={stageRef} style={remixStyle} data-remix-tint={remix.tint || undefined}
        data-remix-grade={remix.contrast !== 100 || remix.saturation !== 100 || undefined}
        data-remix-scale={remix.scale !== 100 || undefined} data-remix-bloom={remix.bloom !== 100 || undefined} className="relative w-full h-full flex items-center justify-center">
        <AnimatePresence>
          <motion.div
            key={activeMode}
            data-remix-theme={activeMode}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 w-full h-full flex flex-col items-center justify-center pointer-events-auto"
          >
            <React.Suspense fallback={null}>
            {activeMode === 'overworld' && <OverworldTheme lyrics={lyrics} />}
            {activeMode === 'constellation' && <ConstellationTheme lyrics={lyrics} />}
            {activeMode === 'spotify-card-3d' && <SpotifyCard3d lyrics={lyrics} />}
            {activeMode === 'swiss-editorial' && <SwissEditorial lyrics={lyrics} />}
            {activeMode === 'js-terminal' && <JsTerminalLyrics lyrics={lyrics} />}
            {activeMode === 'thermal-flir' && <ThermalFlirLyrics customLyrics={lyrics} />}
            {activeMode === 'void' && <VoidTheme lyrics={lyrics} />}
            {activeMode === 'xerox-89' && <Xerox89Lyrics customLyrics={lyrics} />}
            {activeMode === 'type-garden' && <TypeGardenTheme vocalStress={vocalStress} lyrics={lyrics} />}
            {activeMode === 'depth-flow' && <DepthFlowTheme lyrics={lyrics} />}
            {activeMode === 'unsent' && <UnsentTheme lyrics={lyrics} />}
            </React.Suspense>
          </motion.div>
        </AnimatePresence>
        {remix.grain > 0 && <div className="remix-grain" aria-hidden />}
        {remix.vignette > 0 && <div className="remix-vignette" style={{ opacity: remix.vignette / 100 }} aria-hidden />}
        {!isPreview && !transition.flowVisual.prefersReducedMotion && !lite && (
          <LyricEffects remixConfig={remix} lyrics={lyrics} vocalStress={vocalStress} stage={stageRef} mode={activeMode} />
        )}
      </div>
      <VocalAnticipationCue
        mode={activeMode}
        hasLyrics={lyrics.length > 0}
        activeLineIndex={activeLineIndex}
        firstLineTimeMs={lyrics[0]?.timeMs}
        trackTitle={currentTrackTitle}
      />
      <FlowWorldStageOverlay mode={activeMode} />
      <FlowLyricBridge mode={activeMode} outgoingLyrics={lyrics} />
      {!lite && <React.Suspense fallback={null}><CinematicOglStage remixConfig={remix} activeMode={activeMode} stageRef={stageRef} /></React.Suspense>}
    </div>
  );
}
