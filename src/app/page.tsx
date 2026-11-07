'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useStudyStore } from '@/stores/useStudyStore';
import { AudioController } from '@/components/player/AudioController';
import { FloatingPlayerBar } from '@/components/player/FloatingPlayerBar';
import { CommandBar } from '@/components/player/CommandBar';
import { SpotifySetupModal } from '@/components/player/SpotifySetupModal';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { AmbientShader } from '@/components/visualizer/AmbientShader';
import { ParticleDust } from '@/components/visualizer/ParticleDust';
import { StoryFlexModal } from '@/components/story/StoryFlexModal';
import { StudyHUD } from '@/components/study/StudyHUD';
import { ShortcutsModal } from '@/components/player/ShortcutsModal';
import { CustomAudioDropzone } from '@/components/player/CustomAudioDropzone';
import {
  Sparkles,
  Command,
  Radio,
  Timer,
  HelpCircle,
} from 'lucide-react';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';

export default function HomePage() {
  const [isCommandBarOpen, setIsCommandBarOpen] = useState(false);
  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCustomAudioOpen, setIsCustomAudioOpen] = useState(false);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const closeSetupModal = useSpotifyStore((s) => s.closeSetupModal);
  const initAuth = useSpotifyStore((s) => s.initAuth);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const mode = usePlayerStore((s) => s.mode);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const volume = usePlayerStore((s) => s.volume);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const durationMs = usePlayerStore((s) => s.durationMs);

  const [offsetToast, setOffsetToast] = useState<string | null>(null);
  const offsetTimerRef = useRef<NodeJS.Timeout | null>(null);
  const cycleVisualizerMode = usePlayerStore((s) => s.cycleVisualizerMode);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const toggleStudyMode = useStudyStore((s) => s.toggleStudyMode);
  const isStudyMode = useStudyStore((s) => s.isStudyMode);

  // Initialize Spotify Auth state on client mount
  useEffect(() => {
    initAuth();
  }, [initAuth]);

  // Global keyboard shortcuts (Space for play/pause, Cmd+K for command bar, S for Study HUD, V for Visualizer)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input or textarea
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable ||
        target?.closest?.('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandBarOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        playModeWhoosh();
        toggleStudyMode();
      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        playModeWhoosh();
        cycleVisualizerMode();
      } else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        playMechanicalClick();
        if (typeof document !== 'undefined') {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          } else {
            document.exitFullscreen?.().catch(() => {});
          }
        }
      } else if (e.key === '[') {
        e.preventDefault();
        playMechanicalClick();
        const next = Math.max(-500, syncOffsetMs - 100);
        setSyncOffsetMs(next);
        setOffsetToast(`Lyric Sync: ${next > 0 ? `+${next}` : next}ms`);
        if (offsetTimerRef.current) clearTimeout(offsetTimerRef.current);
        offsetTimerRef.current = setTimeout(() => setOffsetToast(null), 1500);
      } else if (e.key === ']') {
        e.preventDefault();
        playMechanicalClick();
        const next = Math.min(500, syncOffsetMs + 100);
        setSyncOffsetMs(next);
        setOffsetToast(`Lyric Sync: ${next > 0 ? `+${next}` : next}ms`);
        if (offsetTimerRef.current) clearTimeout(offsetTimerRef.current);
        offsetTimerRef.current = setTimeout(() => setOffsetToast(null), 1500);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        playMechanicalClick();
        const s = usePlayerStore.getState();
        s.seekTo(Math.max(0, s.currentTimeMs - 5000));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        playMechanicalClick();
        const s = usePlayerStore.getState();
        s.seekTo(Math.min(s.durationMs, s.currentTimeMs + 5000));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        playMechanicalClick();
        const s = usePlayerStore.getState();
        s.setVolume(Math.min(1, s.volume + 0.1));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        playMechanicalClick();
        const s = usePlayerStore.getState();
        s.setVolume(Math.max(0, s.volume - 0.1));
      } else if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        playMechanicalClick();
        usePlayerStore.getState().toggleMute();
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, toggleStudyMode, cycleVisualizerMode]);

  return (
    <main className="relative min-h-screen h-[100dvh] w-full overflow-hidden bg-[#05050A] text-white flex flex-col justify-between">
      {/* M3 WebGL Ambient Fluid Shader Background */}
      <AmbientShader />
      <ParticleDust />

      {/* Top Header Bar */}
      <header className="relative z-10 w-full px-3.5 sm:px-6 py-3.5 sm:py-5 flex items-center justify-between max-w-7xl mx-auto">
        {/* Brand */}
        <div className="flex items-center space-x-2.5 sm:space-x-3">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-violet-600 via-fuchsia-500 to-cyan-400 p-[1.5px] shadow-lg shadow-violet-500/20">
            <div className="w-full h-full bg-[#05050A] rounded-[10px] flex items-center justify-center">
              <Sparkles size={15} className="text-cyan-300 animate-pulse" />
            </div>
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold tracking-wider text-white">VibeSync</h1>
            <p className="text-[9px] sm:text-[10px] font-mono text-neutral-400 uppercase tracking-widest hidden xs:block">
              Study HUD &bull; Synced Lyrics
            </p>
          </div>
        </div>

        {/* Status & Shortcut Badges */}
        <div className="flex items-center space-x-1.5 sm:space-x-3">
          <button
            onClick={() => setIsCommandBarOpen(true)}
            className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-neutral-300 hover:text-white transition-colors"
          >
            <Command size={13} />
            <span>Search or Paste URL</span>
            <span className="font-mono text-[10px] bg-white/10 px-1 py-0.5 rounded text-neutral-400">
              ⌘K
            </span>
          </button>

          <button
            onClick={toggleStudyMode}
            className="flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-xs text-cyan-200 hover:text-white transition-all shadow-sm"
            title="Toggle Zen Study HUD (Shortcut: 'S')"
          >
            <Timer size={13} className="text-cyan-300" />
            <span className="hidden sm:inline">Study HUD</span>
            <span className="sm:hidden">HUD</span>
            <span className="hidden sm:inline font-mono text-[9px] bg-cyan-900/60 px-1 py-0.2 rounded text-cyan-200">
              S
            </span>
          </button>

          {/* Visualizer Mode Switcher (In Header, zero overlap with lyrics) */}
          <div className="hidden sm:flex items-center p-0.5 rounded-xl bg-white/5 border border-white/10 text-xs">
            <button
              onClick={() => {
                playModeWhoosh();
                setVisualizerMode('video-edit');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                visualizerMode === 'video-edit'
                  ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-white/5'
              }`}
              title="Reel FX (3D Video Edit Mode)"
            >
              Reel FX
            </button>
            <button
              onClick={() => {
                playModeWhoosh();
                setVisualizerMode('apple-spatial');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                visualizerMode === 'apple-spatial'
                  ? 'bg-white/20 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-white/5'
              }`}
              title="Apple Music Spatial Mode"
            >
              Spatial
            </button>
            <button
              onClick={() => {
                playModeWhoosh();
                setVisualizerMode('cyberpunk');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                visualizerMode === 'cyberpunk'
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-white/5'
              }`}
              title="Cyberpunk Terminal Mode"
            >
              Cyber
            </button>
          </div>

          <button
            onClick={() => setIsStoryModalOpen(true)}
            className="flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-xs text-violet-200 hover:text-white transition-all shadow-sm"
            title="Export 9:16 Story Card"
          >
            <Sparkles size={13} className="text-violet-300" />
            <span className="hidden sm:inline">Story Flex</span>
            <span className="sm:hidden">Flex</span>
          </button>

          {/* Unified Single Spotify Connection Component */}
          <SpotifyLoginButton />

          <button
            onClick={() => setIsShortcutsOpen(true)}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition-colors"
            title="Keyboard Shortcuts ('?')"
          >
            <HelpCircle size={15} />
          </button>
        </div>
      </header>

      {/* Main Viewport Container (M2 Kinetic Typography Viewport) */}
      <section
        id="lyrics-viewport"
        className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center max-w-4xl mx-auto px-6 py-4 w-full text-center overflow-hidden"
      >
        {/* Floating Sync Offset Toast */}
        {offsetToast && (
          <div className="absolute top-2 z-40 px-3.5 py-1.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 backdrop-blur-xl text-cyan-200 text-xs font-mono font-bold shadow-xl animate-in fade-in zoom-in-95 duration-150">
            {offsetToast}
          </div>
        )}
        {/* Track Title and Vibe Tag */}
        <div className="mb-4 space-y-2 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-mono font-medium bg-white/10 border border-white/10 text-cyan-300 tracking-wider">
            {currentTrack.vibeTag || 'Aesthetic Audio Visualizer'}
          </span>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight drop-shadow-md">
            {currentTrack.title}
          </h2>
          <p className="text-sm sm:text-base text-neutral-400 font-medium">
            {currentTrack.artist} &bull; <span className="text-neutral-500">{currentTrack.album}</span>
          </p>
        </div>

        {/* Synced Kinetic Lyrics Viewport (Clean, zero floating switcher overlap) */}
        <KineticLyrics showModeSwitcher={false} />
      </section>

      {/* Floating Bottom Player Bar */}
      <FloatingPlayerBar
        onOpenCommandBar={() => setIsCommandBarOpen(true)}
        onOpenPlaylist={() => setIsCommandBarOpen(true)}
        onOpenCustomAudio={() => setIsCustomAudioOpen(true)}
        onOpenStudyHud={toggleStudyMode}
        onOpenStoryFlex={() => setIsStoryModalOpen(true)}
      />

      {/* Hidden Audio Controller Engine */}
      <AudioController />

      {/* Zen Study HUD Modal */}
      <StudyHUD />

      {/* Command Bar (Cmd+K) Modal */}
      <CommandBar
        isOpen={isCommandBarOpen}
        onClose={() => setIsCommandBarOpen(false)}
        onOpenSpotifySetup={() => {
          setIsCommandBarOpen(false);
          openSetupModal();
        }}
        onOpenCustomAudio={() => {
          setIsCommandBarOpen(false);
          setIsCustomAudioOpen(true);
        }}
      />

      {/* Spotify Setup Modal */}
      <SpotifySetupModal
        isOpen={isSetupModalOpen}
        onClose={closeSetupModal}
      />

      {/* Story Flex (9:16 Social Export Card) Modal */}
      <StoryFlexModal
        isOpen={isStoryModalOpen}
        onClose={() => setIsStoryModalOpen(false)}
      />

      {/* Custom Audio & LRC Dropzone Modal */}
      <CustomAudioDropzone
        isOpen={isCustomAudioOpen}
        onClose={() => setIsCustomAudioOpen(false)}
      />

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </main>
  );
}
