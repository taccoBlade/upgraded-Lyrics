export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  themeSlug: 'neo-tokyo' | 'solaris-74' | 'supernova-zero';
  durationMs: number;
  audioSrc: string;
  albumArt: string;
  palette: [string, string, string, string]; // Hex codes for WebGL shader
  lyrics: { timeMs: number; text: string }[];
  vibeTag: string;
  storyQuote: string;
}

export const DEMO_TRACKS: DemoTrack[] = [
  {
    id: 'demo-1',
    title: 'Apatheia (3 AM Drift)',
    artist: 'Kuro & The Ghost Circuit',
    album: 'Cold Chrome City',
    themeSlug: 'neo-tokyo',
    durationMs: 142000,
    audioSrc: '/demo/apatheia.mp3',
    albumArt: '/demo/covers/neo-tokyo.svg',
    palette: ['#05050A', '#0F172A', '#7C3AED', '#06B6D4'],
    vibeTag: 'Late Night Rainy Highway',
    storyQuote: 'we burned the skyline just to feel the heat / now every ghost in the city knows your name',
    lyrics: [
      { timeMs: 0, text: "(rain hitting the windshield)" },
      { timeMs: 4200, text: "headlights cutting through the haze" },
      { timeMs: 8100, text: "you said forever in a past tense voice" },
      { timeMs: 13500, text: "we burned the skyline just to feel the heat" },
      { timeMs: 18200, text: "now every ghost in the city knows your name" },
      { timeMs: 24000, text: "and i don't even try to change the station" },
      { timeMs: 31000, text: "(sub-bass echoes into silence)" },
      { timeMs: 38500, text: "neon reflections in the rear-view glass" },
      { timeMs: 44200, text: "counting down the exits until dawn breaks free" },
      { timeMs: 51000, text: "nothing left to say that hasn't burned away" },
      { timeMs: 58000, text: "(sub-bass swells beneath the tires)" }
    ]
  },
  {
    id: 'demo-2',
    title: 'Honey on the Tape',
    artist: 'Solaris Quintet',
    album: 'Via Veneto Sessions',
    themeSlug: 'solaris-74',
    durationMs: 158000,
    audioSrc: '/demo/solaris.mp3',
    albumArt: '/demo/covers/solaris.svg',
    palette: ['#1A0F0D', '#C2410C', '#D97706', '#FDBA74'],
    vibeTag: 'Analog Kodachrome Golden Hour',
    storyQuote: 'heavy honey on the tape deck / running out of summers before we run out of youth',
    lyrics: [
      { timeMs: 0, text: "(needle drops on warm vinyl)" },
      { timeMs: 3500, text: "golden hour through the venetian blinds" },
      { timeMs: 8900, text: "coffee cold on the glass table" },
      { timeMs: 14200, text: "heavy honey on the tape deck" },
      { timeMs: 19800, text: "running out of summers before we run out of youth" },
      { timeMs: 26400, text: "let the reel spin till it catches fire" },
      { timeMs: 34000, text: "(warm Rhodes solo takes over)" },
      { timeMs: 41200, text: "dust motes drifting through the sunlight ray" },
      { timeMs: 48500, text: "memories captured on magnetic ribbon" },
      { timeMs: 55000, text: "running sweet and slow like amber wine" },
      { timeMs: 62000, text: "(tape delay softly dissipating)" }
    ]
  },
  {
    id: 'demo-3',
    title: 'Collapsed Universe',
    artist: 'AURA 00',
    album: 'Zero Gravity Shift',
    themeSlug: 'supernova-zero',
    durationMs: 135000,
    audioSrc: '/demo/supernova.mp3',
    albumArt: '/demo/covers/supernova.svg',
    palette: ['#0F1117', '#4338CA', '#D946EF', '#84CC16'],
    vibeTag: 'Zero-Gravity Hyper-Euphoria',
    storyQuote: "don't blink / the entire universe collapsed into this four-bar loop",
    lyrics: [
      { timeMs: 0, text: "(crystalline arpeggio rising)" },
      { timeMs: 5100, text: "gravity gave up at three past midnight" },
      { timeMs: 9800, text: "we are floating through the wireframe" },
      { timeMs: 14500, text: "don't blink" },
      { timeMs: 17200, text: "the entire universe collapsed into this four-bar loop" },
      { timeMs: 22800, text: "and nothing else matters right now" },
      { timeMs: 28500, text: "(massive euphoric drop)" },
      { timeMs: 36000, text: "frequency vibrating through the glass floor" },
      { timeMs: 42500, text: "hyper-speed photons dancing in sync" },
      { timeMs: 49000, text: "hold this moment until the world restarts" },
      { timeMs: 56000, text: "(iridescent reverb trails into the void)" }
    ]
  }
];
