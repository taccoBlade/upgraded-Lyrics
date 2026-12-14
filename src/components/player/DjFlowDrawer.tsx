'use client';

import React, { useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X, Play, Scissors, Disc3 } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import {
  computeSmartDjTransition,
  evaluateDjAutomation,
  probeTrackAudioCues,
  getCachedTrackAudioCues,
  getLatestFlowLabSnapshot,
  getSharedAnalysisProfileCache,
  type DjMixPresetId,
  type DjTransitionBars,
  type EffectiveDjPresetId,
} from '@/engine/flow';
import { resolveNextPreloadTrack } from '@/engine/catalog/streamFallback';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';

interface DjFlowDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_OPTIONS: Array<{ id: DjMixPresetId; label: string; sparkle?: boolean }> = [
  { id: 'auto', label: 'Auto', sparkle: true },
  { id: 'cut_in_fade_out', label: 'Cut in fade out' },
  { id: 'bass_swap', label: 'Long bass cut' },
  { id: 'filter_sweep', label: 'Filter sweep' },
  { id: 'fade', label: 'Fade' },
];

const BAR_OPTIONS: Array<{ id: DjTransitionBars; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 2, label: '2 bars' },
  { id: 4, label: '4 bars' },
  { id: 8, label: '8 bars' },
];

function getCamelotBadgeColor(code: string): string {
  const num = Number(code.replace(/[^0-9]/g, '')) || 8;
  const palette = [
    'bg-rose-500/20 text-rose-300 border-rose-400/35',
    'bg-amber-500/20 text-amber-300 border-amber-400/35',
    'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    'bg-sky-500/20 text-sky-300 border-sky-400/35',
    'bg-indigo-500/20 text-indigo-300 border-indigo-400/35',
    'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/35',
  ];
  return palette[num % palette.length];
}

function buildCurvePath(
  preset: EffectiveDjPresetId,
  deck: 'outgoing' | 'incoming',
  param: 'volume' | 'bass' | 'filter',
  width: number,
  topY: number,
  bottomY: number
): string {
  const samples = 36;
  const height = bottomY - topY;
  const points: string[] = [];

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const frame = evaluateDjAutomation(preset, t);
    const target = frame[deck];
    let norm = 0;
    if (param === 'volume') {
      norm = Math.max(0, Math.min(1, target.gain));
    } else if (param === 'bass') {
      // Map [-24 dB .. 0 dB] -> [0 .. 1]
      norm = Math.max(0, Math.min(1, (target.bassGainDb + 24) / 24));
    } else {
      // Map HPF [20 Hz .. 2400 Hz] -> [0 (flat) .. 1 (high sweep)]
      norm = Math.max(0, Math.min(1, (target.highpassHz - 20) / 2200));
    }
    const x = (t * width).toFixed(1);
    const y = (bottomY - norm * height).toFixed(1);
    points.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return points.join(' ');
}

