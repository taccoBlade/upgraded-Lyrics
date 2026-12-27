/**
 * Deterministic phonetic & logographic Egyptian Hieroglyphic transliterator.
 * Maps active lyric lines to authentic Unicode Gardiner signs (U+13000-U+1342F)
 * for subtle museum-plaque subtext beneath the single singing line.
 */

const LOGOGRAMS: Readonly<Record<string, string>> = {
  gold: '𓈖𓃀𓅱',
  golden: '𓈖𓃀𓅱',
  sun: '𓇳',
  solar: '𓇳',
  light: '𓇶',
  shine: '𓇶',
  bright: '𓇶',
  moon: '𓇹',
  star: '𓇯',
  stars: '𓇯',
  sky: '𓇯',
  heaven: '𓇯',
  night: '𓇰',
  dark: '𓇰',
  darkness: '𓇰',
  shadow: '𓇰',
  shadows: '𓇰',
  love: '𓄣',
  heart: '𓄣',
  soul: '𓅡',
  life: '𓋹',
  live: '𓋹',
  alive: '𓋹',
  forever: '𓎛𓇳𓎛',
  eternal: '𓎛𓇳𓎛',
  time: '𓇳',
  eye: '𓁹',
  eyes: '𓁹',
  see: '𓁹',
  watch: '𓁹',
  look: '𓁹',
  dream: '𓇰𓁹',
  dreams: '𓇰𓁹',
  water: '𓈗',
  rain: '𓈗',
  sea: '𓈗',
  ocean: '𓈗',
  river: '𓈗',
  tears: '𓈗',
  fire: '𓊮',
  burn: '𓊮',
  flame: '𓊮',
  flames: '𓊮',
  hot: '𓊮',
  heat: '𓊮',
  king: '𓋾',
  queen: '𓋾',
  crown: '𓋾',
  sand: '𓊌',
  stone: '𓊌',
  wall: '𓊌',
  walls: '𓊌',
  dust: '𓊌',
  desert: '𓈉',
  home: '𓉐',
  house: '𓉐',
  door: '𓉐',
  bird: '𓅃',
  fly: '𓅃',
  wing: '𓅃',
  wings: '𓅃',
  wind: '𓊡',
  breath: '𓊡',
  air: '𓊡',
  echo: '𓊡𓀁',
  say: '𓀁',
  speak: '𓀁',
  voice: '𓀁',
  song: '𓀁𓎡',
  sing: '𓀁𓎡',
  turn: '𓂋𓈖',
  into: '𓅓',
  you: '𓏏𓅱',
  your: '𓏏𓅱',
  me: '𓇋',
  my: '𓇋',
  i: '𓇋',
  god: '𓊹',
  lord: '𓎟',
  all: '𓎟',
  truth: '𓆄',
  peace: '𓊵',
  hand: '𓂧',
  hands: '𓂧',
  name: '𓂋𓈖',
};

const LETTER_MAP: Readonly<Record<string, string>> = {
  a: '𓄿',
  b: '𓃀',
  c: '𓎡',
  d: '𓂧',
  e: '𓇋',
  f: '𓆑',
  g: '𓎼',
  h: '𓉔',
  i: '𓇋',
  j: '𓆓',
  k: '𓎡',
  l: '𓃭',
  m: '𓅓',
  n: '𓈖',
  o: '𓅱',
  p: '𓊪',
  q: '𓈎',
  r: '𓂋',
  s: '𓋴',
  t: '𓏏',
  u: '𓅱',
  v: '𓆑',
  w: '𓅱',
  x: '𓎡',
  y: '𓇌',
  z: '𓊃',
};

// Curated fallback frieze signs for non-Latin scripts (Indic / CJK / Arabic / Cyrillic).
const NON_LATIN_CYCLE = ['𓁹', '𓇋', '𓅓', '𓈖', '𓋹', '𓇳', '𓅃', '𓄣', '𓊌', '𓈗', '𓇯', '𓆄'];

export function toEgyptianHieroglyphs(line: string, maxGlyphs = 12): string {
  const cleaned = (line || '').trim();
  if (!cleaned) return '𓁹 𓇳 𓋹';

  const hasLatin = /[a-z]/i.test(cleaned);
  if (!hasLatin) {
    let hash = 0;
    for (let i = 0; i < cleaned.length; i++) hash = (hash * 31 + cleaned.charCodeAt(i)) | 0;
    const count = Math.min(maxGlyphs, Math.max(5, Math.min(9, cleaned.length)));
    const glyphs: string[] = [];
    for (let i = 0; i < count; i++) {
      glyphs.push(NON_LATIN_CYCLE[Math.abs(hash + i * 7) % NON_LATIN_CYCLE.length]);
    }
    return glyphs.join(' ');
  }

  const words = cleaned.toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);
  const out: string[] = [];

  for (const word of words) {
    if (out.length >= maxGlyphs) break;
    const logo = LOGOGRAMS[word];
    if (logo) {
      for (const ch of Array.from(logo)) {
        if (out.length < maxGlyphs) out.push(ch);
      }
      continue;
    }
    // Skip tiny fillers if we already have visual rhythm, else take 1-2 consonant signs.
    const consonants = word.replace(/[aeiou]/g, '') || word;
    const take = word.length <= 2 ? 1 : Math.min(2, consonants.length);
    for (let i = 0; i < take && out.length < maxGlyphs; i++) {
      const glyph = LETTER_MAP[consonants[i]] ?? LETTER_MAP[word[i]];
      if (glyph && out[out.length - 1] !== glyph) out.push(glyph);
    }
  }

  return out.length ? out.join(' ') : '𓁹 𓇳 𓋹';
}
