'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { parseSpotifyUrl } from '@/lib/spotifyUrl';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import {
  Clipboard,
  Play,
  Loader2,
  Radio,
  Check,
  Sparkles,
  Link2,
  X,
  ExternalLink,
} from 'lucide-react';

interface CenterPasteBarProps {
  onOpenSpotifySetup?: () => void;
  className?: string;
}

export function CenterPasteBar({ onOpenSpotifySetup, className = '' }: CenterPasteBarProps) {
  const [inputUrl, setInputUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isCopiedSuccess, setIsCopiedSuccess] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const hasLoadedTrack = Boolean(currentTrack && currentTrack.id && currentTrack.title);

  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const fetchAndPlayItem = useSpotifyStore((s) => s.fetchAndPlayItem);
  const playTrackUri = useSpotifyStore((s) => s.playTrackUri);

  // Automatically minimize into a subtle pill when a track starts playing
  useEffect(() => {
    if (hasLoadedTrack && isPlaying) {
      setIsMinimized(true);
    }
  }, [hasLoadedTrack, isPlaying]);

  // Handle URL Execution
  const executeUrl = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        setFeedback('Please paste a Spotify link');
        return;
      }

      setIsLoading(true);
      setFeedback('Reading Spotify link...');
      playMechanicalClick();

      const parsed = parseSpotifyUrl(trimmed);

      if (parsed) {
        setFeedback(`Loading Spotify ${parsed.type.toUpperCase()}...`);
        const ok = await fetchAndPlayItem(parsed.type, parsed.id);
        setIsLoading(false);

        if (ok) {
          playModeWhoosh();
          setFeedback(`Loaded ${parsed.type}! Visualizer active.`);
          setIsMinimized(true);
          setTimeout(() => setFeedback(null), 1500);
        } else {
          // If remote command failed, try direct Spotify URI playback if authenticated
          if (isAuthenticated) {
            const uriOk = await playTrackUri(parsed.uri);
            if (uriOk) {
              setFeedback('Playing on your Spotify device!');
              setIsMinimized(true);
              setTimeout(() => setFeedback(null), 1500);
              return;
            }
          }
          setFeedback('Could not fetch track. Try another link or connect Spotify.');
        }
        return;
      }

      setIsLoading(false);
      setFeedback('Invalid link. Paste a Spotify track, album, or playlist link.');
    },
    [fetchAndPlayItem, isAuthenticated, playTrackUri]
  );

  // One-Click "Paste from Clipboard" Action
  const handlePasteFromClipboard = async () => {
    playMechanicalClick();
    setFeedback('Accessing clipboard...');

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        const trimmed = text ? text.trim() : '';

        if (!trimmed) {
          setFeedback('Clipboard is empty. Copy a Spotify link and try again.');
          return;
        }

        setInputUrl(trimmed);
        setIsCopiedSuccess(true);
        setTimeout(() => setIsCopiedSuccess(false), 2000);

        // Immediately execute if it looks like a Spotify link
        const parsed = parseSpotifyUrl(trimmed);
        if (parsed) {
          await executeUrl(trimmed);
        } else {
          setFeedback('Pasted text is not a Spotify link. Check clipboard.');
        }
      } else {
        // Fallback: focus input and prompt Ctrl+V
        inputRef.current?.focus();
        setFeedback('Clipboard access blocked by browser — Press Ctrl+V inside the box');
      }
    } catch (err: any) {
      console.warn('Clipboard read error:', err);
      inputRef.current?.focus();
      setFeedback('Click inside the input and press Ctrl+V to paste');
    }
  };

  // Handle native paste inside the input
  const handleNativePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted) {
      setInputUrl(pasted);
      setTimeout(() => {
        executeUrl(pasted);
      }, 50);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeUrl(inputUrl);
  };

  // If a song is actively playing and user minimized the bar, show a sleek floating trigger pill
  if (isMinimized && hasLoadedTrack) {
    return (
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <motion.button
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          onClick={() => {
            playMechanicalClick();
            setIsMinimized(false);
            setTimeout(() => inputRef.current?.focus(), 100);
          }}
          className="flex items-center space-x-2 px-3 py-1.5 rounded-full bg-black/80 hover:bg-white hover:text-black border border-white/20 backdrop-blur-xl text-neutral-300 text-xs font-mono tracking-wider transition-all shadow-xl cursor-pointer group"
          title="Paste another Spotify link"
        >
          <Link2 size={13} className="text-cyan-400 group-hover:text-black transition-colors" />
          <span>Paste New Link</span>
        </motion.button>
      </div>
    );
  }

  return (
    <div
      className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[92vw] max-w-xl pointer-events-auto select-none ${className}`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative rounded-2xl bg-black/90 backdrop-blur-2xl border border-white/20 p-5 sm:p-6 shadow-2xl shadow-black/95 flex flex-col space-y-4"
      >
        {/* Top Header Row with Dismiss (if track exists) */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            <h2 className="text-xs sm:text-sm font-mono font-bold uppercase tracking-widest text-white">
              Spotify Lyrics Visualizer
            </h2>
          </div>

          {hasLoadedTrack && (
            <button
              onClick={() => setIsMinimized(true)}
              className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Close bar and return to visualizer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* The Main Center Paste Input Form */}
        <form onSubmit={handleSubmit} className="relative flex flex-col sm:flex-row items-stretch gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
              <Link2 size={16} />
            </div>
            <input
              ref={inputRef}
              type="text"
              value={inputUrl}
              onChange={(e) => {
                setInputUrl(e.target.value);
                setFeedback(null);
              }}
              onPaste={handleNativePaste}
              placeholder="Paste Spotify track, playlist, or album link..."
              autoFocus
              className="w-full pl-10 pr-24 py-3 bg-white/5 border border-white/15 focus:border-cyan-400/80 focus:bg-white/10 rounded-xl text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none font-mono transition-all"
            />

            {/* In-input quick clear button */}
            {inputUrl && (
              <button
                type="button"
                onClick={() => {
                  setInputUrl('');
                  setFeedback(null);
                }}
                className="absolute inset-y-0 right-2 px-2 flex items-center text-neutral-400 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Action Buttons: Paste from Clipboard & Play */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              disabled={isLoading}
              className="flex-1 sm:flex-none flex items-center justify-center space-x-2 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 text-white font-mono text-xs font-semibold border border-white/15 transition-all cursor-pointer whitespace-nowrap shadow-sm"
              title="Read system clipboard and execute link"
            >
              {isCopiedSuccess ? (
                <>
                  <Check size={14} className="text-emerald-400" />
                  <span className="text-emerald-300">Pasted!</span>
                </>
              ) : (
                <>
                  <Clipboard size={14} className="text-cyan-400" />
                  <span>Paste Clipboard</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isLoading || !inputUrl.trim()}
              className="flex items-center justify-center space-x-1.5 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 disabled:hover:bg-emerald-500 active:scale-95 text-black font-mono text-xs font-extrabold uppercase transition-all shadow-lg shadow-emerald-500/25 cursor-pointer whitespace-nowrap"
            >
              {isLoading ? (
                <Loader2 size={15} className="animate-spin text-black" />
              ) : (
                <>
                  <Play size={14} className="fill-black ml-0.5" />
                  <span>Play</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Feedback or Status Toast */}
        {feedback && (
          <div className="px-3.5 py-2 rounded-lg bg-cyan-950/40 border border-cyan-500/30 text-cyan-200 text-xs font-mono flex items-center justify-between animate-in fade-in">
            <span>{feedback}</span>
            {isLoading && <Loader2 size={13} className="animate-spin text-cyan-400 ml-2" />}
          </div>
        )}

        {/* Bottom Helper Info Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pt-1 border-t border-white/10 gap-2 text-[11px] font-mono text-neutral-400">
          <div className="flex items-center space-x-2">
            <Radio size={12} className={isAuthenticated ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'} />
            <span>
              {isAuthenticated
                ? 'Spotify account connected (Playback auto-mirrors)'
                : 'Free / Unconnected: Links load metadata & synced lyrics'}
            </span>
          </div>

          {!isAuthenticated && onOpenSpotifySetup && (
            <button
              type="button"
              onClick={onOpenSpotifySetup}
              className="text-cyan-400 hover:text-white underline cursor-pointer"
            >
              Connect Spotify Account
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export default CenterPasteBar;
