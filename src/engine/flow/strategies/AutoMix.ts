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

/** Prioritize intelligible vocals, then groove, then color. No user or theme input. */
export function chooseAutoMix(pair: Pair) {
  const { family, tags, matched, energyOut, energyIn, energyChange, levelDeltaDb, harmony, candidate } = pair;
  if (pair.volumeOnly) return pick('continuity', 'A gentle volume blend suits these playback sources.');
  if (pair.vocalOverlap || pair.openingVocal || candidate === 'vocal_relay') {
    return pick('vocal_relay', 'Make room for the next voice before the bass changes hands.');
  }
  if (matched && pair.halfTime) return pick('half_double_time', 'The two grooves line up every other beat.');
  // Catalog streams often have no tempo grid. Sweep the bands at native speed
  // instead of gambling on the timing of a short beat cut.
  if (!pair.measured && family !== 'slow_rnb_ballad' &&
      (pair.instrumentalRoom || family === 'rap_hiphop' || family === 'electronic_dance' ||
       /\b(gym|party|dance|dhh|hiphop|punjabi|bollywood|afrobeats|workout|pop|rock|trending)\b/i.test(tags))) {
    return pick('filter_echo_wash', 'Carry the groove through a filtered echo and open the new bass at native speed.');
  }
  if (pair.instrumentalRoom && family === 'rap_hiphop') {
    return matched && harmony >= 0.55
      ? pick('rhythm_lock', 'Blend the backing beats between verses and clear the mix for the first line.')
      : pick('dissolve', 'Let the outgoing beat soften beneath the next instrumental before the first line.');
  }
  if (family === 'rap_hiphop') {
    if (!matched || harmony < 0.5) return pick('echo_out', 'A short echo separates the two flows.');
    if (candidate === 'stutter_drop' || /\b(drill|bhangra|rage|phonk|banger)\b/i.test(tags) ||
        ((pair.percussionDensity ?? 0) >= 0.72 && (energyChange ?? 0) >= 0.1)) {
      return pick('stutter_drop', 'Use a beat-locked stutter pickup before dropping straight into the next verse.');
    }
    return pick('drop_handover', 'The tempos line up for a tight drop into the next verse.');
  }
  if (matched && /\b(dub|reggae|dancehall|dubwise|lo[ -]?fi)\b/i.test(tags)) {
    return pick('dub_bridge', 'A delayed offbeat carries the groove into the next bass line.');
  }
  if (matched && ((energyChange ?? 0) >= 0.22 || (levelDeltaDb ?? 0) >= 6) && harmony >= 0.55) {
    return pick('breakdown_lift', 'Open the filter on the stronger incoming downbeat.');
  }
  if (!pair.crossGenre && /\b(ambient|soundscape|instrumental|cinematic)\b/i.test(tags)) {
    return pick('atmospheric_passage', 'Let the instrumental textures drift together.');
  }
  if (family === 'slow_rnb_ballad' && !pair.crossGenre) {
    return pick('velvet_blend', 'Ease the softer tracks together without speeding up the recording.');
  }
  if (!matched) {
    if (!pair.measured) return pick('continuity', 'Keep both songs at their original speed while timing is uncertain.');
    if (pair.crossGenre || harmony < 0.5) {
      if ((energyOut ?? 0.55) >= 0.58 &&
          (candidate === 'filter_echo_wash' ||
           /\b(synth(?:pop|wave)?|electro(?:nic)?|edm|trance|disco|pop|rock|indie|bollywood|remix)\b/i.test(tags))) {
        return pick('filter_echo_wash', 'Sweep the filter into a warm echo wash across the style change.');
      }
      return pick('echo_out', 'Separate the phrases across the change in tempo and style.');
    }
    return pick('dissolve', 'Use a filter sweep to bridge the tempo change.');
  }
  if (/\b(disco|nu-disco|synthpop|dance[\s-]?pop|afrobeat|eurodance)\b/i.test(tags)) {
    return pick('sidechain_pulse', 'Pulse the outgoing groove on each kick so the new rhythm locks smoothly.');
  }
  if ((energyIn ?? 0) >= 0.76 && (pair.percussionDensity ?? 0) >= 0.68 && harmony >= 0.55 && (energyChange ?? 0) >= 0.08) {
    return pick('stutter_drop', 'Build a rhythmic stutter pickup into the high-energy downbeat.');
  }
  if (pair.heavyBass) {
    return pick('bass_exchange', 'Keep one low end in front as the two tracks overlap.');
  }
  if (harmony >= 0.8 && !pair.crossGenre) return pick('harmonic_bridge', 'Compatible keys leave room for a longer blend.');
  if (family === 'electronic_dance') return pick('bass_exchange', 'Exchange the low end on the shared dance beat.');
  if ((energyChange ?? 0) <= -0.25 || (levelDeltaDb ?? 0) <= -6) {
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
