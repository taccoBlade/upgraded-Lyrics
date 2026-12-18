import type { FlowStrategyId } from '../execution/TransitionStateMachine';
import type { GenreMixFamily } from './GenreTransitionPolicy';

export interface MixEvidence {
  /** Both decks must support the effect graph, otherwise only automate gain. */
  volumeOnly?: boolean;
  heavyBass?: boolean;
  vocalOverlap?: boolean;
  openingVocal?: boolean;
  instrumentalRoom?: boolean;
  percussionDensity?: number;
  levelDeltaDb?: number;
  /** Outgoing last lyric / vocal timestamp in ms, if known. */
  vocalEndMs?: number;
  /** Incoming first lyric timestamp in ms, if known. */
  firstLyricMs?: number;
  /** Incoming-to-outgoing energy ratio (`energyIn / max(0.08, energyOut)`). */
  energyRatio?: number;
  /** Confirmed post-vocal instrumental outro runway on outgoing track in ms. */
  outgoingTailRoomMs?: number;
  /** True when explicit genre/mood/vibe cues exist even without a beat grid. */
  hasGenreCues?: boolean;
  /** True when measured or tagged energy/loudness cues exist. */
  hasEnergyCues?: boolean;
  /** True when real lyric/vocal timestamps exist. */
  hasLyricCues?: boolean;
  /** True when incoming enters softly/slowly without skipping past a prelude. */
  slowIncomingIntro?: boolean;
  /** Matched anchor word when outgoing and incoming share a meaningful lyric bridge. */
  wordBridgeWord?: string;
  /** Suggestion from a pair of analyzed audio profiles. */
  candidate?: FlowStrategyId;
}

interface Pair extends MixEvidence {
  family: GenreMixFamily;
  tags: string;
  matched: boolean;
  measured: boolean;
  halfTime: boolean;
  energyOut?: number;
  energyIn?: number;
  energyChange?: number;
  harmony: number;
  crossGenre: boolean;
}

function pick(strategy: FlowStrategyId, reason: string) {
  return { strategy, reason };
}

const DUB_TAG_RE = /\b(dub|reggae|dancehall|dubwise|lo[ -]?fi)\b/i;
const HIGH_IMPACT_TAG_RE = /\b(drill|bhangra|rage|phonk|banger)\b/i;
const AMBIENT_TAG_RE = /\b(ambient|soundscape|instrumental|cinematic)\b/i;
const GROOVE_WASH_TAG_RE =
  /\b(gym|party|dance|dhh|hiphop|hip-hop|punjabi|bollywood|afrobeat|afrobeats|workout|pop|rock|trending|synth(?:pop|wave)?|electro(?:nic)?|edm|trance|disco|nu-disco|indie|funk|remix|house|techno|trap|drill|soul|r&b|rnb)\b/i;
const DISCO_PULSE_TAG_RE = /\b(disco|nu-disco|synthpop|dance[\s-]?pop|afrobeat|eurodance)\b/i;
const WASH_GENRE_TAG_RE = /\b(synth(?:pop|wave)?|electro(?:nic)?|edm|trance|disco|pop|rock|indie|bollywood|remix)\b/i;

