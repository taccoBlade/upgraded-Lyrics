'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { initiateSpotifyLogin, getRedirectUri } from '@/lib/spotifyAuth';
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
  Sparkles,
  HelpCircle,
  LayoutList,
  Layers,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';

interface SpotifySetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface StepItem {
  number: number;
  title: string;
  badge: string;
  instruction: string;
  callout: string;
  imageSrc: string;
  imageAlt: string;
  secondaryImageSrc?: string;
  secondaryImageAlt?: string;
}

const STEPS: StepItem[] = [
  {
    number: 1,
    title: 'Open Dashboard & Click "Create app"',
    badge: '1. Dashboard',
    instruction:
      'Log into the Spotify Developer Dashboard with your standard Spotify account, then click the purple "Create app" button in the top right.',
    callout: 'Look for the bright purple [Create app] button in the upper right.',
    imageSrc: '/tutorial/step-1.png',
    imageAlt: 'Spotify Developer Dashboard with Create App button',
  },
  {
    number: 2,
    title: 'Name Your App',
    badge: '2. App Details',
    instruction:
      'Type GATEKEEP for the App name, and COOL-LYRICS for the App description (or any name you like!).',
    callout: 'App name: GATEKEEP • App description: COOL-LYRICS',
    imageSrc: '/tutorial/step-2.png',
    imageAlt: 'Fill in App name and App description',
  },
  {
    number: 3,
    title: 'Add Redirect URI & Click "Add"',
    badge: '3. Redirect URI',
    instruction:
      'Paste https://gatekeep.saumya.space/callback into the Redirect URIs field and click the purple "Add" button so it appears in your list.',
    callout: 'IMPORTANT: You must click the purple [Add] button after pasting!',
    imageSrc: '/tutorial/step-3.png',
    imageAlt: 'Enter Redirect URI and click Add',
    secondaryImageSrc: '/tutorial/step-3-after.png',
    secondaryImageAlt: 'Redirect URI confirmed in the list with Remove button',
  },
  {
    number: 4,
    title: 'Agree to Terms & Click "Save"',
    badge: '4. Terms & Save',
    instruction:
      'Scroll to the bottom, check the box "I understand and agree with Spotify\'s Developer Terms of Service", then click the purple "Save" button.',
    callout: 'Check the agreement box, then click [Save].',
    imageSrc: '/tutorial/step-4.png',
    imageAlt: 'Agree to terms and click Save button',
  },
  {
    number: 5,
    title: 'Copy Client ID & Paste Below',
    badge: '5. Copy Client ID',
    instruction:
      'In the Basic Information tab, copy your 32-character Client ID. Paste it into the box below and click Connect!',
    callout: 'Click the copy icon next to your Client ID, then paste it below.',
    imageSrc: '/tutorial/step-5.png',
    imageAlt: 'Copy 32-character Client ID from Basic Information',
  },
];

