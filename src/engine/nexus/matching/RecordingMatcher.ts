import type { GatekeepTrack } from '../../types/track';
import {
  cleanTrackTitle,
  computeTokenSimilarity,
  splitArtistCredits,
} from '../identity/normalize';
import { checkVersionCompatibility, classifyRecordingVersion } from '../identity/versionClassifier';
import type { RecordingVersionType } from '../identity/types';

export interface MatchQueryTarget {
  readonly title: string;
  readonly artist: string;
  readonly album?: string;
  readonly durationMs?: number;
  readonly isrc?: string;
  readonly mbid?: string;
  readonly spotifyId?: string;
  readonly versionType?: RecordingVersionType;
}

export interface MatchScoreBreakdown {
  readonly idMatched: boolean;
  readonly titleScore: number;
  readonly artistScore: number;
  readonly durationScore: number;
  readonly albumScore: number;
}

export interface RecordingMatchResult {
  readonly accepted: boolean;
  readonly confidence: number;
  readonly stage: 'exact_id' | 'exact_identity' | 'weighted' | 'rejected';
  readonly rejectReason?: string;
  readonly breakdown: MatchScoreBreakdown;
}

const IMPERSONATION_RE = /\b(tribute(\s+to)?|karaoke|made\s+famous\s+by|cover\s+band|lullaby\s+version)\b/i;

function computeDurationScore(expectedMs: number, candidateMs: number): {
  score: number;
  hardReject: boolean;
} {
  if (!expectedMs || !candidateMs) {
    return { score: 0.6, hardReject: false };
  }
  const delta = Math.abs(expectedMs - candidateMs);
  if (delta > 25_000) {
    return { score: 0, hardReject: true };
  }
  if (delta <= 3_000) return { score: 1, hardReject: false };
  if (delta <= 8_000) return { score: 0.85, hardReject: false };
  if (delta <= 15_000) return { score: 0.6, hardReject: false };
  return { score: 0.3, hardReject: false };
}

function normalizeId(value?: string): string {
  return (value || '').trim().toUpperCase();
}

/**
 * Deterministic multi-stage recording verifier rejecting covers, slowed edits,
 * tribute impersonations, and incompatible durations.
 */
export class RecordingMatcher {
  static readonly ACCEPT_THRESHOLD = 0.72;

  static evaluate(
    target: MatchQueryTarget,
    candidate: GatekeepTrack & { isrc?: string; mbid?: string }
  ): RecordingMatchResult {
    const reqVersion = target.versionType ?? classifyRecordingVersion(target.title, target.album).versionType;
    const candVersion = classifyRecordingVersion(candidate.title, candidate.album).versionType;
    const versionCheck = checkVersionCompatibility(reqVersion, candVersion, candidate.title, target.title);

    if (!versionCheck.compatible) {
      return {
        accepted: false,
        confidence: 0,
        stage: 'rejected',
        rejectReason: versionCheck.conflictReason,
        breakdown: { idMatched: false, titleScore: 0, artistScore: 0, durationScore: 0, albumScore: 0 },
      };
    }

    if (IMPERSONATION_RE.test(candidate.artist) && !IMPERSONATION_RE.test(target.artist)) {
      return {
        accepted: false,
        confidence: 0,
        stage: 'rejected',
        rejectReason: 'Artist impersonation / tribute credit rejected',
        breakdown: { idMatched: false, titleScore: 0, artistScore: 0, durationScore: 0, albumScore: 0 },
      };
    }

    const durationEval = computeDurationScore(target.durationMs || 0, candidate.durationMs || 0);
    if (durationEval.hardReject) {
      return {
        accepted: false,
        confidence: 0,
        stage: 'rejected',
        rejectReason: `Duration mismatch (${target.durationMs}ms vs ${candidate.durationMs}ms)`,
        breakdown: { idMatched: false, titleScore: 0, artistScore: 0, durationScore: 0, albumScore: 0 },
      };
    }

    // Stage 1: Verified external recording ID match (ISRC / MBID / Spotify)
    const isrcMatch = Boolean(target.isrc && candidate.isrc && normalizeId(target.isrc) === normalizeId(candidate.isrc));
    const mbidMatch = Boolean(target.mbid && candidate.mbid && target.mbid === candidate.mbid);
    const candSpotify = candidate.spotifyUri?.replace('spotify:track:', '');
    const spotifyMatch = Boolean(target.spotifyId && candSpotify && target.spotifyId === candSpotify);

    if (isrcMatch || mbidMatch || spotifyMatch) {
      return {
        accepted: true,
        confidence: 1,
        stage: 'exact_id',
        breakdown: {
          idMatched: true,
          titleScore: 1,
          artistScore: 1,
          durationScore: durationEval.score,
          albumScore: 1,
        },
      };
    }

    // Stage 2 & 3: Normalized title + primary artist + weighted multi-factor alignment
    const targetClean = cleanTrackTitle(target.title).cleanTitle;
    const candClean = cleanTrackTitle(candidate.title).cleanTitle;
    const titleScore = computeTokenSimilarity(targetClean, candClean);

    const targetCredits = splitArtistCredits(target.artist);
    const candCredits = splitArtistCredits(candidate.artist);
    const targetPrimary = targetCredits[0] || target.artist;
    const candPrimary = candCredits[0] || candidate.artist;
    const isGenericTargetArtist =
      !target.artist || /^(unknown artist|various artists|unknown|va)$/i.test(target.artist.trim());

    let bestCreditScore = computeTokenSimilarity(targetPrimary, candPrimary);
    for (const tc of targetCredits) {
      for (const cc of candCredits) {
        const pairSim = computeTokenSimilarity(tc, cc);
        if (pairSim > bestCreditScore) bestCreditScore = pairSim;
      }
    }
    const fullArtistScore = computeTokenSimilarity(target.artist, candidate.artist);
    const artistScore = isGenericTargetArtist
      ? titleScore >= 0.85
        ? 0.72
        : 0.4
      : Math.max(bestCreditScore, fullArtistScore * 0.95);

    if (!isGenericTargetArtist && artistScore < 0.35 && targetPrimary.length > 0) {
      return {
        accepted: false,
        confidence: Number((titleScore * 0.4).toFixed(3)),
        stage: 'rejected',
        rejectReason: `Primary artist mismatch ("${targetPrimary}" vs "${candPrimary}")`,
        breakdown: {
          idMatched: false,
          titleScore,
          artistScore,
          durationScore: durationEval.score,
          albumScore: 0,
        },
      };
    }

    const albumScore = target.album && candidate.album
      ? computeTokenSimilarity(target.album, candidate.album)
      : 0.5;

    const weighted =
      titleScore * 0.4 +
      artistScore * 0.3 +
      durationEval.score * 0.2 +
      albumScore * 0.1;

    const confidence = Number(Math.min(1, weighted).toFixed(3));
    const exactIdentity = titleScore >= 0.96 && artistScore >= 0.9 && durationEval.score >= 0.85;
    const accepted = confidence >= RecordingMatcher.ACCEPT_THRESHOLD && titleScore >= 0.6;

    return {
      accepted,
      confidence,
      stage: accepted ? (exactIdentity ? 'exact_identity' : 'weighted') : 'rejected',
      rejectReason: accepted ? undefined : `Below match threshold (${confidence.toFixed(2)})`,
      breakdown: {
        idMatched: false,
        titleScore,
        artistScore,
        durationScore: durationEval.score,
        albumScore,
      },
    };
  }
}