function pickUnmeasuredAutoMix(
  pair: Pair,
  energyDelta: number | undefined,
  energyRatio: number | undefined,
  flags: { isDubLike: boolean; isAmbientLike: boolean; isEnergeticWashTag: boolean }
) {
  const { family, energyOut, levelDeltaDb, crossGenre } = pair;
  const hasExplicitSignals = Boolean(
    pair.hasGenreCues ||
      pair.hasEnergyCues ||
      pair.hasLyricCues ||
      pair.instrumentalRoom ||
      pair.vocalEndMs !== undefined ||
      pair.firstLyricMs !== undefined ||
      pair.energyRatio !== undefined ||
      levelDeltaDb !== undefined ||
      flags.isDubLike ||
      flags.isAmbientLike ||
      flags.isEnergeticWashTag ||
      family !== 'pop_melodic'
  );
  // Completely opaque unmeasured pairs with zero genre/energy/lyric metadata stay on a safe native blend.
  if (!hasExplicitSignals) {
    return pick('continuity', 'Keep both songs at their original speed while timing is uncertain.');
  }

  const strongLift = (energyDelta ?? 0) >= 0.2 || (energyRatio ?? 1) >= 1.32 || (levelDeltaDb ?? 0) >= 6;
  const strongDrop = (energyDelta ?? 0) <= -0.18 || (energyRatio ?? 1) <= 0.78 || (levelDeltaDb ?? 0) <= -5;

  if (flags.isDubLike) {
    return pick('dub_bridge', 'A delayed offbeat carries the groove into the next bass line at native speed.');
  }
  if (flags.isAmbientLike && !crossGenre) {
    return pick('atmospheric_passage', 'Let the instrumental textures drift together at native speed.');
  }
  if (family === 'slow_rnb_ballad' && !crossGenre) {
    return pick('velvet_blend', 'Ease the softer tracks together without forcing a tempo lock.');
  }

  // Catalog streams often lack a tempo grid. Drive expressive FX transitions from genre, energy & lyric cues.
  if (
    family !== 'slow_rnb_ballad' &&
    (pair.instrumentalRoom || family === 'rap_hiphop' || family === 'electronic_dance' || flags.isEnergeticWashTag)
  ) {
    if (family === 'rap_hiphop' && (strongDrop || crossGenre)) {
      return pick('echo_out', 'A filtered echo-out bridges the rap flow across the style or energy shift.');
    }
    if (strongLift) {
      return pick('breakdown_lift', 'Lift the filter tension onto the higher-energy incoming downbeat.');
    }
    return pick('filter_echo_wash', 'Carry the groove through a filtered echo and open the new bass at native speed.');
  }

  if (strongLift) {
    return pick('breakdown_lift', 'Lift the filter tension onto the stronger incoming section.');
  }
  if (
    (pair.firstLyricMs !== undefined && pair.firstLyricMs <= 4000) ||
    (pair.vocalEndMs !== undefined && !pair.instrumentalRoom && strongDrop)
  ) {
    return family === 'slow_rnb_ballad' && (energyOut ?? 0.55) < 0.5
      ? pick('echo_out', 'Let a gentle echo tail clear space between the two vocal phrases.')
      : pick('vocal_relay', 'Shape the midrange pocket so the next vocal enters cleanly.');
  }
  if ((energyOut ?? 0.55) >= 0.58 || crossGenre || strongDrop) {
    return pick('echo_out', 'Separate the phrases across the unmeasured change in energy or style.');
  }
  return pick('filter_echo_wash', 'Sweep the bands through a warm echo wash at native speed.');
}

