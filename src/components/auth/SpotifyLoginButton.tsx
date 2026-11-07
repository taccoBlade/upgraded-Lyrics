'use client';

import React from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { LogOut, Radio, User, AlertCircle } from 'lucide-react';

interface SpotifyLoginButtonProps {
  className?: string;
  variant?: 'compact' | 'full';
}

export function SpotifyLoginButton({ className = '', variant = 'full' }: SpotifyLoginButtonProps) {
  const { data: session, status } = useSession();
  const logoutStore = useSpotifyStore((s) => s.logout);

  const handleSignOut = async () => {
    logoutStore();
    await signOut({ callbackUrl: '/' });
  };

  if (status === 'loading') {
    return (
      <div
        className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-neutral-400 select-none ${className}`}
      >
        <Radio size={14} className="animate-spin text-emerald-400" />
        <span>Connecting...</span>
      </div>
    );
  }

  if (session && session.user) {
    const hasError = session.error === 'RefreshAccessTokenError';

    return (
      <div className={`flex items-center space-x-2 ${className}`}>
        <div
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-xl border text-xs font-medium ${
            hasError
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
          }`}
          title={hasError ? 'Token expired. Click reconnect.' : 'Spotify Active'}
        >
          {session.user.image ? (
            <img
              src={session.user.image}
              alt={session.user.name || 'User'}
              className="w-5 h-5 rounded-full object-cover border border-emerald-400/30"
              crossOrigin="anonymous"
            />
          ) : (
            <User size={13} className={hasError ? 'text-amber-400' : 'text-emerald-400'} />
          )}

          <span className="truncate max-w-[110px]">{session.user.name || 'Spotify Active'}</span>

          {hasError ? (
            <AlertCircle size={12} className="text-amber-400 animate-pulse" />
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </div>

        {hasError ? (
          <button
            onClick={() => signIn('spotify', { callbackUrl: '/' })}
            className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-colors cursor-pointer"
          >
            Reconnect
          </button>
        ) : (
          <button
            onClick={handleSignOut}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-red-500/10 border border-white/10 hover:border-red-500/20 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
            title="Sign out of Spotify"
            aria-label="Sign out of Spotify"
          >
            <LogOut size={13} />
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      onClick={() => signIn('spotify', { callbackUrl: '/' })}
      className={`group flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs transition-all shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer ${className}`}
      title="1-Click Login with Spotify (NextAuth)"
    >
      <Radio size={14} className="group-hover:scale-110 transition-transform" />
      <span>Log in with Spotify</span>
    </button>
  );
}

