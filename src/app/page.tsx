'use client';

import { OwnerThemeLoader, OwnerThemeStage, useOwnerCollection } from '@/components/owner/OwnerThemes';
import { OwnerCreative } from '@/components/owner/OwnerCreative';
import { useOwnerHideMode } from '@/components/owner/creativeAccess';
import { MotionConfig } from 'framer-motion';
import { useLiteMode } from '@/lib/lightGraphics';
import { PlayerInstallHint } from '@/components/pwa/InstallPromptButton';
import { AppUpdates } from '@/components/pwa/AppUpdates';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { listenForAccount, useIdentity } from '@/lib/account/session';
import { accountsEnabled } from '@/lib/account/client';
import { SignInGate } from '@/components/modals/SignInGate';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { ControlBar } from '@/components/navigation/ControlBar';
import { KineticLyrics } from '@/components/visualizer/KineticLyrics';
import { YouTubeMusicPlayer } from '@/components/player/YouTubeMusicPlayer';
import { LegacyMusicResolver } from '@/components/player/LegacyMusicResolver';
import { youtubeVideoId } from '@/lib/youtubeMusic';
import { hasMusicAccess } from '@/lib/account/musicTrial';
import { AudioController } from '@/components/player/AudioController';
import { MediaSessionSync } from '@/components/player/MediaSessionSync';
import { SpotifyWebPlayer } from '@/components/player/SpotifyWebPlayer';
import { SpotifyWelcome } from '@/components/player/SpotifyWelcome';
import { SpotifySetupModal } from '@/components/player/SpotifySetupModal';
import { NoDeviceModal } from '@/components/modals/NoDeviceModal';
import { LoginGateModal } from '@/components/modals/LoginGateModal';
import { PersistentPlaybackDock } from '@/components/player/PersistentPlaybackDock';
import { ThemeTransitionOrchestrator } from '@/components/visualizer/ThemeTransitionOrchestrator';
import { ThemeBackgroundCover } from '@/components/visualizer/ThemeBackgroundCover';
import { SeasonalSnow } from '@/components/seasonal/Snowfall';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { HudActivityController } from '@/components/navigation/HudActivityController';
import { MomentsDrawer } from '@/components/moments/MomentsDrawer';
import { MomentHudController } from '@/components/moments/MomentHudController';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';

export default function HomePage() {
  const user = useIdentity(s => s.user);
  const ready = useIdentity(s => s.ready);
  useEffect(listenForAccount, []);
  if (!ready) return <main className="min-h-dvh grid place-items-center bg-[#080808]" aria-busy="true">GATEKEEP.</main>;
  return <>
    <AppUpdates />
    {user ? <PlayerHome key={user.id} owner={user.id} />
      : !accountsEnabled ? <PlayerHome key="guest" owner="guest" /> : <SignInGate />}
  </>;
}

