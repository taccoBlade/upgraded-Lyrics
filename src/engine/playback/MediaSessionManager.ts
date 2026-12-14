/**
 * GATEKEEPENGINE V2 - Playback Transport: MediaSession Manager
 * OS & Lockscreen media controls via Web MediaSession API.
 * Safely guards against SSR, headless environments, and unsupported browser actions.
 */

export interface MediaSessionTrackInfo {
  readonly title: string;
  readonly artist: string;
  readonly album?: string;
  readonly albumArt?: string;
}

export interface MediaSessionActionHandlers {
  readonly play?: () => void;
  readonly pause?: () => void;
  readonly seekto?: (details: { seekTime?: number; fastSeek?: boolean }) => void;
  readonly seekforward?: (details: { seekOffset?: number }) => void;
  readonly seekbackward?: (details: { seekOffset?: number }) => void;
  readonly previoustrack?: () => void;
  readonly nexttrack?: () => void;
  readonly stop?: () => void;
}

export interface PositionStatePayload {
  readonly duration: number; // in seconds
  readonly playbackRate?: number;
  readonly position: number; // in seconds
}

function resolveArtworkUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || /\.svg(?:[?#]|$)/i.test(trimmed) || trimmed.startsWith('data:image/svg')) {
    return undefined;
  }
  if (trimmed.startsWith('/') && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${trimmed}`;
  }
  return trimmed;
}

function inferArtworkMimeType(url?: string): string | undefined {
  if (!url) return undefined;
  const clean = url.split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  return undefined;
}

export class MediaSessionManager {
  private lastPositionUpdateEpoch = 0;
  private readonly POSITION_THROTTLE_MS = 100;

  /**
   * Check if the browser supports navigator.mediaSession
   */
  public isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'mediaSession' in navigator &&
      Boolean(navigator.mediaSession)
    );
  }

  /**
   * Update lockscreen / notification center track metadata
   */
  public updateMetadata(track: MediaSessionTrackInfo | null): void {
    if (!this.isSupported()) return;

    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }

    if (typeof MediaMetadata !== 'undefined') {
      const resolvedArt = resolveArtworkUrl(track.albumArt);
      const artType = inferArtworkMimeType(resolvedArt);
      const artwork = resolvedArt
        ? [
            { src: resolvedArt, sizes: '96x96', ...(artType ? { type: artType } : {}) },
            { src: resolvedArt, sizes: '128x128', ...(artType ? { type: artType } : {}) },
            { src: resolvedArt, sizes: '192x192', ...(artType ? { type: artType } : {}) },
            { src: resolvedArt, sizes: '256x256', ...(artType ? { type: artType } : {}) },
            { src: resolvedArt, sizes: '512x512', ...(artType ? { type: artType } : {}) },
          ]
        : [];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'GATEKEEP Single',
        artwork,
      });
    }
  }

  /**
   * Register hardware/lockscreen action handlers with defensive fallback
   */
  public setActionHandlers(handlers: MediaSessionActionHandlers): void {
    if (!this.isSupported()) return;

    const actionList: (keyof MediaSessionActionHandlers)[] = [
      'play',
      'pause',
      'seekto',
      'seekforward',
      'seekbackward',
      'previoustrack',
      'nexttrack',
      'stop',
    ];

    for (const action of actionList) {
      try {
        const handler = handlers[action];
        if (handler) {
          navigator.mediaSession.setActionHandler(action as MediaSessionAction, (details) => {
            try {
              handler(details as any);
            } catch (err) {
              console.warn(`[MediaSession] Error executing action '${action}':`, err);
            }
          });
        } else {
          navigator.mediaSession.setActionHandler(action as MediaSessionAction, null);
        }
      } catch {
        // Some browsers throw on unsupported actions (e.g. Firefox desktop for seekto)
      }
    }
  }

  /**
   * Set playbackState: 'playing' | 'paused' | 'none'
   */
  public updatePlaybackState(state: 'none' | 'paused' | 'playing'): void {
    if (!this.isSupported()) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore unsupported browser quirk
    }
  }

  /**
   * Update position state with throttling to prevent excessive IPC traffic
   */
  public updatePositionState(state: PositionStatePayload): void {
    if (!this.isSupported()) return;
    if (typeof navigator.mediaSession.setPositionState !== 'function') return;

    const now = Date.now();
    if (now - this.lastPositionUpdateEpoch < this.POSITION_THROTTLE_MS) {
      return;
    }
    this.lastPositionUpdateEpoch = now;

    const duration = state.duration;
    const position = Math.max(0, Math.min(state.position, duration));

    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) {
      return;
    }

    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: state.playbackRate ?? 1.0,
        position,
      });
    } catch {
      // Ignore InvalidStateError or non-finite position errors in non-standard browsers
    }
  }

  /**
   * Clear all handlers and metadata on unmount or shutdown
   */
  public dispose(): void {
    if (!this.isSupported()) return;
    try {
      navigator.mediaSession.metadata = null;
      const actions: MediaSessionAction[] = [
        'play',
        'pause',
        'seekto',
        'seekforward',
        'seekbackward',
        'previoustrack',
        'nexttrack',
        'stop',
      ];
      for (const action of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore
    }
  }
}
