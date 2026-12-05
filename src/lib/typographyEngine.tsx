'use client';

import React, { useMemo } from 'react';
import { VisualizerMode } from '@/stores/usePlayerStore';

export type SupportedScript =
  | 'latin'
  | 'gujarati'
  | 'devanagari'
  | 'bengali'
  | 'tamil'
  | 'telugu'
  | 'kannada'
  | 'malayalam'
  | 'gurmukhi'
  | 'arabic'
  | 'japanese'
  | 'korean'
  | 'chinese'
  | 'thai'
  | 'cyrillic';

export interface ThemeTypographySpec {
  id: VisualizerMode;
  name: string;
  lyricsFont: string;
  metadataFont: string;
  fontWeight: number;
  fontStyle?: 'normal' | 'italic';
  letterSpacing: string;
  wordSpacing: string;
  lineHeight: string;
  textTransform: 'none' | 'uppercase' | 'lowercase';
  description: string;
}

export const MULTILINGUAL_FALLBACK_STACK = [
  '"Noto Sans Gujarati"',
  '"Noto Sans Devanagari"',
  '"Noto Sans Bengali"',
  '"Noto Sans Tamil"',
  '"Noto Sans Telugu"',
  '"Noto Sans Kannada"',
  '"Noto Sans Malayalam"',
  '"Noto Sans Gurmukhi"',
  '"Noto Sans Arabic"',
  '"Noto Sans JP"',
  '"Noto Sans KR"',
  '"Noto Sans SC"',
  '"Noto Sans TC"',
  '"Noto Sans Thai"',
  '"IBM Plex Sans"',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  'Roboto',
  'sans-serif',
].join(', ');

export const MONO_FALLBACK_STACK = [
  '"Fira Code"',
  '"IBM Plex Mono"',
  '"Roboto Mono"',
  '"Space Mono"',
  '"DM Mono"',
  '"Noto Sans Gujarati"',
  '"Noto Sans Devanagari"',
  '"Noto Sans Arabic"',
  '"Noto Sans JP"',
  '"Noto Sans KR"',
  '"Noto Sans SC"',
  'monospace',
].join(', ');

