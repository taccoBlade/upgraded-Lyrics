/**
 * GATEKEEPENGINE V2 - Layer 4: Backward Compatibility Adapters & Facades
 * Provides 100% backward-compatible Zustand store shims and metadata mappers,
 * allowing existing HUD components and 10 visualizer themes to operate seamlessly
 * without breaking legacy imports.
 * Strictly depends on Layer 0-3.
 */

import type { GatekeepTrack } from '../types/track';
import type { LyricLine } from '../types/sync';
import type { CurrentTrack, PlayerState, VisualizerMode, PlaybackMode } from '@/stores/usePlayerStore';

export type { CurrentTrack, PlayerState, VisualizerMode, PlaybackMode };

/**
 * Maps a GatekeepTrack domain model to the legacy CurrentTrack format.
 */
export function mapGatekeepTrackToCurrentTrack(track: GatekeepTrack | null | undefined): CurrentTrack {
  if (!track) {
    return {
      id: '',
      title: '',
      artist: '',
      album: '',
      albumArt: '',
      durationMs: 0,
      palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
      vibeTag: '',
      storyQuote: '',
    };
  }

  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    albumArt: track.albumArt,
    audioSrc: track.audioSrc ?? track.stream?.streamUrl,
    durationMs: track.durationMs,
    palette: track.palette,
    vibeTag: track.vibeTag,
    storyQuote: track.storyQuote,
    spotifyUri: track.spotifyUri,
  };
}

/**
 * Maps a legacy CurrentTrack format back to the GatekeepTrack domain model.
 */
export function mapCurrentTrackToGatekeepTrack(legacy: CurrentTrack, provider = 'demo'): GatekeepTrack {
  return {
    id: legacy.id,
    title: legacy.title,
    artist: legacy.artist,
    album: legacy.album,
    albumArt: legacy.albumArt,
    durationMs: legacy.durationMs,
    palette: legacy.palette,
    vibeTag: legacy.vibeTag,
    storyQuote: legacy.storyQuote,
    audioSrc: legacy.audioSrc,
    spotifyUri: legacy.spotifyUri,
    provider: legacy.id.startsWith('ytmusic:') ? 'youtube-music' : provider,
    stream: legacy.audioSrc
      ? {
          streamUrl: legacy.audioSrc,
          format: 'audio/mpeg',
          requiresCORS: false,
          isPermitted: true,
          providerId: provider,
        }
      : undefined,
  };
}

/**
 * Contract for the Backward-Compatible Store Shim.
 * Facade implementing the full Zustand PlayerState interface
 * while internally dispatching commands to GatekeepEngine V2 subsystems.
 */
export interface IPlayerStoreShim {
  /** Underlying Zustand store access */
  getState(): PlayerState;
  /** Subscribe to legacy store state changes */
  subscribe(listener: (state: PlayerState, prevState: PlayerState) => void): () => void;
  /** Synchronize high-level engine state into legacy store */
  syncFromEngine(
    playbackSnapshot: {
      isPlaying: boolean;
      currentTimeMs: number;
      durationMs: number;
      volume: number;
      isMuted: boolean;
      isAutoplayBlocked: boolean;
    },
    track: GatekeepTrack | null,
    lyrics: readonly LyricLine[],
    activeLineIndex: number
  ): void;
}
