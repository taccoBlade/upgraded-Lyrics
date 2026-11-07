'use client';

import React, { useEffect } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { LogIn, LogOut, Radio, User, Sparkles } from 'lucide-react';

export function SpotifyLoginButton({ className = '' }: { className?: string }) {
  const { data: session, status } = useSession();
  const setToken = useSpotifyStore((s) => s.setToken);
  const setAuthenticated = useSpotifyStore((s) => s.setAuthenticated);
  const isConnected = useSpotifyStore((s) => s.isAuthenticated);

  useEffect(() => {
    if (session && (session as any).accessToken) {
      setToken((session as any).accessToken, 3600);
      setAuthenticated(true);
    }
  }, [session, setToken, setAuthenticated]);

  if (status === 'loading') {
    return (
      <div className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-neutral-400 ${className}`}>
        <Radio size={14} className="animate-spin text-emerald-400" />
        <span>Checking Spotify...</span>
      </div>
    );
  }

  if (session && session.user) {
    return (
      <div className={`flex items-center space-x-2.5 ${className}`}>
        <div className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium">
          {session.user.image ? (
            <img
              src={session.user.image}
              alt={session.user.name || 'User'}
              className="w-5 h-5 rounded-full object-cover"
              crossOrigin="anonymous"
            />
          ) : (
            <User size={13} className="text-emerald-400" />
          )}
          <span className="truncate max-w-[110px]">{session.user.name || 'Spotify Active'}</span>
        </div>
        <button
          onClick={() => signOut()}
          className="p-1.5 rounded-xl bg-white/5 hover:bg-red-500/10 border border-white/10 hover:border-red-500/20 text-neutral-400 hover:text-red-400 transition-colors"
          title="Sign out of Spotify"
        >
          <LogOut size={13} />
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={() => signIn('spotify', { callbackUrl: '/' })}
      className={`flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs transition-all shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer ${className}`}
      title="1-Click Login with Spotify (NextAuth)"
    >
      <Radio size={14} />
      <span>Log in with Spotify</span>
    </button>
  );
}
