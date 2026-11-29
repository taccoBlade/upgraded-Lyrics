'use client';
import { useCoverDissolve } from '@/components/visualizer/useCoverDissolve';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { getAlbumArtConfig } from '@/lib/albumArtDirectionEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';
import { getDailyVariation } from '@/engine/director';
import { useHiddenWorld } from '@/hooks/useHiddenWorld';
import { clamp01 } from '@/engine/hiddenWorlds';
import { Terminal, Cpu, Play, Activity, Disc3 } from 'lucide-react';

interface TerminalLogEntry {
  id: string;
  timestamp: string;
  type: 'cmd' | 'info' | 'vocal' | 'event';
  content: string;
}

export function JsTerminalLyrics({
  lyrics: propLyrics,
  onLineClick,
  className = '',
  isStoryMode = false,
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const transition = useThemeTransition();
  const activeTrack = transition.displayedTrack || currentTrack;
  const cover = useCoverDissolve(activeTrack.albumArt);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const rawLyrics = propLyrics || storeLyrics;
  const terminalRootRef = useRef<HTMLDivElement | null>(null);
  const { scene: hwScene, isHiddenWorldActive } = useHiddenWorld('js-terminal', rawLyrics, terminalRootRef);
  const { visibleLyrics, localActiveIndex, totalCount } = useVirtualizedLyrics(rawLyrics, 3);
  const currentLine = localActiveIndex >= 0 && localActiveIndex < visibleLyrics.length ? visibleLyrics[localActiveIndex] : null;
  const prevLine = localActiveIndex > 0 ? visibleLyrics[localActiveIndex - 1] : null;
  const nextLine = localActiveIndex + 1 < visibleLyrics.length ? visibleLyrics[localActiveIndex + 1] : null;

  // Track-adaptive reactive palette extraction from album artwork
  const [accentColor, setAccentColor] = useState('#00FF66');
  const [ambientBg, setAmbientBg] = useState('#05070B');

  useEffect(() => {
    let isMounted = true;
    if (activeTrack?.albumArt) {
      getAlbumArtConfig(activeTrack.albumArt, activeTrack.palette).then((config) => {
        if (isMounted && config?.palette) {
          setAccentColor(config.palette.accent || '#00FF66');
          setAmbientBg(config.palette.background || '#05070B');
        }
      });
    } else {
      setAccentColor('#00FF66');
      setAmbientBg('#05070B');
    }
    return () => {
      isMounted = false;
    };
  }, [activeTrack?.albumArt, activeTrack?.palette]);

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  const hasGenuineWordSync = useMemo(() => {
    return lineWords.length > 0 && lineWords.some((w) => !w.isEstimated);
  }, [lineWords]);

  // Milestone 10: 60 FPS FrameBus subscription for selective word sync + Director outro EOF log
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const outroLoggedTrackRef = useRef<string>('');
  const dropLoggedRef = useRef<number>(0);
  const dailyVariation = useMemo(
    () => getDailyVariation('js-terminal', activeTrack?.id || 'default'),
    [activeTrack?.id]
  );

  useThemeLifecycle({
    onFrame: (snap) => {
      const nextIdx = resolveWordSyncState(lineWords, snap.timeMs + syncOffsetMs).activeWordIndex;
      setActiveWordIndex((prev) => (prev !== nextIdx ? nextIdx : prev));

      const director = snap.director;
      const trackId = activeTrack?.id || 'stream';
      if (director && director.outroProgress > 0.25 && outroLoggedTrackRef.current !== trackId) {
        outroLoggedTrackRef.current = trackId;
        setLogHistory((prev) => [
          ...prev.slice(-8),
          {
            id: `eof-${trackId}-${Date.now()}`,
            timestamp: formatTerminalTime(snap.timeMs),
            type: 'event',
            content: `process.exit(0) // stream EOF [${dailyVariation.sessionHex}]`,
          },
        ]);
      } else if (
        director &&
        director.dropRelease > 0.78 &&
        snap.timeMs - dropLoggedRef.current > 4000
      ) {
        dropLoggedRef.current = snap.timeMs;
        setLogHistory((prev) => [
          ...prev.slice(-8),
          {
            id: `irq-${trackId}-${Date.now()}`,
            timestamp: formatTerminalTime(snap.timeMs),
            type: 'info',
            content: `SIGDROP(${director.anticipationMode}) :: energy surge [${dailyVariation.sessionHex}]`,
          },
        ]);
      }
    },
  });

  // Terminal cursor blink (freezes calm on pause)
  const [cursorBlink, setCursorBlink] = useState(true);
  useEffect(() => {
    if (!isPlaying) {
      setCursorBlink(true);
      return;
    }
    const interval = setInterval(() => setCursorBlink((b) => !b), 520);
    return () => clearInterval(interval);
  }, [isPlaying]);

  // Format timestamp into MM:SS.mmm
  const formatTerminalTime = (ms: number) => {
    const mins = Math.floor(ms / 60000).toString().padStart(2, '0');
    const secs = (Math.floor(ms / 1000) % 60).toString().padStart(2, '0');
    const sub = (Math.floor(ms % 1000)).toString().padStart(3, '0');
    return `${mins}:${secs}.${sub}`;
  };

  // Execution history log buffer
  const [logHistory, setLogHistory] = useState<TerminalLogEntry[]>([]);
  const prevLineIdxRef = useRef(-1);

  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIdxRef.current) {
      prevLineIdxRef.current = activeLineIndex;
      const timeStr = formatTerminalTime(currentTimeMs);
      const text = rawLyrics[activeLineIndex]?.text || '';

      setLogHistory((prev) => [
        ...prev.slice(-8),
        {
          id: `log-${activeLineIndex}-${Date.now()}`,
          timestamp: timeStr,
          type: 'vocal',
          content: `eval(stream[${String(activeLineIndex + 1).padStart(2, '0')}]) => "${text}"`,
        },
      ]);
    }
  }, [activeLineIndex, rawLyrics, currentTimeMs]);

  const activeWord = activeWordIndex >= 0 && activeWordIndex < lineWords.length ? lineWords[activeWordIndex] : null;

  // Deterministic GHOST "Vanished Operator" buffer state for Hidden Worlds
  const ghostBuffer = useMemo(() => {
    if (!isHiddenWorldActive) return null;
    const elapsedSec = hwScene.elapsedMs / 1000;
    const history = hwScene.recentHistory;
    const prevText = hwScene.previousLyric?.text || '';
    const pageIndex = hwScene.mode === 'GAP' ? Math.floor(elapsedSec / 10) % 4 : hwScene.chapter;
    const pageElapsedSec = hwScene.mode === 'GAP' ? elapsedSec % 10 : (hwScene.elapsedMs % 18000) / 1000;

    // Select strictly real prior line fragment or pure abstract nonverbal marks (never fake text/logs)
    const archiveCandidate =
      history.length > 0
        ? history[(pageIndex + history.length - 1) % history.length]
        : null;

    const abstractMarks = ['§ 01  ·  ──  ·  ∅', '□  [04, 18]  ->  —', '::  trace  ·  0x00', '↳  [ · · · ]'];
    const sourceLine = archiveCandidate || abstractMarks[pageIndex % abstractMarks.length];
    const chars = Array.from(sourceLine);
    const len = chars.length;
    const trimCount = Math.max(2, Math.min(Math.floor(len * 0.45), 6));

    let typedCount = len;
    let withdrawnText = '';
    let caretRow: 'archive' | 'vacant' | 'prompt' = 'archive';

    if (hwScene.phase === 'handoff') {
      caretRow = 'prompt';
    } else if (hwScene.hasPrecedingLyric && elapsedSec < 2.0 && pageIndex === 0) {
      caretRow = 'archive';
      typedCount = len;
    } else if (hwScene.chapter === 3 && hwScene.mode !== 'GAP' && hwScene.trackProgress > 0.85) {
      // Final chapter clears back gently to one solitary caret
      typedCount = 0;
      caretRow = 'prompt';
    } else {
      // Step sequence: reveal (0..3.6s) -> backspace tail (3.6..6.0s) -> drop to empty row (6.0..10s)
      if (pageElapsedSec < 3.6) {
        const t = clamp01(pageElapsedSec / 2.8);
        typedCount = Math.max(1, Math.round(len * t));
        caretRow = 'archive';
      } else if (pageElapsedSec < 6.0) {
        const backT = clamp01((pageElapsedSec - 3.6) / 1.8);
        const erased = Math.round(trimCount * backT);
        typedCount = Math.max(0, len - erased);
        withdrawnText = chars.slice(typedCount).join('');
        caretRow = 'archive';
      } else {
        typedCount = Math.max(0, len - trimCount);
        withdrawnText = chars.slice(typedCount).join('');
        caretRow = 'vacant';
      }
    }

    const retainedImpressionOpacity =
      prevText && hwScene.phase === 'entry'
        ? Math.max(0.12, 0.36 * (1 - clamp01(elapsedSec / 2.2)))
        : 0;
    const ghostFade = hwScene.phase === 'handoff' ? 1 - hwScene.handoffProgress : 1;

    return {
      pageLabel: `mem://page_${String(pageIndex + 1).padStart(2, '0')}`,
      prevText,
      retainedImpressionOpacity,
      visibleText: chars.slice(0, typedCount).join(''),
      withdrawnText,
      caretRow,
      ghostFade,
      showAbstractGrid: !archiveCandidate && !prevText,
      caretCoords: `${String(pageIndex + 1).padStart(2, '0')}:${String(typedCount + 1).padStart(2, '0')}`,
    };
  }, [isHiddenWorldActive, hwScene]);

  return (
    <div
      ref={terminalRootRef}
      className={`fixed inset-0 w-screen h-screen overflow-hidden text-[#D1D5DB] select-none font-mono flex flex-col justify-between pt-16 pb-20 sm:pt-20 sm:pb-24 px-3 sm:px-6 md:px-10 transition-colors duration-700 ${className}`}
      style={{
        backgroundColor: ambientBg,
        backgroundImage: `
          radial-gradient(ellipse at 50% 10%, ${accentColor}18 0%, transparent 65%),
          repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.45) 0px, rgba(0, 0, 0, 0.45) 1px, transparent 1px, transparent 3px)
        `,
      }}
    >
      {/* Cyberpunk Dynamic Ambient Glow Reactive to Song Palette */}
      <div
        className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[350px] rounded-full blur-[130px] pointer-events-none transition-all duration-700"
        style={{ backgroundColor: `${accentColor}12` }}
      />

      {/* Main Responsive Terminal Window Frame (Fits Viewport Perfectly) */}
      <div
        className="w-full max-w-6xl mx-auto flex flex-col flex-1 max-h-[calc(100vh-145px)] border border-white/15 bg-[#080B12]/92 backdrop-blur-2xl rounded-xl shadow-[0_0_50px_rgba(0,0,0,0.85)] overflow-hidden z-20 transition-all duration-500"
        style={{ borderColor: `${accentColor}30` }}
      >
        {/* Terminal Header Bar */}
        <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/10 bg-[#0C101A] select-none shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#FF5F56] inline-block shadow-[0_0_8px_rgba(255,95,86,0.5)]" />
            <span className="w-3 h-3 rounded-full bg-[#FFBD2E] inline-block shadow-[0_0_8px_rgba(255,189,46,0.5)]" />
            <span className="w-3 h-3 rounded-full bg-[#27C93F] inline-block shadow-[0_0_8px_rgba(39,201,63,0.5)]" />
            <div className="ml-3 flex items-center gap-2 text-[11px] text-neutral-300 font-bold">
              <Terminal size={12} style={{ color: accentColor }} />
              <span className="text-white">v8-vocal-runtime.ts</span>
              <span className="text-neutral-500 font-normal hidden sm:inline">{'// pid: 4892 // zsh 120x34'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[10px] text-neutral-400">
            <span
              className="flex items-center gap-1.5 font-bold px-2.5 py-0.5 rounded-full border transition-colors duration-500"
              style={{
                color: accentColor,
                backgroundColor: `${accentColor}18`,
                borderColor: `${accentColor}40`,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ backgroundColor: accentColor, boxShadow: `0 0 6px ${accentColor}` }}
              />
              {hasGenuineWordSync ? 'WORD_LOCKED (0ms)' : 'LINE_LOCKED (0ms)'}
            </span>
            <span className="hidden md:inline text-neutral-500">Node v22 // V8 v12.4</span>
          </div>
        </div>

        {/* Terminal Main Workspace (2-Column IDE Layout: Left Telemetry / Right Output) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden divide-y md:divide-y-0 md:divide-x divide-white/10">
          
          {/* LEFT PANE: System State & Binary Matrix Cover Art Display */}
          <div className="hidden lg:flex w-72 flex-col justify-between p-3.5 bg-[#06080F]/70 text-[10px] space-y-2.5 overflow-hidden select-none shrink-0 h-full">
            <div className="flex flex-col space-y-2.5 min-h-0">
              
              {/* Thread Telemetry */}
              <div className="shrink-0">
                <div className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <Cpu size={11} className="text-cyan-400" />
                  <span>THREAD TELEMETRY</span>
                </div>
                <div className="bg-black/50 p-2 rounded border border-white/5 space-y-0.5 font-mono text-[9.5px]">
                  <p className="text-neutral-400 truncate">
                    <span className="text-neutral-500">TRACK: </span>
                    <span className="text-white font-semibold">{currentTrack.title || 'Live Stream'}</span>
                  </p>
                  <p className="text-neutral-400 truncate">
                    <span className="text-neutral-500">ARTIST: </span>
                    <span style={{ color: accentColor }}>{currentTrack.artist || 'Gatekeep Node'}</span>
                  </p>
                  <p className="text-neutral-400">
                    <span className="text-neutral-500">TIME: </span>
                    <span className="text-sky-300 font-bold">{formatTerminalTime(currentTimeMs)}</span>
                  </p>
                </div>
              </div>

              {/* Output Stream Buffer */}
              <div className="shrink-0">
                <div className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <Activity size={11} style={{ color: accentColor }} />
                  <span>OUTPUT STREAM BUFFER</span>
                </div>
                <div className="bg-black/50 p-1.5 rounded border border-white/5 space-y-0.5 font-mono text-[8.5px] text-neutral-400">
                  {logHistory.length > 0 ? (
                    logHistory.slice(-2).map((entry) => (
                      <div key={entry.id} className="truncate">
                        <span className="text-neutral-600">[{entry.timestamp}]</span>{' '}
                        <span style={{ color: accentColor }}>❯</span>{' '}
                        <span className="text-neutral-300">{entry.content}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-neutral-600 italic">{'// Awaiting execution logs...'}</div>
                  )}
                </div>
              </div>

              {/* Perfectly Proportioned Square Album Art Spectrogram Module */}
              <div className="shrink-0 flex flex-col justify-center py-1">
                {/* Fixed Square 1:1 Card */}
                <div
                  className="relative w-44 h-44 sm:w-48 sm:h-48 aspect-square mx-auto rounded-xl border border-white/15 bg-black overflow-hidden shadow-2xl group transition-all duration-300 shrink-0"
                  style={{
                    borderColor: `${accentColor}40`,
                    boxShadow: `0 0 20px ${accentColor}15, inset 0 0 15px rgba(0,0,0,0.8)`,
                  }}
                >
                  {/* Clean Cover Art Layer with Terminal ASCII Decode Transition */}
                  <AnimatePresence mode="wait">
                    {activeTrack.albumArt ? (
                      <motion.div
                        key={cover.key}
                        initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)', filter: 'contrast(300%) brightness(0.2)' }}
                        animate={{ opacity: 0.85, clipPath: 'inset(0 0% 0 0)', filter: 'contrast(125%) brightness(1)' }}
                        exit={{
                          opacity: [0.85, 0.9, 0],
                          clipPath: 'inset(0 0 100% 0)',
                          filter: 'contrast(400%) hue-rotate(90deg)',
                          transition: { duration: 0.35, ease: 'easeIn' },
                        }}
                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 w-full h-full"
                      >
                        <img
                          src={cover.source}
                          alt={activeTrack.album || activeTrack.title}
                          crossOrigin="anonymous"
                          className="w-full h-full object-cover grayscale contrast-150 saturate-0 transition-transform duration-700 group-hover:scale-105"
                          style={{ imageRendering: 'pixelated' }}
                        />
                        {cover.overlay("w-full h-full object-cover grayscale contrast-150 saturate-0 transition-transform duration-700 group-hover:scale-105")}
                        {/* Terminal Micro Scan Beam on Enter */}
                        <motion.div
                          initial={{ top: '0%' }}
                          animate={{ top: '100%' }}
                          transition={{ duration: 0.5, ease: 'linear' }}
                          className="absolute inset-x-0 h-1 bg-[#00FF66] shadow-[0_0_8px_#00FF66] pointer-events-none"
                        />
                      </motion.div>
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-neutral-700">
                        <Disc3 size={44} className="animate-spin opacity-20" />
                      </div>
                    )}
                  </AnimatePresence>

                  {/* Cyberpunk Phosphor Color Wash Reactive to Song Accent */}
                  <div
                    className="absolute inset-0 pointer-events-none mix-blend-color opacity-30"
                    style={{ backgroundColor: accentColor }}
                  />

                  {/* High-Definition CRT Scanline Glass Shader */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundImage: `
                        radial-gradient(circle at 50% 50%, transparent 55%, rgba(0,0,0,0.85) 100%),
                        repeating-linear-gradient(0deg, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 1px, transparent 1px, transparent 2px)
                      `,
                    }}
                  />

                  {/* Corner Visual HUD Brackets */}
                  <div className="absolute top-1.5 left-1.5 w-2 h-2 border-t-2 border-l-2 pointer-events-none" style={{ borderColor: accentColor }} />
                  <div className="absolute top-1.5 right-1.5 w-2 h-2 border-t-2 border-r-2 pointer-events-none" style={{ borderColor: accentColor }} />
                  <div className="absolute bottom-1.5 left-1.5 w-2 h-2 border-b-2 border-l-2 pointer-events-none" style={{ borderColor: accentColor }} />
                  <div className="absolute bottom-1.5 right-1.5 w-2 h-2 border-b-2 border-r-2 pointer-events-none" style={{ borderColor: accentColor }} />
                </div>
              </div>
            </div>

            <div className="p-2 rounded bg-white/[0.02] border border-white/5 text-[9px] text-neutral-400 flex items-center justify-between shrink-0">
              <span>{isHiddenWorldActive ? `CURSOR ${ghostBuffer?.caretCoords ?? '01:01'}` : 'STATUS: 200 OK'}</span>
              <span className="font-bold" style={{ color: accentColor }}>
                {isHiddenWorldActive ? 'IDLE BUFFER' : 'ACTIVE'}
              </span>
            </div>
          </div>

          {/* RIGHT PANE: Interactive Kinetic REPL Terminal */}
          <div className="flex-1 flex flex-col justify-between p-4 sm:p-6 overflow-y-auto font-fira-code text-[11px] sm:text-[12px] bg-[#070911]/90">
            
            {/* Command Line Invocation */}
            <div className="space-y-1 mb-2 font-fira-code">
              <p className="text-neutral-500">
                Last login: Sat, 14 Nov 2026 on ttys004
              </p>
              <p className="text-neutral-300 flex items-center gap-1.5 flex-wrap">
                <span className="font-bold" style={{ color: accentColor }}>gatekeep@runtime</span>
                <span className="text-neutral-500">:</span>
                <span className="text-sky-400 font-bold">~</span>
                <span className="text-neutral-500">$</span>
                <span className="text-white">stream-lyrics --engine=v8 --track=&quot;{currentTrack.title || 'Live Stream'}&quot;</span>
              </p>
            </div>

            {/* Previous Line Floating Above */}
            {!isHiddenWorldActive && prevLine && (
              <div
                onClick={() => onLineClick?.(prevLine.timeMs)}
                className="opacity-40 hover:opacity-75 transition-opacity cursor-pointer text-xs sm:text-sm text-neutral-400 italic mb-2 select-none font-ibm-plex-mono"
              >
                {'// return: "'}<MultilingualText text={prevLine.text} mode="js-terminal" />&quot;
              </div>
            )}

            {/* Kinetic Active Function Execution Stage OR GHOST Vanished Operator Buffer */}
            <div
              className="my-auto border p-4 sm:p-6 rounded-lg space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.5)] transition-all duration-500"
              style={{
                borderColor: `${accentColor}40`,
                backgroundColor: `${accentColor}08`,
                boxShadow: `0 0 30px ${accentColor}12`,
              }}
            >
              <div
                className="flex items-center justify-between text-xs border-b pb-2 font-fira-code"
                style={{ color: accentColor, borderColor: `${accentColor}30` }}
              >
                <div className="flex items-center gap-2 font-bold">
                  <Play size={11} style={{ fill: accentColor }} />
                  <span>{isHiddenWorldActive ? ghostBuffer?.pageLabel ?? 'mem://buffer' : 'renderVocalStream()'}</span>
                </div>
                <span className="text-neutral-400 text-[10px]">[{formatTerminalTime(currentTimeMs)}]</span>
              </div>

              {isHiddenWorldActive && ghostBuffer ? (
                <div
                  className="space-y-3 py-2 font-ibm-plex-mono min-h-[5.5rem] transition-opacity duration-200"
                  style={{ opacity: ghostBuffer.ghostFade }}
                >
                  {/* Retaining impression of previous line on entry */}
                  {ghostBuffer.prevText && ghostBuffer.retainedImpressionOpacity > 0.02 && (
                    <div
                      className="text-sm sm:text-lg text-neutral-300/80 tracking-wide transition-opacity duration-300"
                      style={{ opacity: ghostBuffer.retainedImpressionOpacity }}
                    >
                      <span className="text-neutral-600 mr-2 font-fira-code">00 │</span>
                      <MultilingualText text={ghostBuffer.prevText} mode="js-terminal" />
                    </div>
                  )}

                  {/* Subtle blank coordinate grid when purely instrumental */}
                  {ghostBuffer.showAbstractGrid && (
                    <div className="flex items-center gap-4 text-[11px] text-neutral-600 font-fira-code tracking-widest">
                      <span>· · ·</span>
                      <span>[00:00]</span>
                      <span>· · ·</span>
                    </div>
                  )}

                  {/* Row 1: Archived fragment / abstract mark with ghost backspace shadow */}
                  {(ghostBuffer.visibleText || ghostBuffer.withdrawnText) && (
                    <div className="text-base sm:text-2xl text-neutral-300 flex flex-wrap items-center">
                      <span className="text-neutral-600 font-fira-code text-xs sm:text-sm mr-3 select-none">01 │</span>
                      <span className="text-neutral-200/80">
                        <MultilingualText text={ghostBuffer.visibleText} mode="js-terminal" />
                      </span>
                      {ghostBuffer.withdrawnText && (
                        <span className="text-neutral-500/20 line-through decoration-neutral-600/30 select-none">
                          <MultilingualText text={ghostBuffer.withdrawnText} mode="js-terminal" />
                        </span>
                      )}
                      {ghostBuffer.caretRow === 'archive' && (
                        <span
                          className={`ml-1 inline-block w-2 sm:w-2.5 h-5 sm:h-6 ${
                            cursorBlink ? 'opacity-90' : 'opacity-10'
                          }`}
                          style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${accentColor}` }}
                        />
                      )}
                    </div>
                  )}

                  {/* Row 2: Vacant operator row where caret steps quietly */}
                  <div className="text-base sm:text-xl flex items-center min-h-[1.75rem]">
                    <span className="text-neutral-600 font-fira-code text-xs sm:text-sm mr-3 select-none">02 │</span>
                    {ghostBuffer.caretRow === 'vacant' && (
                      <span
                        className={`inline-block w-2 sm:w-2.5 h-5 sm:h-6 ${
                          cursorBlink ? 'opacity-95' : 'opacity-15'
                        }`}
                        style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${accentColor}` }}
                      />
                    )}
                  </div>
                </div>
              ) : (
                /* Kinetic Code Words */
                <AnimatePresence mode="popLayout">
                  {lineWords.length > 0 ? (
                    <motion.div
                      key={`js-${activeLineIndex}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.16 }}
                      className="flex flex-wrap items-baseline gap-x-3 sm:gap-x-5 gap-y-2 py-2 font-ibm-plex-mono"
                    >
                      <span className="text-purple-400 font-bold text-sm sm:text-lg mr-1 font-fira-code">stdout &gt;</span>
                      {lineWords.map((word, idx) => {
                        const isCurrent = idx === activeWordIndex;
                        const isPast = activeWordIndex >= 0 && idx < activeWordIndex;

                        return (
                          <span
                            key={word.id}
                            onClick={() => onLineClick?.(word.startMs)}
                            className={`cursor-pointer transition-all duration-100 inline-flex items-center leading-none text-xl sm:text-3xl md:text-4xl ${
                              isCurrent
                                ? 'font-black drop-shadow-[0_0_24px_currentColor] z-10'
                                : isPast
                                ? 'font-bold opacity-90'
                                : 'font-medium text-neutral-600 opacity-40 hover:opacity-75'
                            }`}
                            style={{
                              color: isCurrent ? accentColor : isPast ? '#A6E22E' : undefined,
                              textShadow: isCurrent ? `0 0 14px ${accentColor}, 0 0 28px ${accentColor}80` : 'none',
                            }}
                          >
                            <span className="text-neutral-500 font-fira-code text-base sm:text-xl mr-0.5 select-none">&quot;</span>
                            <MultilingualText text={word.text} mode="js-terminal" />
                            <span className="text-neutral-500 font-fira-code text-base sm:text-xl ml-0.5 select-none">&quot;</span>
                            {idx < lineWords.length - 1 && (
                              <span className="text-neutral-500 text-xs sm:text-base select-none ml-0.5 font-fira-code">,</span>
                            )}
                            {isCurrent && (
                              <span
                                className={`ml-1.5 inline-block w-2 sm:w-2.5 h-5 sm:h-7 ${
                                  cursorBlink ? 'opacity-100' : 'opacity-0'
                                }`}
                                style={{ backgroundColor: accentColor, boxShadow: `0 0 10px ${accentColor}` }}
                              />
                            )}
                          </span>
                        );
                      })}
                    </motion.div>
                  ) : (
                    <div className="h-14" aria-hidden="true" />
                  )}
                </AnimatePresence>
              )}

              {/* Word Synchronizer Metrics */}
              <div
                className="flex items-center justify-between text-[10px] text-neutral-400 border-t pt-2"
                style={{ borderColor: `${accentColor}25` }}
              >
                <div>
                  <span className="text-neutral-500">{isHiddenWorldActive ? 'buffer_state: ' : 'active_word: '}</span>
                  <span className="text-white font-bold">
                    {isHiddenWorldActive
                      ? hwScene.phase.toUpperCase()
                      : activeWord
                      ? `"${activeWord.text}"`
                      : 'NONE'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500">sync_state: </span>
                  <span className="font-bold" style={{ color: accentColor }}>
                    {isHiddenWorldActive ? 'CURSOR_STANDBY' : hasGenuineWordSync ? 'WORD_LOCKED' : 'LINE_LOCKED'}
                  </span>
                  {totalCount > 0 && <span className="text-neutral-500 ml-2">line: {activeLineIndex + 1}/{totalCount}</span>}
                </div>
              </div>
            </div>

            {/* Prompt Line with Accent Cursor */}
            <div className="flex items-center gap-2 pt-3 text-xs shrink-0" style={{ color: accentColor }}>
              <span className="font-bold">❯</span>
              <span className="text-neutral-400">Terminal Stdout:</span>
              <span className="text-white font-bold truncate">
                {isHiddenWorldActive
                  ? `session ${ghostBuffer?.pageLabel ?? 'mem://01'} // caret @ ${ghostBuffer?.caretCoords ?? '01:01'}`
                  : activeWord
                  ? `emitted word "${activeWord.text}"`
                  : 'ready'}
              </span>
              <span
                className={`inline-block w-2 h-3.5 ${
                  cursorBlink ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${accentColor}` }}
              />
            </div>
          </div>
        </div>

        {/* Terminal Bottom Status Bar */}
        <div className="px-3 py-1.5 border-t border-white/10 bg-[#070910] flex items-center justify-between text-[10px] text-neutral-400 select-none shrink-0">
          <div className="flex items-center gap-3">
            <span className="font-bold" style={{ color: accentColor }}>NORMAL</span>
            <span>v8-vocal-runtime.ts</span>
            <span className="hidden sm:inline text-neutral-500">utf-8</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline">LN {activeLineIndex + 1}, COL 1</span>
            <span className="bg-white/10 px-1.5 py-0.5 rounded text-white font-bold">EXIT 0</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default JsTerminalLyrics;
