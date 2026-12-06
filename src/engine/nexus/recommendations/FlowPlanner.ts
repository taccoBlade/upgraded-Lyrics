import type { GatekeepTrack } from '../../types/track';
import type { NexusCapabilityProfile } from '../core/types';
import { computeTokenSimilarity, normalizeTrackText } from '../identity/normalize';
import {
  computeBeatmatchRate,
  computeCamelotCompatibility,
  musicalKeyToCamelot,
} from '../../flow/djMixEngine';

export type FlowTransitionMode =
  | 'harmonic_crossfade'
  | 'clean_sequenced_gapless'
  | 'clean_sequenced_cut';

export interface FlowMusicalProfile {
  readonly languageHint: 'hindi' | 'punjabi' | 'gujarati' | 'english_global' | 'instrumental';
  readonly vibeTokens: readonly string[];
  readonly estimatedEnergy: number; // 0..1
}

export interface FlowTransitionPlan {
  readonly mode: FlowTransitionMode;
  readonly crossfadeMs: number;
  readonly compatibilityScore: number;
  readonly reason: string;
}

const PUNJABI_HINTS = /\b(sidhu|moose\s*wala|diljit|dosanjh|karan\s*aujla|ap\s*dhillon|shubh|jatt|pind|gabru|pendu)\b/i;
const GUJARATI_HINTS = /\b(aditya\s*gadhvi|khalasi|garba|navratri|jignesh|kinjal|kirtidan|gujarati)\b/i;
const HINDI_HINTS = /\b(arijit|rahman|shreya|pritam|tum|dil|ishq|pyar|mohabbat|kesariya|safar|bollywood|humsafar)\b/i;
const INSTRUMENTAL_HINTS = /\b(instrumental|ambient|piano|violin|symphony|prelude|lune)\b/i;

export function extractFlowProfile(track: GatekeepTrack): FlowMusicalProfile {
  const haystack = `${track.title} ${track.artist} ${track.album} ${track.vibeTag || ''}`;
  let languageHint: FlowMusicalProfile['languageHint'] = 'english_global';
  if (INSTRUMENTAL_HINTS.test(haystack)) languageHint = 'instrumental';
  else if (GUJARATI_HINTS.test(haystack)) languageHint = 'gujarati';
  else if (PUNJABI_HINTS.test(haystack)) languageHint = 'punjabi';
  else if (HINDI_HINTS.test(haystack)) languageHint = 'hindi';

  const vibeTokens = normalizeTrackText(track.vibeTag || track.album || '').split(' ').filter(Boolean);
  const durMin = (track.durationMs || 180_000) / 60_000;
  const highEnergyTerms = /\b(trap|drill|edm|club|remix|bass|hip\s*hop|pop|bhangra)\b/i;
  const calmTerms = /\b(ambient|sleep|slow|acoustic|piano|lofi|chill|ballad)\b/i;

  let estimatedEnergy = 0.55;
  if (highEnergyTerms.test(haystack)) estimatedEnergy += 0.25;
  if (calmTerms.test(haystack)) estimatedEnergy -= 0.25;
  if (durMin > 5) estimatedEnergy -= 0.08;

  return {
    languageHint,
    vibeTokens,
    estimatedEnergy: Math.max(0.1, Math.min(0.95, Number(estimatedEnergy.toFixed(2)))),
  };
}

/**
 * Capability-aware FLOW autonomous transition compatibility engine.
 * Never activates Web Audio crossfades unless BOTH tracks permit PCM/CORS.
 */
export class FlowPlanner {
  static scoreNextCandidate(current: GatekeepTrack, candidate: GatekeepTrack): number {
    if (current.id === candidate.id) return 0;

    const pCur = extractFlowProfile(current);
    const pCand = extractFlowProfile(candidate);

    const langScore =
      pCur.languageHint === pCand.languageHint
        ? 0.4
        : pCur.languageHint === 'instrumental' || pCand.languageHint === 'instrumental'
          ? 0.2
          : 0.08;

    const vibeSim = computeTokenSimilarity(
      pCur.vibeTokens.join(' '),
      pCand.vibeTokens.join(' ')
    );
    const energyDelta = Math.abs(pCur.estimatedEnergy - pCand.estimatedEnergy);
    const energyScore = Math.max(0, 1 - energyDelta * 1.4) * 0.35;

    const sameArtistPenalty =
      normalizeTrackText(current.artist) === normalizeTrackText(candidate.artist) ? -0.08 : 0.05;

    let djBonus = 0;
    if (current.flowAnalysis?.bpm && candidate.flowAnalysis?.bpm) {
      const { bpmDeltaPct } = computeBeatmatchRate(current.flowAnalysis.bpm, candidate.flowAnalysis.bpm);
      djBonus += bpmDeltaPct <= 8 ? 0.14 : bpmDeltaPct <= 16 ? 0.06 : -0.04;
    }
    if (current.flowAnalysis?.musicalKey && candidate.flowAnalysis?.musicalKey) {
      const harm = computeCamelotCompatibility(
        musicalKeyToCamelot(current.flowAnalysis.musicalKey),
        musicalKeyToCamelot(candidate.flowAnalysis.musicalKey)
      );
      djBonus += (harm - 0.65) * 0.2;
    }

    const score = langScore + vibeSim * 0.2 + energyScore + sameArtistPenalty + djBonus;
    return Number(Math.max(0, Math.min(1, score)).toFixed(3));
  }

  static selectBestNext(
    current: GatekeepTrack,
    candidates: readonly GatekeepTrack[],
    recentTrackIds: readonly string[] = []
  ): { track: GatekeepTrack; score: number } | null {
    const recentSet = new Set(recentTrackIds);
    let best: { track: GatekeepTrack; score: number } | null = null;

    for (const candidate of candidates) {
      if (candidate.id === current.id || recentSet.has(candidate.id)) continue;
      const score = FlowPlanner.scoreNextCandidate(current, candidate);
      if (!best || score > best.score) {
        best = { track: candidate, score };
      }
    }
    return best;
  }

  static planTransition(
    fromTrack: GatekeepTrack,
    toTrack: GatekeepTrack,
    fromCaps?: NexusCapabilityProfile,
    toCaps?: NexusCapabilityProfile
  ): FlowTransitionPlan {
    const compatibilityScore = FlowPlanner.scoreNextCandidate(fromTrack, toTrack);
    const crossfadeAllowed =
      Boolean(fromCaps?.permitsCrossfade) &&
      Boolean(toCaps?.permitsCrossfade) &&
      Boolean(fromCaps?.permitsWebAudioPCM) &&
      Boolean(toCaps?.permitsWebAudioPCM);

    if (crossfadeAllowed) {
      const overlapMs = compatibilityScore >= 0.72 ? 8000 : compatibilityScore >= 0.55 ? 5500 : 3200;
      return {
        mode: 'harmonic_crossfade',
        crossfadeMs: overlapMs,
        compatibilityScore,
        reason: 'Both sources verified CORS/PCM for DJ beat- & EQ-matched mix',
      };
    }

    const gaplessAllowed = Boolean(fromCaps?.permitsGapless) && Boolean(toCaps?.permitsGapless);
    if (gaplessAllowed) {
      return {
        mode: 'clean_sequenced_gapless',
        crossfadeMs: 0,
        compatibilityScore,
        reason: 'Crossfade bypassed; using clean sequenced transition',
      };
    }

    return {
      mode: 'clean_sequenced_cut',
      crossfadeMs: 0,
      compatibilityScore,
      reason: 'Source capability omits Web Audio crossfade; safe direct switch applied',
    };
  }
}
