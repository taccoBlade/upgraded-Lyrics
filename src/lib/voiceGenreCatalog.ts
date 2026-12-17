import type { MusicRegion } from './curatedCatalog';

export type VoiceRegion =
  | 'hindi'
  | 'punjabi'
  | 'tamil'
  | 'telugu'
  | 'malayalam'
  | 'kannada'
  | 'marathi'
  | 'bengali'
  | 'bhojpuri'
  | 'haryanvi'
  | 'gujarati'
  | 'rajasthani'
  | 'english'
  | 'korean'
  | 'latin'
  | 'afrobeats'
  | 'unspecified';

export type VoiceEra = 'modern' | '2000s' | '90s' | '80s' | 'classic' | 'unspecified';

export type VoiceMoodGenre =
  | 'pop'
  | 'bollywood'
  | 'hiphop'
  | 'indie'
  | 'romance'
  | 'sad'
  | 'party'
  | 'dance'
  | 'chill'
  | 'lofi'
  | 'gym'
  | 'travel'
  | 'monsoon'
  | 'rock'
  | 'sufi'
  | 'ghazal'
  | 'qawwali'
  | 'classical'
  | 'devotional'
  | 'coke_studio'
  | 'rnb'
  | 'electronic'
  | 'jazz'
  | 'acoustic'
  | 'sleep'
  | 'focus'
  | 'happy'
  | 'country'
  | 'metal'
  | 'phonk'
  | 'kpop'
  | 'afrobeats'
  | 'latin'
  | 'patriotic'
  | 'unspecified';

export interface VoiceGenreIntent {
  readonly kind: 'genre' | 'similar_artist';
  readonly label: string;
  readonly normalizedQuery: string;
  readonly region: VoiceRegion;
  readonly era: VoiceEra;
  readonly genre: VoiceMoodGenre;
  readonly playlistIds: readonly string[];
  readonly curatedIds: readonly string[];
  readonly livePlaylistQuery: string;
  readonly liveSongQuery: string;
  readonly vaultTerms: readonly string[];
  readonly artistQuery?: string;
}

