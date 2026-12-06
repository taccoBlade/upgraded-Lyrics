'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, THEME_MODES, DEFAULT_SYNC_OFFSET_MS } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import {
  ChevronDown,
  X,
  Coffee,
  Palette,
  Sparkles,
  Lock,
  Command,
  Music,
  SlidersHorizontal,
  Archive,
  Snowflake,
} from 'lucide-react';
import { ProfileButton } from '@/components/modals/LoginGateModal';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KeyboardShortcutOverlay } from '@/components/overlays/KeyboardShortcutOverlay';
import { InteractiveThemeCapsule } from '@/components/navigation/InteractiveThemeCapsule';
import { UnreleasedVaultDrawer } from '@/components/catalog/UnreleasedVaultDrawer';
import { AmbientUnderglow } from '@/components/AmbientUnderglow';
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
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const toggleSearchDrawer = usePlayerStore((s) => s.toggleSearchDrawer);
  const isSoundLabOpen = usePlayerStore((s) => s.isSoundLabOpen);
  const toggleSoundLab = usePlayerStore((s) => s.toggleSoundLab);
  const toggleOledProtocol = usePlayerStore((s) => s.toggleOledProtocol);
  const isOledProtocol = usePlayerStore((s) => s.isOledProtocol);
  const isSnowVisible = usePlayerStore((s) => s.isSnowVisible);
  const toggleSnow = usePlayerStore((s) => s.toggleSnow);
  const eqBandsDb = usePlayerStore((s) => s.eqBandsDb);
  const preampGainDb = usePlayerStore((s) => s.preampGainDb);
  const stereoBalance = usePlayerStore((s) => s.stereoBalance);
  const isMono = usePlayerStore((s) => s.isMono);
  const isDspModified =
    eqBandsDb.some((g) => g !== 0) || preampGainDb !== 0 || stereoBalance !== 0 || isMono;

  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  // Theme unlocking
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  // Fullscreen
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  // Modals & Popovers
  const [activePopover, setActivePopover] = useState<'theme' | null>(null);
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

  const activeTheme = getThemeMeta(visualizerMode);

  // Handle outside click & Keyboard Shortcuts
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        if (e.key === 'Escape') {
          setActivePopover(null);
          setIsShortcutsOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        setActivePopover(null);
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
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        const player = usePlayerStore.getState();
        const delta = e.shiftKey ? -200 : -50;
        const newOffset = Math.max(-2000, Math.min(2000, player.syncOffsetMs + delta));
        player.setSyncOffsetMs(newOffset);
        triggerSyncToast(newOffset);
      } else if (e.key === ']' || e.key === '}') {
        e.preventDefault();
        triggerHaptic('light');
        playMechanicalClick();
        const player = usePlayerStore.getState();
        const delta = e.shiftKey ? 200 : 50;
        const newOffset = Math.max(-2000, Math.min(2000, player.syncOffsetMs + delta));
        player.setSyncOffsetMs(newOffset);
        triggerSyncToast(newOffset);
      } else if (e.key === '\\' || e.key === '|') {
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
    toggleSoundLab,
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

        {/* CENTER TOP: Theme Capsule (always centered) + Vault & Search (Desktop) */}
        <div
          data-flora-hud="top-pill"
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-2.5 sm:top-3 z-50"
        >
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => {
              triggerHaptic('light');
              playMechanicalClick();
              setIsVaultOpen(true);
            }} className={`relative hidden sm:flex items-center justify-center h-9 w-9 rounded-full text-red-200/90 bg-black/75 backdrop-blur-md ring-1 ring-red-500/25 shadow-[0_0_16px_rgba(239,68,68,0.14)] winter-frost-subtle hover:text-white hover:ring-red-400/45 hover:shadow-[0_0_20px_rgba(239,68,68,0.25)] transition-all duration-500 ease-out ${
              isHudVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
            }`}
              aria-label="Unreleased Vault" title="Unreleased Vault" aria-haspopup="dialog" tabIndex={isHudVisible ? 0 : -1}>
              <Archive size={16} strokeWidth={1.6} />
              <AmbientUnderglow insetClass="inset-x-1" lineInsetClass="inset-x-2" subtle crimson />
            </button>

            <div className="relative group p-0.5 rounded-full ring-1 ring-white/15 bg-black/75 backdrop-blur-md shadow-[0_2px_8px_rgba(0,0,0,0.3)] winter-frost-subtle">
              <InteractiveThemeCapsule />
              <AmbientUnderglow insetClass="inset-x-3" lineInsetClass="inset-x-5" />
            </div>

              <button type="button" onClick={() => { triggerHaptic('light'); toggleSearchDrawer(); }}
                className={`relative hidden sm:flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full text-neutral-200 bg-black/75 backdrop-blur-md ring-1 ring-white/15 shadow-[0_0_16px_rgba(255,255,255,0.06)] winter-frost-subtle hover:text-white hover:ring-white/30 hover:shadow-[0_0_20px_rgba(255,255,255,0.12)] transition-all duration-500 ease-out cursor-pointer ${
                  isHudVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
                }`}
                title="Frequencies (/)" aria-label="Search Online Catalog" aria-haspopup="dialog" tabIndex={isHudVisible ? 0 : -1}>
                <Music size={14} strokeWidth={1.7} className="shrink-0" />
                <span aria-hidden="true" className="text-neutral-400">·</span>
                <span className="text-[11px] font-mono font-semibold tracking-wider uppercase">Music</span>
                <AmbientUnderglow insetClass="inset-x-2" lineInsetClass="inset-x-3" />
              </button>
          </div>
        </div>

        {/* TOP RIGHT: Spotify Connection OR Live Clock when HUD is hidden */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <AnimatePresence mode="wait">
            {isHudVisible ? (
              <motion.div
                key="hud-spotify-login"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center gap-1.5 sm:gap-2"
              >
                {/* Spotify Connection Button */}
                <ProfileButton />
                <SpotifyLoginButton variant="compact" />

                {/* Toggle Sound Lab (Sound Lab & EQ removed per user request) */}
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

      {/* Top-Right Seasonal Snow Toggle Pill */}
      {isHudVisible && visualizerMode !== 'overworld' && !isOledProtocol && (
        <div className="fixed top-[3.15rem] right-3 sm:top-[3.9rem] sm:right-8 z-30 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              playMechanicalClick();
              toggleSnow();
            }}
            aria-label={isSnowVisible ? 'Hide seasonal snow' : 'Show seasonal snow'}
            aria-pressed={isSnowVisible}
            title={isSnowVisible ? 'Hide snow' : 'Show snow'}
            className={`relative flex items-center gap-1.5 px-3 py-1 rounded-full border backdrop-blur-xl text-[11px] font-medium tracking-tight transition-all duration-300 cursor-pointer winter-frost-subtle ${
              isSnowVisible
                ? 'bg-[#10131A]/75 border-white/15 text-neutral-200 hover:text-white hover:border-sky-200/35 shadow-[0_6px_22px_rgba(0,0,0,0.45)]'
                : 'bg-black/55 border-white/10 text-neutral-400 opacity-65 hover:opacity-100 hover:text-white hover:border-white/25'
            }`}
          >
            {isSnowVisible ? (
              <>
                <span>Hide snow</span>
                <X size={11} strokeWidth={2} className="text-neutral-400" />
              </>
            ) : (
              <>
                <Snowflake size={11} strokeWidth={1.8} className="text-sky-200/80" />
                <span>Snow</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Floating Bottom-Left Keyboard Shortcut Trigger (Desktop only) */}
      <div className={`hidden sm:block fixed bottom-3 left-8 z-30 pointer-events-auto transition-all duration-300 ${
        isHudVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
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

      {/* Mobile-only Bottom-Right Vault & Music Controls above the Audio Controller */}
      <div
        className={`fixed bottom-[6.5rem] right-3 z-30 flex sm:hidden items-center gap-1.5 pointer-events-auto transition-all duration-300 ${
          isHudVisible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            playMechanicalClick();
            setIsVaultOpen(true);
          }}
          className="relative flex items-center justify-center h-7 w-7 rounded-full text-red-200/90 bg-black/75 backdrop-blur-md ring-1 ring-red-500/25 shadow-[0_0_16px_rgba(239,68,68,0.14)] winter-frost-subtle hover:text-white hover:ring-red-400/45 transition-all duration-200"
          aria-label="Unreleased Vault"
          title="Unreleased Vault"
          aria-haspopup="dialog"
        >
          <Archive size={13} strokeWidth={1.6} />
          <AmbientUnderglow insetClass="inset-x-1" lineInsetClass="inset-x-2" subtle crimson />
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            toggleSearchDrawer();
          }}
          className="relative flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-full text-neutral-200 bg-black/75 backdrop-blur-md ring-1 ring-white/15 shadow-[0_0_16px_rgba(255,255,255,0.06)] winter-frost-subtle hover:text-white hover:ring-white/30 transition-all duration-200"
          title="Frequencies (/)"
          aria-label="Search Online Catalog"
          aria-haspopup="dialog"
        >
          <Music size={12} strokeWidth={1.7} className="shrink-0" />
          <span aria-hidden="true" className="text-neutral-400">·</span>
          <span className="text-[10px] font-mono font-semibold tracking-wider uppercase">Music</span>
          <AmbientUnderglow insetClass="inset-x-2" lineInsetClass="inset-x-3" />
        </button>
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
