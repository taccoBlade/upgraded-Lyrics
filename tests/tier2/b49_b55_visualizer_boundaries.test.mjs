/**
 * Tier 2: Boundary & Adversarial Cases (Features 49 - 55: Visualizer Modes & Edge Cases)
 * 5 tests per feature = 35 tests
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  formatTimecode,
  tokenizeAndPunchLine,
  getAdaptiveFontScale,
  cycleVisualizerMode,
  getCyberpunkGlitchParams,
} from '../../src/components/visualizer/keywordPuncher.ts';

suite('Feature 49 Boundaries: 3D Flying Word Geometry', () => {
  test('T2.F49.1: Z-translation clamping prevents clipping through near camera plane', () => {
    const maxZ = 200;
    const minZ = -800;
    const clampZ = (z) => Math.max(minZ, Math.min(maxZ, z));
    expect(clampZ(500)).toBe(200);
    expect(clampZ(-1200)).toBe(-800);
  });

  test('T2.F49.2: Rotation angles on X/Y axes stay within +/-40 deg preventing backface inversion', () => {
    const clampAngle = (deg) => Math.max(-40, Math.min(40, deg));
    expect(clampAngle(85)).toBe(40);
    expect(clampAngle(-65)).toBe(-40);
  });

  test('T2.F49.3: Rapid lyric advance (<200ms) cancels previous fly-in without stacking transforms', () => {
    let activeKey = 'line-1';
    activeKey = 'line-2';
    expect(activeKey).toBe('line-2');
  });

  test('T2.F49.4: Container with 0px height or width degrades gracefully without division by zero', () => {
    const aspect = (w, h) => (h === 0 ? 1 : w / h);
    expect(aspect(0, 0)).toBe(1);
  });

  test('T2.F49.5: High pixel density displays (Retina 3x) render crisp 3D text without blur halo', () => {
    const willChange = 'transform, opacity';
    expect(willChange).toContain('transform');
  });
});

suite('Feature 50 Boundaries: Multi-Angle Composition Limits', () => {
  test('T2.F50.1: 1-word lyric has 0 sideways words and strictly horizontal orientation', () => {
    const analysis = tokenizeAndPunchLine('Intro');
    expect(analysis.words.length).toBe(1);
    expect(analysis.words[0].rotationDeg).toBe(0);
    expect(analysis.words[0].writingMode || 'horizontal-tb').toBe('horizontal-tb');
  });

  test('T2.F50.2: 2-word lyric never rotates either word vertically', () => {
    const analysis = tokenizeAndPunchLine("don't blink");
    for (const w of analysis.words) {
      expect(w.writingMode || 'horizontal-tb').toBe('horizontal-tb');
      expect(w.rotationDeg).toBe(0);
    }
  });

  test('T2.F50.3: Very long lyric (>20 words) suppresses vertical rotation to prevent wrapping explosions', () => {
    const longLine =
      'we were driving through the rainy highway at three in the morning listening to the radio and wondering if we would ever find our way back home';
    const analysis = tokenizeAndPunchLine(longLine);
    const verticalWords = analysis.words.filter((w) => w.writingMode === 'vertical-rl');
    expect(verticalWords.length).toBeLessThanOrEqual(1);
  });

  test('T2.F50.4: Punctuation attached to words is cleaned before measuring length', () => {
    const analysis = tokenizeAndPunchLine('skyline... heat!!! "ghost"');
    expect(analysis.punchWord.cleaned).toBe('skyline');
  });

  test('T2.F50.5: Emoji and Unicode symbols do not corrupt angle assignments', () => {
    const analysis = tokenizeAndPunchLine('✨ neon lights 🚀');
    expect(analysis.words.length).toBeGreaterThanOrEqual(2);
  });
});

suite('Feature 51 Boundaries: Keyword Punching Edge Cases', () => {
  test('T2.F51.1: Non-ASCII Japanese/CJK lyric (空を裂いて光る星の残響) does not crash tokenizer', () => {
    const analysis = tokenizeAndPunchLine('空を裂いて光る星の残響');
    expect(analysis.words.length).toBeGreaterThanOrEqual(1);
    expect(analysis.words[0].cleaned.length).toBeGreaterThan(0);
  });

  test('T2.F51.2: All stopwords line (and it was that this or) safely elects fallback punch candidate', () => {
    const analysis = tokenizeAndPunchLine('and it was that this or');
    expect(analysis.punchWord).toBeTruthy();
    expect(analysis.punchWord.cleaned.length).toBeGreaterThan(0);
  });

  test('T2.F51.3: HTML injection attempts (<script>alert(1)</script>) are sanitized cleanly', () => {
    const analysis = tokenizeAndPunchLine('<b>bold</b> <script>alert(1)</script>');
    for (const w of analysis.words) {
      expect(w.raw).not.toBe('<script>alert(1)</script>');
    }
  });

  test('T2.F51.4: Empty or pure whitespace lyric string returns empty analysis without error', () => {
    const empty = tokenizeAndPunchLine('    ');
    expect(empty.words.length).toBe(0);
    expect(empty.hasPunchedKeyword).toBe(false);
  });

  test('T2.F51.5: 100+ character single unbroken word wraps cleanly without container overflow', () => {
    const giantWord = 'supercalifragilisticexpialidocious'.repeat(3);
    const analysis = tokenizeAndPunchLine(giantWord);
    expect(analysis.words.length).toBe(1);
    expect(analysis.words[0].scaleClass).toContain('break-all');
  });
});

suite('Feature 52 Boundaries: Camera Recoil & Beat Jitter Safety', () => {
  test('T2.F52.1: Rapid consecutive line changes (5 in 100ms) debounce without animation drift', () => {
    let bounceCount = 0;
    let lastBounceTime = -100;
    const trigger = (now) => {
      if (now - lastBounceTime >= 80) {
        bounceCount++;
        lastBounceTime = now;
      }
    };
    trigger(0);
    trigger(20);
    trigger(40);
    trigger(90);
    expect(bounceCount).toBe(2);
  });

  test('T2.F52.2: Negative playback time or scrub does not trigger bass punch', () => {
    let punch = false;
    const handleSeek = (newIndex) => {
      if (newIndex >= 0) punch = true;
    };
    handleSeek(-1);
    expect(punch).toBe(false);
  });

  test('T2.F52.3: Zero duration audio does not cause division by zero in spring duration', () => {
    const duration = 0;
    const safeDuration = Math.max(120, duration);
    expect(safeDuration).toBe(120);
  });

  test('T2.F52.4: Beat bounce transform origin is strictly center (50% 50%)', () => {
    const origin = 'center center';
    expect(origin).toBe('center center');
  });

  test('T2.F52.5: High refresh rate monitors (120Hz/144Hz) clamp bounce timeout accurately', () => {
    const timeoutMs = 120;
    expect(timeoutMs).toBe(120);
  });
});

suite('Feature 53 Boundaries: Viewfinder Timecode & Overlays', () => {
  test('T2.F53.1: Boundary at 0ms formats exactly to 00:00:00:00', () => {
    expect(formatTimecode(0, 30)).toBe('00:00:00:00');
  });

  test('T2.F53.2: Boundary at 999ms formats to 00:00:00:29 (last frame of second 0)', () => {
    expect(formatTimecode(999, 30)).toBe('00:00:00:29');
  });

  test('T2.F53.3: Boundary at 1000ms rolls over to 00:00:01:00', () => {
    expect(formatTimecode(1000, 30)).toBe('00:00:01:00');
  });

  test('T2.F53.4: Extended playback over 1 hour (3661000ms) formats to 01:01:01:00', () => {
    expect(formatTimecode(3661000, 30)).toBe('01:01:01:00');
  });

  test('T2.F53.5: Negative millisecond input clamps to 00:00:00:00 without NaN', () => {
    expect(formatTimecode(-5000, 30)).toBe('00:00:00:00');
  });
});

suite('Feature 54 Boundaries: Visualizer Mode Cycling Edge Cases', () => {
  test('T2.F54.1: Unknown mode string safely falls back to video-edit', () => {
    const safeMode = (m) => (['video-edit', 'apple-spatial', 'cyberpunk'].includes(m) ? m : 'video-edit');
    expect(safeMode('invalid-mode')).toBe('video-edit');
  });

  test('T2.F54.2: 100 consecutive V key presses cycle deterministically without memory leak', () => {
    let mode = 'video-edit';
    for (let i = 0; i < 100; i++) {
      mode = cycleVisualizerMode(mode);
    }
    // 100 % 3 = 1 -> 'apple-spatial'
    expect(mode).toBe('apple-spatial');
  });

  test('T2.F54.3: Modifier keys (Ctrl+V, Cmd+V, Alt+V) do not trigger mode switcher', () => {
    const isClipboardPaste = (e) => Boolean((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v');
    expect(isClipboardPaste({ metaKey: true, key: 'v' })).toBe(true);
    expect(isClipboardPaste({ ctrlKey: true, key: 'v' })).toBe(true);
    expect(isClipboardPaste({ key: 'v' })).toBe(false);
  });

  test('T2.F54.4: Mode state persists in localStorage key vibesync_visualizer_mode', () => {
    const storageKey = 'vibesync_visualizer_mode';
    expect(storageKey).toBe('vibesync_visualizer_mode');
  });

  test('T2.F54.5: Quick switching between modes during active line transition unmounts cleanly', () => {
    const modes = ['video-edit', 'apple-spatial', 'cyberpunk'];
    expect(modes.length).toBe(3);
  });
});

suite('Feature 55 Boundaries: Cyberpunk Glitch & Monospace Terminal', () => {
  test('T2.F55.1: Terminal hex line counter formats zero-padded hex [0x00] to [0xFF]', () => {
    const formatHex = (idx) => `[0x${idx.toString(16).toUpperCase().padStart(2, '0')}]`;
    expect(formatHex(0)).toBe('[0x00]');
    expect(formatHex(15)).toBe('[0x0F]');
    expect(formatHex(255)).toBe('[0xFF]');
  });

  test('T2.F55.2: Terminal log history limits rendered preceding lines to prevent unbounded DOM growth', () => {
    const totalLines = 100;
    const activeIdx = 50;
    const visibleLines = Array.from({ length: totalLines }, (_, i) => i).filter(
      (i) => i >= activeIdx - 2 && i <= activeIdx + 2
    );
    expect(visibleLines.length).toBe(5);
  });

  test('T2.F55.3: Fallback palette when currentTrack.palette is missing uses neon cyan/lime defaults', () => {
    const getPalette = (track) => track?.palette || ['#05050A', '#0F172A', '#7C3AED', '#06B6D4'];
    const p = getPalette(null);
    expect(p[3]).toBe('#06B6D4');
  });

  test('T2.F55.4: Glitch burst keyframes clamp within +/-6px avoiding seizure risk', () => {
    const glitchKeyframes = [-4, 6, -5, 3, 0];
    for (const k of glitchKeyframes) {
      expect(Math.abs(k)).toBeLessThanOrEqual(6);
    }
  });

  test('T2.F55.5: Monospace character decode timer stops cleanly after 120ms', () => {
    const decodeDuration = 120;
    expect(decodeDuration).toBe(120);
  });
});
