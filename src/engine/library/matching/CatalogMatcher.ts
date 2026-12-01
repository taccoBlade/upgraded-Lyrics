/**
 * GATEKEEPENGINE V2 - Deterministic Weighted Recording Matching Engine
 * Reuses Monochrome catalog search provider.
 * 
 * Weights:
 * - Track Title: 40% (0.40)
 * - Artist Similarity: 30% (0.30)
 * - Duration Similarity: 20% (0.20)
 * - Album Similarity: 10% (0.10)
 * 
 * States: MATCHED | NEEDS_REVIEW | UNAVAILABLE
 * Zero LLMs. 100% deterministic, reproducible, and tested.
 */

import type { ICatalogProvider } from '../../types/catalog';
import type { GatekeepTrack } from '../../types/track';
import type { RawImportTrack, MatchedImportTrack, MatchStatus } from '../types';
import { getNexusRuntime, RecordingMatcher } from '../../nexus';

export interface MatchingOptions {
  concurrency?: number;
  provider?: ICatalogProvider;
  signal?: AbortSignal;
  onProgress?: (progress: {
    current: number;
    total: number;
    matched: number;
    review: number;
    unavailable: number;
    currentTrackName: string;
  }) => void;
}

export class CatalogMatcher {
  private readonly provider?: ICatalogProvider;
  private readonly concurrency: number;

  constructor(provider?: ICatalogProvider, concurrency = 3) {
    this.provider = provider;
    this.concurrency = Math.max(1, Math.min(5, concurrency));
  }

