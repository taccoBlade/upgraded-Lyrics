'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { initiateSpotifyLogin, getRedirectUri } from '@/lib/spotifyAuth';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import {
  X,
  Key,
  Copy,
  Check,
  ShieldCheck,
  LogOut,
  Volume2,
  VolumeX,
  Sparkles,
  Zap,
  Lock,
  ExternalLink,
  BookOpen,
  Radio,
  Video,
} from 'lucide-react';
import { isSfxMuted, setSfxMuted, playMechanicalClick } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';

interface SpotifySetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SpotifySetupModal({ isOpen, onClose }: SpotifySetupModalProps) {
  const clientId = useSpotifyStore((s) => s.clientId);
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const saveClientId = useSpotifyStore((s) => s.saveClientId);
  const logout = useSpotifyStore((s) => s.logout);

  const [activeTab, setActiveTab] = useState<'connect' | 'guide'>('connect');
  const [inputVal, setInputVal] = useState(clientId);
  const [copiedAuth, setCopiedAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setSfxEnabled(!isSfxMuted());
  }, []);

  useEffect(() => {
    setInputVal(clientId);
  }, [clientId]);

  useEffect(() => {
    setRedirectUri(getRedirectUri());
  }, []);

  const nextAuthUri = redirectUri ? redirectUri.replace(/\/callback$/, '/api/auth/callback/spotify') : '';

  const handleCopyAuthUri = () => {
    const target = nextAuthUri || redirectUri || 'https://gatekeep.saumya.space/api/auth/callback/spotify';
    navigator.clipboard.writeText(target);
    setCopiedAuth(true);
    triggerHaptic('light');
    setTimeout(() => setCopiedAuth(false), 2000);
  };

  const handleUnifiedConnect = async () => {
    triggerHaptic('medium');
    setIsSubmitting(true);
    const trimmed = inputVal.trim();
    if (trimmed) {
      saveClientId(trimmed);
      try {
        await initiateSpotifyLogin(trimmed);
        return;
      } catch (err: any) {
        setError(err.message || 'Failed to initiate PKCE login');
        setIsSubmitting(false);
        return;
      }
    }

    try {
      await signIn('spotify', { callbackUrl: '/' });
    } catch {
      const envCid = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID;
      if (envCid) {
        await initiateSpotifyLogin(envCid);
      } else {
        setActiveTab('guide');
        setError('Please enter your Spotify Client ID below.');
      }
      setIsSubmitting(false);
    }
  };

  const handleDisconnect = () => {
    triggerHaptic('medium');
    logout();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-3xl bg-[#08090E]/95 border border-white/15 shadow-[0_25px_70px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col p-6 sm:p-7 space-y-4">
        {/* Ambient background glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className="flex items-center justify-between relative z-10 pb-1">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center text-[#1DB954] shadow-[0_0_15px_rgba(29,185,84,0.25)]">
              <SpotifyBrandIcon className="w-5 h-5" fill="#1DB954" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">Spotify Live Sync</h2>
                <span className="text-[9px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {isAuthenticated ? 'Connected' : 'Ready'}
                </span>
              </div>
              <p className="text-xs text-neutral-400 font-mono">Stream synced lyrics &amp; visualizer state</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Segment Tabs Control: Connect vs Setup Guide */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-white/[0.04] border border-white/10 relative z-10 text-xs font-mono">
          <button
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('connect');
            }}
            className={`py-2 px-3 rounded-xl transition-all cursor-pointer font-semibold flex items-center justify-center gap-2 ${
              activeTab === 'connect'
                ? 'bg-white/15 text-white shadow-sm border border-white/15'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Radio size={13} className={activeTab === 'connect' ? 'text-emerald-400' : ''} />
            <span>Connect &amp; Status</span>
          </button>
          <button
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('guide');
            }}
            className={`py-2 px-3 rounded-xl transition-all cursor-pointer font-semibold flex items-center justify-center gap-2 ${
              activeTab === 'guide'
                ? 'bg-white/15 text-white shadow-sm border border-white/15'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <BookOpen size={13} className={activeTab === 'guide' ? 'text-cyan-400' : ''} />
            <span>Setup Guide</span>
          </button>
        </div>

        {/* Tab 1: Connect & Status View */}
        {activeTab === 'connect' && (
          <div className="space-y-4 relative z-10">
            {isAuthenticated ? (
              /* Connected State */
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center space-x-3.5">
                  <ShieldCheck size={28} className="text-emerald-400 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-emerald-300">Live Mirroring Active</p>
                    <p className="text-xs text-emerald-200/80 leading-relaxed mt-0.5">
                      GATEKEEP is streaming millisecond-accurate synchronized lyrics with your active Spotify playback.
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
                    onClick={onClose}
                    className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors cursor-pointer font-mono uppercase tracking-wider"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              /* Unconnected Connect View */
              <div className="space-y-4">
                {/* Feature Chips */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                    <Zap size={14} className="text-emerald-400 mb-1" />
                    <span className="text-[10px] font-mono text-neutral-200 font-bold">60fps Sync</span>
                    <span className="text-[9px] text-neutral-500">Zero Lag</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                    <Sparkles size={14} className="text-cyan-400 mb-1" />
                    <span className="text-[10px] font-mono text-neutral-200 font-bold">9 Themes</span>
                    <span className="text-[9px] text-neutral-500">Sound Reactive</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                    <Lock size={14} className="text-purple-400 mb-1" />
                    <span className="text-[10px] font-mono text-neutral-200 font-bold">Private</span>
                    <span className="text-[9px] text-neutral-500">Zero DB Stored</span>
                  </div>
                </div>

                {/* Error Banner */}
                {error && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 font-mono">
                    {error}
                  </div>
                )}

                {/* Primary CTA Button */}
                <button
                  type="button"
                  onClick={handleUnifiedConnect}
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-black text-sm tracking-tight shadow-[0_0_30px_rgba(29,185,84,0.35)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                >
                  <SpotifyBrandIcon className="w-5 h-5" fill="#000000" />
                  <span>{isSubmitting ? 'Opening Spotify…' : 'Connect with Spotify'}</span>
                </button>

                {/* Clickwrap Legal Notice with 10% Luminous Glow */}
                <p className="text-[11px] text-center text-neutral-400/90 leading-relaxed font-sans px-2">
                  By connecting, you agree to our{' '}
                  <Link
                    href="/terms"
                    className="text-emerald-300 underline hover:text-white drop-shadow-[0_0_8px_rgba(16,185,129,0.3)] transition-all"
                    target="_blank"
                  >
                    User Agreement
                  </Link>{' '}
                  &amp; acknowledge our{' '}
                  <Link
                    href="/privacy"
                    className="text-emerald-300 underline hover:text-white drop-shadow-[0_0_8px_rgba(16,185,129,0.3)] transition-all"
                    target="_blank"
                  >
                    Privacy Policy
                  </Link>
                  . Read-only playback scope, no passwords saved.
                </p>

                {/* Quick Switch to Guide */}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab('guide');
                  }}
                  className="w-full text-center text-xs font-mono text-neutral-400 hover:text-cyan-400 transition-colors pt-1 cursor-pointer"
                >
                  Need step-by-step instructions or custom Client ID? View Guide &rarr;
                </button>
              </div>
            )}

            {/* Sound FX & Haptics Setting */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="flex items-center space-x-2.5">
                {sfxEnabled ? (
                  <Volume2 size={15} className="text-cyan-400" />
                ) : (
                  <VolumeX size={15} className="text-neutral-500" />
                )}
                <div>
                  <p className="text-xs font-semibold text-white">Interface Audio Clicks</p>
                  <p className="text-[10px] text-neutral-400 font-mono">Haptic sounds on clicks &amp; mode switches</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !sfxEnabled;
                  setSfxEnabled(next);
                  setSfxMuted(!next);
                  if (next) playMechanicalClick();
                }}
                className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  sfxEnabled
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30'
                    : 'bg-white/10 text-neutral-400 hover:text-white'
                }`}
              >
                {sfxEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Integrated Step-by-Step Setup Guide */}
        {activeTab === 'guide' && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1 relative z-10 text-xs">
            {/* Method 1: Instant 1-Click */}
            <div className="space-y-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                METHOD 1: ONE-CLICK CONNECT (EASIEST)
              </span>
              <div className="space-y-2">
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                    1
                  </span>
                  <div>
                    <p className="font-semibold text-white">Click &ldquo;Connect with Spotify&rdquo;</p>
                    <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                      Tap the green button in the Connect tab or top bar. A secure Spotify authorization window opens.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-white">Approve Playback Access</p>
                    <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                      Log in to your Spotify account and authorize read-only playback permissions.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-bold shrink-0 text-[10px] mt-0.5">
                    3
                  </span>
                  <div>
                    <p className="font-semibold text-white">Play Music on Any Device</p>
                    <p className="text-neutral-400 leading-relaxed text-[11px] mt-0.5">
                      Start any track on your phone, desktop, or web Spotify app. GATEKEEP mirrors lyrics and visuals at 60fps!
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

              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
                <div>
                  <p className="text-neutral-300 text-[11px] leading-relaxed">
                    1. In Spotify Developer Dashboard, go to your App &rarr; <b>Settings</b>.
                  </p>
                  <p className="text-neutral-300 text-[11px] leading-relaxed mt-1">
                    2. Under <b>Redirect URIs</b>, add the exact URI below:
                  </p>
                </div>

                {/* Copy Box: Production URI */}
                <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-1.5 border border-white/10 font-mono text-[11px]">
                  <span className="truncate mr-2 text-neutral-300 select-all">
                    {nextAuthUri || redirectUri || 'https://gatekeep.saumya.space/api/auth/callback/spotify'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAuthUri}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-sans text-xs transition cursor-pointer shrink-0"
                  >
                    {copiedAuth ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                    <span>{copiedAuth ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="space-y-1 pt-1">
                  <label className="text-[10px] font-semibold text-neutral-300 font-mono flex items-center justify-between">
                    <span>3. Paste your Spotify Client ID here:</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-500">
                      <Key size={12} />
                    </div>
                    <input
                      type="text"
                      value={inputVal}
                      onChange={(e) => {
                        setInputVal(e.target.value);
                        setError(null);
                      }}
                      placeholder="Paste 32-character Client ID"
                      className="w-full pl-8 pr-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Video & Photo Tutorial Placeholder Slot */}
            <div className="p-3.5 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                <Video size={16} />
              </div>
              <div className="text-[11px] font-mono text-neutral-400">
                <span className="text-neutral-200 font-semibold block">Visual Walkthrough Coming Soon</span>
                Step-by-step video &amp; screenshot walkthrough will be uploaded right here.
              </div>
            </div>

            {/* Action inside Guide: Connect Now */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleUnifiedConnect}
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-black text-xs font-mono uppercase tracking-wider shadow-lg shadow-emerald-500/20 transition cursor-pointer"
              >
                <SpotifyBrandIcon className="w-4 h-4" fill="#000000" />
                <span>Connect with Spotify Now</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SpotifySetupModal;
