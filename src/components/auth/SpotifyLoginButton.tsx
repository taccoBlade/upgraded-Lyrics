'use client';

import React from 'react';
import { useSession } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { Radio } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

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

export function SpotifyLoginButton({ className = '', variant = 'full' }: SpotifyLoginButtonProps) {
  const { data: session, status } = useSession();
  const isStoreAuth = useSpotifyStore((s) => s.isAuthenticated);
  const openSetupModal = useSpotifyStore((s) => s.openSetupModal);

  const isConnected = Boolean((session && session.user) || isStoreAuth);
  const labelVisibility = variant === 'compact' ? 'hidden' : '';

  const handleClick = () => {
    triggerHaptic('light');
    openSetupModal();
  };

  if (status === 'loading') {
    return (
      <div
        className={`flex items-center justify-center rounded-full bg-black/40 border border-white/10 text-neutral-400 select-none ${
          variant === 'compact' ? 'w-9 h-9' : 'w-7 h-7 sm:w-8 sm:h-8'
        } ${className}`}
      >
        <Radio size={13} className="animate-spin text-emerald-400" />
      </div>
    );
  }

  // Connected State: Stable, elegant pill with user name & pulse dot.
  // NO hover expansion or layout shifting under cursor to prevent accidental logouts.
  if (isConnected) {
    const hasError = session?.error === 'RefreshAccessTokenError';
    const userName = session?.user?.name || 'Spotify Active';
    const userImage = session?.user?.image;

    return (
      <button
        onClick={handleClick}
        className={`flex items-center rounded-full border gap-2 backdrop-blur-xl transition-all cursor-pointer ${
          variant === 'compact' ? 'w-9 h-9 justify-center px-0' : 'h-7 sm:h-8 px-2.5 sm:px-3'
        } ${
          hasError
            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
            : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-900/50 shadow-[0_0_12px_rgba(29,185,84,0.25)]'
        } ${className}`}
        title="Spotify Connected — Click for settings, guide & disconnect"
        aria-label="Spotify Settings"
      >
        {variant === 'compact' && <SpotifyBrandIcon className="w-4 h-4" fill="#1DB954" />}
        <div className={`shrink-0 items-center justify-center w-4 h-4 ${variant === 'compact' ? 'hidden' : 'flex'}`}>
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

        <span className={`text-[10px] sm:text-[11px] font-mono font-medium truncate max-w-[85px] sm:max-w-[120px] text-neutral-200 ${labelVisibility}`}>
          {userName}
        </span>

        <span className={`w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0 ${labelVisibility}`} />
      </button>
    );
  }

  // Logged-out state: Stable green Spotify button. Clicking opens unified setup & guide modal.
  return (
    <button
      onClick={handleClick}
      className={`flex items-center rounded-full border border-emerald-500/35 bg-[#0A0C10]/85 hover:bg-emerald-500/15 hover:border-emerald-500/60 text-white font-mono text-[10px] sm:text-[11px] font-semibold ${
        variant === 'compact' ? 'w-9 h-9 justify-center px-0' : 'h-7 sm:h-8 px-2.5 sm:px-3.5'
      } gap-2 transition-all cursor-pointer shadow-[0_0_10px_rgba(16,185,129,0.15)] ${className}`}
      title="Connect Spotify for Live Synced Visualizer"
      aria-label="Connect Spotify"
    >
      <div className="shrink-0 flex items-center justify-center w-4 h-4">
        <SpotifyBrandIcon className={variant === 'compact' ? 'w-4 h-4' : 'w-3.5 h-3.5'} fill="#1DB954" />
      </div>
      <span className={`truncate ${labelVisibility}`}>Connect Spotify</span>
    </button>
  );
}

export default SpotifyLoginButton;