function DjWaveformStrip({
  mid,
  bass,
  preset,
  deck,
  bars,
  playheadProgress,
}: {
  mid: number[];
  bass: number[];
  preset: EffectiveDjPresetId;
  deck: 'outgoing' | 'incoming';
  bars: 2 | 4 | 8;
  playheadProgress: number | null;
}) {
  const w = 480;
  const h = 76;
  const midY = h / 2;
  const barStep = w / Math.max(1, mid.length);

  const volPath = useMemo(() => buildCurvePath(preset, deck, 'volume', w, 7, h - 7), [preset, deck]);
  const bassPath = useMemo(() => buildCurvePath(preset, deck, 'bass', w, 10, h - 8), [preset, deck]);
  const filterPath = useMemo(() => buildCurvePath(preset, deck, 'filter', w, 9, h - 9), [preset, deck]);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full h-[68px] sm:h-[78px] block select-none"
      aria-hidden="true"
    >
      {/* Beat / bar vertical grid */}
      {Array.from({ length: bars * 2 + 1 }, (_, i) => {
        const x = (i / (bars * 2)) * w;
        const isBar = i % 2 === 0;
        return (
          <line
            key={i}
            x1={x}
            y1={0}
            x2={x}
            y2={h}
            stroke={isBar ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)'}
            strokeWidth={isBar ? 1 : 0.7}
          />
        );
      })}

      {/* Dual-band colored waveform: amber mids + cobalt-blue low-end */}
      {mid.map((mVal, idx) => {
        const x = idx * barStep + 1;
        const bw = Math.max(2, barStep - 2.2);
        const midHalf = Math.max(2, mVal * (h * 0.42));
        const bVal = bass[idx] ?? mVal * 0.65;
        const bassHalf = Math.max(1.5, bVal * (h * 0.36));
        return (
          <g key={idx}>
            <rect
              x={x}
              y={midY - midHalf}
              width={bw}
              height={midHalf * 2}
              rx={1}
              fill="rgba(217, 119, 6, 0.72)"
            />
            <rect
              x={x}
              y={midY - bassHalf}
              width={bw}
              height={bassHalf * 2}
              rx={1}
              fill="rgba(37, 99, 235, 0.78)"
            />
          </g>
        );
      })}

      {/* Pink Filter Sweep curve */}
      <path d={filterPath} fill="none" stroke="#E879F9" strokeWidth="2" strokeLinecap="round" opacity="0.92" />
      {/* Yellow Long Bass EQ curve */}
      <path d={bassPath} fill="none" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" opacity="0.95" />
      {/* Cyan Volume curve */}
      <path d={volPath} fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" opacity="0.96" />

      {/* Live DJ playhead */}
      {playheadProgress !== null && (
        <line
          x1={playheadProgress * w}
          y1={0}
          x2={playheadProgress * w}
          y2={h}
          stroke="#22C55E"
          strokeWidth="2.5"
        />
      )}
    </svg>
  );
}

