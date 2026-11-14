'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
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
  Radio,
} from 'lucide-react';
import { playMechanicalClick, playModeWhoosh } from '@/lib/soundFx';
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
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);

  const [inputVal, setInputVal] = useState(clientId);
  const [copiedAuth, setCopiedAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setInputVal(clientId);
  }, [clientId]);

  useEffect(() => {
    setRedirectUri(getRedirectUri());
  }, []);

  const nextAuthUri = redirectUri ? redirectUri.replace(/\/callback$/, '/api/auth/callback/spotify') : '';
  const effectiveUri = nextAuthUri || redirectUri || 'https://gatekeep.saumya.space/api/auth/callback/spotify';

  const handleCopyAuthUri = () => {
    navigator.clipboard.writeText(effectiveUri);
    setCopiedAuth(true);
    triggerHaptic('light');
    setTimeout(() => setCopiedAuth(false), 2000);
  };

  const handleOneClickConnect = async () => {
    triggerHaptic('medium');
    playModeWhoosh();
    setIsSubmitting(true);
    setVisualizerMode('constellation');
    try {
      await signIn('spotify', { callbackUrl: '/' });
    } catch {
      setError('Unable to initiate 1-click login. Please use your Custom Client ID below.');
      setIsSubmitting(false);
    }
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-lg rounded-3xl bg-[#08090E]/95 border border-white/15 shadow-[0_25px_70px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col p-6 sm:p-7 space-y-4">
        {/* Subtle Ambient Glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className="flex items-center justify-between relative z-10 pb-1">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center text-[#1DB954] shadow-[0_0_15px_rgba(29,185,84,0.25)]">
              <SpotifyBrandIcon className="w-5 h-5" fill="#1DB954" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">Spotify Setup Guide</h2>
                <span className="text-[9px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {isAuthenticated ? 'Connected' : 'Setup'}
                </span>
              </div>
              <p className="text-xs text-neutral-400 font-mono">Stream synced lyrics &amp; visualizer state</p>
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

        {/* Main Content */}
        {isAuthenticated ? (
          /* Connected State */
          <div className="space-y-4 relative z-10">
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
          /* Unconnected Direct Setup Guide */
          <div className="space-y-4 relative z-10">
            {/* Error Banner */}
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 font-mono">
                {error}
              </div>
            )}

            {/* Quick 1-Click Connect Button */}
            <button
              type="button"
              onClick={handleOneClickConnect}
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2.5 py-3 px-5 rounded-2xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs tracking-wider uppercase font-mono shadow-[0_0_25px_rgba(29,185,84,0.3)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              <SpotifyBrandIcon className="w-4 h-4" fill="#000000" />
              <span>{isSubmitting ? 'Opening Spotify…' : '1-Click Connect with Spotify'}</span>
              <ArrowRight size={13} />
            </button>

            {/* Divider */}
            <div className="relative flex py-0.5 items-center">
              <div className="flex-grow border-t border-white/10"></div>
              <span className="flex-shrink mx-3 text-[10px] font-mono text-neutral-500 uppercase tracking-widest">
                or use custom client id
              </span>
              <div className="flex-grow border-t border-white/10"></div>
            </div>

            {/* Custom Client ID Setup Container */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3.5">
              {/* Step 1: Redirect URI */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="font-semibold text-white">1. Add this Redirect URI in your Spotify App:</span>
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 hover:underline inline-flex items-center gap-1 text-[10px]"
                  >
                    <span>Dashboard</span>
                    <ExternalLink size={10} />
                  </a>
                </div>

                <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-1.5 border border-white/10 font-mono text-[11px]">
                  <span className="truncate mr-2 text-neutral-300 select-all">
                    {effectiveUri}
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
              </div>

              {/* Step 2: Client ID Input */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-white font-mono block">
                  2. Paste your Spotify Client ID:
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-500">
                    <Key size={13} className="text-emerald-400" />
                  </div>
                  <input
                    type="text"
                    value={inputVal}
                    onChange={(e) => {
                      setInputVal(e.target.value);
                      setError(null);
                    }}
                    placeholder="Paste 32-character Client ID"
                    className="w-full pl-8 pr-3 py-2.5 bg-black/50 border border-white/15 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              {/* Step 3: Connect with Client ID Button */}
              <button
                type="button"
                onClick={handleCustomConnect}
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs font-mono uppercase tracking-wider shadow-[0_0_20px_rgba(16,185,129,0.3)] transition cursor-pointer disabled:opacity-50 mt-1"
              >
                <Key size={13} />
                <span>{isSubmitting ? 'Connecting…' : 'Connect & Launch Constellation'}</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {/* Clickwrap Legal Notice */}
            <p className="text-[10px] text-center text-neutral-500 leading-relaxed font-mono px-2">
              By connecting, you agree to our{' '}
              <Link href="/terms" className="text-neutral-400 underline hover:text-white" target="_blank">
                Terms
              </Link>{' '}
              &amp;{' '}
              <Link href="/privacy" className="text-neutral-400 underline hover:text-white" target="_blank">
                Privacy
              </Link>
              . Read-only playback scope, zero passwords saved.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default SpotifySetupModal;
