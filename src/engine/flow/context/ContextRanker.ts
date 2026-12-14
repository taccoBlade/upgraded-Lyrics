import type { GatekeepTrack } from '../../types/track';
import { computeTokenSimilarity, normalizeTrackText } from '../../nexus/identity/normalize';
import { DEFAULT_FLOW_PRESET, type FlowContextWeights } from '../config/defaults';
import {
  computeBeatmatchRate,
  computeCamelotCompatibility,
  musicalKeyToCamelot,
  resolveTrackBpm,
} from '../djMixEngine';
import type { FlowStrategyId } from '../execution/TransitionStateMachine';

export type ContextLanguage =
  | 'punjabi'
  | 'hindi'
  | 'gujarati'
  | 'english'
  | 'instrumental'
  | 'unknown';

export type ContextExclusionReason =
  | 'SAME_TRACK'
  | 'UNAVAILABLE_STREAM'
  | 'DUPLICATE'
  | 'RECENT_REPEAT'
  | 'HARD_LANGUAGE_CONFLICT'
  | 'HARD_STYLE_CONFLICT'
  | 'LOW_CONTEXT_SCORE'
  | 'NOT_SHORTLISTED';

export interface TrackContextProfile {
  readonly trackId: string;
  readonly primaryLanguage: ContextLanguage;
  readonly languageConfidence: number; // 0..1 (unknown stays <= 0.45)
  readonly languages: readonly ContextLanguage[];
  readonly subgenres: readonly string[];
  readonly moodTokens: readonly string[];
  readonly artists: readonly string[];
  readonly energy?: number; // 0..1 when known
  readonly bpm?: number; // when analyzed or explicitly known
  readonly energySource: 'analyzed' | 'inferred';
}

export interface ContextScoreBreakdown {
  readonly languageFit: number;
  readonly genreSubgenreFit: number;
  readonly moodEnergyTextureFit: number;
  readonly artistRelatednessFit: number;
  readonly sessionContinuityFit: number;
}

export interface RankedAutoplayCandidate {
  readonly track: GatekeepTrack;
  readonly profile: TrackContextProfile;
  readonly contextScore: number; // C in [0, 1]
  readonly mixScore: number; // M in [0, 1]
  readonly combinedScore: number; // S = 0.75 * C + 0.25 * M
  readonly eligible: boolean;
  readonly shortlisted: boolean;
  readonly reasons: readonly string[];
  readonly exclusionReason?: ContextExclusionReason;
  readonly breakdown: ContextScoreBreakdown;
}

export interface AutoplayRerankPlan {
  readonly seedTrackId: string;
  readonly anchorLanguage: ContextLanguage;
  readonly anchorLanguageConfidence: number;
  readonly poolCount: number;
  readonly eligibleCount: number;
  readonly shortlisted: readonly RankedAutoplayCandidate[];
  readonly evaluated: readonly RankedAutoplayCandidate[];
  readonly orderedTracks: readonly GatekeepTrack[];
  readonly confidenceById: Readonly<Record<string, number>>;
  readonly fallbackToOriginal: boolean;
  readonly recommendedStrategy: FlowStrategyId;
}

const GURMUKHI_SCRIPT_RE = /[\u0A00-\u0A7F]/;
const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;
const GUJARATI_SCRIPT_RE = /[\u0A80-\u0AFF]/;

const PUNJABI_LEXICAL_RE =
  /\b(sidhu|moose\s*wala|diljit|dosanjh|karan\s*aujla|ap\s*dhillon|gurinder\s*gill|shinda\s*kahlon|shubh|talwiinder|ammy\s*virk|prem\s*dhillon|prabh\s*gill|garry\s*sandhu|navaan\s*sandhu|babbu\s*maan|gurnam\s*bhullar|hardy\s*sandhu|nimrat\s*khaira|satinder\s*sartaaj|tarsem\s*jassar|jatt|pind|gabru|pendu|patiala|sohneya|vichola|bhangra|gaddi|yaari|mutiyar|chann|kudiye|kudi|naal|nachna)\b/i;

