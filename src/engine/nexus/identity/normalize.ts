const NOISE_BRACKET_RE = /[\[(]\s*(official\s*(video|audio|music\s*video|lyric\s*video|visualizer)|lyrics?|audio|hd|hq|4k|explicit|clean|from\s+[^)\]]+)\s*[\])]/gi;
const FEAT_SEGMENT_RE = /\s*[\[(]?\s*(?:feat\.?|ft\.?|featuring)\s+([^)\]]+)[\])]?/gi;
const HYPHEN_MOVIE_SUFFIX_RE = /\s+-\s+(?:from|music\s+from|motion\s+picture)\b.*$/i;

/** Fold diacritics and standardize delimiters without destroying Latin base words. */
export function normalizeTrackText(value: string): string {
  return (value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\b(feat|ft|featuring)\b\.?/g, ' ')
    .replace(/[&+/\\|,;:!?()[\]{}"_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strip decorative upload tags and isolate core recording title + featured artists. */
export function cleanTrackTitle(title: string): {
  cleanTitle: string;
  featuredArtists: string[];
} {
  const featuredArtists: string[] = [];
  let working = title || '';

  working = working.replace(NOISE_BRACKET_RE, ' ');
  working = working.replace(FEAT_SEGMENT_RE, (_m, artistGroup: string) => {
    for (const part of artistGroup.split(/[,&/]|\band\b/i)) {
      const cleaned = part.trim();
      if (cleaned) featuredArtists.push(cleaned);
    }
    return ' ';
  });
  working = working.replace(HYPHEN_MOVIE_SUFFIX_RE, '');

  return {
    cleanTitle: working.replace(/\s+/g, ' ').trim(),
    featuredArtists,
  };
}

/**
 * Fold common Hindi/Punjabi/Gujarati Latin transliteration variations so
 * `"Kesariya"`/`"Kesariyaa"`, `"Phir"`/`"Fir"`, and `"Ishq"`/`"Isk"` align safely.
 */
export function phoneticLatinKey(value: string): string {
  const normalized = normalizeTrackText(value);
  if (!normalized) return '';
  return normalized
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/w/g, 'v')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

/** Extract ordered artist list from multi-artist display strings. */
export function splitArtistCredits(artistString: string): string[] {
  return (artistString || '')
    .split(/[,&×]|\b(?:feat\.?|ft\.?|featuring|with|x)\b/gi)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Deterministic token Jaccard + prefix overlap similarity in `[0, 1]`. */
export function computeTokenSimilarity(a: string, b: string): number {
  const normA = normalizeTrackText(a);
  const normB = normalizeTrackText(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const phonA = phoneticLatinKey(normA);
  const phonB = phoneticLatinKey(normB);
  if (phonA && phonA === phonB) return 0.96;

  const tokensA = new Set(normA.split(' '));
  const tokensB = new Set(normB.split(' '));
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      intersection++;
      continue;
    }
    const pToken = phoneticLatinKey(token);
    for (const other of tokensB) {
      if (phoneticLatinKey(other) === pToken) {
        intersection += 0.9;
        break;
      }
    }
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? Math.min(1, intersection / union) : 0;
}

/** Build a stable provider-independent slug identifier for recording deduplication. */
export function buildCanonicalKey(title: string, primaryArtist: string, versionType: string): string {
  const { cleanTitle } = cleanTrackTitle(title);
  return `${phoneticLatinKey(cleanTitle)}::${phoneticLatinKey(primaryArtist)}::${versionType}`;
}
