import { create } from 'zustand';
import {
  getStoredClientId,
  setStoredClientId,
  getStoredTokens,
  clearSpotifyStorage,
  refreshSpotifyToken,
} from '@/lib/spotifyAuth';
import { EMPTY_TRACK, usePlayerStore } from '@/stores/usePlayerStore';
import { fetchLyrics, fetchLyricsFromLrclib, cleanTrackTitle } from '@/lib/lrclib';
import { SpotifyItemType } from '@/lib/spotifyUrl';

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
  isAuthLoading: boolean;
  isPolling: boolean;
  hasActiveDevice: boolean;
  currentDevice: SpotifyDevice | null;
  isPremium: boolean;
  observerMode: boolean;
  lastPollTimestamp: number;
  spotifyProgressMs: number;
  isSetupModalOpen: boolean;
  webPlaybackDeviceId: string | null;
  isNoDeviceModalOpen: boolean;
  profileName: string | null;
  profileProduct: string | null;

  // Actions
  initAuth: () => void;
  saveClientId: (id: string) => void;
  setTokens: (accessToken: string, refreshToken: string, expiresIn: number) => void;
  setToken: (token: string, expiresIn?: number, selectPlayback?: boolean) => void;
  setAuthenticated: (val: boolean) => void;
  logout: () => void;
  startPolling: () => void;
  stopPolling: () => void;
  openSetupModal: () => void;
  closeSetupModal: () => void;
  openNoDeviceModal: () => void;
  closeNoDeviceModal: () => void;
  setWebPlaybackDeviceId: (id: string | null) => void;
  executePlaybackCommand: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume', param?: any) => Promise<boolean>;
  fetchUserProfile: () => Promise<void>;
  fetchUserPlaylists: () => Promise<Array<{ id: string; name: string; uri: string; imageUrl: string; totalTracks: number }>>;
  playTrackUri: (spotifyUri: string) => Promise<boolean>;
  fetchAndPlayItem: (type: SpotifyItemType, id: string) => Promise<boolean>;
  fetchRecentlyPlayedTrack: () => Promise<boolean>;
  pollCurrentlyPlaying: () => Promise<void>;
}

let pollingIntervalId: NodeJS.Timeout | null = null;
let retryTimeoutId: NodeJS.Timeout | null = null;
let listenersAttached = false;

function isNativePlaybackProtected() {
  const player = usePlayerStore.getState();
  if (player.preferredPlaybackSource === 'gatekeep') return true;
  return (
    player.mode === 'demo' &&
    (player.isPlaying || Boolean(player.currentTrack.audioSrc) || Boolean(player.currentTrack.id))
  );
}

function catalogSelected() {
  return isNativePlaybackProtected();
}

