/**
 * Tier 1: Typography System & Universal Multilingual Engine
 * Verifies theme-specific fonts and multilingual script detection & fallback
 */

import { suite, test, expect } from '../helpers/test-harness.mjs';
import {
  THEME_TYPOGRAPHY_CONFIG,
  detectScript,
  segmentScriptRuns,
  getThemeTypographyStyles,
  getCanvasFontForWord,
} from '../../src/lib/typographyEngine.tsx';

suite('Feature 73: Theme-Specific Typography System', () => {
  test('T1.F73.1: All 8 visualizer themes have dedicated typography mapping matching specification', () => {
    // 1. Constellation
    expect(THEME_TYPOGRAPHY_CONFIG.constellation.lyricsFont).toBe('Space Grotesk');
    expect(THEME_TYPOGRAPHY_CONFIG.constellation.metadataFont).toBe('DM Mono');

    // 2. Spotify Card 3D
    expect(THEME_TYPOGRAPHY_CONFIG['spotify-card-3d'].lyricsFont).toBe('Plus Jakarta Sans');
    expect(THEME_TYPOGRAPHY_CONFIG['spotify-card-3d'].metadataFont).toBe('Space Mono');

    // 3. Swiss Editorial
    expect(THEME_TYPOGRAPHY_CONFIG['swiss-editorial'].lyricsFont).toBe('Archivo');
    expect(THEME_TYPOGRAPHY_CONFIG['swiss-editorial'].metadataFont).toBe('IBM Plex Mono');

    // 4. JavaScript Terminal
    expect(THEME_TYPOGRAPHY_CONFIG['js-terminal'].lyricsFont).toBe('IBM Plex Mono');
    expect(THEME_TYPOGRAPHY_CONFIG['js-terminal'].metadataFont).toBe('Fira Code');

    // 5. Thermal FLIR
    expect(THEME_TYPOGRAPHY_CONFIG['thermal-flir'].lyricsFont).toBe('Rajdhani');
    expect(THEME_TYPOGRAPHY_CONFIG['thermal-flir'].metadataFont).toBe('Roboto Mono');

    // 6. Void
    expect(THEME_TYPOGRAPHY_CONFIG.void.lyricsFont).toBe('Dealerplate California');
    expect(THEME_TYPOGRAPHY_CONFIG.void.metadataFont).toBe('Geist Mono');

    // 7. Riot Zone
    expect(THEME_TYPOGRAPHY_CONFIG['riot-zone'].lyricsFont).toBe('Warriot Strange');
    expect(THEME_TYPOGRAPHY_CONFIG['riot-zone'].metadataFont).toBe('Special Elite');

    // 8. Xerox 89
    expect(THEME_TYPOGRAPHY_CONFIG['xerox-89'].lyricsFont).toBe('F25 Blackletter Typewriter');
    expect(THEME_TYPOGRAPHY_CONFIG['xerox-89'].metadataFont).toBe('Courier Prime');
  });

  test('T1.F73.2: Art direction metrics are distinct across themes (weights, letter-spacing, transforms)', () => {
    expect(THEME_TYPOGRAPHY_CONFIG['swiss-editorial'].textTransform).toBe('uppercase');
    expect(THEME_TYPOGRAPHY_CONFIG['spotify-card-3d'].fontStyle).toBe('italic');
    expect(THEME_TYPOGRAPHY_CONFIG['void'].fontWeight).toBe(300);
    expect(THEME_TYPOGRAPHY_CONFIG['swiss-editorial'].fontWeight).toBe(900);
  });
});