const HINDI_LEXICAL_RE =
  /\b(arijit|a\s*\.?\s*r\s*\.?\s*rahman|rahman|shreya\s*ghoshal|pritam|vishal\s*-?\s*shekhar|mithoon|mohit\s*chauhan|sonu\s*nigam|kailash\s*kher|rahat\s*fateh|seedhe\s*maut|divine|kr\$na|prateek\s*kuhad|anuv\s*jain|lucky\s*ali|jagjit\s*singh|pankaj\s*udhas|bollywood|hindustani|tum\s*hi\s*ho|channa|kesariya|kun\s*faya|kal\s*ho|tum\s*se\s*hi|agar\s*tum|ishq|pyar|pyaar|mohabbat|zindagi|humsafar|safarnama|dil\s*se|bhangra|sufi|ghazal|qawwali)\b/i;

const GUJARATI_LEXICAL_RE =
  /\b(aditya\s*gadhvi|khalasi|garba|navratri|jignesh\s*kaviraj|kinjal\s*dave|kirtidan\s*gadhvi|gujarati|dandiya|sugam)\b/i;

const ENGLISH_STRONG_ARTIST_OR_LEXICAL_RE =
  /\b(the\s+weeknd|taylor\s+swift|eminem|kendrick\s+lamar|drake|kanye\s+west|travis\s+scott|sabrina\s+carpenter|billie\s+eilish|dua\s+lipa|bruno\s+mars|ed\s+sheeran|coldplay|radiohead|nirvana|foo\s+fighters|arctic\s+monkeys|tame\s+impala|frank\s+ocean|sza|tyler\s*,?\s*the\s+creator|linkin\s+park|daft\s+punk|avicii|calvin\s+harris|fleetwood\s+mac|blinding\s+lights|till\s+i\s+collapse|starboy|bohemian\s+rhapsody|drivers\s+license)\b/i;

const INSTRUMENTAL_RE =
  /\b(instrumental|piano\s+solo|cello\s+suite|string\s+quartet|symphony|sonata|prelude|nocturne|raga\s+|bansuri|sitar|orchestral|lofi\s+beats?\s+instrumental)\b/i;