export function SpotifySetupModal({ isOpen, onClose }: SpotifySetupModalProps) {
  const clientId = useSpotifyStore((s) => s.clientId);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const saveClientId = useSpotifyStore((s) => s.saveClientId);
  const logout = useSpotifyStore((s) => s.logout);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const [inputVal, setInputVal] = useState(clientId);
  const [copiedUri, setCopiedUri] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(1);
  const [viewMode, setViewMode] = useState<'stepper' | 'all'>('stepper');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setInputVal(clientId);
  }, [clientId]);

  // Production Redirect URI strictly as required by Spotify PKCE OAuth
  const officialRedirectUri = 'https://gatekeep.saumya.space/callback';
  
  // Local fallback detection if developing locally
  const isLocalDev =
    typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
  const localRedirectUri = 'http://127.0.0.1:3000/callback';

  const handleCopyUri = (uri: string) => {
    navigator.clipboard.writeText(uri);
    setCopiedUri(true);
    triggerHaptic('light');
    playMechanicalClick();
    setTimeout(() => setCopiedUri(false), 2200);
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

  const handleDisconnect = () => {
    triggerHaptic('medium');
    playMechanicalClick();
    logout();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-2xl animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-2xl max-h-[92vh] rounded-3xl bg-[#08090E]/95 border border-white/15 shadow-[0_25px_80px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col">
        {/* Subtle Ambient Glow */}
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-emerald-500/15 blur-[90px] pointer-events-none" />

        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 sm:px-7 pt-5 pb-3 border-b border-white/10 relative z-10 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center text-[#1DB954] shadow-[0_0_20px_rgba(29,185,84,0.3)]">
              <SpotifyBrandIcon className="w-5 h-5" fill="#1DB954" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Spotify Setup Guide
                </h2>
                <span className="text-[9px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                  {isAuthenticated ? 'Connected' : 'Simple 5-Step Setup'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 font-mono">
                Stream synced lyrics &amp; visualizer state
              </p>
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-4 space-y-4 relative z-10 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-white/20 [&::-webkit-scrollbar-thumb]:rounded-full">
          {isAuthenticated ? (
            /* Connected State */
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center space-x-3.5">
                <ShieldCheck size={28} className="text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-300">Live Sync Active</p>
                  <p className="text-xs text-emerald-200/80 leading-relaxed mt-0.5">
                    GATEKEEP is connected to your Spotify account, streaming real-time synchronized lyrics at 60fps.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={handleDisconnect}
                  className="flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-mono font-semibold border border-red-500/25 transition-colors cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Disconnect Account</span>
                </button>

                <button
                  onClick={() => {
                    playMechanicalClick();
                    onClose();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors cursor-pointer font-mono uppercase tracking-wider"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Direct 5-Step Visual Onboarding Experience */
            <>
              {/* Error Banner */}
              {error && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 font-mono flex items-center gap-2">
                  <AlertCircle size={15} className="text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* UNMISSABLE SPOTIFY DEVELOPER DASHBOARD ACTION BUTTON */}
              <a
                href="https://developer.spotify.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => playMechanicalClick()}
                className="group flex items-center justify-between p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 via-[#1DB954]/25 to-emerald-600/15 border-2 border-emerald-500/60 hover:border-emerald-400 shadow-[0_0_30px_rgba(29,185,84,0.25)] hover:shadow-[0_0_40px_rgba(29,185,84,0.45)] transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#1DB954] flex items-center justify-center text-black font-black shadow-lg group-hover:scale-105 transition-transform">
                    <SpotifyBrandIcon className="w-5 h-5" fill="#000000" />
                  </div>
                  <div className="text-left">
                    <div className="flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-white group-hover:text-emerald-300 transition-colors">
                        1. Open Spotify Developer Dashboard
                      </span>
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-400 text-black font-bold uppercase tracking-wider">
                        Click Here
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-300">
                      developer.spotify.com/dashboard &bull; Opens in a new tab
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-black text-xs font-mono font-bold group-hover:bg-emerald-400 transition-all shrink-0 shadow-md">
                  <span>Open</span>
                  <ExternalLink size={13} />
                </div>
              </a>

              {/* View Mode & Step Navigation Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                  {STEPS.map((step) => {
                    const isActive = activeStep === step.number;
                    return (
                      <button
                        key={step.number}
                        type="button"
                        onClick={() => {
                          playMechanicalClick();
                          triggerHaptic('light');
                          setActiveStep(step.number);
                          if (viewMode !== 'stepper') setViewMode('stepper');
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer shrink-0 ${
                          isActive && viewMode === 'stepper'
                            ? 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)]'
                            : 'bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10 border border-white/5'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] bg-black/20">
                          {step.number}
                        </span>
                        <span className="hidden sm:inline">{step.badge}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      playMechanicalClick();
                      setViewMode(viewMode === 'stepper' ? 'all' : 'stepper');
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white text-[11px] font-mono border border-white/5 transition cursor-pointer"
                  >
                    {viewMode === 'stepper' ? (
                      <>
                        <LayoutList size={12} />
                        <span>View All Steps</span>
                      </>
                    ) : (
                      <>
                        <Layers size={12} />
                        <span>Step-by-Step</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* STEP CONTENT CONTAINER */}
              {viewMode === 'stepper' ? (
                /* Stepper Single View */
                (() => {
                  const currentStep = STEPS[activeStep - 1];
                  return (
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3.5">
                      {/* Step Header */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-mono font-bold text-xs">
                            {currentStep.number}
                          </span>
                          <h3 className="text-sm sm:text-base font-bold text-white">
                            {currentStep.title}
                          </h3>
                        </div>
                        <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                          Step {currentStep.number} of {STEPS.length}
                        </span>
                      </div>

                      {/* Instruction & Callout */}
                      <p className="text-xs text-neutral-200 leading-relaxed">
                        {currentStep.instruction}
                      </p>

                      <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300 font-mono flex items-center gap-2">
                        <Sparkles size={14} className="text-emerald-400 shrink-0" />
                        <span>{currentStep.callout}</span>
                      </div>

                      {/* Dedicated Step 3 Copy URI Box */}
                      {currentStep.number === 3 && (
                        <div className="p-3 rounded-xl bg-black/60 border border-white/15 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="text-neutral-400">Copy this exact Redirect URI:</span>
                            <span className="text-[10px] text-emerald-400 uppercase font-bold tracking-wider">
                              Required
                            </span>
                          </div>
                          <div className="flex items-center justify-between bg-black/90 rounded-lg px-3 py-2 border border-emerald-500/30 font-mono text-xs">
                            <span className="text-emerald-300 font-semibold select-all truncate mr-2">
                              {officialRedirectUri}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyUri(officialRedirectUri)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-bold text-xs transition cursor-pointer shrink-0 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                            >
                              {copiedUri ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedUri ? 'Copied! ✓' : 'Copy URI'}</span>
                            </button>
                          </div>
                          {isLocalDev && (
                            <div className="pt-1 flex items-center justify-between text-[10px] font-mono text-neutral-400">
                              <span>For local dev:</span>
                              <button
                                type="button"
                                onClick={() => handleCopyUri(localRedirectUri)}
                                className="text-neutral-300 hover:text-white underline cursor-pointer"
                              >
                                {localRedirectUri} (Copy)
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Screenshot Preview */}
                      <div className="space-y-2">
                        <div className="relative rounded-xl overflow-hidden border border-white/15 bg-black/80 shadow-md">
                          <img
                            src={currentStep.imageSrc}
                            alt={currentStep.imageAlt}
                            className="w-full object-contain max-h-56 sm:max-h-64"
                            loading="eager"
                          />
                        </div>

                        {/* Secondary After Screenshot for Step 3 */}
                        {currentStep.secondaryImageSrc && (
                          <div className="space-y-1 pt-1">
                            <span className="text-[10px] font-mono text-neutral-400">
                              After clicking &quot;Add&quot;, it will look like this:
                            </span>
                            <div className="relative rounded-xl overflow-hidden border border-white/15 bg-black/80 shadow-md">
                              <img
                                src={currentStep.secondaryImageSrc}
                                alt={currentStep.secondaryImageAlt || ''}
                                className="w-full object-contain max-h-48"
                                loading="eager"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Stepper Navigation Buttons */}
                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            playMechanicalClick();
                            setActiveStep(Math.max(1, activeStep - 1));
                          }}
                          disabled={activeStep === 1}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none text-neutral-300 text-xs font-mono transition cursor-pointer"
                        >
                          <ArrowLeft size={13} />
                          <span>Previous</span>
                        </button>

                        <div className="text-[11px] font-mono text-neutral-500">
                          {activeStep} / {STEPS.length}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            playMechanicalClick();
                            setActiveStep(Math.min(STEPS.length, activeStep + 1));
                          }}
                          disabled={activeStep === STEPS.length}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-30 disabled:pointer-events-none text-emerald-300 border border-emerald-500/30 text-xs font-mono transition cursor-pointer"
                        >
                          <span>Next Step</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* All Steps View */
                <div className="space-y-4">
                  {STEPS.map((step) => (
                    <div
                      key={step.number}
                      className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-mono font-bold text-xs">
                            {step.number}
                          </span>
                          <h4 className="text-sm font-bold text-white">{step.title}</h4>
                        </div>
                      </div>

                      <p className="text-xs text-neutral-300">{step.instruction}</p>

                      {step.number === 3 && (
                        <div className="flex items-center justify-between bg-black/90 rounded-lg px-3 py-2 border border-emerald-500/30 font-mono text-xs">
                          <span className="text-emerald-300 font-semibold select-all truncate mr-2">
                            {officialRedirectUri}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyUri(officialRedirectUri)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-bold text-xs transition cursor-pointer shrink-0"
                          >
                            {copiedUri ? <Check size={11} /> : <Copy size={11} />}
                            <span>{copiedUri ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}

                      <div className="rounded-xl overflow-hidden border border-white/10 bg-black/80">
                        <img
                          src={step.imageSrc}
                          alt={step.imageAlt}
                          className="w-full object-contain max-h-48"
                          loading="lazy"
                        />
                      </div>

                      {step.secondaryImageSrc && (
                        <div className="rounded-xl overflow-hidden border border-white/10 bg-black/80">
                          <img
                            src={step.secondaryImageSrc}
                            alt={step.secondaryImageAlt || ''}
                            className="w-full object-contain max-h-48"
                            loading="lazy"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* ALWAYS-ACCESSIBLE BOTTOM CONNECT DOCK (When not authenticated) */}
        {!isAuthenticated && (
          <div className="px-5 sm:px-7 py-4 border-t border-white/10 bg-[#06070B] relative z-10 space-y-3 shrink-0">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white font-mono flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Key size={13} className="text-emerald-400" />
                  <span>Paste Your Spotify Client ID:</span>
                </span>
                <span className="text-[10px] text-neutral-400 font-normal">
                  Found in Step 5 Basic Information
                </span>
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={inputVal}
                    onChange={(e) => {
                      setInputVal(e.target.value);
                      setError(null);
                    }}
                    placeholder="Paste 32-character Client ID (e.g. 4a2b9...)"
                    className="w-full px-3.5 py-2.5 bg-black/70 border border-white/20 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 font-mono shadow-inner"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCustomConnect}
                  disabled={isSubmitting}
                  className="flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs font-mono uppercase tracking-wider shadow-[0_0_20px_rgba(16,185,129,0.35)] transition cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Key size={13} />
                  <span>{isSubmitting ? 'Connecting…' : 'Connect & Launch'}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>

            {/* Legal Notice */}
            <p className="text-[10px] text-center text-neutral-500 leading-relaxed font-mono">
              By connecting, you agree to our{' '}
              <Link href="/terms" className="text-neutral-400 underline hover:text-white" target="_blank">
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link href="/privacy" className="text-neutral-400 underline hover:text-white" target="_blank">
                Privacy
              </Link>
              . Zero passwords saved • Official Spotify PKCE OAuth.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default SpotifySetupModal;
