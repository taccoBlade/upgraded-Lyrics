'use client';

import { useEffect, useRef } from 'react';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { usePlayerStore } from '@/stores/usePlayerStore';

interface SpotifyPlayerReadyData {
  device_id: string;
}

interface SpotifyPlayerError {
  message: string;
}

interface SpotifyTrackInfo {
  id: string;
  name: string;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
  };
}

interface SpotifyPlayerState {
  paused: boolean;
  position: number;
  duration: number;
  track_window: {
    current_track: SpotifyTrackInfo;
  };
}

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, cb: (...args: any[]) => void) => boolean;
  removeListener: (event: string, cb?: (...args: any[]) => void) => boolean;
  getCurrentState: () => Promise<SpotifyPlayerState | null>;
  setVolume: (volume: number) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  previousTrack: () => Promise<void>;
  nextTrack: () => Promise<void>;
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
  }
}

export function SpotifyWebPlayer() {
  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);
  const accessToken = useSpotifyStore((s) => s.accessToken);
  const setWebPlaybackDeviceId = useSpotifyStore((s) => s.setWebPlaybackDeviceId);
  const pollCurrentlyPlaying = useSpotifyStore((s) => s.pollCurrentlyPlaying);
  const playerRef = useRef<SpotifyPlayerInstance | null>(null);

  useEffect(() => usePlayerStore.subscribe((state, previous) => {
    if (state.mode !== 'spotify' || !playerRef.current) return;
    if (state.sleepGain !== previous.sleepGain || state.volume !== previous.volume || state.isMuted !== previous.isMuted) {
      const volume = state.isMuted ? 0 : state.volume * state.sleepGain;
      void playerRef.current.setVolume(volume).catch(() => {});
    }
  }), []);

  useEffect(() => {
    if (!isAuthenticated || !accessToken || typeof window === 'undefined') {
      return;
    }

    let isCancelled = false;

    const initializeSDK = () => {
      if (!window.Spotify || !window.Spotify.Player || isCancelled) return;

      if (playerRef.current) {
        try {
          playerRef.current.disconnect();
        } catch {
          // Cleanup
        }
      }

      const player = new window.Spotify.Player({
        name: 'GATEKEEP Web Visualizer',
        getOAuthToken: (cb) => {
          const currentToken = useSpotifyStore.getState().accessToken;
          if (currentToken) {
            cb(currentToken);
          }
        },
        volume: usePlayerStore.getState().volume,
      });

      player.addListener('ready', ({ device_id }: SpotifyPlayerReadyData) => {
        if (isCancelled) return;
        setWebPlaybackDeviceId(device_id);
      });

      player.addListener('not_ready', () => {
        if (isCancelled) return;
        setWebPlaybackDeviceId(null);
      });

      player.addListener('player_state_changed', (state: SpotifyPlayerState | null) => {
        if (!state || isCancelled) return;
        // Trigger quick poll to sync lyrics and progress
        pollCurrentlyPlaying();
      });

      player.addListener('account_error', () => {
        // Free user attempting Web Playback SDK
        useSpotifyStore.setState({ isPremium: false, observerMode: true });
      });

      player.addListener('initialization_error', (e: SpotifyPlayerError) => {
        console.warn('Spotify Web Playback SDK init notice:', e.message);
      });

      player.addListener('authentication_error', (e: SpotifyPlayerError) => {
        console.warn('Spotify Web Playback SDK auth notice:', e.message);
      });

      player.connect().catch((err) => {
        console.warn('Spotify Web Playback connection failed:', err);
      });

      playerRef.current = player;
    };

    // If SDK is already loaded on window
    if (window.Spotify && window.Spotify.Player) {
      initializeSDK();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initializeSDK;

      // Inject SDK script if not already present
      const scriptId = 'spotify-web-playback-sdk';
      if (!document.getElementById(scriptId)) {
        const script = document.createElement('script');
        script.id = scriptId;
        script.src = 'https://sdk.scdn.co/spotify-player.js';
        script.async = true;
        document.body.appendChild(script);
      }
    }

    return () => {
      isCancelled = true;
      if (playerRef.current) {
        try {
          playerRef.current.disconnect();
        } catch {
          // Cleanup
        }
        playerRef.current = null;
      }
      setWebPlaybackDeviceId(null);
    };
  }, [isAuthenticated, accessToken, setWebPlaybackDeviceId, pollCurrentlyPlaying]);

  return null;
}

export default SpotifyWebPlayer;
