import type { NexusAvailabilityStatus } from '../core/types';

export type RecordingVersionType =
  | 'studio'
  | 'live'
  | 'acoustic'
  | 'remaster'
  | 'remix'
  | 'cover'
  | 'slowed'
  | 'sped_up'
  | 'instrumental'
  | 'karaoke'
  | 'radio_edit'
  | 'demo';

export interface ExternalTrackIds {
  readonly isrc?: string;
  readonly mbid?: string;
  readonly spotifyId?: string;
  readonly audiusId?: string;
  readonly jamendoId?: string;
  readonly legacyMonochromeId?: string;
}

export interface SourceBinding {
  readonly providerId: string;
  readonly providerTrackId: string;
  readonly confidence: number;
  readonly verifiedAt: number;
  readonly streamUrl?: string;
  readonly format?: string;
  readonly bitrateKbps?: number;
}

/**
 * Canonical recording representation separating musical work & edition metadata
 * from volatile external provider IDs or ephemeral CDN stream links.
 */
export interface CanonicalTrack {
  readonly canonicalId: string;
  readonly title: string;
  readonly cleanTitle: string;
  readonly normalizedTitle: string;
  readonly phoneticTitle: string;
  readonly primaryArtist: string;
  readonly artists: readonly string[];
  readonly normalizedArtist: string;
  readonly phoneticArtist: string;
  readonly album: string;
  readonly durationMs: number;
  readonly versionType: RecordingVersionType;
  readonly isExplicit?: boolean;
  readonly language?: string;
  readonly genres: readonly string[];
  readonly ids: ExternalTrackIds;
  readonly artworkUrl?: string;
  readonly sourceRefs: readonly SourceBinding[];
  readonly availabilityStatus: NexusAvailabilityStatus;
  readonly palette?: readonly [string, string, string, string];
  readonly vibeTag?: string;
}
