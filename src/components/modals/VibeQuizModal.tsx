'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Music, Share2, Check, ArrowRight, RotateCcw, X } from 'lucide-react';
import { ALL_DEMO_TRACKS, DemoTrack } from '@/data/demoTracks';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';

interface VibeQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface QuestionStep {
  title: string;
  subtitle: string;
  options: {
    trackId: string;
    label: string;
    sublabel: string;
    themeAffinity: VisualizerMode;
  }[];
}

const QUIZ_STEPS: QuestionStep[] = [
  {
    title: 'Step 1: Pick your late-night anthem',
    subtitle: 'Which frequency matches your 2 AM thoughts?',
    options: [
      {
        trackId: 'ps-2',
        label: 'NIGHTS LIKE THIS',
        sublabel: 'The Kid LAROI — Midnight heat',
        themeAffinity: 'thermal-flir',
      },
      {
        trackId: 'ps-15',
        label: 'Fade Into You',
        sublabel: 'Mazzy Star — Velvet melancholy',
        themeAffinity: 'void',
      },
      {
        trackId: 'ps-13',
        label: 'Daddy Issues',
        sublabel: 'The Neighbourhood — Analog drift',
        themeAffinity: 'xerox-89',
      },
      {
        trackId: 'ps-14',
        label: 'R U Mine?',
        sublabel: 'Arctic Monkeys — High-voltage riff',
        themeAffinity: 'riot-zone',
      },
    ],
  },
  {
    title: 'Step 2: Choose your visual dimension',
    subtitle: 'Where does your mind wander when music hits?',
    options: [
      {
        trackId: 'step2-1',
        label: 'Infrared Heat Vision',
        sublabel: 'Body warmth & audio frequencies',
        themeAffinity: 'thermal-flir',
      },
      {
        trackId: 'step2-2',
        label: 'Infinite Deep Space',
        sublabel: 'Floating through cosmic stars',
        themeAffinity: 'constellation',
      },
      {
        trackId: 'step2-3',
        label: 'Swiss Design Grid',
        sublabel: 'Clean, brutalist modernist type',
        themeAffinity: 'swiss-editorial',
      },
      {
        trackId: 'step2-4',
        label: 'Terminal Code Stream',
        sublabel: 'Cyberpunk monospace syntax',
        themeAffinity: 'js-terminal',
      },
    ],
  },
  {
    title: 'Step 3: Select your energy state',
    subtitle: 'How should the kinetic lyrics feel?',
    options: [
      {
        trackId: 'step3-1',
        label: 'Voxel Horizon & Twilight',
        sublabel: 'Nostalgic Minecraft sunset & living vistas',
        themeAffinity: 'overworld',
      },
      {
        trackId: 'step3-2',
        label: '3D Spatial Float',
        sublabel: 'Depth planes and turntable physics',
        themeAffinity: 'spotify-card-3d',
      },
      {
        trackId: 'step3-3',
        label: 'Analog Static & Grit',
        sublabel: '1-bit photocopier noise',
        themeAffinity: 'xerox-89',
      },
      {
        trackId: 'step3-4',
        label: 'Sub-Zero Dark Matter',
        sublabel: 'Minimalist silent void',
        themeAffinity: 'void',
      },
    ],
  },
];