  /**
   * Cleans text for robust normalization:
   *  - Unicode NFKC normalization
   *  - Lowercase
   *  - Strips brackets, feature indicators, version extras
   */
  public static normalizeTitle(title: string): string {
    if (!title) return '';
    return title
      .normalize('NFKC')
      .toLowerCase()
      // Remove feature markers like (feat. X), [ft. Y], (with Z)
      .replace(/[\(\[\{](feat\.|ft\.|featuring|with)[^\)\]\}]*[\)\]\}]/gi, '')
      .replace(/\s+(feat\.|ft\.|featuring|with)\s+.*/gi, '')
      // Remove generic version tags like - Remastered 2011, (2020 Remaster)
      .replace(/[\(\[\-]\s*(remastered|remaster|\d{4}\s*remaster)[^\)\]]*[\)\]]?/gi, '')
      // Remove non-alphanumeric punctuation except essential spaces
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  public static normalizeArtist(artist: string): string {
    if (!artist) return '';
    return artist
      .normalize('NFKC')
      .toLowerCase()
      // Replace separators like ",", "&", "x", "feat.", "ft." with spaces
      .replace(/(\s*,\s*|\s*&\s*|\s+feat\.\s+|\s+ft\.\s+|\s+with\s+|\s+x\s+)/gi, ' ')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Computes string similarity between two normalized strings (Dice / Bigram Coefficient)
   * Score range: 0.0 to 1.0
   */
  public static computeStringSimilarity(str1: string, str2: string): number {
    const s1 = str1.trim();
    const s2 = str2.trim();
    if (s1 === s2) return 1.0;
    if (s1.length === 0 || s2.length === 0) return 0.0;
    if (s1.includes(s2) || s2.includes(s1)) {
      return 0.88 + 0.12 * (Math.min(s1.length, s2.length) / Math.max(s1.length, s2.length));
    }

    // Token overlap comparison
    const tokens1 = new Set(s1.split(' ').filter(Boolean));
    const tokens2 = new Set(s2.split(' ').filter(Boolean));
    if (tokens1.size === 0 || tokens2.size === 0) return 0.0;

    let intersection = 0;
    for (const t of tokens1) {
      if (tokens2.has(t)) intersection++;
    }

    const jaccard = intersection / (tokens1.size + tokens2.size - intersection);
    return Math.max(0.0, Math.min(1.0, jaccard));
  }

  /**
   * Computes duration similarity score based on millisecond delta:
   *  delta <= 3s -> 1.0
   *  delta <= 8s -> 0.85
   *  delta <= 15s -> 0.60
   *  delta <= 30s -> 0.35
   *  delta > 30s -> 0.05
   */
  public static computeDurationScore(targetMs?: number, candidateMs?: number): number {
    if (!targetMs || !candidateMs || targetMs <= 0 || candidateMs <= 0) {
      return 0.5; // Neutral duration score if metadata is missing
    }
    const deltaMs = Math.abs(targetMs - candidateMs);
    if (deltaMs <= 3000) return 1.0;
    if (deltaMs <= 8000) return 0.85;
    if (deltaMs <= 15000) return 0.60;
    if (deltaMs <= 30000) return 0.35;
    return 0.05;
  }

  /**
   * Detects recording version discrepancies (e.g. Live vs Studio, Remix vs Original, Cover).
   * Returns a conflict reason string if detected, or null if safe.
   */
  public static checkVersionConflict(importTrack: RawImportTrack, candidate: GatekeepTrack): string | null {
    const rawTarget = `${importTrack.title} ${importTrack.album || ''}`.toLowerCase();
    const rawCand = `${candidate.title} ${candidate.album || ''}`.toLowerCase();

    // 1. Live vs Studio
    const targetIsLive = rawTarget.includes('live') || rawTarget.includes('concert');
    const candIsLive = rawCand.includes('live') || rawCand.includes('concert');
    if (targetIsLive !== candIsLive) {
      return targetIsLive ? 'Candidate is Studio version (Original is Live)' : 'Candidate is Live recording (Original is Studio)';
    }

    // 2. Remix vs Original
    const targetIsRemix = rawTarget.includes('remix') || rawTarget.includes('mix') || rawTarget.includes('club edit');
    const candIsRemix = rawCand.includes('remix') || rawCand.includes('mix') || rawCand.includes('club edit');
    if (targetIsRemix !== candIsRemix) {
      return targetIsRemix ? 'Candidate is Original (Original was Remix)' : 'Candidate is a Remix';
    }

    // 3. Acoustic / Instrumental vs Studio
    const targetIsAcoustic = rawTarget.includes('acoustic') || rawTarget.includes('unplugged');
    const candIsAcoustic = rawCand.includes('acoustic') || rawCand.includes('unplugged');
    if (targetIsAcoustic !== candIsAcoustic) {
      return targetIsAcoustic ? 'Candidate is standard production (Original is Acoustic)' : 'Candidate is Acoustic';
    }

    // 4. Cover detection (e.g. "Tribute to", "Cover version")
    const candIsCover = rawCand.includes('tribute') || rawCand.includes('karaoke') || rawCand.includes('originally performed by');
    if (candIsCover) {
      return 'Candidate appears to be a Cover / Tribute recording';
    }

    return null;
  }

  /**
   * Scores a candidate track against the imported track metadata.
   */
  public static scoreCandidate(importTrack: RawImportTrack, candidate: GatekeepTrack): {
    score: number;
    titleScore: number;
    artistScore: number;
    durationScore: number;
    albumScore: number;
    versionConflict: string | null;
  } {
    const normTargetTitle = this.normalizeTitle(importTrack.title);
    const normCandTitle = this.normalizeTitle(candidate.title);
    const titleScore = this.computeStringSimilarity(normTargetTitle, normCandTitle);

    const normTargetArtist = this.normalizeArtist(importTrack.artist);
    const normCandArtist = this.normalizeArtist(candidate.artist);
    const artistScore = this.computeStringSimilarity(normTargetArtist, normCandArtist);

    const durationScore = this.computeDurationScore(importTrack.durationMs, candidate.durationMs);

    let albumScore = 0.5;
    if (importTrack.album && candidate.album) {
      albumScore = this.computeStringSimilarity(
        importTrack.album.toLowerCase().trim(),
        candidate.album.toLowerCase().trim()
      );
    }

    // Heuristic Weights: Title 40%, Artist 30%, Duration 20%, Album 10%
    const score = titleScore * 0.4 + artistScore * 0.3 + durationScore * 0.2 + albumScore * 0.1;
    const versionConflict = this.checkVersionConflict(importTrack, candidate);

    return {
      score: Math.round(score * 100) / 100,
      titleScore,
      artistScore,
      durationScore,
      albumScore,
      versionConflict,
    };
  }

  public static evaluateCandidate(importTrack: RawImportTrack, candidate: GatekeepTrack) {
    const scored = this.scoreCandidate(importTrack, candidate);
    return {
      score: scored.score,
      versionConflictReason: scored.versionConflict ?? undefined,
    };
  }

  /**
   * Resolves a single imported track against the catalog.
   */
  public async matchTrack(
    track: RawImportTrack,
    signal?: AbortSignal
  ): Promise<MatchedImportTrack> {
    const searchQuery = `${track.title} ${track.artist}`.trim();

    try {
      const rawCandidates: readonly GatekeepTrack[] = this.provider
        ? (await this.provider.search({ query: searchQuery, limit: 8, signal })).tracks
        : (await getNexusRuntime().discovery.search(searchQuery, { limit: 8, signal })).tracks;

      const candidates = rawCandidates as GatekeepTrack[];
      if (!candidates || candidates.length === 0) {
        return {
          original: track,
          status: 'UNAVAILABLE',
          confidence: 0,
          candidateTrack: null,
        };
      }

      // Rank candidates through both legacy scoreCandidate and strict NEXUS RecordingMatcher guards
      const scored = candidates.map((cand) => {
        const legacyEval = CatalogMatcher.scoreCandidate(track, cand);
        const nexusEval = RecordingMatcher.evaluate(
          {
            title: track.title,
            artist: track.artist,
            album: track.album,
            durationMs: track.durationMs,
            isrc: track.isrc,
            spotifyId: track.spotifyId,
          },
          cand
        );
        const versionConflict =
          legacyEval.versionConflict ||
          (!nexusEval.accepted && nexusEval.rejectReason ? nexusEval.rejectReason : null);
        return {
          candidate: cand,
          score: Math.max(legacyEval.score, nexusEval.accepted ? nexusEval.confidence : 0),
          versionConflict,
        };
      });

      scored.sort((a, b) => b.score - a.score);
      const best = scored[0];
      const alternatives = scored.slice(1).map((s) => s.candidate);

      let status: MatchStatus = 'UNAVAILABLE';
      if (best.versionConflict) {
        status = 'NEEDS_REVIEW';
      } else if (best.score >= 0.76) {
        status = 'MATCHED';
      } else if (best.score >= 0.45) {
        status = 'NEEDS_REVIEW';
      }

      return {
        original: track,
        status,
        confidence: best.score,
        candidateTrack: best.score >= 0.45 ? best.candidate : null,
        alternativeCandidates: alternatives,
        versionConflictReason: best.versionConflict || undefined,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      return {
        original: track,
        status: 'UNAVAILABLE',
        confidence: 0,
        candidateTrack: null,
      };
    }
  }

  /**
   * Matches a full list of raw tracks with controlled concurrency (e.g. 3 at a time).
   */
  public async matchAll(
    tracks: readonly RawImportTrack[],
    options: MatchingOptions = {}
  ): Promise<MatchedImportTrack[]> {
    const results: MatchedImportTrack[] = new Array(tracks.length);
    let matchedCount = 0;
    let reviewCount = 0;
    let unavailableCount = 0;

    let index = 0;
    const total = tracks.length;

    const worker = async () => {
      while (index < total) {
        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const currentIdx = index++;
        const targetTrack = tracks[currentIdx];

        options.onProgress?.({
          current: currentIdx + 1,
          total,
          matched: matchedCount,
          review: reviewCount,
          unavailable: unavailableCount,
          currentTrackName: `${targetTrack.title} — ${targetTrack.artist}`,
        });

        const matched = await this.matchTrack(targetTrack, options.signal);
        results[currentIdx] = matched;

        if (matched.status === 'MATCHED') matchedCount++;
        else if (matched.status === 'NEEDS_REVIEW') reviewCount++;
        else unavailableCount++;

        options.onProgress?.({
          current: currentIdx + 1,
          total,
          matched: matchedCount,
          review: reviewCount,
          unavailable: unavailableCount,
          currentTrackName: `${targetTrack.title} — ${targetTrack.artist}`,
        });

        // Modest 40ms inter-request delay to respect catalog provider rate limits
        await new Promise((r) => setTimeout(r, 40));
      }
    };

    const workers = Array.from({ length: this.concurrency }, () => worker());
    await Promise.all(workers);

    return results;
  }
}