const PHRASE_REWRITES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bk[\s-]+pop\b/g, 'kpop'],
  [/\bi[\s-]+pop\b|\bindi[\s-]+pop\b|\bindipop\b/g, 'ipop'],
  [/\blo[\s-]+fi\b|\blow[\s-]+fi\b/g, 'lofi'],
  [/\bhip[\s-]+hop\b/g, 'hiphop'],
  [/\br\s*(?:&|and|n)\s*b\b/g, 'rnb'],
  [/\bdesi\s+hiphop\b|\bdesi\s+rap\b|\bindian\s+rap\b|\bhindi\s+rap\b/g, 'hindi dhh'],
  [/\bcoke\s+studio\b/g, 'cokestudio'],
  [/\bdesh\s+bhakti\b/g, 'patriotic'],
  [/\bfull[\s-]+on\b|\bfullon\b/g, ''],
  [/\brabindra\s+sangeet\b/g, 'rabindrasangeet'],
  [/\blate[\s-]+night\b/g, 'latenight'],
  [/\blong[\s-]+drive\b/g, 'longdrive'],
  [/\broad[\s-]+trip\b/g, 'roadtrip'],
  [/\bfeel[\s-]+good\b/g, 'feelgood'],
  [/\ball[\s-]+time\b/g, 'alltime'],
  [/\bold[\s-]+is[\s-]+gold\b/g, 'evergreen'],
  [/\bitem\s+(?:songs?|numbers?)\b/g, 'bollywood party'],
  [/\bsouth\s+indian\b/g, 'tamil telugu'],
  [/\b(?:90'?s?|nineties|1990s)\b/g, '90s'],
  [/\b(?:80'?s?|eighties|1980s|70'?s?|seventies|1970s)\b/g, '80s'],
  [/\b(?:00'?s?|2000'?s?|2010'?s?|10'?s?)\b/g, '2000s'],
  [/\b(?:2024|2025|2026|2020'?s?)\b/g, 'modern'],
];

const TOKEN_CORRECTIONS: Record<string, string> = {
  mordern: 'modern',
  modren: 'modern',
  modrn: 'modern',
  moder: 'modern',
  modarn: 'modern',
  moden: 'modern',
  letest: 'latest',
  latst: 'latest',
  laest: 'latest',
  trendin: 'trending',
  trnding: 'trending',
  tranding: 'trending',
  currnt: 'current',
  recnt: 'recent',
  naya: 'new',
  naye: 'new',
  nayi: 'new',
  nai: 'new',
  hindhi: 'hindi',
  hundi: 'hindi',
  hindy: 'hindi',
  bolywood: 'bollywood',
  bollywod: 'bollywood',
  bollwood: 'bollywood',
  bolliwood: 'bollywood',
  bolly: 'bollywood',
  bolywd: 'bollywood',
  filmi: 'bollywood',
  filmy: 'bollywood',
  india: 'indian',
  bharat: 'indian',
  punjbi: 'punjabi',
  panjabi: 'punjabi',
  panjbi: 'punjabi',
  punajbi: 'punjabi',
  punjbai: 'punjabi',
  pnjabi: 'punjabi',
  haryanavi: 'haryanvi',
  hariyanvi: 'haryanvi',
  haryanawi: 'haryanvi',
  tamizh: 'tamil',
  kollywood: 'tamil',
  kolywood: 'tamil',
  telgu: 'telugu',
  telegu: 'telugu',
  tollywood: 'telugu',
  tolywood: 'telugu',
  malyalam: 'malayalam',
  malayalm: 'malayalam',
  mollywood: 'malayalam',
  molywood: 'malayalam',
  kanada: 'kannada',
  sandalwood: 'kannada',
  bengoli: 'bengali',
  bangla: 'bengali',
  rabindrasangeet: 'rabindrasangeet',
  marati: 'marathi',
  lavani: 'marathi',
  bojpuri: 'bhojpuri',
  bhojpri: 'bhojpuri',
  gujrati: 'gujarati',
  gujarathi: 'gujarati',
  garbha: 'garba',
  dandya: 'dandiya',
  rajastani: 'rajasthani',
  marwari: 'rajasthani',
  gazal: 'ghazal',
  gazals: 'ghazal',
  ghajal: 'ghazal',
  ghazals: 'ghazal',
  kawali: 'qawwali',
  qawali: 'qawwali',
  quawali: 'qawwali',
  qawwalis: 'qawwali',
  qawalli: 'qawwali',
  bhajans: 'bhajan',
  bhajjan: 'bhajan',
  bhjan: 'bhajan',
  bhakthi: 'bhakti',
  arti: 'aarti',
  aartiyan: 'aarti',
  chalisaa: 'chalisa',
  devotinal: 'devotional',
  divotional: 'devotional',
  sufiyana: 'sufi',
  soofi: 'sufi',
  sufiana: 'sufi',
  lofy: 'lofi',
  lowfi: 'lofi',
  unpluged: 'unplugged',
  akoustic: 'acoustic',
  acostic: 'acoustic',
  klassical: 'classical',
  clasical: 'classical',
  karnatik: 'carnatic',
  hindusthani: 'hindustani',
  romantik: 'romance',
  romantc: 'romance',
  romantic: 'romance',
  pyar: 'romance',
  pyaar: 'romance',
  mohabbat: 'romance',
  ishq: 'romance',
  love: 'romance',
  dard: 'sad',
  gam: 'sad',
  dukh: 'sad',
  bewafa: 'sad',
  judai: 'sad',
  breakup: 'sad',
  heartbreak: 'sad',
  emotional: 'sad',
  melancholy: 'sad',
  cry: 'sad',
  crying: 'sad',
  shaadi: 'party',
  shadi: 'party',
  sangeet: 'party',
  mehndi: 'party',
  bhangra: 'bhangra',
  masti: 'party',
  club: 'party',
  dj: 'party',
  nach: 'dance',
  dancing: 'dance',
  sukoon: 'sukoon',
  sukon: 'sukoon',
  shanti: 'chill',
  relaxing: 'chill',
  relax: 'chill',
  peace: 'chill',
  peaceful: 'chill',
  calm: 'chill',
  mellow: 'chill',
  safar: 'travel',
  highway: 'travel',
  longdrive: 'travel',
  roadtrip: 'travel',
  drive: 'travel',
  driving: 'travel',
  travelling: 'travel',
  traveling: 'travel',
  car: 'travel',
  baarish: 'monsoon',
  barish: 'monsoon',
  rain: 'monsoon',
  rainy: 'monsoon',
  purane: 'classic',
  purana: 'classic',
  purani: 'classic',
  retro: 'classic',
  old: 'classic',
  golden: 'classic',
  evergreen: 'classic',
  nostalgia: 'classic',
  throwback: 'classic',
  throwbacks: 'classic',
  classics: 'classic',
  neend: 'sleep',
  sleeping: 'sleep',
  bedtime: 'sleep',
  latenight: 'chill',
  night: 'chill',
  padhai: 'focus',
  study: 'focus',
  studying: 'focus',
  concentration: 'focus',
  coding: 'focus',
  meditation: 'focus',
  dhyan: 'focus',
  yoga: 'focus',
  instrumental: 'focus',
  workout: 'gym',
  running: 'gym',
  cardio: 'gym',
  exercise: 'gym',
  hustle: 'gym',
  pump: 'gym',
  fitness: 'gym',
  feelgood: 'happy',
  upbeat: 'happy',
  energetic: 'party',
  motivational: 'gym',
  motivation: 'gym',
  soothing: 'chill',
  relaxation: 'chill',
  gana: 'songs',
  gaana: 'songs',
  gane: 'songs',
  gaane: 'songs',
  geet: 'songs',
  musics: 'music',
  traks: 'tracks',
  superhit: 'hits',
  superhits: 'hits',
  rap: 'hiphop',
  trap: 'hiphop',
  drill: 'hiphop',
  electronic: 'edm',
  techno: 'edm',
  house: 'edm',
  trance: 'edm',
  dubstep: 'edm',
  synthwave: 'edm',
  afrobeat: 'afrobeats',
  afropop: 'afrobeats',
  reggaeton: 'latin',
  spanish: 'latin',
  soul: 'rnb',
  soft: '',
};

const COLLECTION_WORDS = new Set([
  'songs', 'song', 'music', 'hits', 'hit', 'tracks', 'track', 'playlist',
  'playlists', 'mix', 'mixtape', 'radio', 'station', 'vibes', 'vibe',
  'beats', 'beat', 'anthems', 'bangers', 'banger', 'tunes',
  'tune', 'collection',
]);

const FILLER_WORDS = new Set([
  ...COLLECTION_WORDS,
  'play', 'some', 'me', 'the', 'a', 'an', 'of', 'for', 'to', 'in', 'on',
  'with', 'from', 'and', 'or', 'by', 'type', 'style', 'mode', 'mood', 'ki',
  'ka', 'ke', 'wala', 'wale', 'wali', 'chala', 'do', 'sunao', 'baja', 'list',
  'special', 'only', 'best', 'top', 'all', 'time', 'alltime', 'super', 'good',
  'great', 'nice', 'favorite', 'favourite', 'favorites', 'favourites',
]);

const REGION_MAP: Record<string, VoiceRegion> = {
  hindi: 'hindi',
  bollywood: 'hindi',
  indian: 'hindi',
  desi: 'hindi',
  hindustani: 'hindi',
  urdu: 'hindi',
  punjabi: 'punjabi',
  bhangra: 'punjabi',
  haryanvi: 'haryanvi',
  tamil: 'tamil',
  telugu: 'telugu',
  malayalam: 'malayalam',
  kannada: 'kannada',
  marathi: 'marathi',
  bengali: 'bengali',
  rabindrasangeet: 'bengali',
  bhojpuri: 'bhojpuri',
  gujarati: 'gujarati',
  garba: 'gujarati',
  dandiya: 'gujarati',
  rajasthani: 'rajasthani',
  english: 'english',
  western: 'english',
  hollywood: 'english',
  kpop: 'korean',
  korean: 'korean',
  latin: 'latin',
  afrobeats: 'afrobeats',
};

const INDIAN_ONLY_CUES = new Set([
  'bollywood', 'sukoon', 'dhh', 'ipop', 'sufi', 'ghazal', 'qawwali', 'bhajan',
  'bhakti', 'aarti', 'chalisa', 'mantra', 'kirtan', 'devotional', 'garba',
  'dandiya', 'bhangra', 'rabindrasangeet', 'cokestudio', 'hindustani',
  'carnatic', 'monsoon', 'patriotic', 'bansuri', 'sitar', 'holi',
]);

const ERA_MAP: Record<string, VoiceEra> = {
  modern: 'modern',
  new: 'modern',
  latest: 'modern',
  fresh: 'modern',
  trending: 'modern',
  viral: 'modern',
  current: 'modern',
  today: 'modern',
  todays: 'modern',
  recent: 'modern',
  '2000s': '2000s',
  '90s': '90s',
  '80s': '80s',
  classic: 'classic',
};

const GENRE_MAP: Record<string, VoiceMoodGenre> = {
  pop: 'pop',
  ipop: 'pop',
  bollywood: 'bollywood',
  hiphop: 'hiphop',
  dhh: 'hiphop',
  indie: 'indie',
  alternative: 'indie',
  romance: 'romance',
  sad: 'sad',
  party: 'party',
  dance: 'dance',
  disco: 'dance',
  bhangra: 'dance',
  holi: 'party',
  chill: 'chill',
  sukoon: 'chill',
  lofi: 'lofi',
  gym: 'gym',
  travel: 'travel',
  monsoon: 'monsoon',
  rock: 'rock',
  sufi: 'sufi',
  ghazal: 'ghazal',
  qawwali: 'qawwali',
  classical: 'classical',
  carnatic: 'classical',
  hindustani: 'classical',
  piano: 'classical',
  sitar: 'classical',
  bansuri: 'classical',
  devotional: 'devotional',
  bhajan: 'devotional',
  bhakti: 'devotional',
  aarti: 'devotional',
  mantra: 'devotional',
  kirtan: 'devotional',
  chalisa: 'devotional',
  cokestudio: 'coke_studio',
  fusion: 'coke_studio',
  rnb: 'rnb',
  edm: 'electronic',
  jazz: 'jazz',
  acoustic: 'acoustic',
  folk: 'acoustic',
  guitar: 'acoustic',
  unplugged: 'acoustic',
  sleep: 'sleep',
  focus: 'focus',
  happy: 'happy',
  country: 'country',
  metal: 'metal',
  phonk: 'phonk',
  kpop: 'kpop',
  afrobeats: 'afrobeats',
  latin: 'latin',
  garba: 'dance',
  dandiya: 'dance',
  rabindrasangeet: 'acoustic',
  patriotic: 'patriotic',
};

const DEITY_TERMS = new Set(['ganesh', 'ganpati', 'krishna', 'kanha', 'shiv', 'shiva', 'mahadev', 'hanuman', 'ram', 'sai', 'durga', 'mata', 'devi']);

const UNAMBIGUOUS_SOLO_GENRES = new Set([
  'bollywood', 'punjabi', 'haryanvi', 'tamil', 'telugu', 'malayalam',
  'kannada', 'marathi', 'bengali', 'bhojpuri', 'gujarati', 'rajasthani',
  'bhajan', 'bhakti', 'aarti', 'ghazal', 'qawwali', 'devotional', 'garba',
  'dandiya', 'bhangra', 'sufi', 'lofi', 'afrobeats', 'kpop', 'edm', 'classical',
  'carnatic', 'hindustani', 'phonk', 'jazz', 'ipop', 'dhh', 'cokestudio',
  'rabindrasangeet', 'sukoon', 'synthwave',
]);

const REDDIT_CURATED = (slug: string) => `${'red'}${'dit'}:${slug}`;

const SIMILAR_ARTIST_PATTERNS: readonly RegExp[] = [
  /^(?:play\s+)?(.+?)\s+(?:type|style|vibes?|like|similar)\s+(?:songs?|music|tracks?|hits?|playlist|mix)?$/i,
  /^(?:play\s+)?songs?\s+(?:like|similar\s+to)\s+(.+)$/i,
  /^(?:play\s+)?music\s+(?:like|similar\s+to)\s+(.+)$/i,
];

/** Pre-normalize speech typos and Hinglish/global phrases cleanly. */
export function canonicalizeVoiceGenreQuery(raw: string): string {
  let text = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]+/g, '')
    .replace(/[^\p{L}\p{N}\s&-]+/gu, ' ');

  for (const [pattern, replacement] of PHRASE_REWRITES) {
    text = text.replace(pattern, replacement);
  }

  return text
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => TOKEN_CORRECTIONS[token] ?? token)
    .filter(Boolean)
    .join(' ');
}