export const THEME_TYPOGRAPHY_CONFIG: Partial<Record<VisualizerMode, ThemeTypographySpec>> & { constellation: ThemeTypographySpec } = {
  constellation: {
    id: 'constellation',
    name: 'ASTRAEUS',
    lyricsFont: 'Space Grotesk',
    metadataFont: 'DM Mono',
    fontWeight: 700,
    fontStyle: 'normal',
    letterSpacing: '0.02em',
    wordSpacing: '0.04em',
    lineHeight: '1.16',
    textTransform: 'none',
    description: 'Astronomical geometric sans with crisp astronomical telemetry coordinates',
  },
  'spotify-card-3d': {
    id: 'spotify-card-3d',
    name: 'EUPHONIA',
    lyricsFont: 'Plus Jakarta Sans',
    metadataFont: 'Space Mono',
    fontWeight: 800,
    fontStyle: 'italic',
    letterSpacing: '-0.02em',
    wordSpacing: '0.02em',
    lineHeight: '1.08',
    textTransform: 'none',
    description: 'High-energy editorial neo-grotesque with modern monospace card metadata',
  },
  'swiss-editorial': {
    id: 'swiss-editorial',
    name: 'AXIOMA',
    lyricsFont: 'Archivo',
    metadataFont: 'IBM Plex Mono',
    fontWeight: 900,
    fontStyle: 'normal',
    letterSpacing: '-0.035em',
    wordSpacing: '0.03em',
    lineHeight: '0.96',
    textTransform: 'uppercase',
    description: 'Stark international typographic style with architectural grid annotations',
  },
  'js-terminal': {
    id: 'js-terminal',
    name: 'DAEMON',
    lyricsFont: 'IBM Plex Mono',
    metadataFont: 'Fira Code',
    fontWeight: 700,
    fontStyle: 'normal',
    letterSpacing: '0.01em',
    wordSpacing: '0.02em',
    lineHeight: '1.20',
    textTransform: 'none',
    description: 'Dense hacker console stdout stream with ligature-enabled CLI annotations',
  },
  'thermal-flir': {
    id: 'thermal-flir',
    name: 'PYRAXIS',
    lyricsFont: 'Rajdhani',
    metadataFont: 'Roboto Mono',
    fontWeight: 700,
    fontStyle: 'normal',
    letterSpacing: '-0.01em',
    wordSpacing: '0.03em',
    lineHeight: '1.05',
    textTransform: 'uppercase',
    description: 'Squared military HUD telemetry with thermal temperature readouts',
  },
  void: {
    id: 'void',
    name: 'EREBOS',
    lyricsFont: 'Dealerplate California',
    metadataFont: 'Geist Mono',
    fontWeight: 300,
    fontStyle: 'normal',
    letterSpacing: '0.12em',
    wordSpacing: '0.06em',
    lineHeight: '1.20',
    textTransform: 'uppercase',
    description: 'Embossed plate grotesque with subatomic minimal telemetry',
  },
  'riot-zone': {
    id: 'riot-zone',
    name: 'ERIS',
    lyricsFont: 'Warriot Strange',
    metadataFont: 'Special Elite',
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacing: '0.02em',
    wordSpacing: '0.04em',
    lineHeight: '1.12',
    textTransform: 'uppercase',
    description: 'Ripped paper punk rock placard cutout with typewriter zine grime',
  },
  'xerox-89': {
    id: 'xerox-89',
    name: 'MNEMOSYNE',
    lyricsFont: 'F25 Blackletter Typewriter',
    metadataFont: 'Courier Prime',
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacing: '0.02em',
    wordSpacing: '0.05em',
    lineHeight: '1.35',
    textTransform: 'none',
    description: 'Blackletter typewriter archival ribbon print on weathered paper',
  },
  overworld: {
    id: 'overworld',
    name: 'ONEIRIS',
    lyricsFont: 'Minecraft',
    metadataFont: 'Minecraftia',
    fontWeight: 700,
    fontStyle: 'normal',
    letterSpacing: '0.04em',
    wordSpacing: '0.06em',
    lineHeight: '1.20',
    textTransform: 'none',
    description: 'Authentic 8-bit voxel typography with pixel drop shadows',
  },
  'abyssal-trench': {
    id: 'abyssal-trench',
    name: 'THALASSION',
    lyricsFont: 'Super Arcade',
    metadataFont: 'DM Mono',
    fontWeight: 400,
    fontStyle: 'normal',
    letterSpacing: '0.03em',
    wordSpacing: '0.06em',
    lineHeight: '1.25',
    textTransform: 'none',
    description: 'Clean crisp off-white oceanic typography',
  },
  'type-garden': {
    id: 'type-garden',
    name: 'FLORA',
    lyricsFont: 'Playfair Display',
    metadataFont: 'DM Mono',
    fontWeight: 700,
    fontStyle: 'normal',
    letterSpacing: '0em',
    wordSpacing: '0.04em',
    lineHeight: '1.25',
    textTransform: 'none',
    description: 'Minimal Playfair serif typography with blooming stems & roses',
  },
  'depth-flow': {
    id: 'depth-flow',
    name: 'DEPTH',
    lyricsFont: 'Archivo',
    metadataFont: 'DM Mono',
    fontWeight: 900,
    fontStyle: 'italic',
    letterSpacing: '-0.04em',
    wordSpacing: '0.02em',
    lineHeight: '1.05',
    textTransform: 'none',
    description: '60fps 3D Z-axis depth flow over progressive blurred cover art',
  },
  unsent: {
    id: 'unsent',
    name: 'UNSENT.',
    lyricsFont: 'Inter',
    metadataFont: 'DM Mono',
    fontWeight: 500,
    fontStyle: 'normal',
    letterSpacing: '-0.012em',
    wordSpacing: '0.02em',
    lineHeight: '1.42',
    textTransform: 'none',
    description: 'Minimal late-night conversational bubbles driven by playback & silence',
  },
};

