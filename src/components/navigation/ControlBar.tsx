'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, THEME_MODES } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { useFullscreen } from '@/hooks/useFullscreen';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { VISUALIZER_THEMES, getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import {
  ChevronDown,
  HelpCircle,
  X,
  ExternalLink,
  Coffee,
  Palette,
  Sparkles,
  Lock,
  Command,
  Copy,
  Check,
  Video,
} from 'lucide-react';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import { KeyboardShortcutOverlay } from '@/components/overlays/KeyboardShortcutOverlay';
import { VibeQuizModal } from '@/components/modals/VibeQuizModal';

interface ControlBarProps {
  onOpenThemeSelector: () => void;
}

export function ControlBar({ onOpenThemeSelector }: ControlBarProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const toggleHud = usePlayerStore((s) => s.toggleHud);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const mode = usePlayerStore((s) => s.mode);

  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  // Theme unlocking
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  // Fullscreen
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  // Modals & Popovers
  const [activePopover, setActivePopover] = useState<'theme' | null>(null);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isVibeQuizOpen, setIsVibeQuizOpen] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);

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
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') {
          setActivePopover(null);
          setIsTutorialOpen(false);
          setIsShortcutsOpen(false);
          setIsVibeQuizOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        setActivePopover(null);
        setIsTutorialOpen(false);
        setIsShortcutsOpen(false);
        setIsVibeQuizOpen(false);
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
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        triggerHaptic('light');
        setIsShortcutsOpen((prev) => !prev);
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
  ]);

  return (
    <>
      {/* Refined Fixed Top Navigation Grid */}
      <header className="fixed inset-x-0 top-0 z-40 select-none px-3 py-2.5 sm:px-8 sm:py-4 pointer-events-none flex items-center justify-between">
        {/* TOP LEFT: Brand, Support, & Vibe Quiz */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="text-[11px] sm:text-xs font-mono font-bold tracking-[0.25em] text-white">GATEKEEP</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block shadow-[0_0_8px_#10B981]" />
          </div>

          <span className="text-white/20 font-mono text-xs select-none">/</span>

          {/* Vibe Quiz Launcher Button */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsVibeQuizOpen(true);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-full bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-[10px] sm:text-[11px] font-mono text-purple-300 hover:text-purple-200 transition cursor-pointer"
            title="What's Your Vibe? Mini Quiz"
          >
            <Sparkles size={11} className="text-purple-400 animate-pulse" />
            <span className="hidden xs:inline">Vibe Match</span>
          </button>

          {/* Support Link */}
          <a
            href="https://topmate.io/saumya_parekh/2408148"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center gap-1.5 text-[10px] sm:text-[11px] font-mono tracking-wider text-amber-300/80 hover:text-amber-200 transition-colors cursor-pointer group"
            title="Support GATEKEEP via UPI / Cards on Topmate"
          >
            <Coffee size={11} className="text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="underline decoration-amber-400/30 underline-offset-4 group-hover:decoration-amber-300">Support</span>
          </a>
        </div>

        {/* TOP RIGHT: Theme Selector, Spotify, Fullscreen & Instruments */}
        <div ref={containerRef} className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {/* Consolidated Theme Selector */}
          <div className="relative">
            <button
              onClick={() => {
                triggerHaptic('light');
                setActivePopover((prev) => (prev === 'theme' ? null : 'theme'));
              }}
              className={`flex items-center gap-1.5 sm:gap-2 h-7 sm:h-8 rounded-full border px-2 sm:px-3 text-[10px] font-mono transition-all duration-200 backdrop-blur-xl cursor-pointer ${
                activePopover === 'theme'
                  ? 'border-white/30 bg-white/10 text-white'
                  : 'border-white/10 bg-[#0A0C10]/70 text-neutral-300 hover:border-white/20 hover:text-white'
              }`}
              title="Select Visualizer Theme (shortcut: T)"
            >
              <Palette
                size={12}
                className="shrink-0"
                style={{ color: activeTheme?.accentColor || '#1DB954' }}
              />
              <span className="max-w-[65px] sm:max-w-[110px] truncate">{activeTheme?.name}</span>
              <ChevronDown size={10} className="text-neutral-400 shrink-0" />
            </button>

            {/* Quick Theme Dropdown */}
            <AnimatePresence>
              {activePopover === 'theme' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-white/15 bg-[#0C0D12]/95 p-2 shadow-2xl z-50 text-neutral-200 backdrop-blur-3xl"
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-neutral-400">
                      THEME ENGINE ({VISUALIZER_THEMES.length})
                    </span>
                    <button
                      onClick={() => {
                        setActivePopover(null);
                        onOpenThemeSelector();
                      }}
                      className="text-[9px] text-emerald-400 hover:underline cursor-pointer uppercase font-bold"
                    >
                      Gallery View
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-white/5">
                    {VISUALIZER_THEMES.map((theme) => {
                      const isSelected = theme.id === visualizerMode;
                      const unlocked = isThemeUnlocked(theme.id);
                      return (
                        <button
                          key={theme.id}
                          onClick={() => {
                            if (!unlocked) {
                              setActivePopover(null);
                              openUnlockModal(theme.id);
                            } else {
                              triggerHaptic('light');
                              playModeWhoosh();
                              setVisualizerMode(theme.id);
                              setActivePopover(null);
                            }
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer text-[10px] ${
                            isSelected
                              ? 'bg-white/10 text-white font-bold'
                              : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: theme.accentColor }}
                            />
                            <span className="truncate">{theme.name}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!unlocked ? (
                              <span className="flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                <Lock size={8} />
                                <span>SHARE</span>
                              </span>
                            ) : (
                              <span className="text-[8px] text-neutral-500 uppercase">{theme.category}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Spotify Connection Button */}
          <SpotifyLoginButton variant="compact" />

          {/* Shortcuts Icon */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsShortcutsOpen(true);
            }}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0A0C10]/70 hover:bg-white/10 border border-white/10 text-neutral-300 hover:text-white transition flex items-center justify-center cursor-pointer backdrop-blur-xl"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Command size={12} />
          </button>

          {/* Help / Guide Icon */}
          <button
            onClick={() => {
              triggerHaptic('light');
              setIsTutorialOpen(true);
            }}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0A0C10]/70 hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition flex items-center justify-center cursor-pointer backdrop-blur-xl"
            title="Spotify Connection Guide"
            aria-label="Spotify Guide"
          >
            <HelpCircle size={12} />
          </button>
        </div>
      </header>

      {/* Keyboard Shortcuts Overlay Modal */}
      <KeyboardShortcutOverlay
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* What's Your Vibe Modal */}
      <VibeQuizModal
        isOpen={isVibeQuizOpen}
        onClose={() => setIsVibeQuizOpen(false)}
      />

      {/* Tutorial Modal */}
      <AnimatePresence>
        {isTutorialOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl select-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-lg rounded-3xl border border-white/15 bg-[#0B0D12] p-6 sm:p-8 shadow-2xl text-white"
            >
              <div className="flex items-center justify-between pb-3.5 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                    <HelpCircle size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-white font-mono">How to Connect Spotify</h2>
                    <p className="text-xs text-neutral-400 font-mono">Quick setup &amp; developer guide</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsTutorialOpen(false)}
                  className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="my-5 space-y-4 max-h-[65vh] overflow-y-auto pr-1">
                {/* Method 1: Instant Connect */}
                <div className="space-y-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                    METHOD 1: ONE-CLICK CONNECT (EASIEST)
                  </span>
                  <div className="space-y-2">
                    <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                        1
                      </span>
                      <div className="text-xs">
                        <p className="font-semibold text-white">Click &ldquo;Connect with Spotify&rdquo;</p>
                        <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                          Tap the green Spotify button in the top bar. A secure Spotify authorization window opens.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                        2
                      </span>
                      <div className="text-xs">
                        <p className="font-semibold text-white">Approve Playback Access</p>
                        <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                          Log in and authorize read-only playback permissions so GATEKEEP can sync track time &amp; lyrics.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                        3
                      </span>
                      <div className="text-xs">
                        <p className="font-semibold text-white">Play on Any Spotify Device</p>
                        <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                          Start any track on your phone, desktop app, or web. GATEKEEP mirrors lyrics and visuals at 60fps!
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Method 2: Custom Developer App */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-cyan-400">
                      METHOD 2: CUSTOM SPOTIFY DEVELOPER APP
                    </span>
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-mono text-cyan-300 hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open Dashboard</span>
                      <ExternalLink size={10} />
                    </a>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3 text-xs">
                    <div>
                      <p className="text-neutral-300 text-[11px] leading-relaxed">
                        1. In Spotify Developer Dashboard, go to your App &rarr; <b>Settings</b>.
                      </p>
                      <p className="text-neutral-300 text-[11px] leading-relaxed mt-1">
                        2. Under <b>Redirect URIs</b>, add the URI below:
                      </p>
                    </div>

                    {/* Copy Box: Production URI */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-1.5 border border-white/10 font-mono text-[11px]">
                        <span className="truncate mr-2 text-neutral-300 select-all">
                          https://gatekeep.saumya.space/api/auth/callback/spotify
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText('https://gatekeep.saumya.space/api/auth/callback/spotify');
                            setCopiedUri(true);
                            triggerHaptic('light');
                            setTimeout(() => setCopiedUri(false), 2000);
                          }}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-sans text-xs transition cursor-pointer shrink-0"
                        >
                          {copiedUri ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                          <span>{copiedUri ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-neutral-400 text-[11px] leading-relaxed">
                      3. Copy your <b>Client ID</b> and paste it into GATEKEEP Settings &rarr; <i>Developer Settings</i>.
                    </p>
                  </div>
                </div>

                {/* Video & Photo Tutorial Placeholder */}
                <div className="p-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                    <Video size={15} />
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400">
                    <span className="text-neutral-200 font-semibold block">Visual Walkthrough Coming Soon</span>
                    Step-by-step video &amp; screenshots will be available right here.
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <button
                  onClick={() => {
                    setIsTutorialOpen(false);
                    openSetupModal();
                  }}
                  className="text-xs font-mono text-emerald-400 hover:text-emerald-300 transition flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Connect Settings</span>
                  <ExternalLink size={12} />
                </button>

                <button
                  onClick={() => setIsTutorialOpen(false)}
                  className="px-5 py-2 rounded-full bg-white text-black text-xs font-semibold font-mono uppercase tracking-wider hover:bg-neutral-200 transition cursor-pointer"
                >
                  Got It
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export default ControlBar;
