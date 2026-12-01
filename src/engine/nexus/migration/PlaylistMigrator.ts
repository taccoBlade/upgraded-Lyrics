import type { GatekeepTrack } from '../../types/track';
import { cleanTrackTitle, splitArtistCredits } from '../identity/normalize';
import { classifyRecordingVersion } from '../identity/versionClassifier';
import { RecordingMatcher } from '../matching/RecordingMatcher';
import type { CanonicalTrack } from '../identity/types';
import { toCanonicalTrack } from '../identity/mapper';

export interface LegacyTrackRecord {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly albumArt?: string;
  readonly durationMs: number;
  readonly audioSrc?: string;
  readonly spotifyUri?: string;
  readonly isrc?: string;
  readonly mbid?: string;
  readonly provider?: string;
  readonly legacyProvider?: string;
  readonly legacyTrackId?: string;
  readonly canonicalId?: string;
  readonly matchStatus?: 'matched' | 'unresolved' | 'ambiguous';
  readonly resolvedProviderId?: string;
  readonly temporarilyUnplayable?: boolean;
  readonly originalTitle?: string;
  readonly originalArtist?: string;
  readonly originalAlbum?: string;
  readonly originalDurationMs?: number;
}

export interface LegacyPlaylistRecord {
  readonly id: string;
  readonly name: string;
  readonly trackIds: readonly string[];
}

export interface MigrationInput {
  readonly tracks: readonly LegacyTrackRecord[];
  readonly playlists: readonly LegacyPlaylistRecord[];
  readonly favouriteTrackIds?: readonly string[];
  readonly historyTrackIds?: readonly string[];
}

export interface MigrationReport {
  readonly dryRun: boolean;
  readonly totalTracks: number;
  readonly legacyMonochromeTracks: number;
  readonly alreadyMigrated: number;
  readonly reboundTracks: number;
  readonly preservedUnmatchedTracks: number;
  readonly playlistsProcessed: number;
  readonly deletedTracks: 0;
  readonly timestamp: number;
}

export interface MigrationSnapshot {
  readonly createdAt: number;
  readonly input: MigrationInput;
}

export interface MigrationResult {
  readonly report: MigrationReport;
  readonly snapshot: MigrationSnapshot;
  readonly migratedTracks: LegacyTrackRecord[];
  readonly canonicalRecords: CanonicalTrack[];
  readonly playlists: LegacyPlaylistRecord[];
  readonly favouriteTrackIds: readonly string[];
  readonly historyTrackIds: readonly string[];
}

export type CandidateLookupFn = (query: {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  isrc?: string;
}) => Promise<readonly GatekeepTrack[]>;

function isLegacyMonochrome(track: LegacyTrackRecord): boolean {
  return (
    track.provider === 'monochrome' ||
    track.id.startsWith('monochrome:') ||
    (track.audioSrc?.includes('tracks.monochrome.st') ?? false)
  );
}

/**
 * Non-destructive idempotent playlist & library migrator converting broken
 * monochrome:* references into CanonicalTrack records while never deleting user songs.
 */
export class PlaylistMigrator {
  static createSnapshot(input: MigrationInput): MigrationSnapshot {
    return {
      createdAt: Date.now(),
      input: {
        tracks: input.tracks.map((t) => ({ ...t })),
        playlists: input.playlists.map((p) => ({ ...p, trackIds: [...p.trackIds] })),
        favouriteTrackIds: [...(input.favouriteTrackIds ?? [])],
        historyTrackIds: [...(input.historyTrackIds ?? [])],
      },
    };
  }

  static rollback(snapshot: MigrationSnapshot): MigrationInput {
    return {
      tracks: snapshot.input.tracks.map((t) => ({ ...t })),
      playlists: snapshot.input.playlists.map((p) => ({ ...p, trackIds: [...p.trackIds] })),
      favouriteTrackIds: [...(snapshot.input.favouriteTrackIds ?? [])],
      historyTrackIds: [...(snapshot.input.historyTrackIds ?? [])],
    };
  }