const SUBGENRE_RULES: Array<{ tag: string; parent?: string; re: RegExp }> = [
  { tag: 'rnb', parent: 'urban', re: /\b(r&b|rnb|soul|silk\s+sonic|sza|frank\s+ocean|ap\s*dhillon|gurinder\s*gill|weeknd|chill\s*r&b|late\s*night)\b/i },
  { tag: 'hiphop', parent: 'urban', re: /\b(hip[\s-]?hop|rap|trap|drill|dhh|desi\s*hip|kendrick|eminem|seedhe\s*maut|divine|kr\$na|shubh|sidhu|karan\s*aujla|travis)\b/i },
  { tag: 'pop', re: /\b(pop|dance[\s-]?pop|synthpop|indie\s*pop|top\s*hits)\b/i },
  { tag: 'indie', parent: 'alt', re: /\b(indie|alt(?:ernative)?|prateek|anuv\s*jain|local\s*train|tame\s+impala|arctic\s+monkeys|beach\s+house)\b/i },
  { tag: 'bollywood', parent: 'filmi', re: /\b(bollywood|filmi|from\s*"|arijit|pritam|kk|mohit\s*chauhan)\b/i },
  { tag: 'sufi-rock', parent: 'alt', re: /\b(sufi|hindi\s*rock|rock\s*on|nadaan\s*parinde|bulla|qawwali|kailash\s*kher)\b/i },
  { tag: 'ghazal', parent: 'acoustic-trad', re: /\b(ghazal|jagjit|mehdi\s*hassan|ghulam\s*ali|pankaj\s*udhas)\b/i },
  { tag: 'rock', parent: 'guitar', re: /\b(rock|metal|grunge|punk|nirvana|queen|foo\s*fighters|metallica|slipknot|linkin\s*park)\b/i },
  { tag: 'electronic', parent: 'club', re: /\b(edm|house|techno|electronic|club|party|daft\s*punk|avicii|calvin\s*harris|fred\s*again)\b/i },
  { tag: 'lofi', parent: 'chill', re: /\b(lo[\s-]?fi|lofi|study|nujabes|j\s*dilla|sukoon|unplugged)\b/i },
  { tag: 'acoustic', parent: 'guitar', re: /\b(acoustic|folk|unplugged|singer[\s-]?songwriter)\b/i },
  { tag: 'ambient', parent: 'chill', re: /\b(ambient|sleep|calm|meditation|classical|raga|sitar|bansuri)\b/i },
  { tag: 'jazz', parent: 'chill', re: /\b(jazz|bebop|miles\s*davis|coltrane|bill\s+evans|chet\s*baker)\b/i },
];

const HIGH_INTENSITY_TAGS = new Set(['rock', 'electronic', 'hiphop']);
const CALM_TRADITIONAL_TAGS = new Set(['ghazal', 'ambient', 'classical', 'lofi']);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function splitArtistNames(artistRaw: string): string[] {
  return artistRaw
    .split(/[,;/|&]+|\s+(?:feat\.?|ft\.?|x)\s+/i)
    .map((part) => normalizeTrackText(part))
    .filter((part) => part.length >= 2 && part !== 'various artists' && part !== 'unknown artist');
}

function mapExplicitLanguage(raw?: string): ContextLanguage | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (!v || v === 'unknown' || v === 'und') return null;
  if (v.includes('punjabi') || v === 'pa') return 'punjabi';
  if (v.includes('hindi') || v === 'hi' || v.includes('bollywood')) return 'hindi';
  if (v.includes('gujarati') || v === 'gu') return 'gujarati';
  if (v.includes('instrumental') || v === 'zxx') return 'instrumental';
  if (v.includes('english') || v === 'en') return 'english';
  return null;
}

/**
 * Infers structured musical + linguistic evidence from a track and optional lyrics snippet.
 * Unknown language stays `unknown` with low confidence rather than fabricating `'english'`.
 */
export function extractTrackContextProfile(
  track: GatekeepTrack,
  lyricTextHint?: string
): TrackContextProfile {
  const haystack = `${track.title} ${track.artist} ${track.album} ${track.vibeTag || ''} ${
    track.flowAnalysis?.genre || ''
  } ${track.flowAnalysis?.subgenre || ''}`;
  const langHaystack = `${haystack} ${lyricTextHint || ''}`;

  const detectedLangs: ContextLanguage[] = [];
  let primaryLanguage: ContextLanguage = 'unknown';
  let languageConfidence = 0.25;

  const explicitLang = mapExplicitLanguage(track.flowAnalysis?.language);
  if (explicitLang) {
    primaryLanguage = explicitLang;
    languageConfidence = 0.95;
    detectedLangs.push(explicitLang);
  } else if (INSTRUMENTAL_RE.test(haystack)) {
    primaryLanguage = 'instrumental';
    languageConfidence = 0.88;
    detectedLangs.push('instrumental');
  } else if (GURMUKHI_SCRIPT_RE.test(langHaystack)) {
    primaryLanguage = 'punjabi';
    languageConfidence = 0.94;
    detectedLangs.push('punjabi');
  } else if (GUJARATI_SCRIPT_RE.test(langHaystack)) {
    primaryLanguage = 'gujarati';
    languageConfidence = 0.94;
    detectedLangs.push('gujarati');
  } else if (DEVANAGARI_SCRIPT_RE.test(langHaystack)) {
    primaryLanguage = 'hindi';
    languageConfidence = 0.94;
    detectedLangs.push('hindi');
  } else {
    const punjabiHit = PUNJABI_LEXICAL_RE.test(langHaystack);
    const gujaratiHit = GUJARATI_LEXICAL_RE.test(langHaystack);
    const hindiHit = HINDI_LEXICAL_RE.test(langHaystack);
    const englishHit = ENGLISH_STRONG_ARTIST_OR_LEXICAL_RE.test(langHaystack);

    if (punjabiHit) detectedLangs.push('punjabi');
    if (gujaratiHit) detectedLangs.push('gujarati');
    if (hindiHit) detectedLangs.push('hindi');
    if (englishHit) detectedLangs.push('english');

    if (detectedLangs.length > 0) {
      primaryLanguage = detectedLangs[0];
      languageConfidence = detectedLangs.length === 1 ? 0.84 : 0.76;
    } else if (/[\(\[]\s*from\s+"[^"]+"/i.test(track.title)) {
      primaryLanguage = 'hindi';
      languageConfidence = 0.72;
      detectedLangs.push('hindi');
    }
  }

  // Build specific multi-label subgenres (so Punjabi R&B is tagged `punjabi-rnb`, not generic `pop`)
  const subgenreSet = new Set<string>();
  for (const field of [track.flowAnalysis?.genre, track.flowAnalysis?.subgenre]) {
    if (field) {
      for (const token of field.split(/[,/|]+/).map((s) => normalizeTrackText(s)).filter(Boolean)) {
        subgenreSet.add(token);
      }
    }
  }
  for (const rule of SUBGENRE_RULES) {
    if (rule.re.test(haystack)) {
      subgenreSet.add(rule.tag);
      if (rule.parent) subgenreSet.add(rule.parent);
      if (primaryLanguage !== 'unknown' && primaryLanguage !== 'english' && primaryLanguage !== 'instrumental') {
        subgenreSet.add(primaryLanguage);
        subgenreSet.add(`${primaryLanguage}-${rule.tag}`);
      }
    }
  }
  if (primaryLanguage !== 'unknown' && primaryLanguage !== 'english' && subgenreSet.size === 0) {
    subgenreSet.add(primaryLanguage);
  }

  const moodTokens = normalizeTrackText(
    `${track.flowAnalysis?.mood || ''} ${track.vibeTag || ''}`
  )
    .split(' ')
    .filter((w) => w.length >= 3);

  let energy: number | undefined =
    typeof track.flowAnalysis?.energy === 'number' && Number.isFinite(track.flowAnalysis.energy)
      ? clamp01(track.flowAnalysis.energy)
      : undefined;
  let energySource: 'analyzed' | 'inferred' = energy !== undefined ? 'analyzed' : 'inferred';

  if (energy === undefined) {
    let e = 0.55;
    if (subgenreSet.has('electronic') || subgenreSet.has('rock') || subgenreSet.has('hiphop')) e += 0.2;
    if (subgenreSet.has('lofi') || subgenreSet.has('ghazal') || subgenreSet.has('ambient')) e -= 0.25;
    energy = clamp01(e);
  }

  return {
    trackId: track.id,
    primaryLanguage,
    languageConfidence,
    languages: detectedLangs.length > 0 ? detectedLangs : [primaryLanguage],
    subgenres: [...subgenreSet],
    moodTokens,
    artists: splitArtistNames(track.artist),
    energy,
    bpm: track.flowAnalysis?.bpm,
    energySource,
  };
}

function jaccardSimilarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const x of setA) {
    if (setB.has(x)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

function computeLanguageFactor(
  anchor: TrackContextProfile,
  candidate: TrackContextProfile,
  sharedArtist: boolean
): { score: number; hardConflict: boolean; reason?: string } {
  // Unknown language stays unknown — never treated as verified exact match
  if (candidate.primaryLanguage === 'unknown' || anchor.primaryLanguage === 'unknown') {
    if (sharedArtist) {
      return { score: 0.72, hardConflict: false, reason: 'LANG_UNKNOWN_SHARED_ARTIST' };
    }
    return {
      score: candidate.primaryLanguage === 'unknown' ? 0.42 : 0.55,
      hardConflict: false,
      reason: 'LANG_UNKNOWN',
    };
  }

  // Multilingual overlap check
  const overlap = anchor.languages.some((l) => candidate.languages.includes(l));
  if (overlap) {
    const bothVerified = anchor.languageConfidence >= 0.7 && candidate.languageConfidence >= 0.7;
    if (anchor.languages.length > 1 || candidate.languages.length > 1) {
      return { score: 0.85, hardConflict: false, reason: 'LANG_MULTILINGUAL_FIT' };
    }
    return { score: bothVerified ? 1.0 : 0.84, hardConflict: false, reason: 'LANG_MATCH' };
  }

  if (anchor.primaryLanguage === 'instrumental' || candidate.primaryLanguage === 'instrumental') {
    return { score: 0.65, hardConflict: false, reason: 'LANG_INSTRUMENTAL_BRIDGE' };
  }

  // Regional sister-bridge when session explicitly connects Punjabi <-> Hindi with shared style (e.g. DHH/Bollywood), never Punjabi -> unrelated English
  const bothIndic =
    (anchor.primaryLanguage === 'punjabi' || anchor.primaryLanguage === 'hindi') &&
    (candidate.primaryLanguage === 'punjabi' || candidate.primaryLanguage === 'hindi');
  if (bothIndic && (sharedArtist || jaccardSimilarity(anchor.subgenres, candidate.subgenres) >= 0.25)) {
    return { score: 0.62, hardConflict: false, reason: 'LANG_RELATED_INDIC' };
  }

  // Conflicting verified languages without artist collaboration -> HARD CONFLICT
  if (anchor.languageConfidence >= 0.7 && candidate.languageConfidence >= 0.7 && !sharedArtist) {
    return { score: 0, hardConflict: true, reason: 'HARD_LANGUAGE_CONFLICT' };
  }

  return { score: 0.2, hardConflict: false, reason: 'LANG_MISMATCH' };
}

function computeStyleConflict(anchor: TrackContextProfile, candidate: TrackContextProfile): boolean {
  const aCalm = anchor.subgenres.some((g) => CALM_TRADITIONAL_TAGS.has(g));
  const cIntense = candidate.subgenres.some((g) => HIGH_INTENSITY_TAGS.has(g));
  const aIntense = anchor.subgenres.some((g) => HIGH_INTENSITY_TAGS.has(g));
  const cCalm = candidate.subgenres.some((g) => CALM_TRADITIONAL_TAGS.has(g));
  return (aCalm && cIntense && !cCalm) || (aIntense && cCalm && !cIntense);
}

/**
 * Pure transition musical quality `M` in [0, 1] used in Stage C (`S = 0.75 * C + 0.25 * M`).
 */
export function computeTransitionMusicalScore(seed: GatekeepTrack, candidate: GatekeepTrack): number {
  const bpmSeed = resolveTrackBpm({
    id: seed.id,
    title: seed.title,
    artist: seed.artist,
    durationMs: seed.durationMs,
    vibeTag: seed.vibeTag,
    flowAnalysis: seed.flowAnalysis,
  });
  const bpmCand = resolveTrackBpm({
    id: candidate.id,
    title: candidate.title,
    artist: candidate.artist,
    durationMs: candidate.durationMs,
    vibeTag: candidate.vibeTag,
    flowAnalysis: candidate.flowAnalysis,
  });
  const beat = computeBeatmatchRate(bpmSeed, bpmCand);
  const tempoScore =
    beat.bpmDeltaPct <= 4
      ? 1.0
      : beat.bpmDeltaPct <= 8
        ? 0.88
        : beat.bpmDeltaPct <= 14
          ? 0.68
          : 0.35;

  const camSeed = musicalKeyToCamelot(seed.flowAnalysis?.musicalKey);
  const camCand = musicalKeyToCamelot(candidate.flowAnalysis?.musicalKey);
  const harmScore = computeCamelotCompatibility(camSeed, camCand);

  const durPenalty = candidate.durationMs > 0 && candidate.durationMs < 35_000 ? 0.55 : 1.0;
  return clamp01((tempoScore * 0.55 + harmScore * 0.45) * durPenalty);
}

/**
 * Ranks a bounded autoplay recommendation pool through Spec Stages A -> B -> C.
 * - Stage A: Bounds pool (<=12), excludes current track, unavailable streams, duplicates, recent repeats.
 * - Stage B: Computes weighted contextual relevance C in [0,1]; vetoes hard conflicts and C < 0.70; shortlists <=3.
 * - Stage C: Re-ranks shortlisted candidates by `S = 0.75 * C + 0.25 * M` (never letting M override a context veto).
 */
export function rankAutoplayCandidates(
  seedTrack: GatekeepTrack,
  rawPool: readonly GatekeepTrack[],
  options: {
    recentHistory?: readonly GatekeepTrack[];
    weights?: FlowContextWeights;
    minEligibilityScore?: number;
    maxPoolSize?: number;
    maxShortlistSize?: number;
    mixScoreByTrackId?: Readonly<Record<string, number>>;
  } = {}
): AutoplayRerankPlan {
  const weights = options.weights ?? DEFAULT_FLOW_PRESET.contextWeights;
  const minC = options.minEligibilityScore ?? DEFAULT_FLOW_PRESET.minContextEligibilityScore;
  const maxPool = options.maxPoolSize ?? DEFAULT_FLOW_PRESET.maxAutoplayPoolSize;
  const maxShortlist = options.maxShortlistSize ?? DEFAULT_FLOW_PRESET.maxContextShortlistSize;
  const recentHistory = (options.recentHistory ?? []).slice(0, 5);

  const seedProfile = extractTrackContextProfile(seedTrack);
  const historyProfiles = recentHistory.map((t) => extractTrackContextProfile(t));

  // Determine strongest anchor language across seed and immediate session history
  let anchorLanguage: ContextLanguage = seedProfile.primaryLanguage;
  let anchorLangConfidence = seedProfile.languageConfidence;
  if (anchorLanguage === 'unknown') {
    for (const hp of historyProfiles) {
      if (hp.primaryLanguage !== 'unknown' && hp.languageConfidence > anchorLangConfidence) {
        anchorLanguage = hp.primaryLanguage;
        anchorLangConfidence = hp.languageConfidence * 0.9;
        break;
      }
    }
  }
  const anchorProfile: TrackContextProfile =
    anchorLanguage === seedProfile.primaryLanguage
      ? seedProfile
      : { ...seedProfile, primaryLanguage: anchorLanguage, languageConfidence: anchorLangConfidence };

  const recentIdSet = new Set(recentHistory.map((t) => t.id));
  const recentCanonSet = new Set(
    recentHistory.map((t) => `${normalizeTrackText(t.title)}::${normalizeTrackText(t.artist)}`)
  );
  const seenCanon = new Set<string>([
    `${normalizeTrackText(seedTrack.title)}::${normalizeTrackText(seedTrack.artist)}`,
  ]);
  const seenIds = new Set<string>([seedTrack.id]);

  // Stage A: Bounded candidate filtering
  const boundedRaw = rawPool.slice(0, maxPool);
  const evaluated: RankedAutoplayCandidate[] = [];

  for (const candidate of boundedRaw) {
    const profile = extractTrackContextProfile(candidate);
    const canonKey = `${normalizeTrackText(candidate.title)}::${normalizeTrackText(candidate.artist)}`;
    const baseZero: ContextScoreBreakdown = {
      languageFit: 0,
      genreSubgenreFit: 0,
      moodEnergyTextureFit: 0,
      artistRelatednessFit: 0,
      sessionContinuityFit: 0,
    };

    if (candidate.id === seedTrack.id) {
      evaluated.push({
        track: candidate,
        profile,
        contextScore: 0,
        mixScore: 0,
        combinedScore: 0,
        eligible: false,
        shortlisted: false,
        reasons: ['SAME_TRACK'],
        exclusionReason: 'SAME_TRACK',
        breakdown: baseZero,
      });
      continue;
    }

    if (candidate.stream?.isPermitted === false) {
      evaluated.push({
        track: candidate,
        profile,
        contextScore: 0,
        mixScore: 0,
        combinedScore: 0,
        eligible: false,
        shortlisted: false,
        reasons: ['UNAVAILABLE_STREAM'],
        exclusionReason: 'UNAVAILABLE_STREAM',
        breakdown: baseZero,
      });
      continue;
    }

    if (seenIds.has(candidate.id) || seenCanon.has(canonKey)) {
      evaluated.push({
        track: candidate,
        profile,
        contextScore: 0,
        mixScore: 0,
        combinedScore: 0,
        eligible: false,
        shortlisted: false,
        reasons: ['DUPLICATE'],
        exclusionReason: 'DUPLICATE',
        breakdown: baseZero,
      });
      continue;
    }
    seenIds.add(candidate.id);
    seenCanon.add(canonKey);

    if (recentIdSet.has(candidate.id) || recentCanonSet.has(canonKey)) {
      evaluated.push({
        track: candidate,
        profile,
        contextScore: 0,
        mixScore: 0,
        combinedScore: 0,
        eligible: false,
        shortlisted: false,
        reasons: ['RECENT_REPEAT'],
        exclusionReason: 'RECENT_REPEAT',
        breakdown: baseZero,
      });
      continue;
    }

    const sharedArtist =
      anchorProfile.artists.length > 0 &&
      candidate.artist.length > 0 &&
      anchorProfile.artists.some((sa) => profile.artists.includes(sa));

    // Factor 1: Language / multilingual fit (30%)
    const langEval = computeLanguageFactor(anchorProfile, profile, sharedArtist);

    // Factor 2: Genre / subgenre fit (25%) — same-artist radical style divergence gets modest boost rather than overriding style mismatch
    const genreOverlap = jaccardSimilarity(anchorProfile.subgenres, profile.subgenres);
    const sameArtistBoost = sharedArtist ? 0.14 : 0;
    const genreSubgenreFit = clamp01(
      anchorProfile.subgenres.length === 0 || profile.subgenres.length === 0
        ? sharedArtist
          ? 0.72
          : 0.42
        : Math.max(genreOverlap * 1.25, sameArtistBoost) +
            (langEval.score >= 0.8 && genreOverlap > 0.2 ? 0.18 : 0)
    );

    // Factor 3: Mood / energy / texture fit (20%)
    const energyDelta = Math.abs((anchorProfile.energy ?? 0.55) - (profile.energy ?? 0.55));
    const energySim = clamp01(1 - energyDelta * 1.45);
    const moodSim = computeTokenSimilarity(
      anchorProfile.moodTokens.join(' '),
      profile.moodTokens.join(' ')
    );
    const moodEnergyTextureFit = clamp01(
      moodSim > 0 ? energySim * 0.65 + moodSim * 0.35 : energySim * 0.9
    );

    // Factor 4: Artist / relatedness (15%) — exact primary vs collab/related
    const samePrimary =
      anchorProfile.artists.length > 0 &&
      profile.artists.length > 0 &&
      anchorProfile.artists[0] === profile.artists[0];
    const artistRelatednessFit = clamp01(
      samePrimary
        ? 0.86 // Slight back-to-back attenuation compared to diverse collaborators (0.95)
        : sharedArtist
          ? 0.95
          : langEval.score >= 0.8 && genreOverlap >= 0.25
            ? 0.68
            : 0.28
    );

    // Factor 5: Session continuity (10%) across last 3-5 tracks
    let sessionLangMatches = 0;
    for (const hp of historyProfiles.slice(0, 4)) {
      if (hp.primaryLanguage !== 'unknown' && hp.primaryLanguage === profile.primaryLanguage) {
        sessionLangMatches++;
      }
    }
    const sessionContinuityFit = clamp01(
      historyProfiles.length > 0
        ? Math.max(langEval.score * 0.7, sessionLangMatches / Math.max(1, historyProfiles.slice(0, 4).length))
        : langEval.score * 0.85
    );

    const contextScore = Number(
      clamp01(
        langEval.score * weights.languageFit +
          genreSubgenreFit * weights.genreSubgenreFit +
          moodEnergyTextureFit * weights.moodEnergyTextureFit +
          artistRelatednessFit * weights.artistRelatednessFit +
          sessionContinuityFit * weights.sessionContinuityFit
      ).toFixed(4)
    );

    const styleConflict = computeStyleConflict(anchorProfile, profile);
    const rawMixScore =
      options.mixScoreByTrackId?.[candidate.id] ?? computeTransitionMusicalScore(seedTrack, candidate);
    const mixScore = Number(clamp01(rawMixScore).toFixed(4));

    const reasons: string[] = [];
    if (langEval.reason) reasons.push(langEval.reason);
    if (sharedArtist) reasons.push('SHARED_ARTIST');
    if (genreOverlap >= 0.3) reasons.push('SUBGENRE_MATCH');

    let exclusionReason: ContextExclusionReason | undefined;
    if (langEval.hardConflict) {
      exclusionReason = 'HARD_LANGUAGE_CONFLICT';
    } else if (styleConflict) {
      exclusionReason = 'HARD_STYLE_CONFLICT';
      reasons.push('HARD_STYLE_CONFLICT');
    } else if (contextScore < minC) {
      exclusionReason = 'LOW_CONTEXT_SCORE';
      reasons.push('BELOW_CONTEXT_GATE');
    }

    const eligible = !exclusionReason;
    const combinedScore = eligible
      ? Number(
          clamp01(
            DEFAULT_FLOW_PRESET.contextRankWeight * contextScore +
              DEFAULT_FLOW_PRESET.mixRankWeight * mixScore
          ).toFixed(4)
        )
      : 0;

    evaluated.push({
      track: candidate,
      profile,
      contextScore,
      mixScore,
      combinedScore,
      eligible,
      shortlisted: false,
      reasons,
      exclusionReason,
      breakdown: {
        languageFit: Number(langEval.score.toFixed(3)),
        genreSubgenreFit: Number(genreSubgenreFit.toFixed(3)),
        moodEnergyTextureFit: Number(moodEnergyTextureFit.toFixed(3)),
        artistRelatednessFit: Number(artistRelatednessFit.toFixed(3)),
        sessionContinuityFit: Number(sessionContinuityFit.toFixed(3)),
      },
    });
  }

  // Stage B: Shortlist <= 3 highest context-scoring eligible candidates
  const eligibleSortedByContext = evaluated
    .filter((e) => e.eligible)
    .sort((a, b) => b.contextScore - a.contextScore);
  const shortlistIds = new Set(eligibleSortedByContext.slice(0, maxShortlist).map((e) => e.track.id));

  // Stage C: Combine S = 0.75 * C + 0.25 * M on shortlisted candidates
  const finalEvaluated = evaluated.map((item) => {
    if (!item.eligible) return item;
    if (shortlistIds.has(item.track.id)) return { ...item, shortlisted: true };
    return {
      ...item,
      shortlisted: false,
      exclusionReason: 'NOT_SHORTLISTED' as const,
      reasons: [...item.reasons, 'BEYOND_SHORTLIST_CAP'],
    };
  });

  const shortlisted = finalEvaluated
    .filter((item) => item.shortlisted)
    .sort((a, b) => b.combinedScore - a.combinedScore);

  const nonShortlistedEligible = finalEvaluated
    .filter((item) => item.eligible && !item.shortlisted)
    .sort((a, b) => b.contextScore - a.contextScore);

  // Order puts shortlisted Stage C winners first, followed by remaining context-eligible tracks;
  // hard-excluded tracks remain untouched behind eligible ones only when conserving tail membership.
  const excludedIds = new Set(
    finalEvaluated.filter((item) => !item.eligible && item.exclusionReason !== 'SAME_TRACK').map((item) => item.track.id)
  );
  const eligibleOrdered = [...shortlisted, ...nonShortlistedEligible].map((e) => e.track);
  const fallbackOriginalNonExcluded = boundedRaw.filter(
    (t) =>
      t.id !== seedTrack.id &&
      !eligibleOrdered.some((e) => e.id === t.id) &&
      !excludedIds.has(t.id)
  );
  const fallbackExcludedPreserveTail = boundedRaw.filter((t) => excludedIds.has(t.id));

  const fallbackToOriginal = shortlisted.length === 0;
  const orderedTracks = fallbackToOriginal
    ? [...boundedRaw]
    : [...eligibleOrdered, ...fallbackOriginalNonExcluded, ...fallbackExcludedPreserveTail];

  const confidenceById: Record<string, number> = {};
  for (const item of finalEvaluated) {
    confidenceById[item.track.id] = item.eligible ? item.combinedScore : item.contextScore * 0.5;
  }

  return {
    seedTrackId: seedTrack.id,
    anchorLanguage: anchorProfile.primaryLanguage,
    anchorLanguageConfidence: anchorProfile.languageConfidence,
    poolCount: boundedRaw.length,
    eligibleCount: eligibleSortedByContext.length,
    shortlisted,
    evaluated: finalEvaluated,
    orderedTracks,
    confidenceById,
    fallbackToOriginal,
    recommendedStrategy: fallbackToOriginal ? 'energy_reset' : 'dissolve',
  };
}
