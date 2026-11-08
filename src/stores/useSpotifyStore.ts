import { create } from 'zustand';
import {
  getStoredClientId,
  setStoredClientId,
  getStoredTokens,
  clearStoredTokens,
  refreshSpotifyToken,
} from '@/lib/spotifyAuth';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { fetchLyricsFromLrclib, cleanTrackTitle } from '@/lib/lrclib';
import { BATHROOM_VIBES_TRACKS } from '@/data/demoTracks';

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  volumePercent: number;
}

interface SpotifyState {
  clientId: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiry: number | null;
  isAuthenticated: boolean;
  isPolling: boolean;
  hasActiveDevice: boolean;
  currentDevice: SpotifyDevice | null;
  isPremium: boolean;
  observerMode: boolean;
  lastPollTimestamp: number;
  spotifyProgressMs: number;
  isSetupModalOpen: boolean;

  // Actions
  initAuth: () => void;
  saveClientId: (id: string) => void;
  setTokens: (accessToken: string, refreshToken: string, expiresIn: number) => void;
  setToken: (token: string, expiresIn?: number) => void;
  setAuthenticated: (val: boolean) => void;
  logout: () => void;
  startPolling: () => void;
  stopPolling: () => void;
  openSetupModal: () => void;
  closeSetupModal: () => void;
  executePlaybackCommand: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', param?: any) => Promise<boolean>;
  playTrackUri: (spotifyUri: string) => Promise<boolean>;
  pollCurrentlyPlaying: () => Promise<void>;
}

let pollingIntervalId: NodeJS.Timeout | null = null;

