'use client';

import { useEffect, useRef } from 'react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = sessionStorage.getItem('gatekeep_telemetry_sid');
    if (!id) {
      id = 's_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      sessionStorage.setItem('gatekeep_telemetry_sid', id);
    }
    return id;
  } catch {
    return 's_' + Math.random().toString(36).substring(2, 9);
  }
}

export function TelemetryTracker() {
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const accessToken = useSpotifyStore((s) => s.accessToken);
  const mode = usePlayerStore((s) => s.mode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);

  const sessionIdRef = useRef<string>('');
  const sessionStartTimeRef = useRef<number>(Date.now());
  const hasSentLoginRef = useRef<boolean>(false);
  const lastAuthStatusRef = useRef<boolean>(false);

  useEffect(() => {
    sessionIdRef.current = getOrCreateSessionId();
    sessionStartTimeRef.current = Date.now();

    const sendTelemetry = async (eventType: 'online' | 'spotify_login' | 'spotify_logout' | 'offline') => {
      let userName = 'Guest Listener';
      const isSpotify = Boolean(useSpotifyStore.getState().isAuthenticated);

      if (isSpotify && accessToken) {
        try {
          const profileRes = await fetch('https://api.spotify.com/v1/me', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (profileRes.ok) {
            const profile = await profileRes.json();
            userName = profile.display_name || profile.id || 'Spotify User';
          }
        } catch {
          userName = 'Spotify User';
        }
      }

      const activeThemeMeta = getThemeMeta(visualizerMode);
      const themeName = activeThemeMeta ? `${activeThemeMeta.name} (${activeThemeMeta.id})` : visualizerMode;
      const trackTitle = currentTrack?.title ? `${currentTrack.title} — ${currentTrack.artist}` : '';
      const durationSec = Math.max(0, Math.round((Date.now() - sessionStartTimeRef.current) / 1000));

      const payload = {
        event: eventType,
        sessionId: sessionIdRef.current,
        userName,
        isSpotify,
        theme: themeName,
        currentTrack: trackTitle,
        sessionDurationSec: durationSec,
      };

      if (eventType === 'offline') {
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
          navigator.sendBeacon('/api/telemetry/session', blob);
          return;
        }
      }

      try {
        await fetch('/api/telemetry/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true,
        });
      } catch {}
    };

    // Send online alert on first mount
    if (!hasSentLoginRef.current) {
      hasSentLoginRef.current = true;
      const isSpotify = Boolean(useSpotifyStore.getState().isAuthenticated);
      sendTelemetry(isSpotify ? 'spotify_login' : 'online');
    }

    // Tab close / navigation unload
    const handleBeforeUnload = () => {
      const elapsed = Date.now() - sessionStartTimeRef.current;
      // Only notify if they stayed on the site for more than 4 seconds
      if (elapsed >= 4000) {
        sendTelemetry('offline');
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [accessToken, visualizerMode, currentTrack]);

  // Send an update if user connects Spotify mid-session
  useEffect(() => {
    if (isAuthenticated && !lastAuthStatusRef.current && hasSentLoginRef.current) {
      lastAuthStatusRef.current = true;
      fetch('/api/telemetry/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'spotify_login',
          sessionId: sessionIdRef.current,
          userName: 'Spotify User',
          isSpotify: true,
          theme: visualizerMode,
          currentTrack: currentTrack?.title ? `${currentTrack.title} — ${currentTrack.artist}` : '',
        }),
      }).catch(() => {});
    } else if (!isAuthenticated && lastAuthStatusRef.current && hasSentLoginRef.current) {
      lastAuthStatusRef.current = false;
      fetch('/api/telemetry/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'spotify_logout',
          sessionId: sessionIdRef.current,
          userName: 'Spotify User',
          isSpotify: false,
        }),
      }).catch(() => {});
    }
  }, [isAuthenticated, visualizerMode, currentTrack]);

  return null;
}