export const SCRIPT_REGEX_MAP: Array<[SupportedScript, RegExp]> = [
  ['gujarati', /[\u0A80-\u0AFF]/],
  ['devanagari', /[\u0900-\u097F\uA8E0-\uA8FF]/],
  ['bengali', /[\u0980-\u09FF]/],
  ['tamil', /[\u0B80-\u0BFF]/],
  ['telugu', /[\u0C00-\u0C7F]/],
  ['kannada', /[\u0C80-\u0CFF]/],
  ['malayalam', /[\u0D00-\u0D7F]/],
  ['gurmukhi', /[\u0A00-\u0A7F]/],
  ['arabic', /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/],
  ['thai', /[\u0E00-\u0E7F]/],
  ['cyrillic', /[\u0400-\u04FF\u0500-\u052F]/],
  ['japanese', /[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF\uFF65-\uFF9F]/],
  ['korean', /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/],
  ['chinese', /[\u4E00-\u9FFF\u3400-\u4DBF]/],
  ['latin', /[A-Za-z\u00C0-\u024F]/],
];

export const SCRIPT_FONT_FAMILIES: Record<SupportedScript, string> = {
  gujarati: '"Noto Sans Gujarati", sans-serif',
  devanagari: '"Noto Sans Devanagari", sans-serif',
  bengali: '"Noto Sans Bengali", sans-serif',
  tamil: '"Noto Sans Tamil", sans-serif',
  telugu: '"Noto Sans Telugu", sans-serif',
  kannada: '"Noto Sans Kannada", sans-serif',
  malayalam: '"Noto Sans Malayalam", sans-serif',
  gurmukhi: '"Noto Sans Gurmukhi", sans-serif',
  arabic: '"Noto Sans Arabic", sans-serif',
  japanese: '"Noto Sans JP", sans-serif',
  korean: '"Noto Sans KR", sans-serif',
  chinese: '"Noto Sans SC", sans-serif',
  thai: '"Noto Sans Thai", sans-serif',
  cyrillic: '"IBM Plex Sans", sans-serif',
  latin: 'inherit',
};

export interface ScriptInfo {
  script: SupportedScript;
  isIndic: boolean;
  isRTL: boolean;
  fontFamily: string;
}

export function detectScript(text: string): ScriptInfo {
  if (!text) {
    return { script: 'latin', isIndic: false, isRTL: false, fontFamily: SCRIPT_FONT_FAMILIES.latin };
  }

  for (const [script, regex] of SCRIPT_REGEX_MAP) {
    if (regex.test(text)) {
      const isIndic = ['gujarati', 'devanagari', 'bengali', 'tamil', 'telugu', 'kannada', 'malayalam', 'gurmukhi'].includes(script);
      const isRTL = script === 'arabic';
      return {
        script,
        isIndic,
        isRTL,
        fontFamily: SCRIPT_FONT_FAMILIES[script],
      };
    }
  }

  return { script: 'latin', isIndic: false, isRTL: false, fontFamily: SCRIPT_FONT_FAMILIES.latin };
}

export interface LyricTextRun {
  text: string;
  script: SupportedScript;
  isIndic: boolean;
  isRTL: boolean;
  fontFamily: string;
}

/**
 * Segments a mixed-script line or phrase into contiguous script-specific runs
 * (e.g. "Song: તમે આવ્યા ને (Aavya Ne)" -> Latin run + Gujarati run + Latin run).
 * Common characters (spaces, punctuation, digits, brackets, emojis) gracefully latch onto adjacent runs.
 */