function buildHindiPlaylists(era: VoiceEra, genre: VoiceMoodGenre, deity: string): {
  label: string;
  playlistIds: string[];
  curatedIds: string[];
  livePlaylistQuery: string;
  liveSongQuery: string;
} {
  if (genre === 'devotional' || deity) {
    const deityMap: Record<string, string> = {
      ganesh: 'VLRDCLAK5uy_kFbIvQ3qTHwYlgY_Avre9MtDXk2Jw6pKA',
      ganpati: 'VLRDCLAK5uy_kFbIvQ3qTHwYlgY_Avre9MtDXk2Jw6pKA',
      krishna: 'VLRDCLAK5uy_kxopCbV9vQsLvgkV9_ndMAQkEqAcQ6D3I',
      kanha: 'VLRDCLAK5uy_kxopCbV9vQsLvgkV9_ndMAQkEqAcQ6D3I',
      shiv: 'VLRDCLAK5uy_n6_pc7SPVqtuPg_cK3AUxh9AbQP-_Qh-w',
      shiva: 'VLRDCLAK5uy_n6_pc7SPVqtuPg_cK3AUxh9AbQP-_Qh-w',
      mahadev: 'VLRDCLAK5uy_n6_pc7SPVqtuPg_cK3AUxh9AbQP-_Qh-w',
    };
    const specific = deityMap[deity];
    return {
      label: deity ? `${deity[0].toUpperCase()}${deity.slice(1)} Devotional` : 'Hindi Bhajans & Devotional',
      playlistIds: specific ? [specific, 'VLRDCLAK5uy_kOWlAb93ZgAotM-AyWLGAWSkGI2rmpaQQ'] : ['VLRDCLAK5uy_kOWlAb93ZgAotM-AyWLGAWSkGI2rmpaQQ'],
      curatedIds: [REDDIT_CURATED('hi-classical-focus')],
      livePlaylistQuery: deity ? `hindi bhajan ${deity} devotional` : 'hindi bhajan devotional hits',
      liveSongQuery: deity ? `${deity} bhajan aarti` : 'hindi devotional bhajan songs',
    };
  }
  if (genre === 'ghazal' || genre === 'qawwali') {
    return {
      label: genre === 'qawwali' ? 'Qawwali & Sufi' : 'Ghazals & Sukoon',
      playlistIds: genre === 'qawwali'
        ? ['VLRDCLAK5uy_kxUwZ8SiXA0Jn_rLDMeXvKeCSIsh3BZdQ', 'VLRDCLAK5uy_ngT3H4Vu-YMwwjFPt6Ocr3n7j2l-cUAeQ']
        : ['VLRDCLAK5uy_nusa99pjb23HT86uCZf-JW2rjJIGnpp_g', 'VLRDCLAK5uy_n57eAmiGI9wUqfWf1y4W1ezwZS52--hMQ', 'VLRDCLAK5uy_lUmSYUAE42YwpZmrRmLS6rBvfeaZ1y_P4'],
      curatedIds: [REDDIT_CURATED('hi-ghazal')],
      livePlaylistQuery: genre === 'qawwali' ? 'hindi qawwali sufi essentials' : 'hindi ghazal classics sukoon',
      liveSongQuery: genre === 'qawwali' ? 'sufi qawwali hits' : 'jagjit singh ghazal classics',
    };
  }
  if (genre === 'sufi' || genre === 'rock') {
    return {
      label: 'Hindi Rock & Sufi',
      playlistIds: ['VLRDCLAK5uy_ngT3H4Vu-YMwwjFPt6Ocr3n7j2l-cUAeQ', 'VLRDCLAK5uy_kt3gC0XuT4rhFT3nXCLAhprwdQ0xieyYA'],
      curatedIds: [REDDIT_CURATED('hi-rock-sufi'), REDDIT_CURATED('hi-ghazal')],
      livePlaylistQuery: 'bollywood sufi hindi rock anthems',
      liveSongQuery: 'hindi sufi rock hits',
    };
  }
  if (genre === 'classical') {
    return {
      label: 'Indian Classical & Ragas',
      playlistIds: ['VLRDCLAK5uy_lyuGyT2hcVaZaLltpUTw-2zy-9Jz0nTlY', 'VLRDCLAK5uy_murC0oAfy4tQ2gHwzCkSI_0S_2eTOy86I', 'VLRDCLAK5uy_lF07eovh3QqogJOzSZpttBugAz3XZ4Ffc'],
      curatedIds: [REDDIT_CURATED('hi-classical-focus')],
      livePlaylistQuery: 'hindustani indian classical ragas',
      liveSongQuery: 'indian classical instrumental ragas',
    };
  }
  if (genre === 'coke_studio') {
    return {
      label: 'Coke Studio & Indian Fusion',
      playlistIds: ['VLRDCLAK5uy_lZvqsPgEIfoTyKXtgBEQbR0h9a6dsl0u0'],
      curatedIds: [REDDIT_CURATED('hi-rock-sufi'), REDDIT_CURATED('hi-chill-sukoon')],
      livePlaylistQuery: 'coke studio india unplugged fusion',
      liveSongQuery: 'coke studio india hits',
    };
  }
  if (genre === 'patriotic') {
    return {
      label: 'Desh Bhakti & Patriotic',
      playlistIds: ['VLRDCLAK5uy_nbla9IlAw2OQmPRxOiBYdAl_jtWLDPH9Y'],
      curatedIds: [REDDIT_CURATED('hi-gym-bollywood')],
      livePlaylistQuery: 'desh bhakti patriotic hindi hits',
      liveSongQuery: 'desh bhakti hindi songs',
    };
  }
  if (genre === 'hiphop') {
    return {
      label: era === 'modern' ? 'Modern Desi Hip-Hop' : 'Desi Hip-Hop',
      playlistIds: era === 'modern'
        ? ['VLRDCLAK5uy_l4N0qzkcT4UVOcB9cg6JzsB3xj7StFf-A', 'VLRDCLAK5uy_lkfuM4Tjwc_1D3cyzECzM2TjcjWj0AZ5k', 'VLRDCLAK5uy_nASi5xj4ufYXfuP-8aBUpohNZ4CnMqdIA']
        : ['VLRDCLAK5uy_nASi5xj4ufYXfuP-8aBUpohNZ4CnMqdIA', 'VLRDCLAK5uy_l4N0qzkcT4UVOcB9cg6JzsB3xj7StFf-A'],
      curatedIds: [REDDIT_CURATED('hi-gym-dhh')],
      livePlaylistQuery: 'desi hip hop hindi rap essentials',
      liveSongQuery: era === 'modern' ? 'latest desi hip hop hindi rap 2025' : 'desi hip hop hindi rap hits',
    };
  }
  if (genre === 'indie') {
    return {
      label: era === 'modern' ? 'New Indian Indie' : 'Indian Indie',
      playlistIds: era === 'modern'
        ? ['VLRDCLAK5uy_kd23PxquL2iXbkeksbflKMaJ2VBhgwjuk', 'VLRDCLAK5uy_kwmNQ6C3BXrVOcih6fGljxeeekGrzjTtE', 'VLRDCLAK5uy_lE0yLj4nuJ--AIHE67gUQdKmfpdkTKNFk']
        : ['VLRDCLAK5uy_kwmNQ6C3BXrVOcih6fGljxeeekGrzjTtE', 'VLRDCLAK5uy_nO9nYxthXmN7mnquoiR7KUERIIe0-nIaE'],
      curatedIds: [REDDIT_CURATED('hi-indie'), REDDIT_CURATED('hi-chill-sukoon')],
      livePlaylistQuery: 'indian indie hindi hits',
      liveSongQuery: 'indian indie hindi songs anuv jain',
    };
  }
  if (genre === 'pop' && era !== '90s' && era !== 'classic') {
    return {
      label: 'Modern Indian Pop',
      playlistIds: ['VLRDCLAK5uy_k66J6mE65JgdE4zoeNSzmw_16JB_ueINE', 'VLRDCLAK5uy_lj-zBExVYl7YN_NxXboDIh4A-wKGfgzNY', 'VLRDCLAK5uy_mFH-GabWVIQ24xykDB8u3QI5FfT9Xdjsw'],
      curatedIds: [REDDIT_CURATED('hi-bollywood'), REDDIT_CURATED('hi-indie')],
      livePlaylistQuery: 'new indian pop ipop hits',
      liveSongQuery: 'latest indian pop hindi hits',
    };
  }
  if (genre === 'romance') {
    if (era === '90s' || era === '80s' || era === 'classic') {
      return {
        label: '90s Bollywood Romance',
        playlistIds: ['VLRDCLAK5uy_lnm4v4arFrmL63NUzIdoXJe-E7G4_sriU', 'VLRDCLAK5uy_mLJf8i5vYsqR7oTk6CNO4Ge49J3OU4sRs'],
        curatedIds: [REDDIT_CURATED('hi-throwbacks'), REDDIT_CURATED('hi-romance')],
        livePlaylistQuery: '90s bollywood romantic hindi classics',
        liveSongQuery: '90s bollywood romantic hindi songs',
      };
    }
    return {
      label: era === 'modern' ? 'Modern Hindi Romance' : 'Bollywood Romance',
      playlistIds: era === 'modern'
        ? ['VLRDCLAK5uy_kvB-Tek1AZcCVmlbyA8iDfBgD4hPxgec8', 'VLRDCLAK5uy_nvuvhmyPOP2y3L7hx-QYL7ABCl2E1amQQ', 'VLRDCLAK5uy_mypHeJ-B5f7-OgrxJcXeiHSotjIJ_UDhQ']
        : ['VLRDCLAK5uy_mypHeJ-B5f7-OgrxJcXeiHSotjIJ_UDhQ', 'VLRDCLAK5uy_miAacfMxVybbt7ketqqnPPbH9LDn1TavU', 'VLRDCLAK5uy_mgEm8q7vw-VJ8DeKUOCZqKgileRj9GnQ4'],
      curatedIds: [REDDIT_CURATED('hi-romance'), REDDIT_CURATED('hi-chill-sukoon')],
      livePlaylistQuery: era === 'modern' ? 'latest bollywood romance i-pop love' : 'bollywood romantic hindi hitlist',
      liveSongQuery: era === 'modern' ? 'latest hindi romantic love songs' : 'bollywood romantic hindi songs',
    };
  }
  if (genre === 'sad') {
    return {
      label: 'Hindi Heartbreak & Sad',
      playlistIds: ['VLRDCLAK5uy_kCO40RkB9MzrBJF8p6uDcMP7tq2SUmrOE', 'VLRDCLAK5uy_le5uB3137WE9n3TxANc_r8T3YM8QJlUvo'],
      curatedIds: [REDDIT_CURATED('hi-sad'), REDDIT_CURATED('hi-chill-sukoon')],
      livePlaylistQuery: era === 'modern' ? 'latest hindi sad breakup songs' : 'bollywood heartbreak sad hindi hits',
      liveSongQuery: era === 'modern' ? 'latest sad hindi songs arijit' : 'hindi sad heartbreak songs',
    };
  }
  if (genre === 'lofi' || genre === 'chill' || genre === 'acoustic' || genre === 'sleep') {
    if (era === '90s' || era === 'classic') {
      return {
        label: '90s Chill Bollywood',
        playlistIds: ['VLRDCLAK5uy_lHpBhjR3PefMmM-_sCM4cWOY6AcpxtCIk', 'VLRDCLAK5uy_krbBs7P2iEb30IODyVbiOXWyhZtAIX9Uk'],
        curatedIds: [REDDIT_CURATED('hi-lofi'), REDDIT_CURATED('hi-chill-sukoon')],
        livePlaylistQuery: '90s chill bollywood unplugged',
        liveSongQuery: '90s chill hindi unplugged songs',
      };
    }
    return {
      label: genre === 'lofi' ? 'Bollywood Lo-Fi & Sukoon' : 'Hindi Chill & Unplugged',
      playlistIds: genre === 'lofi'
        ? ['VLRDCLAK5uy_n41V9iqmjro6caBDuDD1E4eWs5yTb5_OY', 'VLRDCLAK5uy_krbBs7P2iEb30IODyVbiOXWyhZtAIX9Uk']
        : ['VLRDCLAK5uy_krbBs7P2iEb30IODyVbiOXWyhZtAIX9Uk', 'VLRDCLAK5uy_m-0Smqj6g-W6yGkNSxxDsFrLpr38gV920', 'VLRDCLAK5uy_n41V9iqmjro6caBDuDD1E4eWs5yTb5_OY'],
      curatedIds: [REDDIT_CURATED('hi-chill-sukoon'), REDDIT_CURATED('hi-lofi')],
      livePlaylistQuery: genre === 'lofi' ? 'bollywood lofi chill sukoon' : 'hindi chill unplugged sukoon',
      liveSongQuery: genre === 'lofi' ? 'bollywood lofi chill songs' : 'hindi sukoon acoustic unplugged songs',
    };
  }
  if (genre === 'party' || genre === 'dance') {
    const eraId = era === '90s'
      ? 'VLRDCLAK5uy_kiDNaS5nAXxdzsqFElFKKKs0GUEFJE26w'
      : era === '2000s'
        ? 'VLRDCLAK5uy_nWw3L1vcgAaz_YeU70VZkhHeomK4IBUBo'
        : 'VLRDCLAK5uy_l_Bj8rMsjkhFMMs-eLrA17_zjr9r6g_Eg';
    return {
      label: era === '90s' ? '90s Bollywood Dance' : 'Bollywood Party & Dance',
      playlistIds: [eraId, 'VLRDCLAK5uy_kjNBBWqyQ_Cy14B0P4xrcKgd39CRjXXKk', 'VLRDCLAK5uy_m1SfwuulEBVcweY5bCV8jJ6ZCn8M2gKGM'],
      curatedIds: [REDDIT_CURATED('hi-party')],
      livePlaylistQuery: era === 'modern' ? 'latest bollywood party dance hits' : 'bollywood wedding dance party hits',
      liveSongQuery: era === 'modern' ? 'latest bollywood party dance songs' : 'bollywood party dance hits',
    };
  }
  if (genre === 'gym') {
    return {
      label: 'Bollywood & Desi Workout',
      playlistIds: ['VLRDCLAK5uy_nJIH9Mrb-eRty60BaNZKiXq3VzldvD5ww', 'VLRDCLAK5uy_k8jOtApFm8GvDPerBiJwOLRi7f1jVI9WE', 'VLRDCLAK5uy_mruFWTU7l64ssbyo1_xs90DthXP3qbSbg'],
      curatedIds: [REDDIT_CURATED('hi-gym-bollywood'), REDDIT_CURATED('hi-gym-dhh')],
      livePlaylistQuery: 'bollywood desi gym workout hits',
      liveSongQuery: 'bollywood hindi gym workout songs',
    };
  }
  if (genre === 'travel' || genre === 'monsoon' || genre === 'happy') {
    return {
      label: genre === 'monsoon' ? 'Monsoon & Highway Drive' : 'Hindi Travel & Feel Good',
      playlistIds: era === '90s'
        ? ['VLRDCLAK5uy_mxqgyPRK9n6mflkAhpQAXpebl2Y9E4atM', 'VLRDCLAK5uy_l8ohbe556smHVTBGt3YcKCsrablXt_BXk']
        : ['VLRDCLAK5uy_l8ohbe556smHVTBGt3YcKCsrablXt_BXk', 'VLRDCLAK5uy_nbla9IlAw2OQmPRxOiBYdAl_jtWLDPH9Y', 'VLRDCLAK5uy_k9HcddP6GLGC2jKjAp9wSVu3G_T73UYSw'],
      curatedIds: [REDDIT_CURATED('hi-travel')],
      livePlaylistQuery: genre === 'monsoon' ? 'hindi monsoon rain drive hits' : 'hindi long drive travel feel good',
      liveSongQuery: genre === 'monsoon' ? 'hindi baarish monsoon songs' : 'hindi road trip drive songs',
    };
  }
  if (era === 'modern') {
    return {
      label: 'Modern Hindi Hits',
      playlistIds: [
        'VLRDCLAK5uy_nNhhgRET3NcJ4SJBvqhAIJ6t7vjsQYowc',
        'VLRDCLAK5uy_kt5FBmiCq0yT_X7QzsgBzT0QzoWZ-6UwI',
        'VLRDCLAK5uy_n9Fbdw7e6ap-98_A-8JYBmPv64v-Uaq1g',
        'VLRDCLAK5uy_k66J6mE65JgdE4zoeNSzmw_16JB_ueINE',
      ],
      curatedIds: [REDDIT_CURATED('hi-bollywood'), REDDIT_CURATED('hi-indie')],
      livePlaylistQuery: 'new music hindi latest bollywood hits',
      liveSongQuery: 'latest new hindi bollywood hit songs',
    };
  }
  if (era === '90s' || era === '80s' || era === 'classic') {
    return {
      label: era === '80s' ? 'Classic Retro Hindi' : '90s & Retro Bollywood',
      playlistIds: ['VLRDCLAK5uy_mLJf8i5vYsqR7oTk6CNO4Ge49J3OU4sRs', 'VLRDCLAK5uy_lnm4v4arFrmL63NUzIdoXJe-E7G4_sriU', 'VLRDCLAK5uy_mxqgyPRK9n6mflkAhpQAXpebl2Y9E4atM'],
      curatedIds: [REDDIT_CURATED('hi-throwbacks')],
      livePlaylistQuery: era === '80s' ? 'old hindi retro classics 70s 80s' : '90s evergreen bollywood hits',
      liveSongQuery: era === '80s' ? 'kishore kumar lata classic hindi hits' : '90s old bollywood classic hindi songs',
    };
  }
  if (era === '2000s') {
    return {
      label: '2000s Bollywood Hits',
      playlistIds: ['VLRDCLAK5uy_n3kVkZJY_aKwLj0MeUHQZKZ_dw1cQ44HM', 'VLRDCLAK5uy_nWw3L1vcgAaz_YeU70VZkhHeomK4IBUBo'],
      curatedIds: [REDDIT_CURATED('hi-throwbacks')],
      livePlaylistQuery: '2000s 00s bollywood hindi hits',
      liveSongQuery: '2000s bollywood hindi hit songs',
    };
  }
  return {
    label: 'Bollywood & Hindi Hits',
    playlistIds: ['VLRDCLAK5uy_n9Fbdw7e6ap-98_A-8JYBmPv64v-Uaq1g', 'VLRDCLAK5uy_lhIiKLMQM6_gokxx581SC-xQBSfJm9gqc', 'VLRDCLAK5uy_krbBs7P2iEb30IODyVbiOXWyhZtAIX9Uk'],
    curatedIds: [REDDIT_CURATED('hi-bollywood')],
    livePlaylistQuery: 'bollywood hitlist hindi essentials',
    liveSongQuery: 'popular hindi bollywood songs',
  };
}

