import type { GatekeepTrack } from '../../types/track';
import type { FlowStrategyId } from '../execution/TransitionStateMachine';

export interface GenreClassifierProfileHint {
  readonly globalBpm?: { readonly value: number | null };
  readonly energy?: { readonly value: number | null };
  readonly bassEnergy?: { readonly value: number | null };
  readonly percussionDensity?: { readonly value: number | null };
  readonly vocalProbability?: { readonly value: number | null };
  readonly context?: { readonly subgenres?: readonly string[] };
}

export type GenreMixFamily =
  | 'rap_hiphop'
  | 'slow_rnb_ballad'
  | 'electronic_dance'
  | 'pop_melodic';

export interface GenreMixPolicy {
  readonly family: GenreMixFamily;
  readonly preferredStrategies: readonly FlowStrategyId[];
  readonly preferredOverlapBars: 2 | 4 | 8;
  readonly echoOutAffinity: number; // 0..1
  readonly preserveHookIntroWindowMs: number;
  readonly preserveEndingClimax: boolean;
}

const GENRE_MIX_POLICIES: Readonly<Record<GenreMixFamily, GenreMixPolicy>> = Object.freeze({
  rap_hiphop: {
    family: 'rap_hiphop',
    preferredStrategies: ['drop_handover', 'echo_out', 'stutter_drop', 'percussive_handoff', 'bass_exchange', 'energy_reset'],
    preferredOverlapBars: 2,
    echoOutAffinity: 0.88,
    preserveHookIntroWindowMs: 8_500,
    preserveEndingClimax: true,
  },
  slow_rnb_ballad: {
    family: 'slow_rnb_ballad',
    preferredStrategies: ['vocal_relay', 'echo_out', 'atmospheric_passage', 'dissolve', 'velvet_blend', 'filter_echo_wash', 'harmonic_bridge'],
    preferredOverlapBars: 4,
    echoOutAffinity: 0.68,
    preserveHookIntroWindowMs: 10_000,
    preserveEndingClimax: true,
  },
  electronic_dance: {
    family: 'electronic_dance',
    preferredStrategies: ['bass_exchange', 'harmonic_bridge', 'breakdown_lift', 'sidechain_pulse', 'stutter_drop', 'rhythm_lock', 'half_double_time', 'dissolve'],
    preferredOverlapBars: 8,
    echoOutAffinity: 0.22,
    preserveHookIntroWindowMs: 4_000,
    preserveEndingClimax: false,
  },
  pop_melodic: {
    family: 'pop_melodic',
    preferredStrategies: ['rhythm_lock', 'bass_exchange', 'sidechain_pulse', 'drop_handover', 'breakdown_lift', 'dub_bridge', 'echo_out', 'filter_echo_wash', 'vocal_relay'],
    preferredOverlapBars: 4,
    echoOutAffinity: 0.48,
    preserveHookIntroWindowMs: 8_000,
    preserveEndingClimax: true,
  },
});

/**
 * Classifies track into an open-format DJ mix family using acoustic descriptors + genre metadata.
 * Falls back cleanly to tempo/energy/vocal heuristics when genre tags are sparse.
 */