  static async migrate(
    input: MigrationInput,
    options: { dryRun?: boolean; lookupCandidates?: CandidateLookupFn } = {}
  ): Promise<MigrationResult> {
    const dryRun = Boolean(options.dryRun);
    const snapshot = PlaylistMigrator.createSnapshot(input);

    let legacyMonochromeTracks = 0;
    let alreadyMigrated = 0;
    let reboundTracks = 0;
    let preservedUnmatchedTracks = 0;

    const migratedTracks: LegacyTrackRecord[] = [];
    const canonicalRecords: CanonicalTrack[] = [];

    for (const track of input.tracks) {
      const legacy = isLegacyMonochrome(track);
      if (legacy) legacyMonochromeTracks++;

      // Idempotent guard: already stamped with canonicalId & explicit status
      const hasCanonicalStamp = Boolean(track.canonicalId && track.matchStatus);
      const { cleanTitle } = cleanTrackTitle(track.title);
      const primaryArtist = splitArtistCredits(track.artist)[0] || track.artist;
      const version = classifyRecordingVersion(track.title, track.album).versionType;
      const computedCanonicalId =
        track.canonicalId ||
        (track.isrc
          ? `isrc:${track.isrc.toUpperCase()}`
          : `canon:${cleanTitle.toLowerCase()}::${primaryArtist.toLowerCase()}::${version}`);

      let updated: LegacyTrackRecord = {
        ...track,
        originalTitle: track.originalTitle ?? track.title,
        originalArtist: track.originalArtist ?? track.artist,
        originalAlbum: track.originalAlbum ?? track.album,
        originalDurationMs: track.originalDurationMs ?? track.durationMs,
        legacyProvider: track.legacyProvider ?? (legacy ? 'monochrome' : track.provider),
        legacyTrackId: track.legacyTrackId ?? (legacy ? track.id : undefined),
        canonicalId: computedCanonicalId,
      };

      if (hasCanonicalStamp && (!legacy || track.matchStatus === 'matched')) {
        alreadyMigrated++;
        migratedTracks.push(updated);
        continue;
      }

      let boundCandidate: GatekeepTrack | null = null;
      if (legacy && options.lookupCandidates) {
        const candidates = await options.lookupCandidates({
          title: updated.originalTitle || updated.title,
          artist: updated.originalArtist || updated.artist,
          album: updated.originalAlbum || updated.album,
          durationMs: updated.originalDurationMs || updated.durationMs,
          isrc: updated.isrc,
        });

        let bestScore = 0;
        for (const cand of candidates) {
          if (cand.provider === 'monochrome') continue;
          const evalRes = RecordingMatcher.evaluate(
            {
              title: updated.originalTitle || updated.title,
              artist: updated.originalArtist || updated.artist,
              album: updated.originalAlbum || updated.album,
              durationMs: updated.originalDurationMs || updated.durationMs,
              isrc: updated.isrc,
              spotifyId: updated.spotifyUri?.replace('spotify:track:', ''),
            },
            cand
          );
          if (evalRes.accepted && evalRes.confidence > bestScore) {
            bestScore = evalRes.confidence;
            boundCandidate = cand;
          }
        }
      }

      if (boundCandidate) {
        reboundTracks++;
        updated = {
          ...updated,
          audioSrc: boundCandidate.audioSrc ?? boundCandidate.stream?.streamUrl,
          provider: boundCandidate.provider,
          resolvedProviderId: boundCandidate.provider,
          matchStatus: 'matched',
          temporarilyUnplayable: false,
        };
      } else if (legacy) {
        preservedUnmatchedTracks++;
        updated = {
          ...updated,
          matchStatus: 'unresolved',
          temporarilyUnplayable: true,
        };
      } else {
        updated = {
          ...updated,
          matchStatus: updated.matchStatus ?? 'matched',
          temporarilyUnplayable: false,
        };
      }

      migratedTracks.push(updated);
      canonicalRecords.push(
        toCanonicalTrack(
          {
            id: updated.id,
            title: updated.title,
            artist: updated.artist,
            album: updated.album,
            albumArt: updated.albumArt || '',
            durationMs: updated.durationMs,
            palette: ['#18181b', '#27272a', '#3f3f46', '#52525b'],
            provider: updated.provider || 'demo',
            audioSrc: updated.audioSrc,
            spotifyUri: updated.spotifyUri,
          },
          updated.temporarilyUnplayable ? 'provider_unavailable' : 'playable'
        )
      );
    }

    const report: MigrationReport = {
      dryRun,
      totalTracks: input.tracks.length,
      legacyMonochromeTracks,
      alreadyMigrated,
      reboundTracks,
      preservedUnmatchedTracks,
      playlistsProcessed: input.playlists.length,
      deletedTracks: 0,
      timestamp: Date.now(),
    };

    if (dryRun) {
      const restored = PlaylistMigrator.rollback(snapshot);
      return {
        report,
        snapshot,
        migratedTracks: [...restored.tracks],
        canonicalRecords,
        playlists: [...restored.playlists],
        favouriteTrackIds: restored.favouriteTrackIds ?? [],
        historyTrackIds: restored.historyTrackIds ?? [],
      };
    }

    return {
      report,
      snapshot,
      migratedTracks,
      canonicalRecords,
      playlists: input.playlists.map((p) => ({ ...p, trackIds: [...p.trackIds] })),
      favouriteTrackIds: [...(input.favouriteTrackIds ?? [])],
      historyTrackIds: [...(input.historyTrackIds ?? [])],
    };
  }
}