function buildPunjabiPlaylists(era: VoiceEra, genre: VoiceMoodGenre): {
  label: string;
  playlistIds: string[];
  curatedIds: string[];
  livePlaylistQuery: string;
  liveSongQuery: string;
} {
  if (genre === 'sad') {
    return {
      label: 'Punjabi Sad & Heartbreak',
      playlistIds: ['VLRDCLAK5uy_nPA2dRGnLrSkGeZi-MvxC4QOBucg7_bOE', 'VLRDCLAK5uy_lqqH13Ywz2oERWBjrZeh8uz6zmKJgd3Rc'],
      curatedIds: [REDDIT_CURATED('hi-punjabi'), REDDIT_CURATED('hi-sad')],
      livePlaylistQuery: 'punjabi heartbreak sad songs',
      liveSongQuery: 'sad punjabi songs',
    };
  }
  if (genre === 'chill' || genre === 'romance' || genre === 'lofi') {
    return {
      label: 'Punjabi Chill & Romance',
      playlistIds: ['VLRDCLAK5uy_lMp1rcnDS35Svog3T6BMJg2Nvw44AjsJY', 'VLRDCLAK5uy_lw3Wo_6JX3tDi4b6YExttWA7mqdi3drXA'],
      curatedIds: [REDDIT_CURATED('hi-punjabi')],
      livePlaylistQuery: 'relaxing punjabi love romantic songs',
      liveSongQuery: 'romantic chill punjabi songs',
    };
  }
  if (genre === 'gym' || genre === 'hiphop') {
    return {
      label: 'Punjabi Hip-Hop & Workout',
      playlistIds: ['VLRDCLAK5uy_k5OicslPLzEMgpcyeTgam0J1rvvt0h6Ys', 'VLRDCLAK5uy_mfZNbqLGOHWAFPeZiSfKN5x1d6sfOW_VI', 'VLRDCLAK5uy_kuo_NioExeUmw07dFf8BzQ64DFFTlgE7Q'],
      curatedIds: [REDDIT_CURATED('hi-punjabi'), REDDIT_CURATED('hi-gym-dhh')],
      livePlaylistQuery: 'punjabi hip hop workout hits',
      liveSongQuery: 'punjabi hip hop songs karan aujla diljit',
    };
  }
  if (genre === 'party' || genre === 'dance' || era === '2000s') {
    return {
      label: 'Punjabi Party & Bhangra',
      playlistIds: ['VLRDCLAK5uy_kuo_NioExeUmw07dFf8BzQ64DFFTlgE7Q', 'VLRDCLAK5uy_l1tvprsrxf2EDE9pHKetlLGn8yq7XSECo'],
      curatedIds: [REDDIT_CURATED('hi-punjabi'), REDDIT_CURATED('hi-party')],
      livePlaylistQuery: 'punjabi party bhangra dance hits',
      liveSongQuery: 'punjabi party dance songs',
    };
  }
  return {
    label: era === 'modern' ? 'Modern Punjabi Hits' : 'Punjabi Essentials',
    playlistIds: ['VLRDCLAK5uy_lw3Wo_6JX3tDi4b6YExttWA7mqdi3drXA', 'VLRDCLAK5uy_kuo_NioExeUmw07dFf8BzQ64DFFTlgE7Q'],
    curatedIds: [REDDIT_CURATED('hi-punjabi')],
    livePlaylistQuery: era === 'modern' ? 'new punjabi hits latest songs' : 'punjabi essentials iconic hits',
    liveSongQuery: era === 'modern' ? 'latest new punjabi hit songs' : 'punjabi hit songs',
  };
}

