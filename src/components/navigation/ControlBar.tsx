'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, DEFAULT_SYNC_OFFSET_MS } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { THEME_MODES } from '@/stores/usePlayerStore';
import {
  Command,
  Music,
  Archive,
} from 'lucide-react';
import { ProfileButton } from '@/components/modals/LoginGateModal';
import { KeyboardShortcutOverlay } from '@/components/overlays/KeyboardShortcutOverlay';
import { InteractiveThemeCapsule } from '@/components/navigation/InteractiveThemeCapsule';
import { UnreleasedVaultDrawer } from '@/components/catalog/UnreleasedVaultDrawer';
import { UpNextBento } from '@/components/player/UpNextBento';

const HudClock = React.memo(function HudClock() {
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className="text-xs sm:text-sm font-mono font-medium tracking-wider text-neutral-200">
      {currentTime}
    </span>
  );
});

export function ControlBar() {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const toggleHud = usePlayerStore((s) => s.toggleHud);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const mode = usePlayerStore((s) => s.mode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const isHudDimmed = usePlayerStore((s) => s.isHudDimmed);
  const toggleSearchDrawer = usePlayerStore((s) => s.toggleSearchDrawer);
  const toggleOledProtocol = usePlayerStore((s) => s.toggleOledProtocol);
  const hasSelectedTrack = Boolean(currentTrack?.title && (mode === 'demo' ? currentTrack.audioSrc : currentTrack.spotifyUri));

  // Theme unlocking
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);

  // Fullscreen
  const { toggleFullscreen } = useFullscreen();

  // Modals & Popovers
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [syncToast, setSyncToast] = useState<{ offset: number } | null>(null);
  const syncToastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const triggerSyncToast = (offset: number) => {
    setSyncToast({ offset });
    if (syncToastTimerRef.current) {
      clearTimeout(syncToastTimerRef.current);
    }
    syncToastTimerRef.current = setTimeout(() => {
      setSyncToast(null);
    }, 1800);
  };

  // Handle outside click & Keyboard Shortcuts
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleClickOutside = () => {};

    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        if (e.key === 'Escape') {
          setIsShortcutsOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        setIsShortcutsOpen(false);
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          const currentIsPlaying = usePlayerStore.getState().isPlaying;
          useSpotifyStore.getState().executePlaybackCommand(currentIsPlaying ? 'pause' : 'play');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 250);
        } else {
          togglePlay();
        }
      } else if (e.key === 'h' || e.key === 'H') {
        triggerHaptic('light');
        toggleHud();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        triggerHaptic('light');
        window.dispatchEvent(new CustomEvent('gatekeep:toggle-mini'));
      } else if ((e.key === 'o' || e.key === 'O') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        toggleOledProtocol();
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        triggerHaptic('light');
        setIsShortcutsOpen((prev) => !prev);
      } else if (e.key === '/' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!usePlayerStore.getState().isHudVisible) return;
        e.preventDefault();
        triggerHaptic('light');
        toggleSearchDrawer();
      } else if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!usePlayerStore.getState().isHudVisible) return;
        // Shortcut disabled per user request: remove EQ and its shortcut
        e.preventDefault();
      } else if (e.key === 't' || e.key === 'T') {
        triggerHaptic('light');
        playModeWhoosh();
        const currentIdx = THEME_MODES.indexOf(visualizerMode);
        // Find next unlocked theme
        for (let i = 1; i <= THEME_MODES.length; i++) {
          const candidate = THEME_MODES[(currentIdx + i) % THEME_MODES.length];
          if (isThemeUnlocked(candidate)) {
            setVisualizerMode(candidate);
            break;
          }
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('next');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          nextTrack();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerHaptic('light');
        if (mode === 'spotify') {
          useSpotifyStore.getState().executePlaybackCommand('previous');
          setTimeout(() => useSpotifyStore.getState().pollCurrentlyPlaying(), 350);
        } else {
          prevTrack();
        }
      } else if (e.key === '[' || e.key === '{') {
        if (!isFeatureEntitledForCurrentIdentity('djFlowConsole')) return;
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        const player = usePlayerStore.getState();
        const delta = e.shiftKey ? -200 : -50;
        const newOffset = Math.max(-2000, Math.min(2000, player.syncOffsetMs + delta));
        player.setSyncOffsetMs(newOffset);
        triggerSyncToast(newOffset);
      } else if (e.key === ']' || e.key === '}') {
        if (!isFeatureEntitledForCurrentIdentity('djFlowConsole')) return;
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        const player = usePlayerStore.getState();
        const delta = e.shiftKey ? 200 : 50;
        const newOffset = Math.max(-2000, Math.min(2000, player.syncOffsetMs + delta));
        player.setSyncOffsetMs(newOffset);
        triggerSyncToast(newOffset);
      } else if (e.key === '\\' || e.key === '|') {
        if (!isFeatureEntitledForCurrentIdentity('djFlowConsole')) return;
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        const player = usePlayerStore.getState();
        player.setSyncOffsetMs(DEFAULT_SYNC_OFFSET_MS);
        triggerSyncToast(DEFAULT_SYNC_OFFSET_MS);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    const handleOpenShortcutsEvent = () => setIsShortcutsOpen(true);
    window.addEventListener('gatekeep:open-shortcuts', handleOpenShortcutsEvent);

    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('gatekeep:open-shortcuts', handleOpenShortcutsEvent);
    };
  }, [
    toggleHud,
    togglePlay,
    visualizerMode,
    setVisualizerMode,
    toggleFullscreen,
    isThemeUnlocked,
    mode,
    nextTrack,
    prevTrack,
    toggleSearchDrawer,
    toggleOledProtocol,
  ]);

  return (
    <>
      {/* Refined Fixed Top Navigation Grid */}
      <header className="fixed inset-x-0 top-0 z-40 select-none px-3 py-2.5 sm:px-8 sm:py-3 pointer-events-none flex items-center justify-between">
        {/* TOP LEFT: Brand — always visible */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          <div data-flora-hud="logo" className="h-9 flex items-center gap-1.5 sm:gap-2">
            <span className="winter-frost-logo text-[11px] sm:text-xs font-mono font-bold tracking-[0.25em] text-white leading-none">GATEKEEP.</span>
          </div>
        </div>

        {/* CENTER TOP: Unified Desktop Navigation Capsule (UNRELEASED · THEME · MUSIC) + Mobile Theme Capsule */}
        <div
          data-flora-hud="top-pill"
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 top-2.5 sm:top-3 z-50 transition-all duration-500 ease-out ${
            isHudVisible
              ? isHudDimmed
                ? 'opacity-25 hover:opacity-100 focus-within:opacity-100 scale-100'
                : 'opacity-100 scale-100'
              : 'opacity-0 scale-95 pointer-events-none'
          }`}
        >
          {/* Desktop unified navigation capsule (~42px) */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:inline-flex items-center h-[42px] rounded-full bg-[#090B10]/85 backdrop-blur-xl border border-white/15 shadow-[0_10px_32px_rgba(0,0,0,0.55)] winter-frost-subtle p-1 gap-0.5"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playMechanicalClick();
                setIsVaultOpen(true);
              }}
              tabIndex={isHudVisible ? 0 : -1}
              aria-label="Unreleased Archive"
              title="Unreleased Collection"
              aria-haspopup="dialog"
              className="h-full px-3.5 rounded-l-full rounded-r-lg flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#F28B99] bg-[#8F1D2C]/15 hover:bg-[#8F1D2C]/30 hover:text-white transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
            >
              <Archive size={13} strokeWidth={1.7} className="shrink-0" />
              <span>Unreleased</span>
            </button>

            <span aria-hidden="true" className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

            <InteractiveThemeCapsule embedded className="h-full" />

            <span aria-hidden="true" className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                toggleSearchDrawer();
              }}
              tabIndex={isHudVisible ? 0 : -1}
              aria-label="GATEKEEP Music Library"
              title="Music Library (/)"
              aria-haspopup="dialog"
              className="h-full px-3.5 rounded-r-full rounded-l-lg flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-neutral-100 hover:bg-white/[0.08] hover:text-white transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
            >
              <Music size={13} strokeWidth={1.7} className="shrink-0" />
              <span>Music</span>
            </button>
          </nav>

          {/* Mobile standalone centered theme capsule */}
          <div className="sm:hidden relative p-0.5 rounded-full ring-1 ring-white/15 bg-black/75 backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.3)] winter-frost-subtle">
            <InteractiveThemeCapsule />
          </div>
        </div>

        {/* TOP RIGHT: Single Profile Avatar OR Live Clock when HUD is hidden */}
        <div
          className={`pointer-events-auto flex items-center gap-1.5 sm:gap-2 transition-opacity duration-500 ease-out ${
            isHudVisible && isHudDimmed ? 'opacity-25 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {isHudVisible ? (
              <motion.div
                key="hud-profile"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center"
              >
                <ProfileButton />
              </motion.div>
            ) : (
              <motion.div
                key="hud-clock"
                initial={{ opacity: 0, scale: 0.92, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: -4 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                onClick={() => {
                  triggerHaptic('light');
                  toggleHud();
                }}
                className="select-none cursor-pointer"
                title="Click or press 'H' to show controls"
              >
                <HudClock />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Floating Dynamic Sync Offset Toast */}
      <AnimatePresence>
        {syncToast && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none"
          >
            <div className="relative flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-[#0A0C10]/95 border border-white/20 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.7)] winter-frost-subtle text-xs font-mono text-neutral-200">
              <span className={`w-2 h-2 rounded-full inline-block ${
                syncToast.offset === 0 ? 'bg-emerald-400 shadow-[0_0_8px_#10B981]' : syncToast.offset < 0 ? 'bg-amber-400 shadow-[0_0_8px_#F59E0B]' : 'bg-cyan-400 shadow-[0_0_8px_#06B6D4]'
              }`} />
              <span className="font-semibold text-neutral-300">SYNC OFFSET:</span>
              <span className={`font-bold ${
                syncToast.offset === 0 ? 'text-emerald-400' : syncToast.offset < 0 ? 'text-amber-400' : 'text-cyan-400'
              }`}>
                {syncToast.offset > 0 ? `+${syncToast.offset}ms` : `${syncToast.offset}ms`}
              </span>
              <span className="text-[10px] text-neutral-400">
                {syncToast.offset === 0 ? '(Default)' : syncToast.offset > 0 ? '(Earlier / Advance)' : '(Later / Delay)'}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom-Left Keyboard Shortcut Trigger (Large Desktop only so landscape phones stay clean) */}
      <div className={`hidden lg:block fixed bottom-3 left-6 z-30 pointer-events-auto transition-all duration-500 ease-out ${
        isHudVisible
          ? isHudDimmed
            ? 'opacity-25 hover:opacity-100 focus-within:opacity-100 scale-100'
            : 'opacity-100 scale-100'
          : 'opacity-0 scale-95 pointer-events-none'
      }`}>
        <button
          onClick={() => {
            triggerHaptic('light');
            setIsShortcutsOpen(true);
          }}
          className="group h-5 flex items-center gap-1.5 text-neutral-400 hover:text-white transition-colors cursor-pointer text-[10px] leading-none font-mono tracking-wider drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]"
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
        >
          <Command size={11} className="text-neutral-400 group-hover:text-white transition-colors" />
          <span className="hidden sm:inline">KEYS</span>
          <span className="text-neutral-500 group-hover:text-neutral-300 transition-colors">?</span>
        </button>
      </div>

      {/* Floating Bottom-Right Minimal Bento Up Next (Desktop) */}
      <UpNextBento />

      {/* Mobile-only Compact Centered Two-Section Capsule immediately above the Audio Controller */}
      <div
        className={`fixed inset-x-0 z-30 flex sm:hidden justify-center pointer-events-none transition-all duration-500 ease-out ${
          hasSelectedTrack
            ? 'bottom-[calc(7.65rem+env(safe-area-inset-bottom,0px))]'
            : 'bottom-[calc(5.15rem+env(safe-area-inset-bottom,0px))]'
        } ${
          isHudVisible
            ? isHudDimmed
              ? 'opacity-25 hover:opacity-100 focus-within:opacity-100 translate-y-0 scale-100'
              : 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-2 scale-95'
        }`}
      >
        <nav
          aria-label="Mobile navigation"
          className={`pointer-events-auto inline-flex items-center min-h-[44px] h-[44px] rounded-full bg-[#090B10]/85 backdrop-blur-xl border border-white/15 shadow-[0_8px_28px_rgba(0,0,0,0.6)] winter-frost-subtle p-1 gap-0.5 ${
            isHudVisible ? '' : 'pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              toggleSearchDrawer();
            }}
            className="h-full min-w-[44px] px-4 rounded-l-full rounded-r-lg flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-neutral-100 active:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
            title="GATEKEEP Music Library"
            aria-label="GATEKEEP Music Library"
            aria-haspopup="dialog"
          >
            <Music size={13} strokeWidth={1.7} className="shrink-0" />
            <span>Music</span>
          </button>

          <span aria-hidden="true" className="w-px h-4 bg-white/15 shrink-0" />

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              playMechanicalClick();
              setIsVaultOpen(true);
            }}
            className="h-full min-w-[44px] px-4 rounded-r-full rounded-l-lg flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#F28B99] bg-[#8F1D2C]/15 active:bg-[#8F1D2C]/35 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40"
            aria-label="Unreleased Archive"
            title="Unreleased Collection"
            aria-haspopup="dialog"
          >
            <Archive size={13} strokeWidth={1.7} className="shrink-0" />
            <span>Unreleased</span>
          </button>
        </nav>
      </div>

      {/* Keyboard Shortcuts Overlay Modal */}
      <KeyboardShortcutOverlay
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Secret Unreleased Vault Drawer */}
      <UnreleasedVaultDrawer
        isOpen={isVaultOpen}
        onClose={() => setIsVaultOpen(false)}
      />
    </>
  );
}

export default ControlBar;
