export const OUTRO_WINDOW_MS = 40_000;
export const INTRO_WINDOW_MS = 38_000;

export type DjMixIntensity = 'crossfade' | 'light' | 'heavy';

/** Times are local to the decoded slice. The outro slice ends at media end. */
export interface MixEdge {
  durationMs: number;
  phrasesMs: number[];
  level: number[];
  bass: number[];
}

function sample(edge: MixEdge | undefined, ms: number, band: 'level' | 'bass') {
  if (!edge || ms < 0 || ms >= edge.durationMs) return undefined;
  const bins = edge[band];
  return bins[Math.floor(ms * bins.length / edge.durationMs)];
}

function candidates(edge: MixEdge | undefined, origin: number, min: number, max: number, target: number) {
  const points = new Set([min, max, Math.round(Math.min(max, Math.max(min, target)))]);
  if (edge) {
    for (const ms of edge.phrasesMs) {
      const point = Math.round(origin + ms);
      if (point >= min && point <= max) points.add(point);
    }
    // Include section changes even when there is no reliable pulse.
    for (let i = 1; i < edge.level.length; i++) {
      const point = Math.round(origin + i * edge.durationMs / edge.level.length);
      if (point >= min && point <= max && Math.abs(edge.level[i] - edge.level[i - 1]) > 0.16) points.add(point);
    }
  }
  return [...points];
}

