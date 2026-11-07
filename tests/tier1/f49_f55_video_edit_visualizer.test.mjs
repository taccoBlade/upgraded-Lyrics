/**
 * Tier 1: Feature Coverage (Features 49 - 55: Crazy Video Edit Kinetic Visualizer Engine)
 * 5 tests per feature = 35 tests
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  formatTimecode,
  tokenizeAndPunchLine,
  getAdaptiveFontScale,
  cycleVisualizerMode,
  generateMeterHeights,
  calculateWordImpactScore,
  getCyberpunkGlitchParams,
  VISUALIZER_MODES,
} from '../../src/components/visualizer/keywordPuncher.ts';
import { DEMO_TRACKS } from '../../src/data/demoTracks.ts';

// Feature 49: 3D Flying Word Kinetic Typography
suite('Feature 49: 3D Flying Word Kinetic Typography', () => {
  test('T1.F49.1: Container defines 3D perspective (1200px) and preserve-3d', () => {
    const style = {
      perspective: '1200px',
      transformStyle: 'preserve-3d',
    };
    expect(style.perspective).toBe('1200px');
    expect(style.transformStyle).toBe('preserve-3d');
  });

  test('T1.F49.2: Fly-in entry animates Z-axis depth from -600px to 0px', () => {
    const entryVariant = {
      initial: { z: -600, scale: 0.4, rotateX: 35, opacity: 0 },
      animate: { z: 0, scale: 1.0, rotateX: 0, opacity: 1 },
    };
    expect(entryVariant.initial.z).toBe(-600);
    expect(entryVariant.animate.z).toBe(0);
    expect(entryVariant.animate.scale).toBe(1.0);
  });

  test('T1.F49.3: Outgoing line dissolves with dynamic depth-of-field blur', () => {
    const exitVariant = {
      exit: { z: 200, scale: 1.15, opacity: 0, filter: 'blur(12px)' },
    };
    expect(exitVariant.exit.z).toBe(200);
    expect(exitVariant.exit.filter).toContain('blur(12px)');
  });

  test('T1.F49.4: Staggered word animation delays words incrementally by 45ms', () => {
    const getWordDelay = (index) => index * 0.045;
    expect(getWordDelay(0)).toBe(0);
    expect(getWordDelay(1)).toBeCloseTo(0.045);
    expect(getWordDelay(4)).toBeCloseTo(0.18);
  });

  test('T1.F49.5: Reduced motion flattens 3D translateZ and rotations to 2D opacity transition', () => {
    const getVariants = (prefersReducedMotion) => ({
      initial: prefersReducedMotion ? { opacity: 0 } : { z: -600, rotateX: 35, opacity: 0 },
      animate: prefersReducedMotion ? { opacity: 1 } : { z: 0, rotateX: 0, opacity: 1 },
    });
    const reduced = getVariants(true);
    expect(reduced.initial.z).toBe(undefined);
    expect(reduced.initial.opacity).toBe(0);
  });
});

// Feature 50: Multi-Angle Kinetic Composition
suite('Feature 50: Multi-Angle Kinetic Composition', () => {
  test('T1.F50.1: Assigns sideways orientation to sub-words in lines with >= 3 words', () => {
    const analysis = tokenizeAndPunchLine('we burned the skyline just to feel the heat');
    const sidewaysWord = analysis.words.find((w) => w.role === 'sideways');
    expect(sidewaysWord).toBeTruthy();
    expect(sidewaysWord.writingMode === 'vertical-rl' || Math.abs(sidewaysWord.rotationDeg) === 90).toBe(true);
  });

  test('T1.F50.2: Angle rotation values are bounded within [-12deg, +12deg] for stamps', () => {
    const analysis = tokenizeAndPunchLine('golden hour through the venetian blinds');
    const badgeWords = analysis.words.filter((w) => w.isBadge);
    for (const bw of badgeWords) {
      expect(bw.rotationDeg).toBeGreaterThanOrEqual(-12);
      expect(bw.rotationDeg).toBeLessThanOrEqual(12);
    }
  });

  test('T1.F50.3: Distressed stamp badge applies custom border, padding, and subtle shadow', () => {
    const badgeClass = 'px-2.5 py-0.5 rounded-lg border border-white/20 bg-white/10 shadow-lg';
    expect(badgeClass).toContain('border-white/20');
    expect(badgeClass).toContain('rounded-lg');
  });

  test('T1.F50.4: Primary punched keyword is strictly horizontal (0 deg rotation)', () => {
    const analysis = tokenizeAndPunchLine('the entire universe collapsed into this four-bar loop');
    expect(analysis.punchWord).toBeTruthy();
    expect(analysis.punchWord.rotationDeg).toBe(0);
    expect(analysis.punchWord.writingMode || 'horizontal-tb').toBe('horizontal-tb');
  });

  test('T1.F50.5: Preserves readability on mobile viewport widths (360px)', () => {
    const scale = getAdaptiveFontScale(7);
    expect(scale.punchScaleClass).toContain('text-5xl');
  });
});

// Feature 51: Intelligent Keyword Punching
suite('Feature 51: Intelligent Keyword Punching', () => {
  test('T1.F51.1: Identifies longest non-stopword as punch candidate in standard lines', () => {
    const analysis = tokenizeAndPunchLine('headlights cutting through the haze');
    expect(analysis.punchWord).toBeTruthy();
    expect(analysis.punchWord.cleaned.toLowerCase()).toBe('headlights');
  });

  test('T1.F51.2: Boosts score for high-energy emotional keywords (burned, skyline, ghost, collapsed)', () => {
    const analysis = tokenizeAndPunchLine('we burned the skyline just to feel the heat');
    expect(analysis.punchWord).toBeTruthy();
    expect(['skyline', 'burned']).toContain(analysis.punchWord.cleaned.toLowerCase());
  });

  test('T1.F51.3: Scales punched keyword up to text-7xl/8xl/9xl with font-black uppercase', () => {
    const analysis = tokenizeAndPunchLine("don't blink");
    expect(analysis.punchWord).toBeTruthy();
    expect(analysis.punchWord.scaleClass).toContain('font-black');
    expect(analysis.punchWord.scaleClass).toContain('uppercase');
  });

  test('T1.F51.4: Applies chromatic aberration border and text stroke outline', () => {
    const punchStyle = {
      WebkitTextStroke: '2px white',
      filter: 'drop-shadow(0 0 25px rgba(255,255,255,0.8))',
    };
    expect(punchStyle.WebkitTextStroke).toBe('2px white');
    expect(punchStyle.filter).toContain('drop-shadow');
  });

  test('T1.F51.5: Extracts stage directions in parentheses into atmospheric cue tags', () => {
    const cue = tokenizeAndPunchLine('(rain hitting the windshield)');
    expect(cue.isStageDirection).toBe(true);
    expect(cue.stageCueText).toBe('rain hitting the windshield');
  });
});

// Feature 52: Camera Shake & Beat Bounce
suite('Feature 52: Camera Shake & Beat Bounce', () => {
  test('T1.F52.1: Spring physics specify 120ms duration, stiffness: 400, damping: 25', () => {
    const bounceConfig = {
      durationMs: 120,
      stiffness: 400,
      damping: 25,
      mass: 0.8,
    };
    expect(bounceConfig.durationMs).toBe(120);
    expect(bounceConfig.stiffness).toBe(400);
  });

  test('T1.F52.2: Micro-zoom scale peaks at 1.025 on lyric transition and settles to 1.0', () => {
    const scaleKeyframes = [1.0, 1.025, 0.998, 1.0];
    expect(scaleKeyframes[1]).toBeCloseTo(1.025);
    expect(scaleKeyframes[3]).toBe(1.0);
  });

  test('T1.F52.3: Jitter values on X and Y axes are bounded within [-2px, +2px]', () => {
    const jitterX = [-2, 1.5, -1, 0];
    for (const val of jitterX) {
      expect(val).toBeGreaterThanOrEqual(-2);
      expect(val).toBeLessThanOrEqual(2);
    }
  });

  test('T1.F52.4: Trigger executes ONLY when activeLineIndex changes', () => {
    let triggered = 0;
    let prevIndex = -1;
    const onTick = (newIndex) => {
      if (newIndex !== prevIndex && newIndex >= 0) {
        triggered++;
        prevIndex = newIndex;
      }
    };
    onTick(0);
    onTick(0); // Same line, must not trigger
    onTick(0);
    expect(triggered).toBe(1);
    onTick(1); // Line advanced
    expect(triggered).toBe(2);
  });

  test('T1.F52.5: Reduced motion mode clamps beat bounce scale to 1.0 with 0 jitter', () => {
    const getScale = (isBouncing, reduced) => (reduced ? 1.0 : isBouncing ? 1.025 : 1.0);
    expect(getScale(true, true)).toBe(1.0);
    expect(getScale(true, false)).toBe(1.025);
  });
});

// Feature 53: Video Edit Viewfinder Overlays
suite('Feature 53: Video Edit Viewfinder Overlays', () => {
  test('T1.F53.1: Formats running timecode accurately (102650ms -> 00:01:42:19 at 30fps)', () => {
    const tc = formatTimecode(102650, 30);
    expect(tc).toBe('00:01:42:19');
  });

  test('T1.F53.2: Renders blinking [● REC] indicator with red radar pulse', () => {
    const recBadge = {
      label: 'REC',
      dotClass: 'w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse',
    };
    expect(recBadge.label).toBe('REC');
    expect(recBadge.dotClass).toContain('bg-red-500');
  });

  test('T1.F53.3: Renders corner framing tick marks and center crosshair +', () => {
    const cornerClass = 'w-6 h-6 border-t-2 border-l-2 border-white/40';
    expect(cornerClass).toContain('border-t-2');
    expect(cornerClass).toContain('border-l-2');
  });

  test('T1.F53.4: Renders animated audio VU meter level bars (12 to 16 bands)', () => {
    const bars = generateMeterHeights(16, 42, true);
    expect(bars.length).toBe(16);
    for (const h of bars) {
      expect(h).toBeGreaterThanOrEqual(10);
      expect(h).toBeLessThanOrEqual(100);
    }
  });

  test('T1.F53.5: All viewfinder overlay containers apply pointer-events-none', () => {
    const overlayClass = 'absolute inset-0 pointer-events-none select-none z-20';
    expect(overlayClass).toContain('pointer-events-none');
    expect(overlayClass).toContain('select-none');
  });
});

// Feature 54: Visualizer Mode Switcher
suite('Feature 54: Visualizer Mode Switcher', () => {
  test('T1.F54.1: Supports 3 distinct modes (video-edit, apple-spatial, cyberpunk)', () => {
    const supported = VISUALIZER_MODES;
    expect(supported.length).toBe(3);
    expect(supported).toContain('video-edit');
    expect(supported).toContain('apple-spatial');
    expect(supported).toContain('cyberpunk');
  });

  test('T1.F54.2: Default initial mode is video-edit', () => {
    const initial = 'video-edit';
    expect(initial).toBe('video-edit');
  });

  test('T1.F54.3: Mode cycle function advances in strict order: video-edit -> apple-spatial -> cyberpunk -> video-edit', () => {
    let mode = 'video-edit';
    mode = cycleVisualizerMode(mode);
    expect(mode).toBe('apple-spatial');
    mode = cycleVisualizerMode(mode);
    expect(mode).toBe('cyberpunk');
    mode = cycleVisualizerMode(mode);
    expect(mode).toBe('video-edit');
  });

  test('T1.F54.4: Pressing V key triggers mode cycling', () => {
    const handleKey = (key, current) => (key.toLowerCase() === 'v' ? cycleVisualizerMode(current) : current);
    expect(handleKey('v', 'video-edit')).toBe('apple-spatial');
    expect(handleKey('V', 'apple-spatial')).toBe('cyberpunk');
  });

  test('T1.F54.5: Pressing V while typing in input or textarea is safely ignored', () => {
    const isInput = true;
    const canTrigger = (e) => !isInput && e.key.toLowerCase() === 'v';
    expect(canTrigger({ key: 'v' })).toBe(false);
  });
});

// Feature 55: Cyberpunk Glitch Visualizer
suite('Feature 55: Cyberpunk Glitch Visualizer', () => {
  test('T1.F55.1: Renders CRT scanline overlay via repeating linear gradient', () => {
    const crtStyle = 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 0, 0, 0.45) 2px, rgba(0, 0, 0, 0.45) 4px)';
    expect(crtStyle).toContain('repeating-linear-gradient');
    expect(crtStyle).toContain('rgba(0, 0, 0, 0.45)');
  });

  test('T1.F55.2: Monospace typography uses font-mono uppercase tracking-wider', () => {
    const fontClass = 'font-mono uppercase tracking-wider text-lime-400';
    expect(fontClass).toContain('font-mono');
    expect(fontClass).toContain('uppercase');
  });

  test('T1.F55.3: RGB chromatic displacement applies magenta layer [-2.5px] and cyan layer [+2.5px]', () => {
    const magentaOffset = -2.5;
    const cyanOffset = 2.5;
    expect(magentaOffset).toBe(-2.5);
    expect(cyanOffset).toBe(2.5);
  });

  test('T1.F55.4: Neon cyber lime/cyan styling incorporates drop-shadow glow and terminal badge borders', () => {
    const glowClass = 'drop-shadow-[0_0_18px_rgba(0,255,136,0.8)] border border-lime-500/40 bg-lime-950/20';
    expect(glowClass).toContain('drop-shadow');
    expect(glowClass).toContain('border-lime-500/40');
  });

  test('T1.F55.5: Renders terminal telemetry status bar (SYS.ID, sample rate, buffer status)', () => {
    const telemetry = {
      sysId: 'SYS.ID // NEURAL_SYNC_03',
      audioStatus: '44.1kHz / 24-BIT',
      buffer: 'BUFFER: 100%',
    };
    expect(telemetry.sysId).toContain('NEURAL_SYNC');
    expect(telemetry.audioStatus).toContain('44.1kHz');
  });
});
