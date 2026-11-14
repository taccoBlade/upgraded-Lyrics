'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { AudioController } from '@/components/player/AudioController';
import { SpotifySetupModal } from '@/components/player/SpotifySetupModal';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { AmbientShader } from '@/components/visualizer/AmbientShader';
import { ParticleDust } from '@/components/visualizer/ParticleDust';
import { ThemeScreamOverlay } from '@/components/visualizer/ThemeScreamOverlay';
import { VisualizerThemeSelector } from '@/components/visualizer/VisualizerThemeSelector';
import { ControlBar } from '@/components/navigation/ControlBar';
import { PersistentPlaybackDock } from '@/components/player/PersistentPlaybackDock';

export default function HomePage() {
  const [isThemeSelectorOpen, setIsThemeSelectorOpen] = useState(false);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const closeSetupModal = useSpotifyStore((s) => s.closeSetupModal);
  const initAuth = useSpotifyStore((s) => s.initAuth);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const isBespokeTheme = [
    'constellation',
    'js-terminal',
    'swiss-editorial',
    'thermal-flir',
    'spotify-card-3d',
    'riot-zone',
    'void',
    'xerox-89',
    'liquid-type',
    'emotional-damage',
    'video-edit',
    'apple-spatial',
  ].includes(visualizerMode);

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#050608] text-white selection:bg-white/20">
      {/* Dynamic Background System with subtle theme-derived ambient lighting */}
      <div className="fixed inset-0 -z-20 overflow-hidden bg-[#040507]" aria-hidden="true">
        {currentTrack.albumArt && (
          <motion.img
            key={currentTrack.albumArt}
            src={currentTrack.albumArt}
            alt=""
            crossOrigin="anonymous"
            initial={{ opacity: 0 }}
            animate={{ opacity: isBespokeTheme ? 0.15 : 0.3 }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
            className="h-full w-full object-cover blur-[80px] saturate-125 scale-110 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(4,5,7,0.5)_50%,rgba(4,5,7,0.95)_100%)] pointer-events-none" />
      </div>

      <div className={isBespokeTheme ? 'opacity-0 pointer-events-none transition-opacity duration-700' : 'opacity-100 transition-opacity duration-700'}>
        <AmbientShader />
      </div>
      {!isBespokeTheme && <ParticleDust />}

      {/* Global Clean Top Navigation */}
      <ControlBar onOpenThemeSelector={() => setIsThemeSelectorOpen(true)} />

      {/* Main Adaptive Workspace Viewport */}
      <section
        id="lyrics-viewport"
        className="fixed inset-0 z-10 flex items-center justify-center p-3 sm:p-6 md:p-10 pt-16 sm:pt-20 pb-20 sm:pb-24 pointer-events-none"
      >
        <div className="w-full h-full flex items-center justify-center pointer-events-auto">
          <KineticLyrics showModeSwitcher={false} />
        </div>
      </section>

      {/* Cinematic Theme Scream Splash Overlay */}
      <ThemeScreamOverlay currentMode={visualizerMode} />

      {/* Redesigned Compact Persistent Playback Dock */}
      <PersistentPlaybackDock />

      {/* Minimal Footer Info */}
      <footer className="fixed bottom-3 left-4 sm:left-8 z-20 text-[9px] font-mono text-neutral-500/60 uppercase tracking-widest pointer-events-auto">
        <Link href="/privacy" className="hover:text-neutral-300 transition-colors">
          Privacy
        </Link>
      </footer>

      {/* Background Audio Engine & Modals */}
      <AudioController />
      <VisualizerThemeSelector isOpen={isThemeSelectorOpen} onClose={() => setIsThemeSelectorOpen(false)} />
      <SpotifySetupModal isOpen={isSetupModalOpen} onClose={closeSetupModal} />
    </main>
  );
}
