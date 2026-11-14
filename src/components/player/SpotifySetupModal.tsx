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
  ChevronDown,
  ChevronUp,
  Sparkles,
  Zap,
  Lock,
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

  const [inputVal, setInputVal] = useState(clientId);
  const [copiedAuth, setCopiedAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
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
    navigator.clipboard.writeText(nextAuthUri);
    setCopiedAuth(true);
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
        setShowAdvanced(true);
        setError('Please enter your Spotify Client ID below in Developer Settings.');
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
      <div className="relative w-full max-w-lg rounded-3xl bg-[#08090E]/95 border border-white/15 shadow-[0_25px_70px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col p-6 sm:p-7 space-y-5">
        {/* Ambient background glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className="flex items-center justify-between relative z-10">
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

        {/* Authenticated State */}
        {isAuthenticated ? (
          <div className="space-y-4 relative z-10">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center space-x-3.5">
              <ShieldCheck size={26} className="text-emerald-400 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-emerald-300">Live Mirroring Active</p>
                <p className="text-xs text-emerald-200/80 leading-relaxed mt-0.5">
                  GATEKEEP. is synchronizing millisecond-accurate lyrics with your active Spotify stream.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={handleDisconnect}
                className="flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-mono font-semibold border border-red-500/25 transition-colors cursor-pointer"
              >
                <LogOut size={13} />
                <span>Disconnect</span>
              </button>

              <button
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Unauthenticated Login Hero */
          <div className="space-y-4 relative z-10">
            {/* Feature Capability Chips */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                <Zap size={14} className="text-emerald-400 mb-1" />
                <span className="text-[10px] font-mono text-neutral-200 font-bold">60fps Sync</span>
                <span className="text-[9px] text-neutral-500">Zero Lag</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                <Sparkles size={14} className="text-cyan-400 mb-1" />
                <span className="text-[10px] font-mono text-neutral-200 font-bold">9 Themes</span>
                <span className="text-[9px] text-neutral-500">Bespoke Audio</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center">
                <Lock size={14} className="text-purple-400 mb-1" />
                <span className="text-[10px] font-mono text-neutral-200 font-bold">Private</span>
                <span className="text-[9px] text-neutral-500">No DB Stored</span>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 font-mono">
                {error}
              </div>
            )}

            {/* Primary Login Button */}
            <button
              type="button"
              onClick={handleUnifiedConnect}
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-black text-sm tracking-tight shadow-[0_0_30px_rgba(29,185,84,0.35)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              <SpotifyBrandIcon className="w-5 h-5" fill="#000000" />
              <span>{isSubmitting ? 'Opening Spotify…' : 'Connect with Spotify'}</span>
            </button>

            {/* Clickwrap Agreement Notice */}
            <p className="text-[11px] text-center text-neutral-400/90 leading-relaxed font-sans px-2">
              By connecting, you agree to our{' '}
              <Link href="/terms" className="text-neutral-200 underline hover:text-white" target="_blank">
                User Agreement
              </Link>{' '}
              &amp; acknowledge our{' '}
              <Link href="/privacy" className="text-neutral-200 underline hover:text-white" target="_blank">
                Privacy Policy
              </Link>
              . Read-only playback scope, no passwords saved.
            </p>

            {/* Developer / Custom Client ID Accordion */}
            <div className="border border-white/10 rounded-2xl overflow-hidden bg-white/[0.02]">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full flex items-center justify-between p-3 text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                <span className="font-mono text-[11px]">Developer Settings &amp; Custom Client ID</span>
                {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {showAdvanced && (
                <div className="p-3.5 pt-1 border-t border-white/10 space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-neutral-300 font-mono flex items-center justify-between">
                      <span>Custom Spotify Client ID (Optional)</span>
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

                  <div className="space-y-1 text-neutral-400 font-mono">
                    <p className="text-[10px] text-neutral-300">
                      Redirect URI for Spotify Developer Dashboard:
                    </p>
                    <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-1.5 border border-white/10 text-[10px] text-neutral-300">
                      <span className="truncate mr-2">{nextAuthUri || redirectUri}</span>
                      <button
                        type="button"
                        onClick={handleCopyAuthUri}
                        className="flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-sans text-xs transition-colors flex-shrink-0 cursor-pointer"
                      >
                        {copiedAuth ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        <span>{copiedAuth ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sound Effects & Haptics Setting */}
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

            {/* Continue Demo Mode CTA */}
            <div className="flex items-center justify-center pt-1">
              <button
                type="button"
                onClick={onClose}
                className="text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer font-mono"
              >
                Continue in Demo Mode →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
