import type { DjLiveFrame, DjMixIntensity, DjTransitionSummary } from '@/engine/flow';

// All times are media milliseconds. An armed cue is the start of overlap, even
// when it cuts a track minutes before its nominal end.
export const leadMs = 10_000;
export const interventionMs = 3_000;
export const skipMs = 2_100;
export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function ease(a: number, b: number, x: number) {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

interface Cue {
  status: 'IDLE' | 'ARMED' | 'EXECUTING';
  plan: Pick<DjTransitionSummary, 'outgoingTrackId' | 'incomingTrackId' | 'cueOutMs' |
    'cueInMs' | 'durationMs' | 'rateIncoming' | 'mixIntensity'> | null;
  progress: number;
  frame?: DjLiveFrame;
}

export function readCue(id: string, time: number, duration: number, cue: Cue) {
  const p = cue.plan;
  const planned = cue.status !== 'IDLE' && p?.outgoingTrackId === id &&
    !!p.incomingTrackId && Number.isFinite(p.cueOutMs) && p.cueOutMs >= 0 && p.durationMs > 0;
  const mixing = planned && cue.status === 'EXECUTING';
  const remaining = planned ? p.cueOutMs - time : duration > 0 ? duration - time : Infinity;
  const elapsed = mixing && cue.frame ? Math.max(0, time - cue.frame.outgoingPositionMs) : 0;
  const progress = mixing ? clamp(cue.progress + elapsed / p.durationMs) : 0;
  const incomingMs = !mixing ? 0 : cue.frame
    ? cue.frame.incomingPositionMs + elapsed * p.rateIncoming
    : p.cueInMs + progress * p.durationMs * p.rateIncoming;
  // Give the new world the stage by the vocal handoff, even on long blends.
  const rewind = mixing ? clamp(progress / .62) : 0;
  return {
    remaining, progress, rewind, incomingMs, mixing,
    next: planned ? p.incomingTrackId : '',
    mode: planned ? p.mixIntensity : undefined,
    countdown: mixing ? 1 : clamp(1 - remaining / Math.min(leadMs, Math.max(1, duration || leadMs))),
  };
}

export type CueState = ReturnType<typeof readCue>;

// A seek can cross the planned cue while the standby deck is still loading.
// Keep the horizons visible until FLOW starts and fit any missed beats inside
// the overlap. The real gain progression and lyric clocks remain unchanged.
export class HandoffTiming {
  private next = '';
  private prior = 0;
  private start = 1;
  private mixing = false;
  private late = false;

  sample(cue: CueState, jumped: boolean): CueState {
    const fresh = this.next !== cue.next || jumped;
    this.next = cue.next;
    if (!cue.mixing) {
      this.mixing = false;
      if (fresh || cue.remaining > 0) this.late = cue.remaining <= 0;
      this.prior = cue.next && this.late ? .46 : cue.countdown;
      return { ...cue, countdown: this.prior };
    }
    if (!this.mixing || fresh) {
      this.start = fresh ? .46 : this.prior;
      this.mixing = true;
    }
    if (this.start >= .97) return cue;
    const window = Math.min(.45, (1 - this.start) * .88);
    return {
      ...cue,
      countdown: this.start + (1 - this.start) * clamp(cue.rewind / window),
      rewind: clamp((cue.rewind - window) / (1 - window)),
    };
  }
}

// For a direct skip there is no warning. Borrow only *visual* time from
// the incoming clock. A completed deck handoff must never run the FX twice.
export function skipCue(cue: CueState, age: number, from: number) {
  const closing = (1 - from) * skipMs * .48;
  return {
    ...cue,
    countdown: closing ? from + (1 - from) * clamp(age / closing) : 1,
    rewind: clamp((age - closing) / (skipMs - closing)),
  };
}

export function choreography(cue: CueState, mode: DjMixIntensity, drop: number, reduced: boolean) {
  const d = cue.countdown;
  const r = cue.rewind;
  const power = { crossfade: .56, light: .78, heavy: 1 }[cue.mode ?? mode];
  const shock = (t: number, width: number) => Math.exp(-(((d - t) / width) ** 2));
  const approach = ease(0, .70, d) ** 1.8;
  const force = ease(.794, .878, d);
  const hit = shock(.701, .022);
  const reverse = ease(.01, .68, r);
  const freeze = ease(.696, .705, d) * (1 - ease(.745, .756, d));
  const reverseRoll = ease(.02, .89, r);
  const incoming = r >= .5;
  const bass = reduced ? 0 : drop * (1 - ease(.53, .72, d)) * power;
  const eclipse = ease(.885, .997, d) * (1 - ease(.01, .45, r));
  return {
    d, r, incoming, power, bass,
    close: reduced ? 0 : (approach - 1.25 * force) * (1 - reverse) + .31 * bass,
    freeze: reduced ? 0 : freeze,
    fracture: reduced ? 0 : (ease(.24, .73, d) * (1 - reverse) + .17 * bass),
    scatter: reduced ? 0 : ease(.59, .825, d) * (1 - ease(.38, .84, r)),
    shock: reduced ? 0 : hit + .85 * shock(.843, .024) + bass * .54,
    rings: reduced ? 0 : clamp((d - (1 - interventionMs / leadMs)) * leadMs / interventionMs),
    portal: reduced ? 0 : ease(.002, .21, r) * (1 - ease(.78, .99, r)),
    roll: reduced ? 0 : (reverseRoll - Number(incoming)) * Math.PI,
    singularity: reduced ? 0 : eclipse,
    // Mask the change of orientation through the rotating portal's aperture.
    veil: reduced ? ease(.15, .5, r) * (1 - ease(.50, .85, r)) * .95
      : Math.max(eclipse, ease(.27, .50, r) * (1 - ease(.50, .77, r))),
  };
}
export type Shot = ReturnType<typeof choreography>;

export function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// One environment per deck. Metadata refreshes must not reselect it.
export function chooseWorld(id: string, art: string, previous: number, count: number) {
  const picked = hash(id + '|' + art) % count;
  return picked === previous ? (picked + 1 + hash(id) % (count - 1)) % count : picked;
}

