'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { AudioController } from '@/components/player/AudioController';
import { SpotifySetupModal } from '@/components/player/SpotifySetupModal';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { AmbientShader } from '@/components/visualizer/AmbientShader';
import { ParticleDust } from '@/components/visualizer/ParticleDust';
import { ThemeScreamOverlay } from '@/components/visualizer/ThemeScreamOverlay';
import { VisualizerThemeSelector } from '@/components/visualizer/VisualizerThemeSelector';
import { ControlBar } from '@/components/navigation/ControlBar';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';

export default function HomePage() {
  const [isThemeSelectorOpen, setIsThemeSelectorOpen] = useState(false);
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const closeSetupModal = useSpotifyStore((s) => s.closeSetupModal);
  const initAuth = useSpotifyStore((s) => s.initAuth);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);

  useEffect(() => { initAuth(); }, [initAuth]);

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
    <main className="relative min-h-screen overflow-hidden bg-[#06070a] text-white selection:bg-white/20">
      <div className="fixed inset-0 -z-20 overflow-hidden bg-black" aria-hidden="true">
        {!isBespokeTheme && currentTrack.albumArt && (
          <motion.img
            key={currentTrack.albumArt}
            src={currentTrack.albumArt}
            alt=""
            crossOrigin="anonymous"
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: 0.34, scale: 1.18 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full object-cover blur-3xl saturate-150"
          />
        )}
        {!isBespokeTheme && (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(6,7,10,0.3)_40%,rgba(6,7,10,0.94)_100%)]" />
        )}
      </div>
      <div className={isBespokeTheme ? 'opacity-0 pointer-events-none transition-opacity duration-700' : 'opacity-100 transition-opacity duration-700'}>
        <AmbientShader />
      </div>
      {!isBespokeTheme && <ParticleDust />}

      <ControlBar onOpenThemeSelector={() => setIsThemeSelectorOpen(true)} />

      <section id="lyrics-viewport" className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-4 pb-14 pt-16">
        <KineticLyrics showModeSwitcher={false} />
      </section>

      {/* Cinematic Theme Scream Splash Overlay */}
      <ThemeScreamOverlay currentMode={visualizerMode} />

      {isHudVisible && (
        <aside className="pointer-events-none fixed inset-x-4 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-2xl border border-white/10 bg-black/40 px-3 py-2.5 backdrop-blur-xl sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 transition-opacity duration-300" aria-label="Now playing">
          {currentTrack.albumArt ? (
            <img src={currentTrack.albumArt} alt="" crossOrigin="anonymous" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
          ) : (
            <div className="h-10 w-10 shrink-0 rounded-lg border border-white/10 bg-white/[0.06]" aria-hidden="true" />
          )}
          <div className="min-w-0 leading-tight">
            <p className="mb-1 font-mono text-[8px] font-medium uppercase tracking-[0.2em] text-white/45">Now playing</p>
            {currentTrack.title ? (
              <>
                <p className="truncate text-xs font-medium text-white">{currentTrack.title}</p>
                <p className="truncate text-[11px] text-white/55">
                  {currentTrack.artist}
                  {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                </p>
              </>
            ) : (
              <p className="text-xs text-white/60">Waiting for Spotify</p>
            )}
          </div>
        </aside>
      )}

      <footer className="fixed bottom-3 left-4 z-30 text-[10px] text-white/40 sm:left-6">
        <Link href="/privacy" className="transition hover:text-white">Privacy</Link>
      </footer>
      <AudioController />
      <VisualizerThemeSelector isOpen={isThemeSelectorOpen} onClose={() => setIsThemeSelectorOpen(false)} />
      <SpotifySetupModal isOpen={isSetupModalOpen} onClose={closeSetupModal} />
    </main>
  );
}
