'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { getAlbumArtConfig } from '@/lib/albumArtDirectionEngine';
import { Terminal, Cpu, Play, Activity, Binary, Disc3, ShieldAlert, Sparkles, Hash } from 'lucide-react';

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
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const lyrics = propLyrics || storeLyrics;
  const currentLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const prevLine = activeLineIndex > 0 ? lyrics[activeLineIndex - 1] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Track-adaptive reactive palette extraction from album artwork
  const [accentColor, setAccentColor] = useState('#00FF66');
  const [ambientBg, setAmbientBg] = useState('#05070B');

  useEffect(() => {
    let isMounted = true;
    if (currentTrack?.albumArt) {
      getAlbumArtConfig(currentTrack.albumArt, currentTrack.palette).then((config) => {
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
  }, [currentTrack?.albumArt, currentTrack?.palette]);

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  const hasGenuineWordSync = useMemo(() => {
    return lineWords.length > 0 && lineWords.some((w) => !w.isEstimated);
  }, [lineWords]);

  // High-frequency 60fps word sync state with change-detection throttling
  const [syncState, setSyncState] = useState(() => resolveWordSyncState(lineWords, currentTimeMs + syncOffsetMs));
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;

  useEffect(() => {
    let animId: number;
    let lastCheckMs = 0;

    const updateSync = () => {
      const state = usePlayerStore.getState();
      const effectiveMs = state.currentTimeMs + state.syncOffsetMs;

      if (Math.abs(effectiveMs - lastCheckMs) >= 16) {
        lastCheckMs = effectiveMs;
        const next = resolveWordSyncState(lineWords, effectiveMs);
        if (
          next.activeWordIndex !== syncStateRef.current.activeWordIndex ||
          next.isWaitingForVocal !== syncStateRef.current.isWaitingForVocal
        ) {
          setSyncState(next);
        }
      }
      animId = requestAnimationFrame(updateSync);
    };
    animId = requestAnimationFrame(updateSync);
    return () => cancelAnimationFrame(animId);
  }, [lineWords]);

  // Terminal cursor blink
  const [cursorBlink, setCursorBlink] = useState(true);
  useEffect(() => {
    const interval = setInterval(() => setCursorBlink((b) => !b), 450);
    return () => clearInterval(interval);
  }, []);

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
      const text = lyrics[activeLineIndex]?.text || '';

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
  }, [activeLineIndex, lyrics, currentTimeMs]);

  const activeWord = syncState.activeWord;

  // Dynamic binary stream ticker for cover art matrix effect
  const [binaryTicker, setBinaryTicker] = useState('01001100 01011001 01010010');
  useEffect(() => {
    const interval = setInterval(() => {
      const b = Array.from({ length: 24 }, () => (Math.random() > 0.5 ? '1' : '0')).join('');
      setBinaryTicker(`${b.slice(0, 8)} ${b.slice(8, 16)} ${b.slice(16, 24)}`);
    }, 280);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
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
              <span className="text-neutral-500 font-normal hidden sm:inline">// pid: 4892 // zsh 120x34</span>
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
          <div className="hidden lg:flex w-72 flex-col justify-between p-3.5 bg-[#06080F]/70 text-[10px] space-y-3 overflow-hidden select-none shrink-0 h-full">
            <div className="flex-1 flex flex-col space-y-3 min-h-0">
              
              {/* Thread Telemetry */}
              <div className="shrink-0">
                <div className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                  <Cpu size={11} className="text-cyan-400" />
                  <span>THREAD TELEMETRY</span>
                </div>
                <div className="bg-black/50 p-2.5 rounded border border-white/5 space-y-1 font-mono text-[10px]">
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
                <div className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                  <Activity size={11} style={{ color: accentColor }} />
                  <span>OUTPUT STREAM BUFFER</span>
                </div>
                <div className="bg-black/50 p-2 rounded border border-white/5 space-y-1 font-mono text-[9px] text-neutral-400">
                  {logHistory.length > 0 ? (
                    logHistory.slice(-2).map((entry) => (
                      <div key={entry.id} className="truncate">
                        <span className="text-neutral-600">[{entry.timestamp}]</span>{' '}
                        <span style={{ color: accentColor }}>❯</span>{' '}
                        <span className="text-neutral-300">{entry.content}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-neutral-600 italic">// Awaiting execution logs...</div>
                  )}
                </div>
              </div>

              {/* Perfectly Proportioned Square Album Art Spectrogram Module */}
              <div className="flex-1 flex flex-col justify-center py-1">
                <div className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest mb-1.5 flex items-center justify-between shrink-0">
                  <span className="flex items-center gap-1.5">
                    <Binary size={11} style={{ color: accentColor }} />
                    <span>AUDIO RASTER // CRT SPECTROGRAM</span>
                  </span>
                  <span className="text-[8px] font-mono text-neutral-500">256x256</span>
                </div>

                {/* 1:1 Square Card with Cyberpunk CRT Glitch & Phosphor Sheen */}
                <div
                  className="relative w-full aspect-square rounded-xl border border-white/15 bg-black overflow-hidden flex flex-col justify-between p-2.5 shadow-2xl group transition-all duration-300"
                  style={{
                    borderColor: `${accentColor}40`,
                    boxShadow: `0 0 20px ${accentColor}15, inset 0 0 15px rgba(0,0,0,0.8)`,
                  }}
                >
                  {/* Clean Cover Art Layer */}
                  {currentTrack.albumArt ? (
                    <img
                      src={currentTrack.albumArt}
                      alt={currentTrack.album || currentTrack.title}
                      crossOrigin="anonymous"
                      className="absolute inset-0 w-full h-full object-cover opacity-75 filter contrast-125 saturate-125 transition-transform duration-700 group-hover:scale-105"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-neutral-700">
                      <Disc3 size={44} className="animate-spin opacity-20" />
                    </div>
                  )}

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

                  {/* Header: Memory Dump Status Bar */}
                  <div className="relative z-10 flex items-center justify-between text-[8px] font-mono shrink-0 bg-black/60 backdrop-blur-md px-1.5 py-0.5 rounded border border-white/10">
                    <span className="font-bold tracking-wider" style={{ color: accentColor }}>
                      RAM: 0x8F94
                    </span>
                    <span className="text-white/80 font-mono tracking-widest animate-pulse">
                      {binaryTicker.slice(0, 8)}
                    </span>
                  </div>

                  {/* Footer: Crisp Audio Spectrum Wave HUD */}
                  <div className="relative z-10 flex items-center justify-between text-[8px] font-mono border border-white/10 text-neutral-300 bg-black/75 backdrop-blur-md px-2 py-1 rounded shrink-0">
                    <span className="truncate max-w-[120px] text-white font-semibold">{currentTrack.title || 'NO_SRC'}</span>
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ backgroundColor: accentColor }} />
                      <span className="font-bold" style={{ color: accentColor }}>SYNC</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-2 rounded bg-white/[0.02] border border-white/5 text-[9px] text-neutral-400 flex items-center justify-between shrink-0">
              <span>STATUS: 200 OK</span>
              <span className="font-bold" style={{ color: accentColor }}>ACTIVE</span>
            </div>
          </div>

          {/* RIGHT PANE: Interactive Kinetic REPL Terminal */}
          <div className="flex-1 flex flex-col justify-between p-4 sm:p-6 overflow-y-auto font-mono text-[11px] sm:text-[12px] bg-[#070911]/90">
            
            {/* Command Line Invocation */}
            <div className="space-y-1 mb-2">
              <p className="text-neutral-500">
                Last login: Sat, 14 Nov 2026 on ttys004
              </p>
              <p className="text-neutral-300 flex items-center gap-1.5 flex-wrap">
                <span className="font-bold" style={{ color: accentColor }}>gatekeep@runtime</span>
                <span className="text-neutral-500">:</span>
                <span className="text-sky-400 font-bold">~</span>
                <span className="text-neutral-500">$</span>
                <span className="text-white">stream-lyrics --engine=v8 --track="{currentTrack.title || 'Live Stream'}"</span>
              </p>
            </div>

            {/* Previous Line Floating Above */}
            {prevLine && (
              <div
                onClick={() => onLineClick?.(prevLine.timeMs)}
                className="opacity-40 hover:opacity-75 transition-opacity cursor-pointer text-xs sm:text-sm text-neutral-400 italic mb-2 select-none"
              >
                // return: "{prevLine.text}"
              </div>
            )}

            {/* Kinetic Active Function Execution Stage */}
            <div
              className="my-auto border p-4 sm:p-6 rounded-lg space-y-4 shadow-[0_0_30px_rgba(0,0,0,0.5)] transition-all duration-500"
              style={{
                borderColor: `${accentColor}40`,
                backgroundColor: `${accentColor}08`,
                boxShadow: `0 0 30px ${accentColor}12`,
              }}
            >
              <div
                className="flex items-center justify-between text-xs border-b pb-2"
                style={{ color: accentColor, borderColor: `${accentColor}30` }}
              >
                <div className="flex items-center gap-2 font-bold">
                  <Play size={11} style={{ fill: accentColor }} />
                  <span>renderVocalStream()</span>
                </div>
                <span className="text-neutral-400 text-[10px]">[{formatTerminalTime(currentTimeMs)}]</span>
              </div>

              {/* Kinetic Code Words */}
              <AnimatePresence mode="wait">
                {lineWords.length > 0 ? (
                  <motion.div
                    key={`js-${activeLineIndex}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.16 }}
                    className="flex flex-wrap items-baseline gap-x-3 sm:gap-x-5 gap-y-2 py-2"
                  >
                    <span className="text-purple-400 font-bold text-sm sm:text-lg mr-1">stdout &gt;</span>
                    {lineWords.map((word, idx) => {
                      const isCurrent = idx === syncState.activeWordIndex;
                      const isPast = syncState.activeWordIndex >= 0 && idx < syncState.activeWordIndex;

                      return (
                        <span
                          key={word.id}
                          onClick={() => onLineClick?.(word.startMs)}
                          className={`cursor-pointer transition-all duration-100 inline-flex items-center leading-none ${
                            isCurrent
                              ? 'text-2xl sm:text-4xl md:text-5xl font-black drop-shadow-[0_0_24px_currentColor] scale-105 z-10'
                              : isPast
                              ? 'text-xl sm:text-3xl md:text-4xl font-bold opacity-90'
                              : 'text-xl sm:text-3xl md:text-4xl font-medium text-neutral-600 opacity-40 hover:opacity-75'
                          }`}
                          style={{
                            color: isCurrent ? accentColor : isPast ? '#A6E22E' : undefined,
                            textShadow: isCurrent ? `0 0 14px ${accentColor}, 0 0 28px ${accentColor}80` : 'none',
                          }}
                        >
                          <span className="text-neutral-500 font-mono text-base sm:text-xl mr-0.5 select-none">"</span>
                          {word.text}
                          <span className="text-neutral-500 font-mono text-base sm:text-xl ml-0.5 select-none">"</span>
                          {idx < lineWords.length - 1 && (
                            <span className="text-neutral-500 text-xs sm:text-base select-none ml-0.5">,</span>
                          )}
                          {isCurrent && (
                            <span
                              className={`ml-1.5 inline-block w-2 sm:w-2.5 h-5 sm:h-8 ${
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
                  <div className="text-neutral-500 italic py-3 text-sm">
                    // [ Awaiting vocal packet stream... ]
                  </div>
                )}
              </AnimatePresence>

              {/* Word Synchronizer Metrics */}
              <div
                className="flex items-center justify-between text-[10px] text-neutral-400 border-t pt-2"
                style={{ borderColor: `${accentColor}25` }}
              >
                <div>
                  <span className="text-neutral-500">active_word: </span>
                  <span className="text-white font-bold">{activeWord ? `"${activeWord.text}"` : 'NONE'}</span>
                </div>
                <div>
                  <span className="text-neutral-500">sync_state: </span>
                  <span className="font-bold" style={{ color: accentColor }}>
                    {hasGenuineWordSync ? 'WORD_LOCKED' : 'LINE_LOCKED'}
                  </span>
                  <span className="text-neutral-500 ml-2">line: {activeLineIndex + 1}/{lyrics.length}</span>
                </div>
              </div>
            </div>

            {/* Prompt Line with Accent Cursor */}
            <div className="flex items-center gap-2 pt-3 text-xs shrink-0" style={{ color: accentColor }}>
              <span className="font-bold">❯</span>
              <span className="text-neutral-400">Terminal Stdout:</span>
              <span className="text-white font-bold truncate">
                {activeWord ? `emitted word "${activeWord.text}"` : 'listening for vocal audio...'}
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
