'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { ControlBar } from '@/components/navigation/ControlBar';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { AmbientShaderAuto } from '@/components/visualizer/AmbientShaderAuto';
import { ParticleDust } from '@/components/visualizer/ParticleDust';
import { AudioController } from '@/components/player/AudioController';
import { SpotifyWebPlayer } from '@/components/player/SpotifyWebPlayer';
import { VisualizerThemeSelector } from '@/components/visualizer/VisualizerThemeSelector';
import { SpotifySetupModal } from '@/components/player/SpotifySetupModal';
import { NoDeviceModal } from '@/components/modals/NoDeviceModal';
import { LoginGateModal } from '@/components/modals/LoginGateModal';
import { PersistentPlaybackDock } from '@/components/player/PersistentPlaybackDock';
import { FirstTimeShortcutToast } from '@/components/overlays/FirstTimeShortcutToast';
import { ThemeTransitionOrchestrator } from '@/components/visualizer/ThemeTransitionOrchestrator';
import { ThemeBackgroundCover } from '@/components/visualizer/ThemeBackgroundCover';
import { isCinematicTheme } from '@/data/cinematicThemes';

export default function HomePage() {
  const [isThemeSelectorOpen, setIsThemeSelectorOpen] = useState(false);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const closeSetupModal = useSpotifyStore((s) => s.closeSetupModal);
  const initAuth = useSpotifyStore((s) => s.initAuth);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const cinematic = isCinematicTheme(visualizerMode);
  const isBespokeTheme = cinematic || [
    'overworld',
    'constellation',
    'spotify-card-3d',
    'swiss-editorial',
    'js-terminal',
    'thermal-flir',
    'void',
    'riot-zone',
    'xerox-89',
  ].includes(visualizerMode);

  // Player centered when stopped or no track playing
  const isPlayingSong = Boolean(isPlaying && currentTrack?.title);

  return (
    <ThemeTransitionOrchestrator>
      <main className="relative min-h-screen w-full overflow-hidden bg-[#050608] text-white selection:bg-white/20">
        {/* Dynamic Background System with bespoke per-theme cover transitions */}
        <ThemeBackgroundCover />

        {!isBespokeTheme && <>
          <AmbientShaderAuto />
          <ParticleDust />
        </>}

        {/* Global Clean Top Navigation */}
        <ControlBar onOpenThemeSelector={() => setIsThemeSelectorOpen(true)} />

        {/* Main Adaptive Workspace Viewport (Smoothly blurs in any theme when player is centered) */}
        <section
          id="lyrics-viewport"
          className="fixed inset-0 z-10 flex items-center justify-center p-3 sm:p-6 md:p-10 pt-16 sm:pt-20 pb-20 sm:pb-24 pointer-events-none transition-all duration-700 ease-out"
          style={{
            filter: !isPlayingSong && !cinematic ? 'blur(16px)' : 'none',
            transform: !isPlayingSong && !cinematic ? 'scale(0.98)' : 'none',
          }}
        >
          <div className="w-full h-full flex items-center justify-center pointer-events-auto">
            <KineticLyrics showModeSwitcher={false} />
          </div>
        </section>

        {/* Full-Screen Ambient Backdrop Blur & Soft Dimming Overlay when Player is Centered (Applies across ANY theme) */}
        <div
          className={`fixed inset-0 z-20 pointer-events-none transition-all duration-700 ease-out ${
            !isPlayingSong && !cinematic
              ? 'backdrop-blur-xl bg-black/45 opacity-100'
              : 'backdrop-blur-none bg-transparent opacity-0 pointer-events-none'
          }`}
          aria-hidden="true"
        />

        {/* Redesigned Compact Persistent Playback Dock */}
        <PersistentPlaybackDock />

        {/* First-time Pro Tip Shortcut Toast */}
        <FirstTimeShortcutToast
          onOpenShortcuts={() => window.dispatchEvent(new CustomEvent('gatekeep:open-shortcuts'))}
        />

        {/* Minimal Footer Info with 10% Ambient Luminescence */}
        <footer className={`fixed bottom-3 left-4 sm:left-8 z-20 pointer-events-auto flex items-center gap-2.5 text-[9px] font-mono tracking-widest uppercase transition-all duration-300 ${
          isHudVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
        }`}>
          <Link
            href="/terms"
            className="text-neutral-300/80 hover:text-white transition-all drop-shadow-[0_0_8px_rgba(255,255,255,0.22)] hover:drop-shadow-[0_0_14px_rgba(255,255,255,0.6)]"
          >
            Terms
          </Link>
          <span className="text-neutral-600 drop-shadow-[0_0_4px_rgba(255,255,255,0.1)]">•</span>
          <Link
            href="/privacy"
            className="text-neutral-300/80 hover:text-white transition-all drop-shadow-[0_0_8px_rgba(255,255,255,0.22)] hover:drop-shadow-[0_0_14px_rgba(255,255,255,0.6)]"
          >
            Privacy
          </Link>
        </footer>

        {/* Background Audio Engine & Modals */}
        <AudioController />
        <SpotifyWebPlayer />
        <VisualizerThemeSelector isOpen={isThemeSelectorOpen} onClose={() => setIsThemeSelectorOpen(false)} />
        <SpotifySetupModal isOpen={isSetupModalOpen} onClose={closeSetupModal} />
        <NoDeviceModal />
        <LoginGateModal />
      </main>
    </ThemeTransitionOrchestrator>
  );
}
