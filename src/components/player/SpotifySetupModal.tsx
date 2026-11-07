'use client';

import React, { useState, useEffect } from 'react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { initiateSpotifyLogin, getRedirectUri } from '@/lib/spotifyAuth';
import { SpotifyLoginButton } from '@/components/auth/SpotifyLoginButton';
import {
  X,
  Key,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Radio,
  LogOut,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isSfxMuted, setSfxMuted, playMechanicalClick } from '@/lib/soundFx';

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
  const [copied, setCopied] = useState(false);
  const [copiedAuth, setCopiedAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [sfxEnabled, setSfxEnabled] = useState(true);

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

  const handleCopyUri = () => {
    navigator.clipboard.writeText(redirectUri);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyAuthUri = () => {
    navigator.clipboard.writeText(nextAuthUri);
    setCopiedAuth(true);
    setTimeout(() => setCopiedAuth(false), 2000);
  };

  const handleSaveAndConnect = async () => {
    const trimmed = inputVal.trim();
    if (!trimmed) {
      setError('Please provide a valid Spotify Client ID.');
      return;
    }
    setError(null);
    saveClientId(trimmed);

    try {
      await initiateSpotifyLogin(trimmed);
    } catch (err: any) {
      setError(err.message || 'Failed to initiate Spotify login');
    }
  };

  const handleDisconnect = () => {
    logout();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-3xl bg-neutral-900 border border-white/15 shadow-2xl shadow-black/80 overflow-hidden flex flex-col p-6 sm:p-7 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Radio size={22} className="animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white tracking-wide">Spotify PKCE Live Sync</h2>
              <p className="text-xs text-neutral-400">Zero-backend browser OAuth with Web Crypto</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Authenticated State */}
        {isAuthenticated ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center space-x-3.5">
              <ShieldCheck size={28} className="text-emerald-400 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-emerald-300">Connected to Spotify</p>
                <p className="text-xs text-emerald-200/80">
                  VibeSync is live-syncing timestamps &amp; lyrics with your active Spotify playback.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={handleDisconnect}
                className="flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-medium border border-red-500/20 transition-colors"
              >
                <LogOut size={14} />
                <span>Disconnect Account</span>
              </button>

              <button
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Unauthenticated / Setup Form */
          <div className="space-y-5">
            {/* 1-Click NextAuth Login Option */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-cyan-500/10 border border-emerald-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Sparkles size={14} className="text-emerald-400" />
                  <span>1-Click Connect (NextAuth)</span>
                </p>
                <p className="text-xs text-neutral-400">Zero-config instant browser sign-in</p>
              </div>
              <SpotifyLoginButton />
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-white/10" />
              <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">or client-side pkce</span>
              <div className="flex-1 h-px bg-white/10" />
            </div>

            {/* Step-by-Step Instructions */}
            <div className="text-xs text-neutral-300 space-y-2 bg-white/5 p-4 rounded-2xl border border-white/5">
              <div className="flex items-center justify-between font-semibold text-white mb-1">
                <span>Setup Guide (Takes 60 seconds):</span>
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 flex items-center space-x-1"
                >
                  <span>Spotify Dashboard</span>
                  <ExternalLink size={12} />
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-neutral-400 leading-relaxed">
                <li>Create an app in the Spotify Developer Dashboard.</li>
                <li>In <strong>Website</strong>: enter <code>https://github.com/taccoBlade/upgraded-Lyrics</code></li>
                <li>In <strong>Redirect URIs</strong>: add the loopback URI below (Spotify 2025 rule: <code>127.0.0.1</code> required, <code>localhost</code> disallowed):</li>
              </ol>

              {/* Redirect URI copy boxes */}
              <div className="space-y-2 mt-2">
                <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/10 font-mono text-[11px] text-neutral-200">
                  <div className="flex flex-col truncate mr-2">
                    <span className="text-[9px] text-emerald-400 font-sans uppercase font-bold tracking-wider">NextAuth 1-Click Login</span>
                    <span className="truncate">{nextAuthUri}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAuthUri}
                    className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-sans text-xs transition-colors flex-shrink-0"
                  >
                    {copiedAuth ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedAuth ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between bg-black/60 rounded-xl px-3 py-2 border border-white/10 font-mono text-[11px] text-neutral-200">
                  <div className="flex flex-col truncate mr-2">
                    <span className="text-[9px] text-neutral-400 font-sans uppercase font-bold tracking-wider">PKCE Client Login</span>
                    <span className="truncate">{redirectUri}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-sans text-xs transition-colors flex-shrink-0"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Client ID input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-300 flex items-center justify-between">
                <span>Spotify Client ID</span>
                <span className="text-[10px] text-neutral-500 font-normal">Stored locally in your browser</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                  <Key size={15} />
                </div>
                <input
                  type="text"
                  value={inputVal}
                  onChange={(e) => {
                    setInputVal(e.target.value);
                    setError(null);
                  }}
                  placeholder="Paste 32-character Spotify Client ID"
                  className="w-full pl-10 pr-4 py-2.5 bg-black/40 border border-white/15 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition-colors font-mono"
                />
              </div>
              {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
            </div>

            {/* Sound Effects & Haptics Setting */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
              <div className="flex items-center space-x-2.5">
                {sfxEnabled ? (
                  <Volume2 size={16} className="text-cyan-400" />
                ) : (
                  <VolumeX size={16} className="text-neutral-500" />
                )}
                <div>
                  <p className="text-xs font-semibold text-white">Tactile UI Sound Effects</p>
                  <p className="text-[10px] text-neutral-400">Synthesized mechanical clicks and mode chimes</p>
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
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  sfxEnabled
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30'
                    : 'bg-white/10 text-neutral-400 hover:text-white'
                }`}
              >
                {sfxEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-medium text-neutral-400 hover:text-white hover:bg-white/5 transition-colors"
              >
                Continue in Demo Mode
              </button>

              <button
                type="button"
                onClick={handleSaveAndConnect}
                className="flex items-center space-x-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-black font-bold text-xs shadow-lg shadow-emerald-500/20 active:scale-95 transition-all"
              >
                <span>Connect with Spotify</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