export function segmentScriptRuns(text: string): LyricTextRun[] {
  if (!text) return [];

  function getCharScript(ch: string): SupportedScript | 'common' {
    for (const [s, re] of SCRIPT_REGEX_MAP) {
      if (re.test(ch)) return s;
    }
    return 'common';
  }

  const rawRuns: Array<{ script: SupportedScript; text: string }> = [];
  let currentRun: { script: SupportedScript; text: string } | null = null;

  for (const ch of text) {
    const s = getCharScript(ch);
    if (s === 'common') {
      if (currentRun) {
        currentRun.text += ch;
      } else {
        currentRun = { script: 'latin', text: ch };
      }
    } else {
      if (!currentRun) {
        currentRun = { script: s, text: ch };
      } else if (currentRun.script === s) {
        currentRun.text += ch;
      } else {
        rawRuns.push(currentRun);
        currentRun = { script: s, text: ch };
      }
    }
  }

  if (currentRun) {
    rawRuns.push(currentRun);
  }

  return rawRuns.map((r) => {
    const isIndic = ['gujarati', 'devanagari', 'bengali', 'tamil', 'telugu', 'kannada', 'malayalam', 'gurmukhi'].includes(r.script);
    const isRTL = r.script === 'arabic';
    return {
      text: r.text,
      script: r.script,
      isIndic,
      isRTL,
      fontFamily: SCRIPT_FONT_FAMILIES[r.script],
    };
  });
}

/**
 * Computes appropriate CSS typography style for a given theme mode,
 * with intelligent Indic matra-protection and RTL adaptation.
 */
export function getThemeTypographyStyles(
  mode: VisualizerMode = 'constellation',
  scriptInfo?: ScriptInfo
): React.CSSProperties {
  const spec = THEME_TYPOGRAPHY_CONFIG[mode] || THEME_TYPOGRAPHY_CONFIG.constellation;
  const isIndic = scriptInfo?.isIndic;
  const isRTL = scriptInfo?.isRTL;

  // Primary font stack: theme font + full multilingual fallback
  const fullFontStack = `"${spec.lyricsFont}", ${MULTILINGUAL_FALLBACK_STACK}`;

  // If Indic script (Devanagari, Gujarati, Bengali, etc.), adjust metrics to protect matras from clipping
  const adjustedLineHeight = isIndic ? '1.30' : spec.lineHeight;
  const adjustedTextTransform = isIndic || isRTL ? 'none' : spec.textTransform;
  // If display font is ultra heavy (e.g. Archivo 900 or Bowlby One SC), Indic looks best at weight 700/800
  const adjustedFontWeight = isIndic && spec.fontWeight > 800 ? 750 : spec.fontWeight;
  const adjustedLetterSpacing = isIndic ? '0.01em' : isRTL ? '0' : spec.letterSpacing;

  return {
    fontFamily: fullFontStack,
    fontWeight: adjustedFontWeight,
    fontStyle: spec.fontStyle || 'normal',
    letterSpacing: adjustedLetterSpacing,
    wordSpacing: spec.wordSpacing,
    lineHeight: adjustedLineHeight,
    textTransform: adjustedTextTransform,
    direction: isRTL ? 'rtl' : 'ltr',
    unicodeBidi: isRTL ? 'embed' : 'normal',
  };
}

/**
 * Helper to build an authoritative HTML5 Canvas font string for themes like Constellation.
 */
/**
 * Script-Aware Font String Resolver for HTML5 Canvas Rendering
 * Handles dynamic font fallback directly on Canvas 2D contexts (e.g. Constellation engine).
 * Flexible parameter ordering supported.
 */