function buildEnglishPlaylists(region: VoiceRegion, era: VoiceEra, genre: VoiceMoodGenre, canonical: string): {
  label: string;
  playlistIds: string[];
  curatedIds: string[];
  livePlaylistQuery: string;
  liveSongQuery: string;
} {
  if (region === 'korean' || genre === 'kpop') {
    return {
      label: 'K-Pop Hits',
      playlistIds: [],
      curatedIds: [],
      livePlaylistQuery: era === 'modern' ? 'new kpop hotlist 2026' : 'kpop essentials hits',
      liveSongQuery: 'kpop hit songs',
    };
  }
  if (region === 'afrobeats' || genre === 'afrobeats') {
    return {
      label: 'Afrobeats Now',
      playlistIds: ['VLRDCLAK5uy_kmq8ZD0NbHbKkZZ6frtlEjd8khfeZrAd0', 'VLRDCLAK5uy_nEnpCM6rHJYEPKumrMpR8HJaRCww_vr5U'],
      curatedIds: [],
      livePlaylistQuery: 'afrobeats hits party now',
      liveSongQuery: 'afrobeats hit songs',
    };
  }
  if (region === 'latin' || genre === 'latin') {
    return {
      label: 'Latin & Reggaeton Hits',
      playlistIds: [],
      curatedIds: [],
      livePlaylistQuery: 'latin reggaeton hits today',
      liveSongQuery: 'latin reggaeton hit songs',
    };
  }
  if (genre === 'hiphop') {
    return {
      label: era === '90s' || era === 'classic' ? 'Hip-Hop Classics' : 'Hip-Hop & Rap Hits',
      playlistIds: era === '90s' || era === 'classic'
        ? ['VLRDCLAK5uy_kP2172rQNb3KFXz880xp6M98R_ME5CIKA', 'VLRDCLAK5uy_lVm93MPGWY2gMYbeUHn2Y5HnRNRzMbQfM']
        : ['VLRDCLAK5uy_lBGRuQnsG37Akr1CY4SxL0VWFbPrbO4gs', 'VLRDCLAK5uy_k1VVBVsS6pu1pVkYZK2B0EWic3i4j_TY4', 'VLRDCLAK5uy_mVTPKuxOCw9lTge4lfOCcFyzG5S6Xllp4'],
      curatedIds: [REDDIT_CURATED('en-hiphop'), REDDIT_CURATED('en-gym-hype')],
      livePlaylistQuery: era === 'classic' ? '90s hip hop rap classics' : 'todays hip hop rap hits',
      liveSongQuery: era === 'classic' ? '90s classic hip hop songs' : 'latest hip hop rap songs',
    };
  }
  if (genre === 'rnb') {
    return {
      label: era === '90s' ? '90s R&B' : 'Modern R&B & Soul',
      playlistIds: era === '90s'
        ? ['VLRDCLAK5uy_ne3DJMol0EVIfwcuZnx2hQak0q6EbeBlY', 'VLRDCLAK5uy_kBx-sjelcdmAxRchYQcbAMna5ZWfz3qw8']
        : ['VLRDCLAK5uy_nGZRi-an-ruqiZlNJSGhCDHucdp2FBNfI', 'VLRDCLAK5uy_mX4JK0m7lhZ8Egv1E7bbXox_e0k6rGejo'],
      curatedIds: [REDDIT_CURATED('en-rnb')],
      livePlaylistQuery: era === 'modern' ? 'new r&b soul hits' : 'r&b essentials chill',
      liveSongQuery: era === 'modern' ? 'new rnb soul songs' : 'rnb soul hits',
    };
  }
  if (genre === 'indie') {
    return {
      label: 'Indie & Alternative',
      playlistIds: era === '90s'
        ? ['VLRDCLAK5uy_nDr_XE0yMia3wba_v4QN4OlDUoOVxwsGY']
        : ['VLRDCLAK5uy_mA3uToE28jqsXw85IA7hwbrQP4HDoKDBM', 'VLRDCLAK5uy_m0Nsi5Jnn_g6qbvc7fywPRhEv1qN0PcMM', 'VLRDCLAK5uy_k0KkqT3D_36qFNHE9rq_Iz8VT-ZV7Jt0o'],
      curatedIds: [REDDIT_CURATED('en-indie')],
      livePlaylistQuery: 'indie alternative modern hits',
      liveSongQuery: 'modern indie alternative hits',
    };
  }
  if (genre === 'rock' || genre === 'metal') {
    return {
      label: genre === 'metal' ? 'Heavy Metal' : era === 'modern' ? 'Modern Rock' : 'Rock Classics',
      playlistIds: genre === 'metal'
        ? ['VLRDCLAK5uy_lFuA--WIEukXUJ93HkgnVOv0Bs02c_O4g', 'VLRDCLAK5uy_lzB6nj0ob7hek-ioXrT29KKMrjqyTDN5w']
        : era === 'modern'
          ? ['VLRDCLAK5uy_nCM1qVE5wxDwTsQFaLSReFt1fNEeHdvNE', 'VLRDCLAK5uy_l3PeyHeqJh1dR78WjfsMJwRHJx9ofMvvc']
          : ['VLRDCLAK5uy_nZiG9ehz_MQoWQxY5yElsLHCcG0tv9PRg', 'VLRDCLAK5uy_lWy02cQBnTVTlwuRauaGKeUDH3L6PXNxI'],
      curatedIds: [REDDIT_CURATED('en-rock')],
      livePlaylistQuery: genre === 'metal' ? 'heavy metal rock hits' : era === 'modern' ? 'new rock hits' : 'classic rock greatest hits',
      liveSongQuery: genre === 'metal' ? 'heavy metal songs' : era === 'modern' ? 'modern rock hits' : 'classic rock songs',
    };
  }
  if (genre === 'electronic' || genre === 'dance' || genre === 'party') {
    return {
      label: genre === 'electronic' ? 'Electronic & House' : 'Party & Dance Hits',
      playlistIds: genre === 'electronic'
        ? ['VLRDCLAK5uy_n64_P7t3MmbTu7jziSk48DL-oRWO98CPE', 'VLRDCLAK5uy_kLWIr9gv1XLlPbaDS965-Db4TrBoUTxQ8', 'VLRDCLAK5uy_kHSavu4ofFfVIOzsA_wa4SuMS3dc76TYQ']
        : ['VLRDCLAK5uy_mkXiaMATud8GJQ3aX7f0nCeCqvehA9wTQ', 'VLRDCLAK5uy_k6PkYWus1Mt-aKrbb0Ne8SkA2BgAk1Yy4', 'VLRDCLAK5uy_nfs_t4FUu00E5ED6lveEBBX1VMYe1mFjk'],
      curatedIds: [genre === 'electronic' ? REDDIT_CURATED('en-electronic') : REDDIT_CURATED('en-party')],
      livePlaylistQuery: genre === 'electronic' ? 'electronic house techno hits' : 'dance party hits club',
      liveSongQuery: genre === 'electronic' ? 'electronic house edm songs' : 'dance party club hits',
    };
  }
  if (genre === 'lofi' || genre === 'focus' || genre === 'sleep') {
    return {
      label: genre === 'sleep' ? 'Deep Sleep & Calm' : genre === 'lofi' ? 'Lo-Fi Beats' : 'Focus & Study',
      playlistIds: genre === 'sleep'
        ? ['VLRDCLAK5uy_lbcexX19-ShfMgzXpxayVFh_9l4Dml-kg', 'VLRDCLAK5uy_k83Q0BJ_yGLX2nTNKxOXb3BP3Pb7uMIN0']
        : genre === 'lofi'
          ? ['VLRDCLAK5uy_kb7EBi6y3GrtJri4_ZH56Ms786DFEimbM', 'VLRDCLAK5uy_lRr70m6uTvLpxAG3G6Yuc41cJBIXODAws', 'VLRDCLAK5uy_nZJzoZEBYRptA2XXskbxGTvKkevapT_F4']
          : ['VLRDCLAK5uy_nIQ-vZjrOsAAHK2SNZZO7mJ0e1yak6baE', 'VLRDCLAK5uy_lX29m3FBic7gGpiZ_4hhJWAzLu4Sz6OME', 'VLRDCLAK5uy_n9hGvSNdO2TpX8jJuiThvnfrfIi1qNRnY'],
      curatedIds: [genre === 'sleep' ? REDDIT_CURATED('en-sleep') : genre === 'lofi' ? REDDIT_CURATED('en-lofi-focus') : REDDIT_CURATED('en-focus')],
      livePlaylistQuery: genre === 'lofi' ? 'lofi beats study chillhop' : 'focus study instrumental ambient',
      liveSongQuery: genre === 'lofi' ? 'lofi hip hop study beats' : 'ambient focus instrumental music',
    };
  }
  if (genre === 'chill' || genre === 'travel' || genre === 'monsoon') {
    const isNightDrive = genre === 'travel' && canonical.includes('chill');
    return {
      label: genre === 'travel' ? 'Road Trip & Late Drive' : 'Chill Vibes',
      playlistIds: genre === 'travel'
        ? isNightDrive
          ? ['VLRDCLAK5uy_mYa86YJNGqE4Jl5jG7DZP9NKdflw0hQL0', 'VLRDCLAK5uy_k7ceS3D1oUtYgw66zIF2sPV8rU29_7ZY8']
          : ['VLRDCLAK5uy_k7ceS3D1oUtYgw66zIF2sPV8rU29_7ZY8', 'VLRDCLAK5uy_mYa86YJNGqE4Jl5jG7DZP9NKdflw0hQL0']
        : ['VLRDCLAK5uy_mYa86YJNGqE4Jl5jG7DZP9NKdflw0hQL0', 'VLRDCLAK5uy_kuj0ZF7ijSaRt3ZlJ3iv2YOWBjp9zyF1Q'],
      curatedIds: [genre === 'travel' ? REDDIT_CURATED('en-travel') : REDDIT_CURATED('en-chill-drive')],
      livePlaylistQuery: genre === 'travel' ? 'late night drive road trip hits' : 'chill indie coffee shop vibes',
      liveSongQuery: genre === 'travel' ? 'late night drive songs' : 'chill vibes songs',
    };
  }
  if (genre === 'happy') {
    return {
      label: 'Feel-Good Pop Hits',
      playlistIds: ['VLRDCLAK5uy_l5vsK_hF93SboJt2sqZ94fLp-aE8aO9Tw', 'VLRDCLAK5uy_kY7Uomg8uSGAGuvMIKc3HsVg_ipocKTrE'],
      curatedIds: [REDDIT_CURATED('en-trending')],
      livePlaylistQuery: 'feel good happiest pop hits',
      liveSongQuery: 'feel good happy pop songs',
    };
  }
  if (genre === 'romance') {
    return {
      label: 'Love & Romance',
      playlistIds: ['VLRDCLAK5uy_kW-moSFMAFOKAIVYn9IDrZKWEJA3cP9UU', 'VLRDCLAK5uy_np-ufHI4pLUbNNW8NVYznT2qZp3the3_o'],
      curatedIds: [REDDIT_CURATED('en-romance')],
      livePlaylistQuery: 'love songs romance classics',
      liveSongQuery: 'romantic love songs',
    };
  }
  if (genre === 'sad') {
    return {
      label: 'Sad & Heartbreak',
      playlistIds: ['VLRDCLAK5uy_nRFKmL13urbE-A89oJfnt1-u1hfiCLriA', 'VLRDCLAK5uy_lp8LtelM9GiSwRFGGQjctKaGoHcrgQVEU'],
      curatedIds: [REDDIT_CURATED('en-sad')],
      livePlaylistQuery: 'sad songs heartbreak acoustic',
      liveSongQuery: 'sad heartbreak songs',
    };
  }
  if (genre === 'gym') {
    return {
      label: 'Gym & Workout',
      playlistIds: ['VLRDCLAK5uy_mcd5hbKGTuwPRREfC4-0foufnfjx90hrg', 'VLRDCLAK5uy_kPqJ_FiGk-lbXtgM4IF42uokskSJZiVTI', 'VLRDCLAK5uy_k1VVBVsS6pu1pVkYZK2B0EWic3i4j_TY4'],
      curatedIds: [REDDIT_CURATED('en-gym-lift'), REDDIT_CURATED('en-gym-hype')],
      livePlaylistQuery: 'hiit workout gym hype anthems',
      liveSongQuery: 'gym workout motivation songs',
    };
  }
  if (genre === 'jazz' || genre === 'classical' || genre === 'acoustic') {
    const curatedMap = {
      jazz: REDDIT_CURATED('en-jazz'),
      classical: REDDIT_CURATED('en-classical'),
      acoustic: REDDIT_CURATED('en-acoustic'),
    };
    const plMap = {
      jazz: ['VLRDCLAK5uy_m7EF_vYZXBhXNuduyXmhT00DYapc8cobs', 'VLRDCLAK5uy_n2cq0PxECLzVblC6NOorWjaCtF5NwXJT4'],
      classical: ['VLRDCLAK5uy_kmK1aMjb7sJ6eWV95Co02JwJJmdi0z05M', 'VLRDCLAK5uy_n9hGvSNdO2TpX8jJuiThvnfrfIi1qNRnY'],
      acoustic: ['VLRDCLAK5uy_kluqSMlnog1GDp3fK-kzf787f9DMW8LB0', 'VLRDCLAK5uy_mkPdnadBmgXk28mbGxm_5uGeKvHrec208'],
    };
    return {
      label: genre === 'jazz' ? 'Jazz Essentials' : genre === 'classical' ? 'Classical Masterworks' : 'Acoustic Unplugged',
      playlistIds: plMap[genre],
      curatedIds: [curatedMap[genre]],
      livePlaylistQuery: `${genre} essentials classics`,
      liveSongQuery: `${genre} essential music`,
    };
  }
  if (genre === 'phonk' || genre === 'country') {
    return {
      label: genre === 'phonk' ? 'Phonk & Drift' : 'Country Hits',
      playlistIds: genre === 'country' ? ['VLRDCLAK5uy_nQxlZPgHIHqeehQYGFbmuFe4jGUuUJwoc'] : [],
      curatedIds: [],
      livePlaylistQuery: genre === 'phonk' ? 'phonk drift gym' : 'country love hits',
      liveSongQuery: genre === 'phonk' ? 'drift phonk music' : 'country hit songs',
    };
  }
  if (era === '90s' || era === '2000s' || era === '80s' || era === 'classic') {
    return {
      label: `${era === 'classic' ? 'Throwback' : era.toUpperCase()} Hits`,
      playlistIds: era === '90s'
        ? ['VLRDCLAK5uy_nQkPLhMF6chdzKSlWdX8NHMrLVpdci-eU']
        : era === '2000s'
          ? ['VLRDCLAK5uy_l2pHac-aawJYLcesgTf67gaKU-B9ekk1o']
          : ['VLRDCLAK5uy_l9zGPtwEeIpwVXtBZ216yRhklsre5bbOM', 'VLRDCLAK5uy_nQkPLhMF6chdzKSlWdX8NHMrLVpdci-eU'],
      curatedIds: [REDDIT_CURATED('en-throwbacks')],
      livePlaylistQuery: `${era === 'classic' ? 'classic throwback' : era} pop rock hits`,
      liveSongQuery: `${era === 'classic' ? 'classic throwback' : era} hit songs`,
    };
  }
  return {
    label: era === 'modern' ? 'Modern Pop Hits' : 'Trending Hits',
    playlistIds: era === 'modern'
      ? ['VLRDCLAK5uy_mtKQttdFDfL4DPBvYpUhevav962eQbmgM', 'VLRDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs', 'VLRDCLAK5uy_npj3EI5VV_uv_GdeeNgVpsGe5n_9YwzoI']
      : ['VLRDCLAK5uy_nmS3YoxSwVVQk9lEQJ0UX4ZCjXsW_psU8', 'VLRDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs'],
    curatedIds: [REDDIT_CURATED('en-trending')],
    livePlaylistQuery: era === 'modern' ? 'pop hits today hotlist' : 'pop biggest hits hotlist',
    liveSongQuery: era === 'modern' ? 'latest new pop hit songs' : 'popular pop hit songs',
  };
}