export const useSpotifyStore = create<SpotifyState>((set, get) => ({
  clientId: '',
  accessToken: null,
  refreshToken: null,
  tokenExpiry: null,
  isAuthenticated: false,
  isPolling: false,
  hasActiveDevice: false,
  currentDevice: null,
  isPremium: true,
  observerMode: false,
  lastPollTimestamp: 0,
  spotifyProgressMs: 0,
  isSetupModalOpen: false,

  openSetupModal: () => set({ isSetupModalOpen: true }),
  closeSetupModal: () => set({ isSetupModalOpen: false }),

  initAuth: () => {
    const clientId = getStoredClientId();
    const { accessToken, refreshToken, expiry } = getStoredTokens();
    const isValid = Boolean(accessToken && expiry && expiry > Date.now());

    set({
      clientId,
      accessToken,
      refreshToken,
      tokenExpiry: expiry,
      isAuthenticated: isValid,
    });

    if (isValid && !get().isPolling && usePlayerStore.getState().mode === 'spotify') {
      get().startPolling();
    }
  },

  saveClientId: (id: string) => {
    setStoredClientId(id);
    set({ clientId: id.trim() });
  },

  setTokens: (accessToken: string, refreshToken: string, expiresIn: number) => {
    const expiry = Date.now() + expiresIn * 1000;
    set({
      accessToken,
      refreshToken,
      tokenExpiry: expiry,
      isAuthenticated: true,
    });
  },

  setToken: (token: string, expiresIn = 3600) => {
    const expiry = Date.now() + expiresIn * 1000;
    set({
      accessToken: token,
      tokenExpiry: expiry,
      isAuthenticated: true,
    });
    // Automatically switch player mode to spotify and start polling
    usePlayerStore.getState().setMode('spotify');
    get().startPolling();
  },

  setAuthenticated: (val: boolean) => set({ isAuthenticated: val }),

  logout: () => {
    get().stopPolling();
    clearStoredTokens();
    set({
      accessToken: null,
      refreshToken: null,
      tokenExpiry: null,
      isAuthenticated: false,
      hasActiveDevice: false,
      currentDevice: null,
    });
  },

  startPolling: () => {
    if (pollingIntervalId) return;
    set({ isPolling: true });

    // Immediate poll
    get().pollCurrentlyPlaying();

    // Loop every 2500ms
    pollingIntervalId = setInterval(() => {
      get().pollCurrentlyPlaying();
    }, 2500);
  },

  stopPolling: () => {
    if (pollingIntervalId) {
      clearInterval(pollingIntervalId);
      pollingIntervalId = null;
    }
    set({ isPolling: false });
  },

  pollCurrentlyPlaying: async () => {
    const { accessToken, tokenExpiry, logout } = get();
    if (!accessToken) return;

    // Check expiry
    let validToken = accessToken;
    if (tokenExpiry && Date.now() >= tokenExpiry - 60000) {
      const storedTokens = getStoredTokens();
      // Only attempt local PKCE refresh if a PKCE refresh token exists in localStorage
      if (storedTokens.refreshToken) {
        const refreshed = await refreshSpotifyToken();
        if (!refreshed) {
          logout();
          return;
        }
        validToken = refreshed;
        set({ accessToken: refreshed });
      }
      // If NextAuth manages the session, SessionProvider will push the refreshed token via SpotifyAuthSync
    }

    try {
      const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: {
          Authorization: `Bearer ${validToken}`,
        },
      });

      if (res.status === 204 || res.status === 202) {
        set({ hasActiveDevice: false });
        return;
      }

      if (res.status === 401) {
        const storedTokens = getStoredTokens();
        if (storedTokens.refreshToken) {
          const refreshed = await refreshSpotifyToken();
          if (!refreshed) {
            logout();
          } else {
            set({ accessToken: refreshed });
          }
        }
        return;
      }

      if (res.ok) {
        const data = await res.json();
        if (!data || !data.item) {
          set({ hasActiveDevice: false });
          return;
        }

        const item = data.item;
        const now = performance.now();
        set({
          hasActiveDevice: true,
          lastPollTimestamp: now,
          spotifyProgressMs: data.progress_ms || 0,
        });

        const playerStore = usePlayerStore.getState();
        const currentId = playerStore.currentTrack.id;

        // If new track detected
        if (item.id && item.id !== currentId) {
          const artistNames = item.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
          const albumArt = item.album?.images?.[0]?.url || '/demo/covers/neo-tokyo.svg';
          const cleanTitle = cleanTrackTitle(item.name);
          
          playerStore.setTrack({
            id: item.id,
            title: item.name,
            artist: artistNames,
            album: item.album?.name || '',
            albumArt: albumArt,
            durationMs: item.duration_ms,
            palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
            vibeTag: 'Spotify Live Stream',
            storyQuote: `${item.name} — ${artistNames}`,
            spotifyUri: item.uri,
          });

          // 1. Immediately clear old song lyrics to prevent wrong/stale lyrics showing
          playerStore.setLyrics([
            { timeMs: 0, text: `♪ Now Playing: ${item.name} ♪` },
          ]);

          // 2. Query intelligent LRCLIB studio-sync engine directly for Spotify tracks
          fetchLyricsFromLrclib(item.name, artistNames, item.duration_ms / 1000).then((lyricsResult) => {
            if (usePlayerStore.getState().currentTrack.id === item.id) {
              if (lyricsResult && lyricsResult.synced.length > 0) {
                playerStore.setLyrics(lyricsResult.synced);
              } else {
                // Exact title and artist fallback only if studio-sync yields no results
                const exactLocal = BATHROOM_VIBES_TRACKS.find(
                  (t) =>
                    t.title.toLowerCase() === cleanTitle.toLowerCase() &&
                    (t.artist.toLowerCase().includes(artistNames.toLowerCase()) ||
                     artistNames.toLowerCase().includes(t.artist.toLowerCase()))
                );

                if (exactLocal && exactLocal.lyrics.length > 0) {
                  playerStore.setLyrics(exactLocal.lyrics);
                } else if (lyricsResult && lyricsResult.plain) {
                  const plainLines = lyricsResult.plain
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean);
                  if (plainLines.length > 0) {
                    const stepMs = item.duration_ms / plainLines.length;
                    playerStore.setLyrics(
                      plainLines.map((text, i) => ({ timeMs: Math.round(i * stepMs), text }))
                    );
                  }
                } else {
                  playerStore.setLyrics([
                    { timeMs: 0, text: `♪ ${item.name} — ${artistNames} ♪` },
                    { timeMs: 2500, text: 'No synced lyrics found for this version' },
                  ]);
                }
              }
            }
          });
        }

        // Sync playback state
        playerStore.setIsPlaying(Boolean(data.is_playing));
        playerStore.setDurationMs(item.duration_ms);
        playerStore.setCurrentTimeMs(data.progress_ms || 0);
      }
    } catch (err) {
      console.error('Spotify poll error:', err);
    }
  },

  executePlaybackCommand: async (action, param) => {
    const { accessToken, isPremium } = get();
    if (!accessToken) return false;

    let url = 'https://api.spotify.com/v1/me/player';
    let method = 'PUT';
    let body: any = null;

    if (action === 'play') {
      url = `${url}/play`;
    } else if (action === 'pause') {
      url = `${url}/pause`;
    } else if (action === 'next') {
      url = `${url}/next`;
      method = 'POST';
    } else if (action === 'previous') {
      url = `${url}/previous`;
      method = 'POST';
    } else if (action === 'seek') {
      url = `${url}/seek?position_ms=${Math.round(param || 0)}`;
    }

    try {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.status === 403) {
        // Free user restriction -> passive observer mode
        set({ isPremium: false, observerMode: true });
        return false;
      }

      if (res.ok || res.status === 204) {
        // Trigger quick poll to sync
        setTimeout(() => get().pollCurrentlyPlaying(), 300);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Spotify command failed:', err);
      return false;
    }
  },

  playTrackUri: async (spotifyUri: string) => {
    const { accessToken } = get();
    if (!accessToken) return false;

    const isContext =
      spotifyUri.startsWith('spotify:playlist:') ||
      spotifyUri.startsWith('spotify:album:') ||
      spotifyUri.startsWith('spotify:artist:');

    const body = isContext ? { context_uri: spotifyUri } : { uris: [spotifyUri] };

    try {
      let res = await fetch('https://api.spotify.com/v1/me/player/play', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      // If 404 (no active player / device asleep), query available devices and retry
      if (res.status === 404) {
        try {
          const devRes = await fetch('https://api.spotify.com/v1/me/player/devices', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (devRes.ok) {
            const devData = await devRes.json();
            const devices = devData.devices || [];
            if (devices.length > 0) {
              const target = devices.find((d: any) => d.is_active) || devices[0];
              res = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${target.id}`, {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
              });
            }
          }
        } catch (devErr) {
          console.warn('Device wake fallback error:', devErr);
        }
      }

      if (res.status === 403) {
        set({ isPremium: false, observerMode: true });
        return false;
      }

      if (res.ok || res.status === 204) {
        setTimeout(() => get().pollCurrentlyPlaying(), 500);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to play Spotify URI:', err);
      return false;
    }
  },
}));
