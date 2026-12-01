import type { GatekeepTrack } from '../../types/track';
import type { NexusAvailabilityStatus } from '../core/types';
import type { CanonicalTrack, ExternalTrackIds, SourceBinding } from './types';
import {
  buildCanonicalKey,
  cleanTrackTitle,
  normalizeTrackText,
  phoneticLatinKey,
  splitArtistCredits,
} from './normalize';
import { classifyRecordingVersion } from './versionClassifier';

/** Build an external ID bundle cleanly from Gatekeep track conventions. */
export function extractExternalIds(track: GatekeepTrack): ExternalTrackIds {
  const rawId = track.id || '';
  const spotifyId = track.spotifyUri?.startsWith('spotify:track:')
    ? track.spotifyUri.slice('spotify:track:'.length)
    : undefined;

  return {
    spotifyId,
    audiusId: rawId.startsWith('audius:') ? rawId.slice('audius:'.length) : undefined,
    jamendoId: rawId.startsWith('jamendo:') ? rawId.slice('jamendo:'.length) : undefined,
    legacyMonochromeId:
      track.provider === 'monochrome' || rawId.startsWith('monochrome:')
        ? rawId
        : undefined,
  };
}

/** Map a legacy or provider-specific GatekeepTrack into a provider-agnostic CanonicalTrack. */
export function toCanonicalTrack(
  track: GatekeepTrack,
  availabilityStatus: NexusAvailabilityStatus = track.provider === 'monochrome'
    ? 'provider_unavailable'
    : 'playable',
  extra?: { isrc?: string; mbid?: string; language?: string; genres?: readonly string[] }
): CanonicalTrack {
  const { cleanTitle, featuredArtists } = cleanTrackTitle(track.title);
  const creditList = splitArtistCredits(track.artist);
  const primaryArtist = creditList[0] || track.artist || 'Unknown Artist';
  const artists = Array.from(new Set([...creditList, ...featuredArtists]));
  const { versionType } = classifyRecordingVersion(track.title, track.album);
  const ids = {
    ...extractExternalIds(track),
    ...(extra?.isrc ? { isrc: extra.isrc.toUpperCase() } : {}),
    ...(extra?.mbid ? { mbid: extra.mbid } : {}),
  };

  const sourceRefs: SourceBinding[] = [
    {
      providerId: track.provider,
      providerTrackId: track.id,
      confidence: 1,
      verifiedAt: Date.now(),
      streamUrl: track.stream?.streamUrl || track.audioSrc,
      format: track.stream?.format,
      bitrateKbps: track.stream?.bitrateKbps,
    },
  ];

  return {
    canonicalId: ids.isrc
      ? `isrc:${ids.isrc}`
      : ids.mbid
        ? `mbid:${ids.mbid}`
        : `canon:${buildCanonicalKey(cleanTitle, primaryArtist, versionType)}`,
    title: track.title,
    cleanTitle,
    normalizedTitle: normalizeTrackText(cleanTitle),
    phoneticTitle: phoneticLatinKey(cleanTitle),
    primaryArtist,
    artists,
    normalizedArtist: normalizeTrackText(primaryArtist),
    phoneticArtist: phoneticLatinKey(primaryArtist),
    album: track.album || '',
    durationMs: Number.isFinite(track.durationMs) ? Math.max(0, track.durationMs) : 0,
    versionType,
    language: extra?.language,
    genres: extra?.genres ?? (track.vibeTag ? [track.vibeTag] : []),
    ids,
    artworkUrl: track.albumArt || undefined,
    sourceRefs,
    availabilityStatus,
    palette: track.palette,
    vibeTag: track.vibeTag,
  };
}
