import { suite, test, expect } from '../helpers/test-harness.mjs';
import { evaluateStrategyDspFrame, getStrategyImpactProgress } from '../../src/engine/flow/dsp/StrategyDspEvaluator.ts';
import { FLOW_STRATEGY_LIBRARY } from '../../src/engine/flow/strategies/StrategyLibrary.ts';

const timing = { durationMs: 4000, outgoingBpm: 120, beatOffsetMs: 100 };
function relativeBeat(strategy, beats) {
  const impact = getStrategyImpactProgress(strategy, timing);
  return evaluateStrategyDspFrame(strategy, impact + beats / 8, timing);
}

suite('Tier 1 (F111): Shared DJ impact and musical handoffs', () => {
  test('The visual cue and the audio pivot stay on the same kick after a late start', () => {
    for (const strategy of Object.keys(FLOW_STRATEGY_LIBRARY)) {
      const impact = getStrategyImpactProgress(strategy, timing);
      const beatNumber = (impact * timing.durationMs - timing.beatOffsetMs) / 500;
      expect(beatNumber).toBeCloseTo(Math.round(beatNumber), 0.0001);
      expect(evaluateStrategyDspFrame(strategy, 0.21, timing).impactProgress).toBe(impact);
      expect(getStrategyImpactProgress(strategy, { ...timing, beatOffsetMs: -400 })).toBeCloseTo(impact, 0.0001);
    }
    expect(getStrategyImpactProgress('breakdown_lift', timing)).toBeCloseTo(2600 / 4000, 0.0001);
    expect(getStrategyImpactProgress('velvet_blend', timing)).toBeCloseTo(2100 / 4000, 0.0001);
  });

  test('Velvet blend exchanges brightness and warmth without a kick gate or delay', () => {
    const early = relativeBeat('velvet_blend', -2);
    const middle = relativeBeat('velvet_blend', 0);
    const late = relativeBeat('velvet_blend', 2);
    expect(early.incoming.lowpassHz).toBeLessThan(late.incoming.lowpassHz);
    expect(early.outgoing.lowpassHz).toBeGreaterThan(late.outgoing.lowpassHz);
    expect(middle.outgoing.gain).toBe(middle.incoming.gain);
    expect(middle.outgoing.bassGainDb).toBe(-1.5);
    expect(middle.outgoing.echoSend).toBe(0);
    expect(middle.incoming.highpassHz).toBe(20);
  });

  test('Dub throws two offbeats into a one-beat delay and passes bass at the kick', () => {
    const dub = b => relativeBeat('dub_bridge', b);
    expect(dub(-1.5).outgoing.echoSend).toBeGreaterThan(0.2);
    expect(dub(-1).outgoing.echoSend).toBe(0);
    expect(dub(-0.5).outgoing.echoSend).toBeGreaterThan(0.35);
    expect(dub(-0.5).outgoing.echoDelaySec).toBe(0.5);
    expect(dub(0).outgoing.echoSend).toBe(0);
    expect(dub(-0.5).incoming.bassGainDb).toBe(-15);
    expect(dub(0.5).incoming.bassGainDb).toBe(0);
  });

  test('Breakdown narrows the outgoing spectrum and opens the new track over a beat', () => {
    const before = relativeBeat('breakdown_lift', -0.5);
    const after = relativeBeat('breakdown_lift', 0.5);
    expect(before.outgoing.highpassHz).toBeGreaterThan(140);
    expect(before.outgoing.lowpassHz).toBeLessThan(5000);
    expect(before.incoming.lowpassHz).toBe(2200);
    expect(after.incoming.lowpassHz).toBe(22000);
    expect(after.incoming.highpassHz).toBe(20);
    expect(after.incoming.gain).toBeGreaterThan(before.incoming.gain);
  });

  test('Echo, vocal and chord transitions leave room for the next singer in different ways', () => {
    const echo = relativeBeat('echo_out', -1);
    expect(echo.outgoing.echoSend).toBeGreaterThan(0.4);
    expect(echo.outgoing.echoDelaySec).toBe(0.375);
    expect(relativeBeat('echo_out', 0).outgoing.echoSend).toBe(0);
    expect(relativeBeat('vocal_relay', -0.5).incoming.midGainDb).toBe(-6);
    expect(relativeBeat('vocal_relay', 0.5).outgoing.midGainDb).toBe(-7);
    const chords = relativeBeat('harmonic_bridge', 0);
    expect(chords.incoming.bassGainDb).toBe(-6);
    expect(chords.outgoing.bassGainDb).toBe(-6);
    expect(chords.incoming.midGainDb).toBe(0);
    expect(chords.outgoing.echoSend).toBe(0);
  });

  test('Stutter drop, sidechain pulse and filter echo wash deliver distinct rhythmic & spectral blending', () => {
    const washMid = relativeBeat('filter_echo_wash', -0.5);
    const washLate = relativeBeat('filter_echo_wash', 3);
    const washEnd = evaluateStrategyDspFrame('filter_echo_wash', 1, timing);
    expect(washMid.outgoing.highpassHz).toBeGreaterThan(100);
    expect(washMid.outgoing.lowpassHz).toBeLessThan(15000);
    expect(washMid.outgoing.echoSend).toBeGreaterThan(0.25);
    expect(washMid.outgoing.highGainDb).toBeLessThan(-1.5);
    expect(washMid.outgoing.pan).toBeGreaterThan(0);
    expect(washMid.incoming.pan).toBeLessThan(0);
    expect(washLate.outgoing.echoReturnGain).toBeLessThan(washMid.outgoing.echoReturnGain);
    expect(washEnd.outgoing.echoReturnGain).toBe(0);

    // Stutter drop chops on eighths/sixteenths before a clean quarter-beat breath into the downbeat slam
    const stutterRoll = relativeBeat('stutter_drop', -0.5);
    const stutterDrop = relativeBeat('stutter_drop', 0.3);
    expect(stutterRoll.outgoing.echoDelaySec).toBe(0.25);
    expect(stutterRoll.outgoing.echoSend).toBeGreaterThan(0.2);
    expect(stutterRoll.incoming.bassGainDb).toBeLessThan(-12);
    expect(stutterDrop.incoming.bassGainDb).toBe(0);
    expect(stutterDrop.incoming.gain).toBeGreaterThan(0.8);

    // Sidechain pulse ducks outgoing kick pockets on downbeats and recovers on offbeats while smoothing highs
    const pulseKick = relativeBeat('sidechain_pulse', 0);
    const pulseOffbeat = relativeBeat('sidechain_pulse', 0.5);
    expect(pulseKick.outgoing.midGainDb).toBeLessThan(pulseOffbeat.outgoing.midGainDb);
    expect(pulseKick.outgoing.highGainDb).toBeLessThan(-1.5);

    // Smooth groove strategies (bass_exchange, rhythm_lock) stay glitch-free without stutter echo throws
    expect(relativeBeat('bass_exchange', -0.5).outgoing.echoSend).toBe(0);
    expect(relativeBeat('rhythm_lock', -0.5).outgoing.echoSend).toBe(0);
    expect(relativeBeat('bass_exchange', 0).outgoing.highGainDb).toBeLessThan(-1.5);
  });

  test('No steps at impact, no lingering wet send and clean outer endpoints on short or irregular overlaps', () => {
    for (const opts of [timing, { durationMs: 860, outgoingBpm: 70 }, { ...timing, durationMs: 2000, beatOffsetMs: -248 }]) {
      for (const strategy of Object.keys(FLOW_STRATEGY_LIBRARY)) {
        const frame = t => evaluateStrategyDspFrame(strategy, t, opts);
        const pivot = getStrategyImpactProgress(strategy, opts);
        expect(frame(0).outgoing.gain).toBe(1);
        expect(frame(0).incoming.gain).toBe(0);
        expect(frame(0).outgoing.echoSend).toBe(0);
        expect(frame(1).outgoing.gain).toBe(0);
        expect(frame(1).incoming.gain).toBe(1);
        expect(frame(1).incoming.lowpassHz).toBe(22000);
        expect(frame(1).incoming.highpassHz).toBe(20);
        expect(frame(1).outgoing.echoSend).toBe(0);
        for (const deck of ['outgoing', 'incoming']) {
          const a = frame(pivot - 1e-6)[deck], b = frame(pivot + 1e-6)[deck];
          expect(Math.abs(a.gain - b.gain)).toBeLessThan(0.001);
          expect(Math.abs(a.highpassHz - b.highpassHz)).toBeLessThan(2);
        }
      }
    }
  });

  test('Dry strategies mute echoReturnGain, stutter_drop holds downbeat power, and short dub_bridge retains echo throw', () => {
    const dryStrategies = [
      'velvet_blend',
      'breakdown_lift',
      'sidechain_pulse',
      'bass_exchange',
      'rhythm_lock',
      'harmonic_bridge',
      'vocal_relay',
      'continuity',
      'energy_reset',
      'half_double_time',
    ];
    for (const strategy of dryStrategies) {
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const f = evaluateStrategyDspFrame(strategy, p, timing);
        expect(f.outgoing.echoReturnGain).toBe(0);
      }
    }

    const stutterOpts = { durationMs: 4000, outgoingBpm: 120, beatOffsetMs: 0 };
    const stutterPivot = getStrategyImpactProgress('stutter_drop', stutterOpts);
    const atImpact = evaluateStrategyDspFrame('stutter_drop', stutterPivot, stutterOpts);
    expect(Math.hypot(atImpact.outgoing.gain, atImpact.incoming.gain)).toBeGreaterThanOrEqual(0.8);

    const shortDubOpts = { durationMs: 1200, outgoingBpm: 120 };
    expect(evaluateStrategyDspFrame('dub_bridge', 0, shortDubOpts).outgoing.echoSend).toBe(0);
    expect(evaluateStrategyDspFrame('dub_bridge', 0.35, shortDubOpts).outgoing.echoSend).toBeGreaterThan(0.15);
    expect(evaluateStrategyDspFrame('dub_bridge', 1, shortDubOpts).outgoing.echoSend).toBe(0);
  });
});