function buildRegionalIndianPlaylists(
  region: Exclude<VoiceRegion, 'hindi' | 'punjabi' | 'english' | 'korean' | 'latin' | 'afrobeats' | 'unspecified'>,
  era: VoiceEra,
  genre: VoiceMoodGenre
): {
  label: string;
  playlistIds: string[];
  curatedIds: string[];
  livePlaylistQuery: string;
  liveSongQuery: string;
} {
  const titleName = `${region[0].toUpperCase()}${region.slice(1)}`;
  const moodWord = genre !== 'unspecified' ? genre : '';
  const eraWord = era === 'modern' ? 'latest new' : era !== 'unspecified' ? era : 'hit';
  const suffix = [eraWord, region, moodWord].filter(Boolean).join(' ');
  const isGarba = genre === 'dance' && region === 'gujarati';
  return {
    label: `${era === 'modern' ? 'Modern ' : ''}${titleName} ${moodWord ? `${moodWord[0].toUpperCase()}${moodWord.slice(1)}` : 'Hits'}`.trim(),
    playlistIds: region === 'haryanvi' ? ['VLRDCLAK5uy_n-I3VEF7u92CpUknwwVvWy9iLuGq1P9I4'] : [],
    curatedIds: [],
    livePlaylistQuery: isGarba ? 'gujarati garba dandiya hits' : `${suffix} hits`,
    liveSongQuery: isGarba ? 'gujarati garba hit songs' : `${suffix} songs`,
  };
}

