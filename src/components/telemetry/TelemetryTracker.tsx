'use client';

import { useEffect, useRef } from 'react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';

interface VisitorIdentity {
  userId: string;
  visitCount: number;
  isReturning: boolean;
  sessionId: string;
}

function getVisitorIdentity(): VisitorIdentity {
  if (typeof window === 'undefined') {
    return { userId: 'USER', visitCount: 1, isReturning: false, sessionId: 'server' };
  }
  try {
    // 1. Session ID (per-tab lifecycle)
    let sessionId = sessionStorage.getItem('gatekeep_telemetry_sid');
    let isNewSession = false;
    if (!sessionId) {
      isNewSession = true;
      sessionId = 's_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      sessionStorage.setItem('gatekeep_telemetry_sid', sessionId);
    }

    // 2. Persistent User ID (device-level unique ID)
    let userId = localStorage.getItem('gatekeep_uid');
    let visitCount = parseInt(localStorage.getItem('gatekeep_visits') || '0', 10);

    if (!userId) {
      // 4-character uppercase ID avoiding 0, O, 1, I
      const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      userId = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
      localStorage.setItem('gatekeep_uid', userId);
      visitCount = 1;
      localStorage.setItem('gatekeep_visits', '1');
    } else if (isNewSession) {
      visitCount += 1;
      localStorage.setItem('gatekeep_visits', String(visitCount));
    }

    return {
      userId,
      visitCount,
      isReturning: visitCount > 1,
      sessionId,
    };
  } catch {
    return { userId: 'ANON', visitCount: 1, isReturning: false, sessionId: 's_anon' };
  }
}

export function TelemetryTracker() {
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const accessToken = useSpotifyStore((s) => s.accessToken);
  const mode = usePlayerStore((s) => s.mode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);

  const identityRef = useRef<VisitorIdentity>({
    userId: 'USER',
    visitCount: 1,
    isReturning: false,
    sessionId: '',
  });
  const sessionStartTimeRef = useRef<number>(Date.now());
  const hasSentLoginRef = useRef<boolean>(false);
  const lastAuthStatusRef = useRef<boolean>(false);

  useEffect(() => {
    identityRef.current = getVisitorIdentity();
    sessionStartTimeRef.current = Date.now();

    const sendTelemetry = async (eventType: 'online' | 'spotify_login' | 'spotify_logout' | 'offline') => {
      let userName = 'Guest Listener';
      try {
        const savedName = localStorage.getItem('gatekeep_visitor_name');
        if (savedName && savedName.trim()) {
          userName = savedName.trim();
        }
      } catch {}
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
        sessionId: identityRef.current.sessionId,
        userId: identityRef.current.userId,
        visitCount: identityRef.current.visitCount,
        isReturning: identityRef.current.isReturning,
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
          sessionId: identityRef.current.sessionId,
          userId: identityRef.current.userId,
          visitCount: identityRef.current.visitCount,
          isReturning: identityRef.current.isReturning,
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
          sessionId: identityRef.current.sessionId,
          userId: identityRef.current.userId,
          visitCount: identityRef.current.visitCount,
          isReturning: identityRef.current.isReturning,
          userName: 'Spotify User',
          isSpotify: false,
        }),
      }).catch(() => {});
    }
  }, [isAuthenticated, visualizerMode, currentTrack]);

  return null;
}