export function DjFlowDrawer({ isOpen, onClose }: DjFlowDrawerProps) {
  const canUseDjMix = useAccountFeatureAccess('djFlowConsole');
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.durationMs || s.currentTrack.durationMs || 180_000);
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const isFlowEnabled = usePlayerStore((s) => s.isFlowEnabled);
  const toggleFlow = usePlayerStore((s) => s.toggleFlow);
  const flowPreset = usePlayerStore((s) => s.flowPreset);
  const setFlowPreset = usePlayerStore((s) => s.setFlowPreset);
  const flowBars = usePlayerStore((s) => s.flowBars);
  const setFlowBars = usePlayerStore((s) => s.setFlowBars);
  const flowSmartSkip = usePlayerStore((s) => s.flowSmartSkip);
  const setFlowSmartSkip = usePlayerStore((s) => s.setFlowSmartSkip);
  const flowLiveTelemetry = usePlayerStore((s) => s.flowLiveTelemetry);

  const [cueRevision, setCueRevision] = React.useState(0);
  const [showLabDetails, setShowLabDetails] = React.useState(false);

  const currentQTrack = useMemo(
    () =>
      queue.find((t) => t.id === currentTrack.id) ?? {
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        albumArt: currentTrack.albumArt,
        durationMs,
        palette: currentTrack.palette,
        provider: 'demo' as const,
        audioSrc: currentTrack.audioSrc,
      },
    [queue, currentTrack, durationMs]
  );

  const nextTrack = useMemo(
    () => resolveNextPreloadTrack(queue, queueIndex, repeatMode),
    [queue, queueIndex, repeatMode]
  );

  // Warm decoded audio cues for both current & next track whenever drawer opens
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const targets: Array<{ track: typeof currentQTrack; src?: string }> = [
      { track: currentQTrack, src: currentQTrack.audioSrc },
      ...(nextTrack ? [{ track: nextTrack, src: nextTrack.audioSrc || nextTrack.stream?.streamUrl }] : []),
    ];
    for (const item of targets) {
      if (!item.src || getCachedTrackAudioCues(item.track.id)?.source === 'decoded') continue;
      if ('stream' in item.track && item.track.stream?.requiresCORS === false) continue;
      void probeTrackAudioCues(item.track, item.src).then((res) => {
        if (alive && res) setCueRevision((v) => v + 1);
      });
    }
    return () => {
      alive = false;
    };
  }, [isOpen, currentQTrack, nextTrack]);

  const summary = useMemo(() => {
    void cueRevision;
    if (!currentTrack.id || !nextTrack) return null;
    if (flowLiveTelemetry.status === 'EXECUTING' && flowLiveTelemetry.plan) {
      return flowLiveTelemetry.plan;
    }
    return computeSmartDjTransition(
      { ...currentQTrack, durationMs },
      nextTrack,
      {
        preset: flowPreset,
        bars: flowBars,
        smartSkip: flowSmartSkip,
        outgoingAlbumArt: currentTrack.albumArt,
        incomingAlbumArt: nextTrack.albumArt,
      }
    );
  }, [
    cueRevision,
    currentTrack.id,
    currentTrack.albumArt,
    currentQTrack,
    durationMs,
    nextTrack,
    flowPreset,
    flowBars,
    flowSmartSkip,
    flowLiveTelemetry,
  ]);

  const handlePreviewMix = () => {
    if (!summary) return;
    triggerHaptic('medium');
    playMechanicalClick();
    if (!isFlowEnabled) toggleFlow();
    if (!isPlaying) togglePlay();
    // Jump right before cueOutMs so AudioController immediately executes the DJ transition
    const previewPosMs = Math.max(0, summary.cueOutMs - 2200);
    seekTo(previewPosMs);
  };

  if (!canUseDjMix) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.section
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-24 sm:bottom-28 right-3 sm:right-8 left-3 sm:left-auto z-50 sm:w-[440px] rounded-2xl bg-[#0A0C12]/95 border border-white/15 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.88)] text-white p-4 winter-frost-subtle pointer-events-auto"
          aria-label="DJ FLOW Transition Console"
          role="dialog"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Disc3
                size={16}
                className={
                  flowLiveTelemetry.status === 'EXECUTING'
                    ? 'text-[#1DB954] animate-spin'
                    : isFlowEnabled
                      ? 'text-[#1DB954]'
                      : 'text-neutral-500'
                }
              />
              <span className="text-xs font-mono font-bold tracking-[0.16em] uppercase text-white">
                FLOW DJ MIX
              </span>
              {flowLiveTelemetry.status !== 'IDLE' && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-[9px] font-mono text-emerald-300 uppercase">
                  {flowLiveTelemetry.status === 'EXECUTING'
                    ? `MIXING ${Math.round(flowLiveTelemetry.progress * 100)}%`
                    : 'ARMED'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  playMechanicalClick();
                  toggleFlow();
                }}
                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border transition cursor-pointer ${
                  isFlowEnabled
                    ? 'bg-[#1DB954]/20 border-[#1DB954]/50 text-[#1ed760]'
                    : 'bg-white/5 border-white/15 text-neutral-400'
                }`}
              >
                {isFlowEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="Close DJ Mix Console"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {!summary || !nextTrack ? (
            <div className="py-8 text-center text-xs text-neutral-400">
              Queue at least 2 tracks to inspect & customize live DJ transitions.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {/* Outgoing Deck Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {summary.outgoingAlbumArt ? (
                    <img
                      src={summary.outgoingAlbumArt}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-white/5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate text-white">{summary.outgoingTitle}</div>
                    <div className="text-[11px] text-neutral-400 truncate">{summary.outgoingArtist}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end shrink-0 gap-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-200">
                    <span>{summary.outgoingBpm} bpm</span>
                    <span className={`px-1.5 py-0.2 rounded text-[10px] border font-bold ${getCamelotBadgeColor(summary.outgoingCamelot)}`}>
                      {summary.outgoingCamelot}
                    </span>
                  </div>
                  {summary.skipOutSec > 0 && (
                    <span className="text-[9px] font-mono text-amber-300/90">
                      Early Exit -{summary.skipOutSec}s
                    </span>
                  )}
                </div>
              </div>

              {/* Dual-Deck Stacked Color Waveform + Cyan/Yellow/Pink Curves */}
              <div className="relative rounded-xl bg-black/65 border border-white/10 px-2.5 py-2 overflow-hidden">
                <DjWaveformStrip
                  mid={summary.outgoingWave.mid}
                  bass={summary.outgoingWave.bass}
                  preset={summary.effectivePreset}
                  deck="outgoing"
                  bars={summary.effectiveBars}
                  playheadProgress={
                    flowLiveTelemetry.status === 'EXECUTING' ? flowLiveTelemetry.progress : null
                  }
                />

                <div className="relative flex items-center justify-center my-1">
                  <div className="w-full h-px bg-white/10" />
                  <span className="absolute px-2.5 py-0.5 rounded-full bg-[#161922] border border-white/15 text-[10px] font-mono text-neutral-200 shadow">
                    {summary.effectiveBars} bars · {Math.round(summary.durationMs / 1000)}s
                    {summary.tempoLocked ? ' · Tempo Sync' : ''}
                  </span>
                </div>

                <DjWaveformStrip
                  mid={summary.incomingWave.mid}
                  bass={summary.incomingWave.bass}
                  preset={summary.effectivePreset}
                  deck="incoming"
                  bars={summary.effectiveBars}
                  playheadProgress={
                    flowLiveTelemetry.status === 'EXECUTING' ? flowLiveTelemetry.progress : null
                  }
                />

                {/* Curve Legend */}
                <div className="flex items-center justify-between text-[9px] font-mono text-neutral-400 pt-1 border-t border-white/5 mt-1">
                  <span className="flex items-center gap-1"><span className="w-2 h-0.5 bg-[#38BDF8] inline-block" /> Volume</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-0.5 bg-[#FACC15] inline-block" /> Bass EQ</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-0.5 bg-[#E879F9] inline-block" /> Filter HPF</span>
                  <span className="text-emerald-300/80">
                    {summary.cueSource === 'decoded' ? 'PCM Beat Grid' : 'Smart Grid'}
                  </span>
                </div>
              </div>

              {/* Incoming Deck Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {summary.incomingAlbumArt ? (
                    <img
                      src={summary.incomingAlbumArt}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-white/5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate text-white">{summary.incomingTitle}</div>
                    <div className="text-[11px] text-neutral-400 truncate">{summary.incomingArtist}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end shrink-0 gap-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-neutral-200">
                    <span>{summary.incomingBpm} bpm</span>
                    <span className={`px-1.5 py-0.2 rounded text-[10px] border font-bold ${getCamelotBadgeColor(summary.incomingCamelot)}`}>
                      {summary.incomingCamelot}
                    </span>
                  </div>
                  {summary.skipInSec > 0 && (
                    <span className="text-[9px] font-mono text-emerald-300/90">
                      Skip Intro +{summary.skipInSec}s
                    </span>
                  )}
                </div>
              </div>

              {/* Presets Row */}
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1.5 flex items-center justify-between">
                  <span>Presets</span>
                  <span className="text-neutral-300">{Math.round(summary.harmonicScore * 100)}% Harmonic Match</span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {PRESET_OPTIONS.map((opt) => {
                    const active = flowPreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          playMechanicalClick();
                          setFlowPreset(opt.id);
                        }}
                        className={`shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'bg-white text-black font-semibold'
                            : 'bg-white/[0.06] text-neutral-300 hover:bg-white/[0.12]'
                        }`}
                      >
                        {opt.sparkle && <Sparkles size={11} />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bar Lengths + Smart Skip + Live Mix Preview */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                <div className="flex items-center gap-1">
                  {BAR_OPTIONS.map((b) => (
                    <button
                      key={String(b.id)}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        playMechanicalClick();
                        setFlowBars(b.id);
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono transition cursor-pointer ${
                        flowBars === b.id
                          ? 'bg-white text-black font-bold'
                          : 'bg-white/[0.06] text-neutral-300 hover:bg-white/[0.12]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      playMechanicalClick();
                      setFlowSmartSkip(!flowSmartSkip);
                    }}
                    title="Automatically skip slow intros & trailing outros (10-30s)"
                    className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono border transition cursor-pointer ${
                      flowSmartSkip
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-white/5 border-white/10 text-neutral-400'
                    }`}
                  >
                    <Scissors size={10} />
                    <span>Auto Skip</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLabDetails((v) => !v)}
                    className={`px-2 py-1 rounded-md text-[10px] font-mono border transition cursor-pointer ${
                      showLabDetails
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                        : 'bg-white/5 border-white/10 text-neutral-400 hover:text-white'
                    }`}
                    title="Owner Private FLOW Lab diagnostics"
                  >
                    {showLabDetails ? 'Hide Lab' : 'FLOW Lab'}
                  </button>

                  <button
                    type="button"
                    onClick={handlePreviewMix}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1DB954] hover:bg-[#1ed760] text-black text-[10px] font-mono font-bold transition cursor-pointer"
                    title="Jump straight to the transition cue point now"
                  >
                    <Play size={10} className="fill-black" />
                    <span>Preview Mix</span>
                  </button>
                </div>
              </div>

              {showLabDetails && (() => {
                const lab = getLatestFlowLabSnapshot();
                const cacheStats = getSharedAnalysisProfileCache().getStats();
                const cacheMb = (cacheStats.totalBytes / (1024 * 1024)).toFixed(2);
                return (
                  <div className="mt-2 pt-2 border-t border-white/10 text-[10px] font-mono text-neutral-300 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-neutral-400">
                      <span>
                        Cache: {cacheStats.entryCount} profiles ({cacheMb} / 20.00 MB) · H:{cacheStats.hits}/M:{cacheStats.misses}
                      </span>
                      <span>
                        {lab ? `${lab.experimentId} · ${lab.planningDurationMs}ms` : 'No autonomous transition recorded yet'}
                      </span>
                    </div>
                    {lab && (
                      <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2 space-y-1">
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-white">
                          <span>Strategy: <strong>{lab.selectedStrategy}</strong></span>
                          <span>Feature M: <strong>{lab.featureScore.toFixed(3)}</strong></span>
                          <span>Sim Score: <strong>{lab.simulatedScore.toFixed(3)}</strong></span>
                          <span>Evaluated: {lab.candidatesEvaluated}/12</span>
                          <span>Simulated: {lab.simulatedCount}</span>
                        </div>
                        <div className="text-neutral-400">
                          {lab.simulationMeasured && lab.simulation
                            ? `PCM Sim — Peak: ${lab.simulation.peakDb} dBFS · Jump: ${lab.simulation.loudnessJumpLu} LU · Bass: ${lab.simulation.bassBuildupDb} dB · BeatResidual: ${lab.simulation.beatPhaseResidualMs ?? 'unknown'} ms`
                            : 'PCM Sim — NOT SIMULATED (feature-domain plan only)'}
                        </div>
                        {lab.rejectedCandidates.length > 0 && (
                          <div className="text-amber-300/90 truncate">
                            Vetoes ({lab.rejectedCandidates.length}):{' '}
                            {lab.rejectedCandidates
                              .slice(0, 3)
                              .map((r) => `${r.strategy}[${r.vetoReasons[0] ?? 'veto'}]`)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