function PlayerHome({ owner }: { owner: string }) {
  const isSetupModalOpen = useSpotifyStore((s) => s.isSetupModalOpen);
  const closeSetupModal = useSpotifyStore((s) => s.closeSetupModal);
  const initAuth = useSpotifyStore((s) => s.initAuth);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const trial = useIdentity(s => hasMusicAccess(s.user));
  const videoId = usePlayerStore(s => s.mode === 'demo' ? youtubeVideoId(s.currentTrack.id) : undefined);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isHudDimmed = usePlayerStore((s) => s.isHudDimmed);
  const isMomentsDrawerOpen = usePlayerStore((s) => s.isMomentsDrawerOpen);
  const setIsMomentsDrawerOpen = usePlayerStore((s) => s.setIsMomentsDrawerOpen);
  const lite = useLiteMode();
  const collection = useOwnerCollection();
  const privateStage = collection?.selection && !isMomentsDrawerOpen;
  const canUseTheMoment = useAccountFeatureAccess('theMoment');
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const hideMode = useOwnerHideMode();

  useEffect(() => {
    if (trial) {
      const player = usePlayerStore.getState();
      player.setPreferredPlaybackSource('gatekeep');
      if (player.mode === 'spotify' && !player.currentTrack.spotifyUri) player.setMode('demo');
    }
    initAuth();
    useLibraryStore.getState().initLibrary();
    try {
      localStorage.removeItem('gatekeep_oled_protocol_v1');
      document.documentElement.removeAttribute('data-oled');
      document.documentElement.removeAttribute('data-oled-idle');
      if (localStorage.getItem('gatekeep_seasonal_snow_v1') === '0') {
        usePlayerStore.getState().setIsSnowVisible(false);
      }
      if (!canUseVaultLibrary) usePlayerStore.getState().setIsVaultLibraryEnabled(false);
    } catch {
      // Ignore storage access failures
    }
  }, [initAuth, canUseVaultLibrary, trial]);

  const isBespokeTheme = [
    'overworld',
    'constellation',
    'spotify-card-3d',
    'swiss-editorial',
    'js-terminal',
    'thermal-flir',
    'void',
    'xerox-89',
    'type-garden',
    'depth-flow',
    'unsent',
    'vandal',
  ].includes(visualizerMode);

  // Player centered when stopped or no track playing
  const isPlayingSong = Boolean(isPlaying && currentTrack?.title);

  return (
    <ThemeTransitionOrchestrator>
      <main data-light-graphics={lite || undefined} data-visualizer={visualizerMode} className="relative min-h-screen w-full overflow-hidden bg-[#050608] text-white selection:bg-white/20">
        {/* Dynamic Background System with bespoke per-theme cover transitions */}
        {!privateStage && <ThemeBackgroundCover />}

        {/* Subtle Seasonal Winter Snowfall */}
        {!lite && !privateStage && visualizerMode !== 'type-garden' && visualizerMode !== 'vandal' && <SeasonalSnow />}

        {/* Global Clean Top Navigation */}
        <MotionConfig reducedMotion={lite ? 'always' : 'user'}>
          <ControlBar />
        </MotionConfig>
        <PlayerInstallHint />

        {/* Main Adaptive Workspace Viewport (suspended while Moments Studio holds the single active WebGL renderer) */}
        <section
          id="lyrics-viewport"
          className={`fixed inset-0 z-10 flex items-center justify-center p-3 sm:p-6 md:p-10 pt-16 sm:pt-20 ${
            visualizerMode === 'unsent' ? 'pb-[6.5rem]' : 'pb-[8.5rem]'
          } sm:pb-24 pointer-events-none transition-all duration-700 ease-out`}
        >
          <div className="w-full h-full flex items-center justify-center pointer-events-auto">
            {privateStage ? <OwnerThemeStage collection={collection!} /> : !isMomentsDrawerOpen && <KineticLyrics showModeSwitcher={false} />}
          </div>
        </section>

        {/* Redesigned Compact Persistent Playback Dock */}
        <MotionConfig reducedMotion={lite ? 'always' : 'user'}>
          <PersistentPlaybackDock />
          <OwnerCreative />
          <OwnerThemeLoader />
        </MotionConfig>

        {/* Minimal Desktop Footer Info (mobile/landscape accesses legal links cleanly inside Profile -> Support) */}
        {!hideMode && (
        <footer
          className={`hidden lg:flex fixed bottom-3 left-[6.5rem] max-xl:bottom-10 max-xl:left-6 z-20 pointer-events-auto h-5 items-center gap-2.5 text-[10px] leading-none font-mono tracking-widest uppercase transition-all duration-500 ease-out ${
            isHudVisible
              ? isHudDimmed
                ? 'opacity-25 hover:opacity-100 focus-within:opacity-100 scale-100'
                : 'opacity-100 scale-100'
              : 'opacity-0 scale-95 pointer-events-none'
          }`}
        >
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
        )}

        {/* Background Audio Engine & Modals */}
        <HudActivityController />
        <MomentHudController />
        {canUseTheMoment && (
          <MomentsDrawer
            isOpen={isMomentsDrawerOpen}
            onClose={() => setIsMomentsDrawerOpen(false)}
          />
        )}
        {trial && videoId ? <YouTubeMusicPlayer videoId={videoId} />
          : trial && currentTrack.id.startsWith('monochrome:')
            ? <LegacyMusicResolver trackId={currentTrack.id} title={currentTrack.title} artist={currentTrack.artist} retry={isPlaying} />
            : <AudioController />}
        <MediaSessionSync />
        <SpotifyWebPlayer />
        <SpotifySetupModal isOpen={isSetupModalOpen} onClose={closeSetupModal} />
        <NoDeviceModal />
        <LoginGateModal />
        <SpotifyWelcome owner={owner} />
      </main>
    </ThemeTransitionOrchestrator>
  );
}
