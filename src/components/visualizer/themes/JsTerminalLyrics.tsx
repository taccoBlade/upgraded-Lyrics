'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { getAudioEnergy } from '@/lib/audioAnalysis';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { Terminal, CheckCircle2, Play, Activity } from 'lucide-react';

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
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);

  const lyrics = propLyrics || storeLyrics;
  const currentLine = activeLineIndex >= 0 && activeLineIndex < lyrics.length ? lyrics[activeLineIndex] : null;
  const nextLine = activeLineIndex + 1 < lyrics.length ? lyrics[activeLineIndex + 1] : null;

  // Calibrated word-level vocal timings
  const lineWords = useMemo(() => {
    if (!currentLine) return [];
    return computeLineWordTimings(currentLine, nextLine ? nextLine.timeMs : undefined, currentTrack.durationMs);
  }, [currentLine, nextLine, currentTrack.durationMs]);

  const hasGenuineWordSync = useMemo(() => {
    return lineWords.length > 0 && lineWords.some((w) => !w.isEstimated);
  }, [lineWords]);

  // High-frequency 60fps word sync state derived from audio clock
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

  // Terminal cursor blink
  const [cursorBlink, setCursorBlink] = useState(true);
  useEffect(() => {
    const interval = setInterval(() => setCursorBlink((b) => !b), 480);
    return () => clearInterval(interval);
  }, []);

  // Format timestamp into MM:SS.mmm
  const formatTerminalTime = (ms: number) => {
    const mins = Math.floor(ms / 60000).toString().padStart(2, '0');
    const secs = (Math.floor(ms / 1000) % 60).toString().padStart(2, '0');
    const sub = (Math.floor(ms % 1000)).toString().padStart(3, '0');
    return `${mins}:${secs}.${sub}`;
  };

  // Execution history log
  const [logHistory, setLogHistory] = useState<TerminalLogEntry[]>([]);
  const prevLineIdxRef = useRef(-1);

  useEffect(() => {
    if (activeLineIndex >= 0 && activeLineIndex !== prevLineIdxRef.current) {
      prevLineIdxRef.current = activeLineIndex;
      const timeStr = formatTerminalTime(currentTimeMs);
      const text = lyrics[activeLineIndex]?.text || '';

      setLogHistory((prev) => [
        ...prev.slice(-12),
        {
          id: `log-${activeLineIndex}-${Date.now()}`,
          timestamp: timeStr,
          type: 'vocal',
          content: `vocal_stream[${String(activeLineIndex + 1).padStart(2, '0')}]: "${text}"`,
        },
      ]);
    }
  }, [activeLineIndex, lyrics, currentTimeMs]);

  // Auto-scroll terminal log
  const terminalScrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (terminalScrollRef.current) {
      terminalScrollRef.current.scrollTop = terminalScrollRef.current.scrollHeight;
    }
  }, [logHistory, syncState.activeWordIndex]);

  const activeWord = syncState.activeWord;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#070A0F] text-[#D1D5DB] select-none font-mono flex flex-col justify-between ${className} ${
        isStoryMode ? 'p-4 sm:p-6' : 'p-3 sm:p-6 md:p-10 pt-24 pb-28 sm:pt-28 sm:pb-32'
      }`}
      style={{
        backgroundImage: `
          radial-gradient(circle at 50% 20%, rgba(0, 255, 102, 0.05) 0%, transparent 70%),
          repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.3) 0px, rgba(0, 0, 0, 0.3) 1px, transparent 1px, transparent 3px)
        `,
      }}
    >
      {/* 1. Authentic xterm Terminal Window Frame */}
      <div className="w-full max-w-6xl mx-auto flex flex-col h-full border border-white/15 bg-[#090C14]/95 backdrop-blur-2xl rounded-lg shadow-[0_0_60px_rgba(0,0,0,0.85)] overflow-hidden z-20">
        {/* Terminal Title Bar */}
        <div className="px-3.5 py-2 flex items-center justify-between border-b border-white/10 bg-[#0E121D]/90 select-none">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56] inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E] inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F] inline-block" />
            <span className="ml-2.5 text-[11px] text-neutral-300 font-bold flex items-center gap-1.5">
              <Terminal size={12} className="text-[#00FF66]" />
              <span>v8-vocal-runtime.ts</span>
              <span className="text-neutral-500 font-normal hidden sm:inline">// zsh: 80x24</span>
            </span>
          </div>

          <div className="flex items-center gap-3 text-[10px] text-neutral-400">
            <span className="flex items-center gap-1.5 font-bold text-[#00FF66]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00FF66] animate-pulse" />
              {hasGenuineWordSync ? 'WORD_LOCKED (0ms)' : 'LINE_LOCKED (0ms)'}
            </span>
            <span className="hidden md:inline text-neutral-500">Node v22 // V8 v12.4</span>
          </div>
        </div>

        {/* Terminal Body with Scrollable Output Buffer */}
        <div
          ref={terminalScrollRef}
          className="flex-1 p-4 sm:p-6 overflow-y-auto font-mono text-[11px] sm:text-[12px] leading-relaxed space-y-3.5"
        >
          {/* Terminal Session Shell Header */}
          <div className="text-neutral-500 space-y-1">
            <p>Last login: {new Date().toUTCString()} on ttys004</p>
            <p className="text-neutral-400">
              <span className="text-[#00FF66] font-bold">gatekeep@runtime</span>:<span className="text-sky-400">~</span>$ stream-lyrics --engine=v8 --track="{currentTrack.title || 'Live Stream'}"
            </p>
            <p className="text-neutral-500">[SYSTEM] Audio clock synchronized. Word parser active.</p>
          </div>

          {/* Execution History Stream */}
          <div className="border-t border-white/5 pt-2 space-y-1 text-neutral-400">
            {logHistory.map((item) => (
              <div key={item.id} className="flex items-start gap-2">
                <span className="text-neutral-600 shrink-0 font-mono">[{item.timestamp}]</span>
                <span className="text-[#A6E22E] shrink-0">❯</span>
                <span className="text-neutral-300 truncate">{item.content}</span>
              </div>
            ))}
          </div>

          {/* Current Active Execution Block */}
          <div className="mt-3 border border-[#00FF66]/30 bg-[#00FF66]/[0.03] p-3 sm:p-5 rounded-md space-y-3 shadow-[0_0_25px_rgba(0,255,102,0.08)]">
            <div className="flex items-center justify-between text-xs text-[#00FF66] border-b border-[#00FF66]/20 pb-2">
              <div className="flex items-center gap-2 font-bold">
                <Play size={11} className="fill-[#00FF66]" />
                <span>renderVocalStream()</span>
              </div>
              <span className="text-neutral-400 text-[10px]">[{formatTerminalTime(currentTimeMs)}]</span>
            </div>

            {/* Kinetic Active Line Rendering */}
            <AnimatePresence mode="wait">
              {lineWords.length > 0 ? (
                <motion.div
                  key={`js-${activeLineIndex}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.16 }}
                  className="flex flex-wrap items-baseline gap-x-2.5 sm:gap-x-4 gap-y-2 py-1"
                >
                  <span className="text-purple-400 font-bold text-sm sm:text-base mr-1">stdout &gt;</span>
                  {lineWords.map((word, idx) => {
                    const isCurrent = idx === syncState.activeWordIndex;
                    const isPast = syncState.activeWordIndex >= 0 && idx < syncState.activeWordIndex;

                    return (
                      <span
                        key={word.id}
                        onClick={() => onLineClick?.(word.startMs)}
                        className={`cursor-pointer transition-all duration-100 inline-flex items-center leading-none ${
                          isCurrent
                            ? 'text-2xl sm:text-4xl md:text-5xl font-black text-[#00FF66] drop-shadow-[0_0_20px_#00FF66] scale-105 z-10'
                            : isPast
                            ? 'text-xl sm:text-3xl md:text-4xl font-bold text-[#A6E22E] opacity-90'
                            : 'text-xl sm:text-3xl md:text-4xl font-medium text-neutral-600 opacity-40 hover:opacity-75'
                        }`}
                        style={{
                          textShadow: isCurrent ? '0 0 12px #00FF66, 0 0 24px rgba(0,255,102,0.6)' : 'none',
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
                            className={`ml-1.5 inline-block w-2 sm:w-2.5 h-5 sm:h-8 bg-[#00FF66] shadow-[0_0_10px_#00FF66] ${
                              cursorBlink ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        )}
                      </span>
                    );
                  })}
                </motion.div>
              ) : (
                <div className="text-neutral-500 italic py-2">
                  // [ Awaiting vocal packet stream... ]
                </div>
              )}
            </AnimatePresence>

            {/* Structured Telemetry Data */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-neutral-400 border-t border-[#00FF66]/15 pt-2">
              <div>
                <span className="text-neutral-500">active_word: </span>
                <span className="text-white font-bold">{activeWord ? `"${activeWord.text}"` : 'NONE'}</span>
                {activeWord && (
                  <span className="text-neutral-500 ml-1">
                    [{activeWord.startMs}ms - {activeWord.endMs}ms]
                  </span>
                )}
              </div>
              <div className="sm:text-right">
                <span className="text-neutral-500">sync_state: </span>
                <span className="text-[#00FF66] font-bold">{hasGenuineWordSync ? 'WORD_LOCKED' : 'LINE_LOCKED'}</span>
                <span className="text-neutral-500 ml-2">line: {activeLineIndex + 1}/{lyrics.length}</span>
              </div>
            </div>
          </div>

          {/* Active Terminal Prompt Line with Green Cursor */}
          <div className="flex items-center gap-2 pt-2 text-[#00FF66] text-xs">
            <span className="font-bold">❯</span>
            <span className="text-neutral-400">Terminal Stdout:</span>
            <span className="text-white font-bold">
              {activeWord ? `emitted word "${activeWord.text}"` : 'listening for vocal audio...'}
            </span>
            <span
              className={`inline-block w-2 h-4 bg-[#00FF66] shadow-[0_0_8px_#00FF66] ${
                cursorBlink ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>
        </div>

        {/* Terminal Bottom Status Bar */}
        <div className="px-3 py-1.5 border-t border-white/10 bg-[#0A0D15] flex items-center justify-between text-[10px] text-neutral-400">
          <div className="flex items-center gap-3">
            <span className="text-[#00FF66] font-bold">NORMAL</span>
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
