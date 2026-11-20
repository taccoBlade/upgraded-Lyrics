'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { initiateSpotifyLogin, getRedirectUri, getStoredClientId } from '@/lib/spotifyAuth';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import {
  X,
  Key,
  Copy,
  Check,
  ShieldCheck,
  LogOut,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Play,
} from 'lucide-react';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';

interface SpotifySetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    number: 1,
    title: 'Open Dashboard & Click "Create app"',
    instruction:
      'Log into the Spotify Developer Dashboard with your Spotify Premium account, then click the purple "Create app" button in the top right.',
    imageSrc: '/tutorial/step-1.png',
    imageAlt: 'Click Create App in Spotify Developer Dashboard',
    action: {
      type: 'link' as const,
      label: 'Open Spotify Developer Dashboard',
      url: 'https://developer.spotify.com/dashboard',
    },
  },
  {
    number: 2,
    title: 'Fill in App Name & Description',
    instruction:
      'Type GATEKEEP for App name, and COOL-LYRICS for App description (or anything you like!).',
    imageSrc: '/tutorial/step-2.png',
    imageAlt: 'Fill in App name and App description',
  },
  {
    number: 3,
    title: 'Add Redirect URI & Click "Add"',
    instruction:
      'Copy this link, paste it into the "Redirect URIs" box, and click the purple "Add" button:',
    imageSrc: '/tutorial/step-3.png',
    secondaryImageSrc: '/tutorial/step-3-after.png',
    imageAlt: 'Paste Redirect URI and click Add',
  },
  {
    number: 4,
    title: 'Agree to Terms & Click "Save"',
    instruction:
      'Scroll to the bottom, check the Spotify Developer Terms agreement box, and click the purple "Save" button.',
    imageSrc: '/tutorial/step-4.png',
    imageAlt: 'Check terms agreement box and click Save',
  },
  {
    number: 5,
    title: 'Copy Your Client ID & Connect!',
    instruction:
      'In Basic Information, click the copy icon next to your Client ID, then paste it below to launch!',
    imageSrc: '/tutorial/step-5.png',
    imageAlt: 'Copy 32-character Client ID',
  },
];

