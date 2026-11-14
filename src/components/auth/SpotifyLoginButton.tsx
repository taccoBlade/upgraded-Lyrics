'use client';

import React from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { LogOut, Radio, RefreshCw } from 'lucide-react';

interface SpotifyLoginButtonProps {
  className?: string;
  variant?: 'compact' | 'full';
}

/**
 * Authentic Spotify Official Curved-Wave Icon
 */
export function SpotifyBrandIcon({ className = 'w-4 h-4', fill = '#1DB954' }: { className?: string; fill?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill={fill} className={className}>
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.498 17.306c-.215.353-.674.464-1.026.25-2.812-1.718-6.353-2.107-10.522-1.155-.403.093-.805-.157-.898-.56-.092-.403.158-.805.56-.898 4.566-1.042 8.487-.597 11.636 1.337.352.215.464.674.25 1.026zm1.467-3.262c-.27.442-.85.582-1.292.312-3.22-1.979-8.128-2.551-11.936-1.394-.498.151-1.022-.134-1.173-.632-.15-.498.134-1.022.632-1.173 4.364-1.324 9.774-.684 13.457 1.595.442.27.582.85.312 1.292zm.126-3.41c-3.86-2.292-10.233-2.503-13.916-1.385-.593.18-1.222-.16-1.402-.753-.18-.593.16-1.222.753-1.402 4.238-1.286 11.278-1.04 15.733 1.605.534.317.708 1.01.391 1.544-.317.534-1.01.708-1.544.391z" />
    </svg>
  );
}

export function SpotifyLoginButton({ className = '' }: SpotifyLoginButtonProps) {
  const { data: session, status } = useSession();
  const isStoreAuth = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);
  const logoutStore = useSpotifyStore((s) => s.logout);

  const isConnected = Boolean((session && session.user) || isStoreAuth);

  const handleSignOut = async (e: React.MouseEvent) => {
    e.stopPropagation();
    logoutStore();
    if (session) {
      await signOut({ callbackUrl: '/' });
    }
  };

  if (status === 'loading') {
    return (
      <div
        className={`flex items-center justify-center w-8 h-8 rounded-full bg-black/40 border border-white/10 text-neutral-400 select-none ${className}`}
      >
        <Radio size={13} className="animate-spin text-emerald-400" />
      </div>
    );
  }

  if (isConnected) {
    const hasError = session?.error === 'RefreshAccessTokenError';
    const userName = session?.user?.name || 'Spotify Active';
    const userImage = session?.user?.image;

    return (
      <div className={`group relative flex items-center ${className}`}>
        <div
          onClick={openSetupModal}
          className={`flex items-center h-8 rounded-full border transition-all duration-300 ease-out cursor-pointer overflow-hidden backdrop-blur-xl ${
            hasError
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
              : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-900/50 shadow-[0_0_12px_rgba(29,185,84,0.25)]'
          } px-2 max-w-[34px] group-hover:max-w-[210px] gap-0 group-hover:gap-2`}
          title="Connected to Spotify (Green) — Hover to reveal, Click for Settings"
        >
          {/* Authentic Spotify Logo Icon or User Profile Avatar */}
          <div className="shrink-0 flex items-center justify-center w-4 h-4">
            {userImage ? (
              <img
                src={userImage}
                alt={userName}
                className="w-4 h-4 rounded-full object-cover border border-emerald-400/60 shadow-[0_0_6px_#1DB954]"
                crossOrigin="anonymous"
              />
            ) : (
              <SpotifyBrandIcon className="w-3.5 h-3.5" fill="#1DB954" />
            )}
          </div>

          {/* Hidden text by default, smoothly reveals on hover */}
          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-75 whitespace-nowrap">
            {hasError ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  signIn('spotify', { callbackUrl: '/' });
                }}
                className="flex items-center gap-1 text-[10px] font-mono text-amber-400 hover:text-amber-200"
              >
                <RefreshCw size={10} />
                <span>Reconnect</span>
              </button>
            ) : (
              <span className="text-[10px] font-mono font-medium truncate max-w-[95px] text-neutral-200">{userName}</span>
            )}

            {/* Logout button revealed inside the expanded pill */}
            <button
              onClick={handleSignOut}
              className="p-1 rounded-full hover:bg-red-500/20 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
              title="Sign out / Disconnect"
              aria-label="Sign out of Spotify"
            >
              <LogOut size={11} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Logged-out state: Red Spotify button / icon indicating not connected to account
  return (
    <div className={`group relative flex items-center ${className}`}>
      <button
        onClick={openSetupModal}
        className="flex items-center h-8 rounded-full border border-red-500/40 bg-red-950/50 hover:bg-red-900/60 text-red-200 font-semibold text-[10px] font-mono uppercase tracking-wider transition-all duration-300 ease-out shadow-[0_0_12px_rgba(239,68,68,0.25)] active:scale-95 cursor-pointer overflow-hidden px-2 max-w-[34px] group-hover:max-w-[170px] gap-0 group-hover:gap-2"
        title="Spotify Not Connected (Red) — Click to Connect"
      >
        <div className="shrink-0 flex items-center justify-center w-4 h-4">
          <SpotifyBrandIcon className="w-3.5 h-3.5" fill="#EF4444" />
        </div>
        <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-75 whitespace-nowrap font-bold text-red-100">
          Connect Spotify
        </span>
      </button>
    </div>
  );
}

export default SpotifyLoginButton;
