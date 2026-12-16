'use client';

import { selectOwnerTheme } from '@/components/owner/OwnerThemes';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  Repeat,
  Shuffle,
  Sparkles,
  X,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { VISUALIZER_THEMES } from '@/components/visualizer/themes/ThemeRegistry';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import {
  runTrackMomentAnalysis,
  cancelPendingMomentAnalysis,
  type MomentAnalysisResult,
  type PredictedMoment,
} from '@/engine/moments';
import { EngineOrchestrator } from '@/engine/runtime';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';

interface MomentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MomentsDrawer({ isOpen, onClose }: MomentsDrawerProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 0);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const mode = usePlayerStore((s) => s.mode);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setActiveMomentLoop = usePlayerStore((s) => s.setActiveMomentLoop);

  const [analysis, setAnalysis] = useState<MomentAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedMomentId, setSelectedMomentId] = useState<string | null>(null);
  const [previewTheme, setPreviewTheme] = useState<VisualizerMode>(visualizerMode);
  const [isLoopEnabled, setIsLoopEnabled] = useState(true);
  const [autoCycleThemes, setAutoCycleThemes] = useState(false);
  const [cycleIntervalSec, setCycleIntervalSec] = useState<4 | 6 | 8>(6);
  const [isTabHidden, setIsTabHidden] = useState(false);

  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [stageScale, setStageScale] = useState({ sx: 0.45, sy: 0.45, vw: 1280, vh: 720 });

  // Measure preview viewport to scale full-screen themes cleanly inside 16:9 containing block
  useEffect(() => {
    if (!isOpen) return;
    const updateScale = () => {
      const box = stageBoxRef.current;
      if (!box || typeof window === 'undefined') return;
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(240, window.innerHeight);
      const bw = Math.max(240, box.clientWidth);
      const bh = Math.max(135, box.clientHeight);
      setStageScale({ sx: bw / vw, sy: bh / vh, vw, vh });
    };
    updateScale();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null;
    if (ro && stageBoxRef.current) ro.observe(stageBoxRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [isOpen]);

  // Pause preview rendering when browser tab becomes inactive
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVis = () => setIsTabHidden(document.hidden);
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, []);

  // Preserve pre-preview state on open and restore cleanly on close
  useEffect(() => {
    const orchestrator = EngineOrchestrator.getInstance();
    if (isOpen) {
      setPreviewTheme(usePlayerStore.getState().visualizerMode);
      orchestrator.beginMomentSession();
    } else {
      orchestrator.endMomentSession();
      setAutoCycleThemes(false);
    }
  }, [isOpen]);

  // Cancel obsolete analysis on track change & run non-blocking Web Worker moment extraction
  useEffect(() => {
    if (!isOpen || !currentTrack.id) return;
    const controller = new AbortController();
    setIsAnalyzing(true);

    runTrackMomentAnalysis(
      currentTrack.id,
      lyrics,
      durationMs,
      currentTrack.audioSrc,
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setAnalysis(res);
        setSelectedMomentId((prev) =>
          res.moments.some((m) => m.id === prev) ? prev : res.moments[0]?.id ?? null
        );
        setIsAnalyzing(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setIsAnalyzing(false);
      });

    return () => {
      controller.abort();
      cancelPendingMomentAnalysis();
    };
  }, [isOpen, currentTrack.id, currentTrack.audioSrc, lyrics, durationMs]);

  const moments = useMemo(() => analysis?.moments ?? [], [analysis]);
  const selectedMoment: PredictedMoment | null = useMemo(() => {
    if (moments.length === 0) return null;
    return moments.find((m) => m.id === selectedMomentId) ?? moments[0];
  }, [moments, selectedMomentId]);

  const auditionMoment = useCallback(
    (moment: PredictedMoment) => {
      setSelectedMomentId(moment.id);
      if (isLoopEnabled) {
        setActiveMomentLoop({ id: moment.id, startMs: moment.startMs, endMs: moment.endMs });
      } else {
        setActiveMomentLoop(null);
      }

      if (mode === 'spotify') {
        useSpotifyStore.getState().executePlaybackCommand('seek', moment.startMs);
        if (!usePlayerStore.getState().isPlaying) {
          useSpotifyStore.getState().executePlaybackCommand('play');
        }
      } else {
        seekTo(moment.startMs);
        if (!usePlayerStore.getState().isPlaying) {
          usePlayerStore.getState().setIsPlaying(true);
        }
      }
    },
    [isLoopEnabled, mode, seekTo, setActiveMomentLoop]
  );

  // Sync loop toggle on currently selected moment
  useEffect(() => {
    if (!isOpen || !selectedMoment) return;
    const current = usePlayerStore.getState().activeMomentLoop;
    if (isLoopEnabled) {
      if (
        current?.id === selectedMoment.id &&
        current.startMs === selectedMoment.startMs &&
        current.endMs === selectedMoment.endMs
      ) {
        return;
      }
      setActiveMomentLoop({
        id: selectedMoment.id,
        startMs: selectedMoment.startMs,
        endMs: selectedMoment.endMs,
      });
    } else if (current) {
      setActiveMomentLoop(null);
    }
  }, [isOpen, isLoopEnabled, selectedMoment, setActiveMomentLoop]);

  // Optional Auto-Cycle Themes (disabled by default; never restarts moment playback)
  useEffect(() => {
    if (!isOpen || !autoCycleThemes || isTabHidden) return;
    const timer = window.setInterval(() => {
      setPreviewTheme((curr) => {
        const idx = VISUALIZER_THEMES.findIndex((t) => t.id === curr);
        return VISUALIZER_THEMES[(idx + 1) % VISUALIZER_THEMES.length].id;
      });
    }, cycleIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, autoCycleThemes, cycleIntervalSec, isTabHidden]);

  // Escape key close
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playMechanicalClick();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleTogglePlay = () => {
    if (mode === 'spotify') {
      const playing = usePlayerStore.getState().isPlaying;
      useSpotifyStore.getState().executePlaybackCommand(playing ? 'pause' : 'play');
    } else {
      togglePlay();
    }
  };

  const timelinePct = durationMs > 0 ? Math.max(0, Math.min(100, (currentTimeMs / durationMs) * 100)) : 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              playMechanicalClick();
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-5xl rounded-3xl bg-[#07080C] border border-white/12 shadow-[0_32px_90px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles size={15} className="text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs sm:text-sm font-mono font-bold tracking-[0.18em] uppercase text-white">
                      THE MOMENT · Predicted Highlights
                    </h2>
                    {isAnalyzing && <Loader2 size={12} className="animate-spin text-neutral-400" />}
                  </div>
                  <p className="text-[11px] text-neutral-400 truncate">
                    {currentTrack.title ? `${currentTrack.title} — ${currentTrack.artist}` : 'Select a track to detect highlights'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playMechanicalClick();
                  onClose();
                }}
                className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/15 border border-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition cursor-pointer"
                aria-label="Close Moments Studio"
              >
                <X size={15} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* 1. Contained 16:9 Single Live Preview Stage */}
              <div
                ref={stageBoxRef}
                className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#040507] border border-white/10"
                style={{ transform: 'translate3d(0, 0, 0)', contain: 'strict' }}
              >
                {!isTabHidden && (
                  <div
                    style={{
                      width: `${stageScale.vw}px`,
                      height: `${stageScale.vh}px`,
                      transform: `scale(${stageScale.sx}, ${stageScale.sy})`,
                      transformOrigin: 'top left',
                      position: 'relative',
                    }}
                    className="pointer-events-none"
                  >
                    <KineticLyrics mode={previewTheme} showModeSwitcher={false} isPreview />
                  </div>
                )}

                {/* Minimal Floating Overlay Readout inside Preview */}
                {selectedMoment && (
                  <div className="absolute top-3 left-3 z-20 flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/60 border border-white/15 backdrop-blur-md text-[10px] font-mono text-white/90">
                    <span className="font-bold uppercase tracking-wider text-amber-300">
                      {selectedMoment.archetype}
                    </span>
                    <span className="text-white/30">•</span>
                    <span>
                      {formatMs(selectedMoment.startMs)} – {formatMs(selectedMoment.endMs)} ({Math.round(selectedMoment.durationMs / 1000)}s)
                    </span>
                  </div>
                )}

                {/* Apply Theme CTA */}
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick();
                    selectOwnerTheme(null);
                    setVisualizerMode(previewTheme);
                  }}
                  className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 hover:bg-white text-white hover:text-black border border-white/20 backdrop-blur-md text-[10px] font-mono font-semibold uppercase tracking-wider transition cursor-pointer"
                >
                  {visualizerMode === previewTheme ? <Check size={11} /> : null}
                  <span>{visualizerMode === previewTheme ? 'Active Theme' : 'Use This Theme'}</span>
                </button>
              </div>

              {/* 2. Interactive Track Timeline + Highlight Regions */}
              <div className="space-y-1.5">
                <div
                  className="relative h-7 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer overflow-hidden"
                  onClick={(e) => {
                    if (!durationMs) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const targetMs = Math.round(ratio * durationMs);
                    if (mode === 'spotify') {
                      useSpotifyStore.getState().executePlaybackCommand('seek', targetMs);
                    } else {
                      seekTo(targetMs);
                    }
                  }}
                >
                  {moments.map((m) => {
                    const leftPct = durationMs > 0 ? (m.startMs / durationMs) * 100 : 0;
                    const widthPct = durationMs > 0 ? Math.max(2, (m.durationMs / durationMs) * 100) : 0;
                    const isSel = selectedMoment?.id === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          triggerHaptic('light');
                          auditionMoment(m);
                        }}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-1 bottom-1 rounded-lg transition-all cursor-pointer ${
                          isSel
                            ? 'bg-amber-400/35 border border-amber-300/70'
                            : 'bg-white/12 hover:bg-white/25 border border-white/15'
                        }`}
                        title={`${m.archetype}: ${formatMs(m.startMs)} – ${formatMs(m.endMs)}`}
                      />
                    );
                  })}

                  {/* Live Playhead */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_#fff] pointer-events-none"
                    style={{ left: `${timelinePct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                  <span>{formatMs(currentTimeMs)}</span>
                  <span>{formatMs(durationMs)}</span>
                </div>
              </div>

              {/* 3. Playback, Loop, Auto-Cycle Controls + Moment Selection */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="h-8 px-3.5 rounded-full bg-white text-black font-mono text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 hover:bg-neutral-200 transition cursor-pointer"
                  >
                    {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playMechanicalClick();
                      setIsLoopEnabled((v) => !v);
                    }}
                    className={`h-8 px-3 rounded-full border font-mono text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                      isLoopEnabled
                        ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Repeat size={11} />
                    <span>Loop Clip</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playMechanicalClick();
                      setAutoCycleThemes((v) => !v);
                    }}
                    className={`h-8 px-3 rounded-full border font-mono text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                      autoCycleThemes
                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Shuffle size={11} />
                    <span>Auto-Cycle Themes</span>
                  </button>

                  {autoCycleThemes && (
                    <select
                      value={cycleIntervalSec}
                      onChange={(e) => setCycleIntervalSec(Number(e.target.value) as 4 | 6 | 8)}
                      className="h-8 px-2 rounded-full bg-white/[0.05] border border-white/15 text-[10px] font-mono text-white cursor-pointer"
                      aria-label="Theme cycle interval"
                    >
                      <option value={4} className="bg-neutral-900">4s</option>
                      <option value={6} className="bg-neutral-900">6s</option>
                      <option value={8} className="bg-neutral-900">8s</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Predicted Moment Cards (Minimal, No Fake % Virality) */}
              {moments.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {moments.map((m) => {
                    const isSel = selectedMoment?.id === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          playMechanicalClick();
                          auditionMoment(m);
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                          isSel
                            ? 'bg-white/[0.09] border-amber-300/50'
                            : 'bg-white/[0.02] border-white/10 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                          <span className={isSel ? 'text-amber-300 font-bold' : 'text-neutral-300 font-semibold'}>
                            {m.archetype}
                          </span>
                          <span className="text-neutral-400">
                            {formatMs(m.startMs)}–{formatMs(m.endMs)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {m.signals.map((sig) => (
                            <span
                              key={sig}
                              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-neutral-300"
                            >
                              {sig}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs font-mono text-neutral-400 py-2">
                  {isAnalyzing
                    ? 'Analyzing structure & energy transitions…'
                    : 'Track too short or waiting for audio/lyric structure.'}
                </p>
              )}

              {/* 4. Minimal Static-Thumbnail Theme Selector Strip (All 10 Registry Themes) */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {VISUALIZER_THEMES.map((t) => {
                  const active = previewTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        playMechanicalClick();
                        setPreviewTheme(t.id);
                      }}
                      className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'bg-white/[0.12] border-white/45 text-white'
                          : 'bg-white/[0.02] border-white/10 text-neutral-400 hover:text-white hover:border-white/25'
                      }`}
                    >
                      <img
                        src={t.previewImage}
                        alt=""
                        loading="lazy"
                        className="w-7 h-4 rounded object-cover"
                      />
                      <span className="text-[10px] font-mono uppercase tracking-wider font-semibold">
                        {t.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Subtle Honest Disclaimer */}
              <p className="text-[10px] font-mono text-neutral-500 text-center">
                Predicted highlights from repetition, vocal cadence, and energy structure — virality cannot be determined reliably from audio analysis alone.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
