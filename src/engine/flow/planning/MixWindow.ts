export const OUTRO_WINDOW_MS = 40_000;
export const INTRO_WINDOW_MS = 30_000;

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
  /** Allow seamless mid-track DJ transitions instead of waiting for the final 40s. */
  continuousSet?: boolean;
  /** Optional vocal gap / phrase break timestamps (ms) from synced lyrics for clean exits. */
  phraseBreaksMs?: readonly number[];
}) {
  const { end, nextDuration, overlap, rate, outgoing, incoming, lastVoice, firstVoice, continuousSet, phraseBreaksMs } = input;
  const tail = outgoing.outroEdge;
  const head = incoming.introEdge;
  const origin = end - (tail?.durationMs ?? 0);
  const latest = Math.max(0, end - overlap);
  const trim = outgoing.source === 'decoded' ? outgoing.outroTrimMs || 0 : 0;
  const exit = Math.max(0, latest - trim);

  const allowContinuous = Boolean(continuousSet && end >= 75_000 && latest >= 60_000);
  // Keep continuous DJ sets engaging: transition around ~50-75% (capped at ~2m45s on 6m+ tracks)
  // rather than holding listeners trapped until the final seconds.
  const earliest = allowContinuous
    ? Math.min(latest, Math.max(60_000, Math.min(105_000, Math.round(end * 0.45))))
    : Math.min(latest, Math.max(end - OUTRO_WINDOW_MS, Math.ceil(end * 0.55)));
  const continuousMaxOut = Math.max(85_000, Math.min(165_000, Math.round(end * 0.78)));
  const searchLatest = allowContinuous ? Math.max(earliest, Math.min(latest, continuousMaxOut)) : latest;

  // Let the last syllable ring in tail mode; continuous DJ sets exit on clean mid-track phrases.
  const safeStart = !allowContinuous && lastVoice ? Math.round(lastVoice - overlap * 0.28) : undefined;
  const minOut = allowContinuous
    ? earliest
    : Math.min(searchLatest, Math.max(earliest, safeStart ?? Math.min(exit, origin)));
  const targetOut = allowContinuous
    ? Math.min(searchLatest, Math.max(earliest, Math.min(142_000, Math.round(end * 0.66))))
    : (safeStart ?? exit);

  const opening = incoming.source === 'decoded' ? incoming.introCueMs || 0 : 0;
  const protectHook = firstVoice !== undefined && firstVoice <= input.preserveHookMs;
  const maxIn = protectHook ? 0 : Math.max(0, Math.floor(Math.min(
    INTRO_WINDOW_MS, nextDuration * 0.35, nextDuration - overlap * rate - 4000,
    // Without a vocal timestamp only skip a measured quiet prelude.
    firstVoice === undefined ? opening : firstVoice - overlap * rate * 0.8
  )));
  const targetIn = firstVoice === undefined ? opening : firstVoice - overlap * rate * 0.88;
  const outs = candidates(tail, origin, minOut, searchLatest, targetOut);
  const phraseBreakSet = new Set<number>();
  if (allowContinuous && phraseBreaksMs?.length) {
    for (const ms of phraseBreaksMs) {
      const point = Math.round(ms);
      if (point >= minOut && point <= searchLatest) {
        phraseBreakSet.add(point);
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
    for (const start of ins) {
      const phraseIn = head?.phrasesMs.some(t => Math.round(t) === start);
      let cost = Math.abs(out - targetOut) / (allowContinuous ? 28_000 : safeStart === undefined ? 24_000 : 8500)
        + Math.abs(start - targetIn) / 4500 - (phraseOut ? 0.52 : 0) - (phraseIn ? 0.55 : 0) - (vocalGapOut ? 0.85 : 0);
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