suite('Feature 74: Universal Multilingual Typography Engine', () => {
  test('T1.F74.1: Unicode script detection accurately identifies all major scripts', () => {
    expect(detectScript('Ghir Ghir Badal Barsange').script).toBe('latin');
    expect(detectScript('તમે આવ્યા ને વસંત આવી').script).toBe('gujarati');
    expect(detectScript('घिर घिर बादल बरसे सावन').script).toBe('devanagari');
    expect(detectScript('আমি বাংলায় গান গাই').script).toBe('bengali');
    expect(detectScript('வணக்கம்').script).toBe('tamil');
    expect(detectScript('నమస్కారం').script).toBe('telugu');
    expect(detectScript('ನಮಸ್ಕಾರ').script).toBe('kannada');
    expect(detectScript('നമസ്കാരം').script).toBe('malayalam');
    expect(detectScript('ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ').script).toBe('gurmukhi');
    expect(detectScript('حبيبي يا نور العين').script).toBe('arabic');
    expect(detectScript('حبيبي').isRTL).toBe(true);
    expect(detectScript('夜に駆ける').script).toBe('japanese');
    expect(detectScript('작은 것들을 위한 시').script).toBe('korean');
    expect(detectScript('出品发行：B62 Studio').script).toBe('chinese');
    expect(detectScript('สวัสดี').script).toBe('thai');
    expect(detectScript('Привет мир').script).toBe('cyrillic');
  });

  test('T1.F74.2: Mixed script text runs segment correctly for English + Gujarati lyrics', () => {
    const runs = segmentScriptRuns('Track: તમે આવ્યા ને (Aavya Ne)');
    expect(runs.length).toBeGreaterThanOrEqual(2);

    const gujaratiRun = runs.find((r) => r.script === 'gujarati');
    expect(Boolean(gujaratiRun)).toBe(true);
    expect(gujaratiRun.text).toContain('તમે આવ્યા ને');
    expect(gujaratiRun.isIndic).toBe(true);
    expect(gujaratiRun.fontFamily).toContain('Noto Sans Gujarati');

    const latinRun = runs.find((r) => r.script === 'latin');
    expect(Boolean(latinRun)).toBe(true);
    expect(latinRun.text).toContain('Track');
  });

  test('T1.F74.3: Mixed script text runs segment correctly for English + Hindi lyrics', () => {
    const runs = segmentScriptRuns('Song: घिर घिर बादल Barsange (Remix)');
    const devanagariRun = runs.find((r) => r.script === 'devanagari');
    expect(Boolean(devanagariRun)).toBe(true);
    expect(devanagariRun.text).toContain('घिर घिर बादल');
    expect(devanagariRun.fontFamily).toContain('Noto Sans Devanagari');
  });

  test('T1.F74.4: Indic scripts preserve matras and line-height, overriding uppercase transform', () => {
    const gujScript = detectScript('તમે આવ્યા ને');
    // Swiss Editorial has uppercase default, but for Indic it should be 'none' to avoid breaking conjuncts
    const swissGujStyle = getThemeTypographyStyles('swiss-editorial', gujScript);
    expect(swissGujStyle.textTransform).toBe('none');
    expect(parseFloat(swissGujStyle.lineHeight)).toBeGreaterThanOrEqual(1.28);

    const hindiScript = detectScript('घिर घिर बादल');
    const riotHindiStyle = getThemeTypographyStyles('riot-zone', hindiScript);
    expect(riotHindiStyle.textTransform).toBe('none');
    expect(parseFloat(riotHindiStyle.lineHeight)).toBeGreaterThanOrEqual(1.28);
  });

  test('T1.F74.5: HTML5 Canvas font resolver produces script-aware font strings for Constellation', () => {
    const latinFont = getCanvasFontForWord('Stargazer', 'constellation', 48, 700);
    expect(latinFont).toContain('Space Grotesk');

    const gujFont = getCanvasFontForWord('વસંત', 'constellation', 48, 700);
    expect(gujFont).toContain('Noto Sans Gujarati');

    const hindiFont = getCanvasFontForWord('बादल', 'constellation', 48, 700);
    expect(hindiFont).toContain('Noto Sans Devanagari');

    const arabicFont = getCanvasFontForWord('قمر', 'constellation', 48, 700);
    expect(arabicFont).toContain('Noto Sans Arabic');

    const jpFont = getCanvasFontForWord('ひかり', 'constellation', 48, 700);
    expect(jpFont).toContain('Noto Sans JP');

    const zhFont = getCanvasFontForWord('出品', 'constellation', 48, 700);
    expect(zhFont).toContain('Noto Sans SC');
  });
});