export function VibeQuizModal({ isOpen, onClose }: VibeQuizModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [selectedAffinities, setSelectedAffinities] = useState<VisualizerMode[]>([]);
  const [resultTheme, setResultTheme] = useState<VisualizerMode | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [isSelfOpen, setIsSelfOpen] = useState(false);

  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const loadCustomTrack = usePlayerStore((s) => s.loadCustomTrack);
  const unlockTheme = useThemeUnlockStore((s) => s.unlockTheme);

  // Allow opening via global event
  React.useEffect(() => {
    const handleOpenEvent = () => setIsSelfOpen(true);
    window.addEventListener('gatekeep:open-vibe-quiz', handleOpenEvent);
    return () => window.removeEventListener('gatekeep:open-vibe-quiz', handleOpenEvent);
  }, []);

  const effectivelyOpen = isOpen || isSelfOpen;
  const handleClose = () => {
    setIsSelfOpen(false);
    onClose();
  };

  if (!effectivelyOpen) return null;

  const handleSelectOption = (affinity: VisualizerMode) => {
    triggerHaptic('light');
    playMechanicalClick();
    const updated = [...selectedAffinities, affinity];
    setSelectedAffinities(updated);

    if (currentStep < QUIZ_STEPS.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      // Calculate winner: most frequent affinity, or last selected
      const counts: Record<string, number> = {};
      updated.forEach((a) => {
        counts[a] = (counts[a] || 0) + 1;
      });
      let best = updated[updated.length - 1];
      let maxCount = 0;
      Object.entries(counts).forEach(([theme, count]) => {
        if (count > maxCount) {
          maxCount = count;
          best = theme as VisualizerMode;
        }
      });

      setResultTheme(best);
      unlockTheme(best);
      triggerHaptic('success');
    }
  };

  const handleReset = () => {
    setCurrentStep(0);
    setSelectedAffinities([]);
    setResultTheme(null);
    setCopiedShare(false);
  };

  const handleApplyAndPlay = async () => {
    if (!resultTheme) return;
    playModeWhoosh();
    triggerHaptic('medium');
    setVisualizerMode(resultTheme);

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('gatekeep_vibe_chosen', 'true');
    }

    const isAuthed = useSpotifyStore.getState().isAuthenticated;
    if (isAuthed) {
      usePlayerStore.getState().setMode('spotify');

      // Check if last played song is loaded; if not, query Spotify
      let currentTrack = usePlayerStore.getState().currentTrack;
      if (!currentTrack.id) {
        await useSpotifyStore.getState().fetchRecentlyPlayedTrack();
        currentTrack = usePlayerStore.getState().currentTrack;
      }

      // Try playing on Spotify
      const started = await useSpotifyStore.getState().executePlaybackCommand('play', currentTrack.spotifyUri);
      if (!started) {
        // Open the device launch guide so user can open Spotify on phone / web and press play
        useSpotifyStore.getState().openNoDeviceModal();
      }
    } else {
      // Pick a fitting demo track from ALL_DEMO_TRACKS
      const track = ALL_DEMO_TRACKS[Math.floor(Math.random() * ALL_DEMO_TRACKS.length)];
      if (track) {
        loadCustomTrack(track);
      }
    }

    handleClose();
    handleReset();
  };

  const handleShareVibe = async () => {
    if (!resultTheme) return;
    triggerHaptic('medium');
    const meta = getThemeMeta(resultTheme);
    const text = `I'm a ${meta?.name || 'GATEKEEP'} vibe 🔥 Synced kinetic lyrics at gatekeep.saumya.space — what's your vibe?`;
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://gatekeep.saumya.space';

    let shared = false;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'My GATEKEEP Vibe',
          text,
          url: shareUrl,
        });
        shared = true;
      } catch {
        shared = false;
      }
    }

    if (!shared && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(`${text} ${shareUrl}`);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const resultMeta = resultTheme ? getThemeMeta(resultTheme) : null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            playMechanicalClick();
            handleClose();
          }
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl select-none cursor-pointer"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative w-full max-w-lg bg-[#0A0C10] border border-white/15 rounded-3xl p-5 sm:p-7 shadow-2xl text-white overflow-hidden cursor-default"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                <Sparkles size={16} />
              </div>
              <div>
                <h3 className="text-base font-bold tracking-tight text-white flex items-center gap-2">
                  What's Your Vibe?
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                    AI Matcher
                  </span>
                </h3>
                <p className="text-xs font-mono text-neutral-400">3 quick choices to find your bespoke visualizer aesthetic</p>
              </div>
            </div>

            <button
              onClick={() => {
                playMechanicalClick();
                handleClose();
              }}
              className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Quiz in progress */}
          {!resultTheme ? (
            <div className="my-6">
              {/* Progress bar */}
              <div className="w-full h-1 bg-white/10 rounded-full mb-5 overflow-hidden">
                <div
                  className="h-full bg-purple-500 transition-all duration-300 rounded-full"
                  style={{ width: `${((currentStep + 1) / QUIZ_STEPS.length) * 100}%` }}
                />
              </div>

              <div className="mb-4">
                <span className="text-[10px] font-mono uppercase tracking-widest text-purple-400 font-bold">
                  {QUIZ_STEPS[currentStep].title}
                </span>
                <p className="text-sm font-semibold text-neutral-200 mt-0.5">
                  {QUIZ_STEPS[currentStep].subtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {QUIZ_STEPS[currentStep].options.map((opt) => (
                  <button
                    key={opt.trackId}
                    onClick={() => handleSelectOption(opt.themeAffinity)}
                    className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-purple-400/50 hover:bg-purple-500/10 text-left transition-all duration-150 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white group-hover:text-purple-300 transition-colors">
                        {opt.label}
                      </span>
                      <ArrowRight size={12} className="text-neutral-500 group-hover:text-purple-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <p className="text-[11px] font-mono text-neutral-400 leading-snug">
                      {opt.sublabel}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Result Screen */
            <div className="my-6 text-center">
              <div
                className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-3 border shadow-xl relative"
                style={{
                  backgroundColor: `${resultMeta?.accentColor}20`,
                  borderColor: `${resultMeta?.accentColor}50`,
                }}
              >
                <Sparkles size={24} style={{ color: resultMeta?.accentColor || '#1DB954' }} />
              </div>

              <span className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 font-bold">
                YOUR SIGNATURE VIBE
              </span>
              <h4 className="text-2xl font-black tracking-tight text-white mt-1 mb-2">
                {resultMeta?.name}
              </h4>
              <p className="text-xs text-neutral-300 max-w-sm mx-auto leading-relaxed mb-6 font-mono">
                {resultMeta?.tagline}
              </p>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                <button
                  onClick={handleApplyAndPlay}
                  className="w-full py-3 px-4 rounded-2xl bg-white text-black font-semibold text-xs tracking-wider uppercase font-mono shadow-[0_0_20px_rgba(255,255,255,0.2)] hover:bg-neutral-200 transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <Music size={14} />
                  <span>Apply Theme & Start Playing</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleShareVibe}
                    className="flex-1 py-2.5 px-4 rounded-2xl bg-white/[0.05] border border-white/10 hover:border-white/20 text-neutral-200 text-xs font-mono transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    {copiedShare ? <Check size={13} className="text-emerald-400" /> : <Share2 size={13} />}
                    <span>{copiedShare ? 'Vibe Link Copied!' : 'Share Your Vibe'}</span>
                  </button>

                  <button
                    onClick={handleReset}
                    className="p-2.5 rounded-2xl bg-white/[0.05] border border-white/10 hover:border-white/20 text-neutral-400 hover:text-white transition cursor-pointer"
                    title="Retake Quiz"
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