/**
 * Detect whether a spoken or typed query is asking for a genre, mood, era, region,
 * or "artist type songs" station rather than a specific track title.
 * Returns null for exact track/artist queries like "Kesariya", "Play Date", or "Party Rock Anthem".
 */
export function resolveGenreVoiceIntent(
  rawQuery: string,
  options?: { defaultRegion?: MusicRegion }
): VoiceGenreIntent | null {
  if (typeof rawQuery !== 'string' || !rawQuery.trim()) return null;

  for (const pattern of SIMILAR_ARTIST_PATTERNS) {
    const match = rawQuery.trim().match(pattern);
    const artistRaw = match?.[1]?.trim();
    if (artistRaw && artistRaw.length >= 2) {
      const artistCanon = canonicalizeVoiceGenreQuery(artistRaw);
      const artistTokens = artistCanon.split(' ').filter((t) => !FILLER_WORDS.has(t));
      const allGenreWords = artistTokens.length > 0 && artistTokens.every((t) => REGION_MAP[t] || ERA_MAP[t] || GENRE_MAP[t]);
      if (!allGenreWords) {
        return {
          kind: 'similar_artist',
          label: `${artistRaw} Mix`,
          normalizedQuery: artistRaw,
          region: 'unspecified',
          era: 'unspecified',
          genre: 'unspecified',
          playlistIds: [],
          curatedIds: [],
          livePlaylistQuery: `${artistRaw} radio mix`,
          liveSongQuery: artistRaw,
          vaultTerms: artistRaw.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4),
          artistQuery: artistRaw,
        };
      }
    }
  }

  const canonical = canonicalizeVoiceGenreQuery(rawQuery);
  if (!canonical) return null;

  const tokens = canonical.split(' ').filter(Boolean);
  let hasCollectionCue = false;
  let region: VoiceRegion = 'unspecified';
  let era: VoiceEra = 'unspecified';
  let genre: VoiceMoodGenre = 'unspecified';
  let deity = '';
  let indianCue = false;
  let unmatchedCount = 0;

  for (const token of tokens) {
    if (COLLECTION_WORDS.has(token)) hasCollectionCue = true;
    const matchedRegion = REGION_MAP[token];
    const matchedEra = ERA_MAP[token];
    const matchedGenre = GENRE_MAP[token];
    const isDeity = DEITY_TERMS.has(token);
    if (INDIAN_ONLY_CUES.has(token)) indianCue = true;

    if (matchedRegion) {
      // Regional Indian languages (Punjabi/Tamil/etc.) take precedence over generic "indian"/"hindi".
      if (region === 'unspecified' || region === 'hindi') region = matchedRegion;
    }
    if (matchedEra && era === 'unspecified') era = matchedEra;
    if (matchedGenre) {
      if (
        genre === 'unspecified' ||
        genre === 'bollywood' ||
        genre === 'pop' ||
        genre === 'chill' ||
        genre === 'happy'
      ) {
        genre = matchedGenre;
      }
    }
    if (isDeity && !deity) deity = token;

    if (!matchedRegion && !matchedEra && !matchedGenre && !isDeity && !FILLER_WORDS.has(token)) {
      unmatchedCount++;
    }
  }

  if (unmatchedCount > 0) return null;

  if (deity && genre === 'unspecified') {
    if (!hasCollectionCue) return null;
    genre = 'devotional';
    indianCue = true;
  }

  if (region === 'unspecified' && (indianCue || options?.defaultRegion === 'Hindi')) {
    region = 'hindi';
  }

  const dimCount = (region !== 'unspecified' ? 1 : 0) + (era !== 'unspecified' ? 1 : 0) + (genre !== 'unspecified' ? 1 : 0);
  if (dimCount === 0) return null;

  const contentTokens = tokens.filter((t) => !FILLER_WORDS.has(t));
  const soloAllowed = contentTokens.length === 1 && UNAMBIGUOUS_SOLO_GENRES.has(contentTokens[0]);
  if (!hasCollectionCue && dimCount < 2 && !soloAllowed) {
    return null;
  }

  let resolved: {
    label: string;
    playlistIds: string[];
    curatedIds: string[];
    livePlaylistQuery: string;
    liveSongQuery: string;
  };

  if (region === 'punjabi') {
    resolved = buildPunjabiPlaylists(era, genre);
  } else if (region === 'hindi') {
    resolved = buildHindiPlaylists(era, genre, deity);
  } else if (
    region === 'tamil' ||
    region === 'telugu' ||
    region === 'malayalam' ||
    region === 'kannada' ||
    region === 'marathi' ||
    region === 'bengali' ||
    region === 'bhojpuri' ||
    region === 'haryanvi' ||
    region === 'gujarati' ||
    region === 'rajasthani'
  ) {
    resolved = buildRegionalIndianPlaylists(region, era, genre);
  } else {
    resolved = buildEnglishPlaylists(region, era, genre, canonical);
  }

  const vaultTerms = contentTokens.filter((t) => t !== 'modern' && t !== 'new' && t !== 'latest');
  return {
    kind: 'genre',
    label: resolved.label,
    normalizedQuery: canonical,
    region,
    era,
    genre,
    playlistIds: resolved.playlistIds,
    curatedIds: resolved.curatedIds,
    livePlaylistQuery: resolved.livePlaylistQuery,
    liveSongQuery: resolved.liveSongQuery,
    vaultTerms,
  };
}