export function SpotifySetupModal({ isOpen, onClose }: SpotifySetupModalProps) {
  const clientId = useSpotifyStore((s) => s.clientId);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const saveClientId = useSpotifyStore((s) => s.saveClientId);
  const logout = useSpotifyStore((s) => s.logout);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const selectDemoTrack = usePlayerStore((s) => s.selectDemoTrack);

  const [inputVal, setInputVal] = useState(clientId || (typeof window !== 'undefined' ? getStoredClientId() : ''));
  const [copiedUri, setCopiedUri] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [redirectUri, setRedirectUri] = useState('http://127.0.0.1:3000/callback');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setRedirectUri(getRedirectUri());
    }
  }, []);

  useEffect(() => {
    const currentId = clientId || getStoredClientId();
    if (currentId) {
      setInputVal(currentId);
    }
  }, [clientId]);

  const handleCopyUri = () => {
    navigator.clipboard.writeText(redirectUri);
    setCopiedUri(true);
    triggerHaptic('light');
    playMechanicalClick();
    setTimeout(() => setCopiedUri(false), 2000);
  };

  const handleCustomConnect = async () => {
    triggerHaptic('medium');
    playModeWhoosh();
    setIsSubmitting(true);
    const trimmed = inputVal.trim();
    if (!trimmed) {
      setError('Please paste your 32-character Spotify Client ID first.');
      setIsSubmitting(false);
      return;
    }

    saveClientId(trimmed);
    setVisualizerMode('constellation');

    try {
      await initiateSpotifyLogin(trimmed);
    } catch (err: any) {
      setError(err.message || 'Failed to initiate Spotify login');
      setIsSubmitting(false);
    }
  };

  const handleLaunchDemo = () => {
    triggerHaptic('medium');
    playMechanicalClick();
    selectDemoTrack(0);
    setVisualizerMode('constellation');
    onClose();
  };

  const handleDisconnect = () => {
    triggerHaptic('medium');
    playMechanicalClick();
    logout();
    onClose();
  };

  if (!isOpen) return null;

  const currentStep = STEPS[activeStep - 1];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-2xl animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-xl max-h-[92vh] rounded-3xl bg-[#090A0F] border border-white/15 shadow-[0_25px_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col">
        {/* Subtle Ambient Glow */}
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-emerald-500/10 blur-[90px] pointer-events-none" />

        {/* Clean Header Bar */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 relative z-10 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center text-[#1DB954]">
              <SpotifyBrandIcon className="w-5 h-5" fill="#1DB954" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">
                  {isAuthenticated ? 'Live Sync Active' : 'Spotify Setup Guide'}
                </h2>
                <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                  Premium
                </span>
              </div>
              {!isAuthenticated && (
                <p className="text-[11px] text-neutral-400 font-mono">
                  Step {activeStep} of 5
                </p>
              )}
            </div>
          </div>
          <button
            onClick={() => {
              playMechanicalClick();
              onClose();
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* 5-Step Progress Bar (Only shown during setup) */}
        {!isAuthenticated && (
          <div className="px-6 relative z-10 shrink-0">
            <div className="grid grid-cols-5 gap-1.5 py-1">
              {STEPS.map((step) => {
                const isPast = step.number < activeStep;
                const isCurrent = step.number === activeStep;
                return (
                  <button
                    key={step.number}
                    type="button"
                    onClick={() => {
                      playMechanicalClick();
                      setActiveStep(step.number);
                    }}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                        : isPast
                        ? 'bg-emerald-500/50'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                    title={`Step ${step.number}: ${step.title}`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 relative z-10 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-white/20 [&::-webkit-scrollbar-thumb]:rounded-full">
          {isAuthenticated ? (
            /* Connected State */
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center space-x-3.5">
                <ShieldCheck size={28} className="text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-300">Live Sync Active</p>
                  <p className="text-xs text-emerald-200/80 leading-relaxed mt-0.5">
                    GATEKEEP is connected to your Spotify Premium account, streaming real-time synchronized lyrics at 60fps.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={handleDisconnect}
                  className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-mono font-semibold border border-red-500/25 transition-colors cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Disconnect</span>
                </button>

                <button
                  onClick={() => {
                    playMechanicalClick();
                    onClose();
                  }}
                  className="px-5 py-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors cursor-pointer font-mono uppercase tracking-wider"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Single Visual Step Slide */
            <div className="space-y-3.5">
              {/* Error Banner */}
              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-mono flex items-center gap-2">
                  <AlertCircle size={15} className="text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Step Title & Simple Instruction */}
              <div>
                <h3 className="text-base font-bold text-white mb-1">
                  {currentStep.title}
                </h3>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  {currentStep.instruction}
                </p>
              </div>

              {/* Step 1 Action Button */}
              {currentStep.number === 1 && (
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => playMechanicalClick()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs font-mono transition-all shadow-[0_0_15px_rgba(29,185,84,0.3)] cursor-pointer"
                >
                  <SpotifyBrandIcon className="w-4 h-4" fill="#000000" />
                  <span>Open Spotify Dashboard</span>
                  <ExternalLink size={13} />
                </a>
              )}

              {/* Step 3 Copy URI Box */}
              {currentStep.number === 3 && (
                <div className="flex items-center justify-between bg-black/80 rounded-xl px-3 py-2 border border-emerald-500/30 font-mono text-xs">
                  <span className="text-emerald-300 font-semibold select-all truncate mr-2">
                    {redirectUri}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-bold text-xs transition cursor-pointer shrink-0 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                  >
                    {copiedUri ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedUri ? 'Copied! ✓' : 'Copy URI'}</span>
                  </button>
                </div>
              )}

              {/* Step Hero Screenshot */}
              <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-black/80 shadow-lg">
                <img
                  src={currentStep.imageSrc}
                  alt={currentStep.imageAlt}
                  className="w-full object-contain max-h-60 sm:max-h-64"
                  loading="eager"
                />
              </div>

              {/* Step 3 After Image */}
              {currentStep.secondaryImageSrc && (
                <div className="space-y-1">
                  <span className="text-[10px] font-mono text-neutral-400">
                    After clicking &quot;Add&quot;, you will see it confirmed here:
                  </span>
                  <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-black/80 shadow-lg">
                    <img
                      src={currentStep.secondaryImageSrc}
                      alt="Redirect URI added"
                      className="w-full object-contain max-h-48"
                      loading="eager"
                    />
                  </div>
                </div>
              )}

              {/* Step 5 Direct Input & Connect */}
              {currentStep.number === 5 && (
                <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/15 space-y-2.5 mt-2">
                  <label className="text-xs font-semibold text-white font-mono flex items-center gap-1.5">
                    <Key size={13} className="text-emerald-400" />
                    <span>Paste Your 32-Character Client ID:</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={inputVal}
                      onChange={(e) => {
                        setInputVal(e.target.value);
                        setError(null);
                      }}
                      placeholder="e.g. d34e3ccc73914f0c8a1462f2520a66c2"
                      className="flex-1 px-3.5 py-2.5 bg-black/80 border border-white/20 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleCustomConnect}
                      disabled={isSubmitting}
                      className="flex items-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs font-mono uppercase tracking-wider shadow-[0_0_15px_rgba(16,185,129,0.35)] transition cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <Key size={13} />
                      <span>{isSubmitting ? 'Connecting…' : 'Connect & Launch'}</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Step Navigation Footer */}
        {!isAuthenticated && (
          <div className="px-6 py-4 border-t border-white/10 bg-[#06070B] relative z-10 flex items-center justify-between shrink-0">
            {activeStep > 1 ? (
              <button
                type="button"
                onClick={() => {
                  playMechanicalClick();
                  setActiveStep(activeStep - 1);
                }}
                className="flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-mono transition cursor-pointer"
              >
                <ArrowLeft size={13} />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLaunchDemo}
                className="text-neutral-500 hover:text-neutral-300 text-[11px] font-mono transition inline-flex items-center gap-1 cursor-pointer"
              >
                <Play size={10} />
                <span>Try Demo Mode</span>
              </button>
            )}

            {/* Quick Skip or Step Controls */}
            {activeStep < 5 ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick();
                    setActiveStep(5);
                  }}
                  className="text-neutral-500 hover:text-neutral-300 text-[11px] font-mono underline transition cursor-pointer"
                >
                  I already have Client ID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick();
                    setActiveStep(activeStep + 1);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs font-mono uppercase tracking-wider transition cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                >
                  <span>Next Step</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleLaunchDemo}
                className="text-neutral-500 hover:text-neutral-300 text-[11px] font-mono transition inline-flex items-center gap-1 cursor-pointer"
              >
                <Play size={10} />
                <span>Explore in Demo Mode</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default SpotifySetupModal;