export function classifyGenreMixFamily(
  track: Pick<GatekeepTrack, 'title' | 'artist' | 'vibeTag' | 'flowAnalysis'>,
  profile?: GenreClassifierProfileHint | null
): GenreMixFamily {
  const explicitHay = [
    track.title,
    track.vibeTag,
    track.flowAnalysis?.genre,
    track.flowAnalysis?.subgenre,
    track.flowAnalysis?.mood,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const matchFamilyTag = (text: string): GenreMixFamily | null => {
    if (!text) return null;
    if (/\b(hip\s*-?hop|rap|trap|drill|boom\s*bap|grime|desi\s*hip\s*hop|cypher)\b/.test(text)) {
      return 'rap_hiphop';
    }
    if (/\b(edm|house|techno|trance|club|electronic|synthwave|dubstep|dnb|drum\s*and\s*bass|electro)\b/.test(text)) {
      return 'electronic_dance';
    }
    if (/\b(ballad|acoustic|lofi|ambient|ghazal|sufi|indie|soul|r&b|rnb|slow|chill|melanchol)\b/.test(text)) {
      return 'slow_rnb_ballad';
    }
    if (/\b(pop|disco|nu-disco|synthpop|dance[\s-]?pop|reggae|dub|dancehall|dubwise|funk|rock|afrobeat|bollywood|punjabi|eurodance)\b/.test(text)) {
      return 'pop_melodic';
    }
    return null;
  };

  // Explicit track metadata must never be overridden by stale cached context tags.
  const explicitFamily = matchFamilyTag(explicitHay);
  if (explicitFamily) return explicitFamily;
  const hasExplicitGenre = Boolean(track.flowAnalysis?.genre?.trim() || track.flowAnalysis?.subgenre?.trim());
  const cachedFamily = !hasExplicitGenre ? matchFamilyTag(profile?.context?.subgenres?.join(' ').toLowerCase() ?? '') : null;
  if (cachedFamily) return cachedFamily;

  const bpm = profile?.globalBpm?.value ?? track.flowAnalysis?.bpm ?? null;
  const energy = profile?.energy?.value ?? track.flowAnalysis?.energy ?? 0.55;
  const vocal = profile?.vocalProbability?.value ?? 0.55;
  const bass = profile?.bassEnergy?.value ?? 0.45;
  const perc = profile?.percussionDensity?.value ?? 0.45;

  if (bpm !== null && bpm >= 117 && bpm <= 136 && perc >= 0.45 && vocal < 0.6) {
    return 'electronic_dance';
  }
  if ((bpm !== null && bpm <= 92) || energy < 0.44) {
    return 'slow_rnb_ballad';
  }
  if (bass >= 0.58 && vocal >= 0.6 && bpm !== null && bpm >= 78 && bpm <= 108) {
    return 'rap_hiphop';
  }
  return 'pop_melodic';
}

export function getGenreMixPolicy(family: GenreMixFamily): GenreMixPolicy {
  return GENRE_MIX_POLICIES[family];
}

export function resolvePairGenreMixPolicy(
  outgoing: Pick<GatekeepTrack, 'title' | 'artist' | 'vibeTag' | 'flowAnalysis'>,
  incoming: Pick<GatekeepTrack, 'title' | 'artist' | 'vibeTag' | 'flowAnalysis'>,
  outgoingProfile?: GenreClassifierProfileHint | null,
  incomingProfile?: GenreClassifierProfileHint | null
): {
  readonly outgoingFamily: GenreMixFamily;
  readonly incomingFamily: GenreMixFamily;
  readonly policy: GenreMixPolicy;
  readonly crossGenreJump: boolean;
} {
  const outgoingFamily = classifyGenreMixFamily(outgoing, outgoingProfile);
  const incomingFamily = classifyGenreMixFamily(incoming, incomingProfile);
  const crossGenreJump = outgoingFamily !== incomingFamily;

  // When crossing disparate styles (e.g., slow_rnb_ballad -> rap_hiphop), echo-out/drop-swap prevents messy rhythmic clashes
  if (crossGenreJump && (outgoingFamily === 'rap_hiphop' || incomingFamily === 'rap_hiphop')) {
    return { outgoingFamily, incomingFamily, policy: GENRE_MIX_POLICIES.rap_hiphop, crossGenreJump: true };
  }
  if (crossGenreJump && (outgoingFamily === 'slow_rnb_ballad' || incomingFamily === 'slow_rnb_ballad')) {
    return { outgoingFamily, incomingFamily, policy: GENRE_MIX_POLICIES.slow_rnb_ballad, crossGenreJump: true };
  }
  return {
    outgoingFamily,
    incomingFamily,
    policy: GENRE_MIX_POLICIES[outgoingFamily],
    crossGenreJump,
  };
}