/** Prioritize intelligible vocals, then groove, then color. No user or theme input. */
export function chooseAutoMix(pair: Pair) {
  const { family, tags, matched, energyOut, energyIn, energyChange, levelDeltaDb, harmony, candidate } = pair;
  if (pair.volumeOnly) return pick('continuity', 'A gentle volume blend suits these playback sources.');

  const energyDelta =
    energyChange ?? (energyOut !== undefined && energyIn !== undefined ? energyIn - energyOut : undefined);
  const energyRatio =
    pair.energyRatio ??
    (energyOut !== undefined && energyIn !== undefined ? energyIn / Math.max(0.08, energyOut) : undefined);
  const isDubLike = DUB_TAG_RE.test(tags);
  const isHighImpactTag = HIGH_IMPACT_TAG_RE.test(tags);
  const isAmbientLike = AMBIENT_TAG_RE.test(tags);
  const isEnergeticWashTag = GROOVE_WASH_TAG_RE.test(tags);
  const hasTailBuildupRoom = (pair.outgoingTailRoomMs ?? 0) >= 6_000;
  const hasEarlyVocal = Boolean(pair.openingVocal || (pair.firstLyricMs !== undefined && pair.firstLyricMs <= 2000));

  // Do not let an early incoming vocal collapse a genuine multi-bar buildup, drop, or half-time bridge.
  const allowBuildupOverOpeningVocal =
    !pair.vocalOverlap &&
    ((matched && pair.halfTime) ||
      candidate === 'stutter_drop' ||
      (family === 'rap_hiphop' && isHighImpactTag) ||
      (family === 'rap_hiphop' && (!matched || harmony < 0.5)) ||
      (family === 'rap_hiphop' && hasTailBuildupRoom) ||
      ((energyIn ?? 0) >= 0.76 &&
        (pair.percussionDensity ?? 0) >= 0.68 &&
        harmony >= 0.55 &&
        (energyDelta ?? 0) >= 0.08) ||
      (matched &&
        family !== 'rap_hiphop' &&
        family !== 'slow_rnb_ballad' &&
        ((energyDelta ?? 0) >= 0.22 || (energyRatio ?? 1) >= 1.35) &&
        harmony >= 0.55) ||
      (isDubLike && matched) ||
      (!matched && (isEnergeticWashTag || family === 'rap_hiphop' || family === 'electronic_dance')));

  if (pair.wordBridgeWord) {
    return matched && harmony >= 0.55
      ? pick('vocal_relay', `Word-bridge cut on "${pair.wordBridgeWord}" directly into the matching incoming phrase.`)
      : pick('echo_out', `Echo-out word bridge on "${pair.wordBridgeWord}" straight into the matching incoming line.`);
  }
  if (pair.slowIncomingIntro && (energyOut ?? 0.55) >= 0.52) {
    if (matched) {
      return pick('bass_exchange', 'Keep the outgoing bass groove rolling through the slow intro until the clean swap.');
    }
    return pick('filter_echo_wash', 'Carry the outgoing groove with an echo wash until the slow intro opens up.');
  }
  if (pair.vocalOverlap || candidate === 'vocal_relay' || (hasEarlyVocal && !allowBuildupOverOpeningVocal)) {
    return pick('vocal_relay', 'Make room for the next voice before the bass changes hands.');
  }
  if (matched && pair.halfTime) return pick('half_double_time', 'The two grooves line up every other beat.');
  if (!pair.measured) {
    return pickUnmeasuredAutoMix(pair, energyDelta, energyRatio, {
      isDubLike,
      isAmbientLike,
      isEnergeticWashTag,
    });
  }
  if (pair.instrumentalRoom && family === 'rap_hiphop') {
    return matched && harmony >= 0.55
      ? pick('rhythm_lock', 'Blend the backing beats between verses and clear the mix for the first line.')
      : pick('dissolve', 'Let the outgoing beat soften beneath the next instrumental before the first line.');
  }
  if (family === 'rap_hiphop') {
    if (!matched || harmony < 0.5) return pick('echo_out', 'A short echo separates the two flows.');
    if (
      candidate === 'stutter_drop' ||
      isHighImpactTag ||
      ((pair.percussionDensity ?? 0) >= 0.72 && (energyDelta ?? 0) >= 0.1)
    ) {
      return pick('stutter_drop', 'Use a beat-locked stutter pickup before dropping straight into the next verse.');
    }
    return pick('drop_handover', 'The tempos line up for a tight drop into the next verse.');
  }
  if (matched && isDubLike) {
    return pick('dub_bridge', 'A delayed offbeat carries the groove into the next bass line.');
  }
  if (matched && ((energyDelta ?? 0) >= 0.22 || (energyRatio ?? 1) >= 1.35 || (levelDeltaDb ?? 0) >= 6) && harmony >= 0.55) {
    return pick('breakdown_lift', 'Open the filter on the stronger incoming downbeat.');
  }
  if (!pair.crossGenre && isAmbientLike) {
    return pick('atmospheric_passage', 'Let the instrumental textures drift together.');
  }
  if (family === 'slow_rnb_ballad' && !pair.crossGenre) {
    return pick('velvet_blend', 'Ease the softer tracks together without speeding up the recording.');
  }
  if (!matched) {
    if (pair.crossGenre || harmony < 0.5) {
      if ((energyOut ?? 0.55) >= 0.58 && (candidate === 'filter_echo_wash' || WASH_GENRE_TAG_RE.test(tags))) {
        return pick('filter_echo_wash', 'Sweep the filter into a warm echo wash across the style change.');
      }
      return pick('echo_out', 'Separate the phrases across the change in tempo and style.');
    }
    return pick('dissolve', 'Use a filter sweep to bridge the tempo change.');
  }
  if (DISCO_PULSE_TAG_RE.test(tags)) {
    return pick('sidechain_pulse', 'Pulse the outgoing groove on each kick so the new rhythm locks smoothly.');
  }
  if ((energyIn ?? 0) >= 0.76 && (pair.percussionDensity ?? 0) >= 0.68 && harmony >= 0.55 && (energyDelta ?? 0) >= 0.08) {
    return pick('stutter_drop', 'Build a rhythmic stutter pickup into the high-energy downbeat.');
  }
  if (pair.heavyBass) {
    return pick('bass_exchange', 'Keep one low end in front as the two tracks overlap.');
  }
  if (harmony >= 0.8 && !pair.crossGenre) return pick('harmonic_bridge', 'Compatible keys leave room for a longer blend.');
  if (family === 'electronic_dance') return pick('bass_exchange', 'Exchange the low end on the shared dance beat.');
  if ((energyDelta ?? 0) <= -0.25 || (levelDeltaDb ?? 0) <= -6) {
    return pick('velvet_blend', 'Ease down into the quieter track.');
  }
  if (candidate === 'sidechain_pulse') {
    return pick('sidechain_pulse', 'Pulse the outgoing groove on each kick so the new rhythm locks smoothly.');
  }
  if (candidate === 'stutter_drop') {
    return pick('stutter_drop', 'Build a rhythmic stutter pickup into the high-energy downbeat.');
  }
  if (candidate === 'bass_exchange') {
    return pick('bass_exchange', 'Keep one low end in front as the two tracks overlap.');
  }
  if (harmony < 0.5 || pair.crossGenre) {
    return pick('percussive_handoff', 'Keep the shared beat and shorten the melodic overlap.');
  }
  return pick('rhythm_lock', 'Keep the groove steady through the changeover.');
}