export function getCanvasFontForWord(
  wordText: string,
  fontSizeOrTheme: number | VisualizerMode = 48,
  themeOrFontSize: VisualizerMode | number = 'constellation',
  isStarActive: boolean | number = false
): string {
  const baseFontSize = typeof fontSizeOrTheme === 'number' ? fontSizeOrTheme : typeof themeOrFontSize === 'number' ? themeOrFontSize : 48;
  const themeMode: VisualizerMode = typeof fontSizeOrTheme === 'string' ? fontSizeOrTheme : typeof themeOrFontSize === 'string' ? themeOrFontSize : 'constellation';
  const isActive = typeof isStarActive === 'boolean' ? isStarActive : isStarActive >= 700;

  const spec = THEME_TYPOGRAPHY_CONFIG[themeMode] || THEME_TYPOGRAPHY_CONFIG.constellation;
  const scriptInfo = detectScript(wordText);

  let targetFont = `"${spec.lyricsFont}"`;
  let weight = isActive ? 800 : 600;

  if (scriptInfo.script === 'gujarati') {
    targetFont = '"Noto Sans Gujarati", "Space Grotesk"';
    weight = isActive ? 700 : 500;
  } else if (scriptInfo.script === 'devanagari') {
    targetFont = '"Noto Sans Devanagari", "Space Grotesk"';
    weight = isActive ? 700 : 500;
  } else if (scriptInfo.script === 'bengali') {
    targetFont = '"Noto Sans Bengali", "Space Grotesk"';
  } else if (scriptInfo.script === 'tamil') {
    targetFont = '"Noto Sans Tamil", "Space Grotesk"';
  } else if (scriptInfo.script === 'arabic') {
    targetFont = '"Noto Sans Arabic", "Space Grotesk"';
  } else if (scriptInfo.script === 'japanese') {
    targetFont = '"Noto Sans JP", "Space Grotesk"';
  } else if (scriptInfo.script === 'korean') {
    targetFont = '"Noto Sans KR", "Space Grotesk"';
  } else if (scriptInfo.script === 'chinese') {
    targetFont = '"Noto Sans SC", "Space Grotesk"';
  }

  return `${weight} ${baseFontSize}px ${targetFont}, sans-serif`;
}

interface MultilingualTextProps {
  text: string;
  mode?: VisualizerMode;
  className?: string;
  style?: React.CSSProperties;
  as?: 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3';
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
}

/**
 * Universal Multilingual Typography Component
 * Renders text with automatic script detection, run segmentation,
 * and seamless fallback to appropriate Noto Sans scripts while preserving theme art direction.
 */
export const MultilingualText: React.FC<MultilingualTextProps> = ({
  text,
  mode = 'constellation',
  className = '',
  style = {},
  as: Component = 'span',
  onClick,
  title,
}) => {
  const runs = useMemo(() => segmentScriptRuns(text), [text]);
  const primaryScript = useMemo(() => detectScript(text), [text]);
  const baseThemeStyle = useMemo(() => getThemeTypographyStyles(mode, primaryScript), [mode, primaryScript]);

  // If text is a single uniform script (e.g. pure English or pure Hindi), render simply with base style
  if (runs.length <= 1) {
    return (
      <Component
        className={className}
        style={{ ...baseThemeStyle, ...style }}
        onClick={onClick}
        title={title}
        dir={primaryScript.isRTL ? 'rtl' : 'ltr'}
      >
        {text}
      </Component>
    );
  }

  // Mixed scripts (e.g. "Song: તમે આવ્યા ને (Aavya Ne)"): render runs with tailored font stacks
  return (
    <Component
      className={className}
      style={{ ...baseThemeStyle, ...style }}
      onClick={onClick}
      title={title}
      dir={primaryScript.isRTL ? 'rtl' : 'ltr'}
    >
      {runs.map((run, idx) => (
        <span
          key={`${idx}-${run.script}`}
          style={{
            fontFamily: run.script === 'latin' ? 'inherit' : run.fontFamily,
            lineHeight: run.isIndic ? '1.30' : undefined,
            direction: run.isRTL ? 'rtl' : 'ltr',
          }}
        >
          {run.text}
        </span>
      ))}
    </Component>
  );
};