export const useSpotifyStore = create<SpotifyState>((set, get) => ({
  clientId: '',
  accessToken: null,
  refreshToken: null,
  tokenExpiry: null,
  isAuthenticated: false,
  isAuthLoading: true,
  isPolling: false,
  hasActiveDevice: false,
  currentDevice: null,
  isPremium: true,
  observerMode: false,
  lastPollTimestamp: 0,
  spotifyProgressMs: 0,
  isSetupModalOpen: false,
  webPlaybackDeviceId: null,
  isNoDeviceModalOpen: false,
  profileName: null,
  profileProduct: null,

  openSetupModal: () => set({ isSetupModalOpen: true }),
  closeSetupModal: () => set({ isSetupModalOpen: false }),
  openNoDeviceModal: () => set({ isNoDeviceModalOpen: true }),
  closeNoDeviceModal: () => set({ isNoDeviceModalOpen: false }),
  setWebPlaybackDeviceId: (id) => set({ webPlaybackDeviceId: id, hasActiveDevice: Boolean(id) }),

  initAuth: async () => {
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

    // When valid unexpired credentials exist, immediately switch to Spotify mode and start live sync
    if (isValid) {
      set({ isAuthLoading: false });
      if (!catalogSelected()) usePlayerStore.getState().setMode('spotify');
      void get().fetchUserProfile();
      get().fetchRecentlyPlayedTrack();
      if (!get().isPolling) {
        get().startPolling();
      }
      return;
    }

    // When access token is expired or missing but a refresh token exists, silently refresh
    if (refreshToken && clientId) {
      try {
        const refreshed = await refreshSpotifyToken();
        if (refreshed) {
          const updated = getStoredTokens();
          set({
            accessToken: refreshed,
            refreshToken: updated.refreshToken || refreshToken,
            tokenExpiry: updated.expiry,
            isAuthenticated: true,
            isAuthLoading: false,
          });
          if (!catalogSelected()) usePlayerStore.getState().setMode('spotify');
          get().fetchRecentlyPlayedTrack();
          if (!get().isPolling) {
            get().startPolling();
          }
          return;
        }
      } catch (err) {
        console.warn('Auto-refresh Spotify token on initAuth failed:', err);
      }
    }

    set({ isAuthLoading: false });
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
    if (!catalogSelected()) usePlayerStore.getState().setMode('spotify');
    void get().fetchUserProfile();
    get().startPolling();
  },

  setToken: (token: string, expiresIn = 3600, selectPlayback = true) => {
    const expiry = Date.now() + expiresIn * 1000;
    set({
      accessToken: token,
      tokenExpiry: expiry,
      isAuthenticated: true,
    });
    const playerState = usePlayerStore.getState();
    if (
      selectPlayback &&
      playerState.preferredPlaybackSource !== 'gatekeep' &&
      !(playerState.mode === 'demo' && playerState.isPlaying)
    ) {
      playerState.setMode('spotify');
    }
    void get().fetchUserProfile();
    get().startPolling();
  },

  setAuthenticated: (val: boolean) => set({ isAuthenticated: val }),

  logout: () => {
    get().stopPolling();
    if (retryTimeoutId) {
      clearTimeout(retryTimeoutId);
      retryTimeoutId = null;
    }
    clearSpotifyStorage();
    if (typeof window !== 'undefined') {
      localStorage.removeItem('gatekeep_login_gate_dismissed');
    }
    if (usePlayerStore.getState().mode === 'spotify') {
      usePlayerStore.getState().setMode('demo');
      usePlayerStore.getState().setIsPlaying(false);
      usePlayerStore.getState().setTrack(EMPTY_TRACK);
    }
    set({
      clientId: getStoredClientId(),
      accessToken: null,
      refreshToken: null,
      tokenExpiry: null,
      isAuthenticated: false,
      isAuthLoading: false,
      hasActiveDevice: false,
      profileName: null,
      profileProduct: null,
      currentDevice: null,
      observerMode: false,
      lastPollTimestamp: 0,
      spotifyProgressMs: 0,
      webPlaybackDeviceId: null,
      isNoDeviceModalOpen: false,
    });
  },

  startPolling: () => {
    if (pollingIntervalId) return;
    if (retryTimeoutId) {
      clearTimeout(retryTimeoutId);
      retryTimeoutId = null;
    }
    set({ isPolling: true });

    // Immediate poll
    get().pollCurrentlyPlaying();

    // High-frequency 1200ms polling for instant song-change detection
    pollingIntervalId = setInterval(() => {
      get().pollCurrentlyPlaying();
    }, 1200);

    // Attach visibility/focus listener to poll immediately when tab gains focus
    if (!listenersAttached && typeof window !== 'undefined') {
      listenersAttached = true;
      const onWake = () => {
        if (get().isAuthenticated) {
          get().pollCurrentlyPlaying();
        }
      };
      window.addEventListener('focus', onWake);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          onWake();
        }
      });
    }
  },

  stopPolling: () => {
    if (pollingIntervalId) {
      clearInterval(pollingIntervalId);
      pollingIntervalId = null;
    }
    if (retryTimeoutId) {
      clearTimeout(retryTimeoutId);
      retryTimeoutId = null;
    }
    set({ isPolling: false });
  },

  pollCurrentlyPlaying: async () => {
    const { accessToken, tokenExpiry, logout } = get();
    if (!accessToken || catalogSelected()) return;

    // Check expiry
    let validToken = accessToken;
    if (tokenExpiry && Date.now() >= tokenExpiry - 60000) {
      const storedTokens = getStoredTokens();
      if (storedTokens.refreshToken) {
        const refreshed = await refreshSpotifyToken();
        if (!refreshed) {
          logout();
          return;
        }
        validToken = refreshed;
        set({ accessToken: refreshed });
      }
    }

    const fetchStart = performance.now();
    try {
      let res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: {
          Authorization: `Bearer ${validToken}`,
        },
      });

      // If currently-playing is idle/paused, query full playback state
      if (res.status === 204 || res.status === 202) {
        res = await fetch('https://api.spotify.com/v1/me/player', {
          headers: {
            Authorization: `Bearer ${validToken}`,
          },
        });
      }
      if (catalogSelected()) return;
      const fetchDuration = performance.now() - fetchStart;

      if (res.status === 204 || res.status === 202) {
        set({ hasActiveDevice: false });
        usePlayerStore.getState().setIsPlaying(false);
        return;
      }

      if (res.status === 429) {
        const retryAfterSec = parseInt(res.headers.get('Retry-After') || '5', 10);
        get().stopPolling();
        if (retryTimeoutId) {
          clearTimeout(retryTimeoutId);
        }
        retryTimeoutId = setTimeout(() => {
          retryTimeoutId = null;
          if (get().isAuthenticated && usePlayerStore.getState().mode === 'spotify') {
            get().startPolling();
          }
        }, Math.max(1, retryAfterSec) * 1000);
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
        if (catalogSelected()) return;
        if (!data || !data.item) {
          set({ hasActiveDevice: false });
          usePlayerStore.getState().setIsPlaying(false);
          return;
        }

        const item = data.item;
        const now = performance.now();

        // High-precision latency compensation:
        // Half of fetch round-trip duration accounts for network transit time from Spotify to client
        const latencyLeadMs = data.is_playing ? Math.round(fetchDuration / 2) : 0;
        const realProgressMs = (data.progress_ms || 0) + latencyLeadMs;

        set({
          hasActiveDevice: true,
          lastPollTimestamp: now,
          spotifyProgressMs: realProgressMs,
        });

        const playerStore = usePlayerStore.getState();
        const currentId = playerStore.currentTrack.id;

        // Switch to Spotify mode ONLY if Spotify is actively playing music and native playback is not active/preferred
        if (data.is_playing && playerStore.mode !== 'spotify' && !isNativePlaybackProtected()) {
          playerStore.setMode('spotify');
        }

        // If new track detected on Spotify (user changed track in Spotify app)
        if (item.id && item.id !== currentId) {
          const artistNames = item.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
          const albumArt = item.album?.images?.[0]?.url || '/demo/covers/neo-tokyo.svg';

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

          // 1. Clear previous track lyrics and enter explicit LOADING state (never invent placeholder lyrics)
          playerStore.setLyrics([], 'loading');

          // 2. Query multi-source waterfall lyric engine (LRCLIB -> Kugou KRC -> Netease -> Plain)
          fetchLyrics(item.name, artistNames, item.duration_ms / 1000)
            .then((lyricsResult) => {
              if (usePlayerStore.getState().currentTrack.id !== item.id) return;
              if (lyricsResult && lyricsResult.synced.length > 0) {
                playerStore.setLyrics(lyricsResult.synced, 'loaded');
              } else if (lyricsResult && lyricsResult.plain) {
                const plainLines = lyricsResult.plain
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean);
                if (plainLines.length > 0) {
                  const stepMs = item.duration_ms / plainLines.length;
                  playerStore.setLyrics(
                    plainLines.map((text, i) => ({ timeMs: Math.round(i * stepMs), text, isEstimated: true })),
                    'loaded'
                  );
                  return;
                }
                playerStore.setLyricsStatus(lyricsResult.isInstrumental ? 'instrumental' : 'unavailable');
              } else if (lyricsResult?.isInstrumental) {
                playerStore.setLyricsStatus('instrumental');
              } else {
                playerStore.setLyricsStatus('unavailable');
              }
            })
            .catch(() => {
              if (usePlayerStore.getState().currentTrack.id === item.id) {
                playerStore.setLyricsStatus('error');
              }
            });
        }

        // Sync playback state smoothly
        playerStore.setIsPlaying(Boolean(data.is_playing));
        playerStore.setDurationMs(item.duration_ms);

        // High-precision clock sync: Realign if drift exceeds 250ms or when paused
        const currentProgress = playerStore.currentTimeMs;
        const targetProgress = data.is_playing ? realProgressMs : (data.progress_ms || 0);
        const drift = Math.abs(currentProgress - targetProgress);
        if (drift > 250 || !data.is_playing) {
          playerStore.setCurrentTimeMs(targetProgress);
        }
      }
    } catch (err) {
      console.error('Spotify poll error:', err);
    }
  },

  fetchUserProfile: async () => {
    const { accessToken } = get();
    if (!accessToken) return;
    try {
      const res = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return;
      const data: any = await res.json();
      set({
        profileName: data?.display_name || data?.id || null,
        profileProduct: data?.product || null,
      });
    } catch {
      // Optional metadata — non-fatal if rate-limited or offline
    }
  },

  fetchUserPlaylists: async () => {
    const { accessToken } = get();
    if (!accessToken) return [];
    try {
      const items: any[] = [];
      let url: string | null = 'https://api.spotify.com/v1/me/playlists?limit=50';
      while (url && items.length < 100) {
        const res: Response = await fetch(url, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) break;
        const data: any = await res.json();
        if (Array.isArray(data.items)) {
          items.push(...data.items);
        }
        url = data.next || null;
      }
      return items.filter(Boolean).map((p: any) => ({
        id: p.id,
        name: p.name,
        uri: p.uri,
        imageUrl: p.images?.[0]?.url || '',
        totalTracks: p.tracks?.total || 0,
        isPrivate: !p.public,
        isCollaborative: Boolean(p.collaborative),
      }));
    } catch {
      return [];
    }
  },

  fetchRecentlyPlayedTrack: async (): Promise<boolean> => {
    const { accessToken } = get();
    if (!accessToken) return false;

    try {
      // 1. Check currently-playing first
      let res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      let trackItem: any = null;
      if (res.ok && res.status !== 204) {
        const data = await res.json();
        trackItem = data?.item;
      }

      // 2. Fallback to full player endpoint
      if (!trackItem) {
        const playerRes = await fetch('https://api.spotify.com/v1/me/player', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (playerRes.ok && playerRes.status !== 204) {
          const playerData = await playerRes.json();
          trackItem = playerData?.item;
        }
      }

      // 3. Fallback to recently-played endpoint
      if (!trackItem) {
        const recentRes = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=1', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (recentRes.ok && recentRes.status !== 204) {
          const recentData = await recentRes.json();
          trackItem = recentData?.items?.[0]?.track;
        }
      }

      if (catalogSelected()) return false;
      if (usePlayerStore.getState().isPlaying) return true;
      if (trackItem && trackItem.id) {
        const artistNames = trackItem.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
        const albumArt = trackItem.album?.images?.[0]?.url || '/demo/covers/neo-tokyo.svg';

        const playerStore = usePlayerStore.getState();
        playerStore.setTrack({
          id: trackItem.id,
          title: trackItem.name,
          artist: artistNames,
          album: trackItem.album?.name || '',
          albumArt: albumArt,
          durationMs: trackItem.duration_ms,
          palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
          vibeTag: 'Spotify Stream',
          storyQuote: `${trackItem.name} — ${artistNames}`,
          spotifyUri: trackItem.uri,
        });
        playerStore.setIsPlaying(false);
        playerStore.setCurrentTimeMs(0);

        playerStore.setLyrics([], 'loading');
        // 4. Pre-fetch synchronized lyrics
        fetchLyrics(trackItem.name, artistNames, trackItem.duration_ms / 1000)
          .then((lyricsResult) => {
            if (usePlayerStore.getState().currentTrack.id !== trackItem.id) return;
            if (lyricsResult && lyricsResult.synced.length > 0) {
              playerStore.setLyrics(lyricsResult.synced, 'loaded');
            } else if (lyricsResult && lyricsResult.plain) {
              const plainLines = lyricsResult.plain
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
              if (plainLines.length > 0) {
                const stepMs = trackItem.duration_ms / plainLines.length;
                playerStore.setLyrics(
                  plainLines.map((text, i) => ({ timeMs: Math.round(i * stepMs), text, isEstimated: true })),
                  'loaded'
                );
                return;
              }
              playerStore.setLyricsStatus(lyricsResult.isInstrumental ? 'instrumental' : 'unavailable');
            } else if (lyricsResult?.isInstrumental) {
              playerStore.setLyricsStatus('instrumental');
            } else {
              playerStore.setLyricsStatus('unavailable');
            }
          })
          .catch(() => {
            if (usePlayerStore.getState().currentTrack.id === trackItem.id) {
              playerStore.setLyricsStatus('error');
            }
          });

        return true;
      }
      return false;
    } catch (err) {
      console.warn('Spotify fetchRecentlyPlayedTrack notice:', err);
      return false;
    }
  },

  executePlaybackCommand: async (action, param) => {
    const { accessToken } = get();
    if (!accessToken) return false;

    let url = 'https://api.spotify.com/v1/me/player';
    let method = 'PUT';
    let body: any = null;

    if (action === 'play') {
      url = `${url}/play`;
      if (typeof param === 'string' && param.startsWith('spotify:')) {
        body = param.startsWith('spotify:track:') ? { uris: [param] } : { context_uri: param };
      }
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
    } else if (action === 'volume') {
      const vol = Math.max(0, Math.min(100, Math.round(param ?? 100)));
      url = `${url}/volume?volume_percent=${vol}`;
    }

    try {
      let res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      // If 404 on play command, try waking web player or finding active device
      if (res.status === 404 && action === 'play') {
        const { webPlaybackDeviceId } = get();
        if (webPlaybackDeviceId) {
          res = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${webPlaybackDeviceId}`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          });
        }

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
                });
              } else {
                set({ isNoDeviceModalOpen: true });
                return false;
              }
            } else {
              set({ isNoDeviceModalOpen: true });
              return false;
            }
          } catch {
            set({ isNoDeviceModalOpen: true });
            return false;
          }
        }
      }

      if (res.status === 404 && action === 'play') {
        set({ isNoDeviceModalOpen: true });
        return false;
      }

      if (res.status === 404) {
        set({ isNoDeviceModalOpen: true });
        return false;
      }

      if (res.status === 403) {
        set({ isPremium: false, observerMode: true, isNoDeviceModalOpen: true });
        return false;
      }

      if (res.ok || res.status === 204) {
        // Quick poll to sync
        setTimeout(() => get().pollCurrentlyPlaying(), 250);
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

      if (res.status === 404) {
        set({ isNoDeviceModalOpen: true });
        return false;
      }

      if (res.status === 403) {
        set({ isPremium: false, observerMode: true, isNoDeviceModalOpen: true });
        return false;
      }

      if (res.ok || res.status === 204) {
        setTimeout(() => get().pollCurrentlyPlaying(), 400);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to play Spotify URI:', err);
      return false;
    }
  },

  fetchAndPlayItem: async (type: SpotifyItemType, id: string): Promise<boolean> => {
    const { accessToken, playTrackUri } = get();
    const playerStore = usePlayerStore.getState();

    // 1. If authenticated with Spotify, query Spotify Web API directly
    if (accessToken) {
      try {
        if (type === 'track') {
          const res = await fetch(`https://api.spotify.com/v1/tracks/${id}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const track = await res.json();
            const artists = track.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
            const albumArt = track.album?.images?.[0]?.url || '/demo/covers/neo-tokyo.svg';

            playerStore.setMode('spotify');
            playerStore.setTrack({
              id: track.id,
              title: track.name,
              artist: artists,
              album: track.album?.name || '',
              albumArt: albumArt,
              durationMs: track.duration_ms,
              palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
              vibeTag: 'Spotify',
              storyQuote: `${track.name} — ${artists}`,
              spotifyUri: track.uri,
            });

            // Fetch lyrics
            fetchLyricsFromLrclib(track.name, artists, track.duration_ms / 1000).then((res) => {
              if (res?.synced?.length) {
                playerStore.setLyrics(res.synced);
              }
            });

            // Attempt playback on active Spotify device
            return await playTrackUri(track.uri);
          }
        } else if (type === 'playlist' || type === 'album') {
          const endpoint = type === 'playlist' ? `playlists/${id}` : `albums/${id}`;
          const res = await fetch(`https://api.spotify.com/v1/${endpoint}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const collection = await res.json();
            const firstItem =
              type === 'playlist'
                ? collection.tracks?.items?.[0]?.track
                : collection.tracks?.items?.[0];

            if (firstItem) {
              const artists = firstItem.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
              const albumArt =
                collection.images?.[0]?.url ||
                firstItem.album?.images?.[0]?.url ||
                '/demo/covers/neo-tokyo.svg';

              playerStore.setMode('spotify');
              playerStore.setTrack({
                id: firstItem.id,
                title: firstItem.name,
                artist: artists,
                album: collection.name || '',
                albumArt: albumArt,
                durationMs: firstItem.duration_ms,
                palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
                vibeTag: `${type === 'playlist' ? 'Playlist' : 'Album'}: ${collection.name}`,
                storyQuote: `${firstItem.name} — ${artists}`,
                spotifyUri: firstItem.uri,
              });

              fetchLyricsFromLrclib(firstItem.name, artists, firstItem.duration_ms / 1000).then((res) => {
                if (res?.synced?.length) {
                  playerStore.setLyrics(res.synced);
                }
              });
            }

            // Play context URI on device
            const contextUri = `spotify:${type}:${id}`;
            return await playTrackUri(contextUri);
          }
        }
      } catch (err) {
        console.error('Error fetching Spotify item metadata:', err);
      }
    }

    // 2. Unauthenticated fallback via Spotify oEmbed
    try {
      const oembedUrl = `https://open.spotify.com/oembed?url=https://open.spotify.com/${type}/${id}`;
      const oembedRes = await fetch(oembedUrl);
      if (oembedRes.ok) {
        const oembed = await oembedRes.json();
        const title = oembed.title || 'Spotify Track';
        const albumArt = oembed.thumbnail_url || '/demo/covers/neo-tokyo.svg';

        playerStore.setTrack({
          id: id,
          title: title,
          artist: 'Spotify',
          album: oembed.provider_name || 'Spotify',
          albumArt: albumArt,
          durationMs: 180000,
          palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
          vibeTag: 'Spotify Stream',
          storyQuote: title,
          spotifyUri: `spotify:${type}:${id}`,
        });

        fetchLyricsFromLrclib(title, '', 180).then((res) => {
          if (res?.synced?.length) {
            playerStore.setLyrics(res.synced);
          }
        });
        return true;
      }
    } catch (e) {
      console.warn('oEmbed lookup failed:', e);
    }

    return false;
  },
}));
