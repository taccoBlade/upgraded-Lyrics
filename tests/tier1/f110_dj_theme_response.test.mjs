import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  FLOW_STRATEGY_LIBRARY,
  evaluateStrategyDspFrame,
  evaluateVisualEnvelope,
  getStrategyImpactProgress,
} from '../../src/engine/flow/index.ts';
import { ALL_THEME_MODES } from '../../src/stores/usePlayerStore.ts';
import { FlowWorldStageOverlay } from '../../src/components/visualizer/flow/FlowWorldStageOverlay.tsx';

const timing = { durationMs: 8000, outgoingBpm: 120, beatOffsetMs: 75 };
function sample(strategy, progress, overrides = {}) {
  const mix = evaluateStrategyDspFrame(strategy, progress, timing);
  return evaluateVisualEnvelope({
    phase: 'blending', depart: 1, blend: progress, arrive: 0,
    intensityScalar: 1, prefersReducedMotion: false,
    plan: { strategy, ...timing },
    frame: {
      incomingGain: mix.incoming.gain, outgoingGain: mix.outgoing.gain,
      echoSend: mix.outgoing.echoSend, impactProgress: mix.impactProgress,
    },
    ...overrides,
  });
}

suite('Tier 1 (F110): Autonomous DJ visuals', () => {
  test('Every live strategy hands artwork over on the scheduled transient while keeping linear timeline progress', () => {
    for (const strategy of Object.keys(FLOW_STRATEGY_LIBRARY)) {
      const impact = getStrategyImpactProgress(strategy, timing);
      const audio = evaluateStrategyDspFrame(strategy, impact, timing);
      const picture = sample(strategy, impact);
      expect(picture.blend).toBeCloseTo(0.5);
      expect(picture.progress).toBe(impact);
      expect(picture.incomingGain).toBe(audio.incoming.gain);
      expect(picture.outgoingGain).toBe(audio.outgoing.gain);
      let previous = 0;
      for (let i = 0; i <= 80; i++) {
        const { blend, accent } = sample(strategy, i / 80);
        expect(blend >= previous && blend <= 1).toBe(true);
        expect(accent >= 0 && accent <= 1).toBe(true);
        previous = blend;
      }
      expect(previous).toBe(1);
    }
  });

  test('Drops turn faster than a gentle vocal mix and the dub light returns one beat later', () => {
    const at = (strategy, beats) => sample(strategy, getStrategyImpactProgress(strategy, timing) + beats / 16);
    expect(at('breakdown_lift', -1).blend).toBeLessThan(at('velvet_blend', -1).blend);
    expect(at('drop_handover', 0).accent).toBeGreaterThan(at('vocal_relay', 0).accent);
    expect(at('dub_bridge', 0.5).accent).toBeGreaterThan(at('dub_bridge', 1).accent);
    expect(at('echo_out', -0.25).accent).toBeGreaterThan(at('echo_out', 0.5).accent);
  });

  test('Reduced motion, cancellation and arrival suppress the impact', () => {
    const reduced = sample('drop_handover', 0.7, { prefersReducedMotion: true });
    expect(reduced.accent).toBe(0);
    expect(reduced.blend).toBe(0.7);
    const cancelled = sample('breakdown_lift', 0.6, { phase: 'cancelled' });
    expect(cancelled.accent).toBe(0);
    expect(cancelled.incomingGain).toBe(0);
    const arrival = sample('echo_out', 0.5, { phase: 'arriving' });
    expect(arrival.blend).toBe(1);
    expect(arrival.accent).toBe(0);
  });

  test('Every theme and an unregistered future theme have an environmental layer without pointer capture', () => {
    const render = mode => renderToStaticMarkup(createElement(FlowWorldStageOverlay, { mode }));
    for (const mode of [...ALL_THEME_MODES, 'future-theme']) {
      const markup = render(mode);
      expect(markup).toContain('pointer-events-none');
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain('><div');
    }
  });
});