/** Choose the two needle positions together. The search window includes the overlap. */
export function chooseMixWindow(input: {
  end: number; nextDuration: number; overlap: number; rate: number;
  outgoing: { source: string; outroTrimMs: number; outroEdge?: MixEdge };
  incoming: { source: string; introCueMs: number; introEdge?: MixEdge };
  lastVoice?: number; firstVoice?: number; preserveHookMs: number;
  /** Intensity mode governing how early mid-track DJ transitions occur. */
  intensity?: DjMixIntensity;
  /** Allow seamless mid-track DJ transitions instead of waiting for the final 40s. */
  continuousSet?: boolean;
  /** Optional post-hook pauses (highest priority) and mid-track stanza breaks. */
  phraseBreaksMs?: readonly number[];
  postHookBreaksMs?: readonly number[];
  /** Exit zones that would cut into or just before a chorus/hook. */
  protectedZones?: readonly { readonly startMs: number; readonly endMs: number }[];
}) {
  const { end, nextDuration, overlap, rate, outgoing, incoming, lastVoice, firstVoice, continuousSet, phraseBreaksMs, postHookBreaksMs, protectedZones } = input;
  const intensity: DjMixIntensity = input.intensity ?? 'heavy';
  const tail = outgoing.outroEdge;
  const head = incoming.introEdge;
  const origin = end - (tail?.durationMs ?? 0);
  const latest = Math.max(0, end - overlap);
  const trim = outgoing.source === 'decoded' ? outgoing.outroTrimMs || 0 : 0;
  const exit = Math.max(0, latest - trim);

  if (intensity === 'crossfade') {
    // 9-12s edge crossfade on both sides: stay at the end (trim only dead silent outro tail if decoded).
    const crossfadeOut = trim >= 3_500 ? Math.max(Math.max(0, latest - Math.min(8_000, trim)), 0) : latest;
    const crossfadeIn = incoming.source === 'decoded' && incoming.introCueMs >= 2_500
      ? Math.min(6_000, incoming.introCueMs)
      : 0;
    return { cueOutMs: crossfadeOut, cueInMs: crossfadeIn, minOut: crossfadeOut };
  }

  const allowContinuous = Boolean(continuousSet && end >= 75_000 && latest >= 60_000);
  // Light Mix: exits cleanly inside the last ~1 min (45-65s from end).
  // Heavy Mix: exits anywhere optimal from ~42% up to 2:00 (120s) max play per song.
  let earliest: number;
  let searchLatest: number;
  let baseTargetOut: number;
  if (allowContinuous && intensity === 'light') {
    earliest = Math.min(latest, Math.max(Math.round(end * 0.52), end - 65_000));
    searchLatest = latest;
    baseTargetOut = Math.min(searchLatest, Math.max(earliest, end - 45_000));
  } else if (allowContinuous) {
    earliest = Math.min(latest, Math.max(55_000, Math.min(78_000, Math.round(end * 0.42))));
    const heavyCapOut = Math.max(75_000, Math.min(120_000, Math.round(end * 0.78)));
    searchLatest = Math.max(earliest, Math.min(latest, heavyCapOut));
    baseTargetOut = Math.min(searchLatest, Math.max(earliest, Math.min(104_000, Math.round(end * 0.62))));
  } else {
    earliest = Math.min(latest, Math.max(end - OUTRO_WINDOW_MS, Math.ceil(end * 0.55)));
    searchLatest = latest;
    baseTargetOut = lastVoice ? Math.round(lastVoice - overlap * 0.28) : exit;
  }

  // Let the last syllable ring in tail mode; Light & Heavy DJ sets exit on clean mid-track/post-hook phrases.
  const safeStart = !allowContinuous && lastVoice ? Math.round(lastVoice - overlap * 0.28) : undefined;
  const minOut = allowContinuous
    ? earliest
    : Math.min(searchLatest, Math.max(earliest, safeStart ?? Math.min(exit, origin)));
  // If default target lands inside an approaching/active hook, prefer right after the hook ends.
  const blockingHook = allowContinuous && protectedZones?.find((z) => baseTargetOut >= z.startMs && baseTargetOut <= z.endMs);
  const targetOut = blockingHook
    ? Math.min(searchLatest, Math.max(earliest, blockingHook.endMs + 1200))
    : baseTargetOut;

  const introSkipCap = intensity === 'light' ? 24_000 : INTRO_WINDOW_MS;
  const opening = incoming.source === 'decoded' ? incoming.introCueMs || 0 : 0;
  const hookLockMs = opening >= 8_000 ? Math.min(input.preserveHookMs, 3_500) : input.preserveHookMs;
  const protectHook = firstVoice !== undefined && firstVoice <= hookLockMs;
  const maxIn = protectHook ? 0 : Math.max(0, Math.floor(Math.min(
    introSkipCap, nextDuration * 0.35, nextDuration - overlap * rate - 4000,
    // Without a vocal timestamp only skip a measured quiet prelude or slow drop arrival.
    firstVoice === undefined ? opening : Math.max(opening, firstVoice - overlap * rate * 0.8)
  )));
  const targetIn = firstVoice === undefined ? opening : Math.max(opening, firstVoice - overlap * rate * 0.88);
  const outs = candidates(tail, origin, minOut, searchLatest, targetOut);
  const phraseBreakSet = new Set<number>();
  const postHookBreakSet = new Set<number>();
  if (allowContinuous && phraseBreaksMs?.length) {
    for (const ms of phraseBreaksMs) {
      const point = Math.round(ms);
      if (point >= minOut && point <= searchLatest) {
        phraseBreakSet.add(point);
        if (!outs.includes(point)) outs.push(point);
      }
    }
  }
  if (allowContinuous && postHookBreaksMs?.length) {
    for (const ms of postHookBreaksMs) {
      const point = Math.round(ms);
      if (point >= minOut && point <= searchLatest) {
        postHookBreakSet.add(point);
        if (!outs.includes(point)) outs.push(point);
      }
    }
  }
  const ins = candidates(head, 0, Math.min(maxIn, opening), maxIn, targetIn);
  let best = { cueOutMs: allowContinuous ? targetOut : searchLatest, cueInMs: 0, cost: Infinity };
  for (const out of outs) {
    const local = out - origin;
    const before = sample(tail, local + overlap * 0.2, 'level');
    const after = sample(tail, local + overlap * 0.85, 'level');
    const decline = (before ?? 0) - (after ?? before ?? 0);
    // A steady loud ending without lyric evidence is only preserved in late-outro mode.
    if (!allowContinuous && safeStart === undefined && out < exit) {
      if (!tail || before === undefined || decline < 0.26) continue;
      const rest = Math.floor((local + overlap) / tail.durationMs * tail.level.length);
      if (tail.level.slice(rest).some(level => level > before * 0.8)) continue;
    }
    const phraseOut = tail?.phrasesMs.some(t => Math.round(t) === local);
    const vocalGapOut = phraseBreakSet.has(out);
    const postHookOut = postHookBreakSet.has(out);
    const hitsProtectedHook = Boolean(allowContinuous && protectedZones?.some((z) => out >= z.startMs && out <= z.endMs));
    for (const start of ins) {
      const phraseIn = head?.phrasesMs.some(t => Math.round(t) === start);
      let cost = Math.abs(out - targetOut) / (allowContinuous ? 28_000 : safeStart === undefined ? 24_000 : 8500)
        + Math.abs(start - targetIn) / 4500
        - (phraseOut ? 0.52 : 0)
        - (phraseIn ? 0.55 : 0)
        - (postHookOut ? 1.45 : vocalGapOut ? 0.72 : 0)
        + (hitsProtectedHook ? 3.2 : 0);
      cost -= Math.max(0, decline) * 1.6;
      // Favor complementary envelopes and one strong bass line at the crossover.
      for (const t of [0.3, 0.5, 0.7]) {
        const a = local + overlap * t, b = start + overlap * rate * t;
        const left = sample(tail, a, 'level'), right = sample(head, b, 'level');
        if (left !== undefined && right !== undefined) {
          const power = left ** 2 * (1 - t) + right ** 2 * t;
          cost += Math.max(0, 0.18 - power) * 4 + Math.abs(left - right) * 0.18;
          cost += (sample(tail, a, 'bass') ?? 0) * (sample(head, b, 'bass') ?? 0) * 0.24;
        }
      }
      if (cost < best.cost) best = { cueOutMs: out, cueInMs: start, cost };
    }
  }
  return { cueOutMs: best.cueOutMs, cueInMs: best.cueInMs, minOut: allowContinuous ? earliest : safeStart === undefined ? earliest : minOut };
}
