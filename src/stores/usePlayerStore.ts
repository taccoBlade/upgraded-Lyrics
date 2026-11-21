import { create } from 'zustand';
import { DEMO_TRACKS, ALL_DEMO_TRACKS, DemoTrack } from '@/data/demoTracks';
import { LyricLine, cleanLyricText, parseEnhancedWordTimings, isCreditOrMetadataLine } from '@/lib/lrclib';
import { CINEMATIC_THEME_IDS, type CinematicThemeId } from '@/data/cinematicThemes';

export type PlaybackMode = 'demo' | 'spotify';
export type VisualizerMode =
  | 'overworld'
  | 'constellation'
  | 'spotify-card-3d'
  | 'swiss-editorial'
  | 'js-terminal'
  | 'thermal-flir'
  | 'void'
  | 'riot-zone'
  | 'xerox-89'
  | CinematicThemeId;

export const THEME_MODES: VisualizerMode[] = [
  'overworld',
  'constellation',
  'spotify-card-3d',
  'swiss-editorial',
  'js-terminal',
  'thermal-flir',
  'void',
  'riot-zone',
  'xerox-89',
  ...CINEMATIC_THEME_IDS,
];

export const TESTING_THEME_MODES: VisualizerMode[] = [];

export const ALL_THEME_MODES: VisualizerMode[] = [
  ...THEME_MODES,
];

export interface CurrentTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  audioSrc?: string;
  durationMs: number;
  palette: [string, string, string, string];
  vibeTag?: string;
  storyQuote?: string;
  spotifyUri?: string;
}

export function findActiveLineIndex(lyrics: LyricLine[], effectiveTimeMs: number): number {
  if (!lyrics || lyrics.length === 0) return -1;
  let low = 0;
  let high = lyrics.length - 1;
  let bestIdx = -1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (lyrics[mid].timeMs <= effectiveTimeMs) {
      bestIdx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return bestIdx;
}

function demoTrackToCurrentTrack(demo: DemoTrack): CurrentTrack {
  return {
    id: demo.id,
    title: demo.title,
    artist: demo.artist,
    album: demo.album,
    albumArt: demo.albumArt,
    audioSrc: demo.audioSrc,
    durationMs: demo.durationMs,
    palette: demo.palette,
    vibeTag: demo.vibeTag,
    storyQuote: demo.storyQuote,
  };
}

export interface PlayerState {
  mode: PlaybackMode;
  isPlaying: boolean;
  currentTimeMs: number;
  durationMs: number;
  volume: number; // 0 to 1
  isMuted: boolean;
  syncOffsetMs: number; // -2000 to +2000 ms
  isAutoplayBlocked: boolean;
  seekTarget: number | null; // Trigger for audio controller

  // Track & Lyrics
  currentTrack: CurrentTrack;
  demoTrackIndex: number;
  lyrics: LyricLine[];
  activeLineIndex: number;

  // Visualizer Mode
  visualizerMode: VisualizerMode;
  isHudVisible: boolean;
  visualIntensity: 'low' | 'medium' | 'high';
  isThermalAlbumArtMode: boolean;

  // Actions
  setMode: (mode: PlaybackMode) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  togglePlay: () => void;
  setCurrentTimeMs: (ms: number) => void;
  setDurationMs: (ms: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setSyncOffsetMs: (offset: number) => void;
  setIsAutoplayBlocked: (blocked: boolean) => void;
  setTrack: (track: CurrentTrack) => void;
  setLyrics: (lyrics: LyricLine[]) => void;
  selectDemoTrack: (index: number) => void;
  loadCustomTrack: (track: DemoTrack) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (timeMs: number) => void;
  clearSeekTarget: () => void;
  setVisualizerMode: (mode: VisualizerMode) => void;
  cycleVisualizerMode: () => void;
  cycleTheme: () => void;
  toggleHud: () => void;
  setVisualIntensity: (intensity: 'low' | 'medium' | 'high') => void;
  toggleThermalAlbumArt: () => void;
}

export const EMPTY_TRACK: CurrentTrack = {
  id: '',
  title: '',
  artist: '',
  album: '',
  albumArt: '',
  durationMs: 0,
  palette: ['#05050A', '#1E1B4B', '#7C3AED', '#38BDF8'],
  vibeTag: '',
  storyQuote: '',
};

export const DEFAULT_SYNC_OFFSET_MS = -1600;

function getInitialSyncOffset(): number {
  if (typeof window === 'undefined') return DEFAULT_SYNC_OFFSET_MS;
  try {
    const stored = localStorage.getItem('gatekeep_sync_offset_ms');
    if (stored !== null) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed)) {
        // Migrate the obsolete default to the current calibration.
        if (parsed === -700) return DEFAULT_SYNC_OFFSET_MS;
        return Math.max(-2000, Math.min(2000, parsed));
      }
    }
  } catch {
    // Ignore localStorage access failures
  }
  return DEFAULT_SYNC_OFFSET_MS;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  mode: 'spotify',
  isPlaying: false,
  currentTimeMs: 0,
  durationMs: 0,
  volume: 0.8,
  isMuted: false,
  syncOffsetMs: getInitialSyncOffset(),
  isAutoplayBlocked: false,
  seekTarget: null,

  currentTrack: EMPTY_TRACK,
  demoTrackIndex: 0,
  lyrics: [],
  activeLineIndex: -1,
  visualizerMode: 'constellation',
  isHudVisible: true,
  visualIntensity: 'medium',
  isThermalAlbumArtMode: true,

  setMode: (mode) => set({ mode }),

  setIsPlaying: (isPlaying) => set({ isPlaying }),

  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),

  setCurrentTimeMs: (currentTimeMs) => {
    const { lyrics, syncOffsetMs, activeLineIndex } = get();
    const newActiveIndex = findActiveLineIndex(lyrics, currentTimeMs + syncOffsetMs);
    if (newActiveIndex !== activeLineIndex) {
      set({ currentTimeMs, activeLineIndex: newActiveIndex });
    } else {
      set({ currentTimeMs });
    }
  },

  setDurationMs: (durationMs) => set({ durationMs }),

  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), isMuted: false }),

  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),

  setSyncOffsetMs: (syncOffsetMs) => {
    const clampedOffset = Math.max(-2000, Math.min(2000, syncOffsetMs));
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('gatekeep_sync_offset_ms', String(clampedOffset));
      } catch {
        // Safe fallback
      }
    }
    const { lyrics, currentTimeMs } = get();
    const newActiveIndex = findActiveLineIndex(lyrics, currentTimeMs + clampedOffset);
    set({ syncOffsetMs: clampedOffset, activeLineIndex: newActiveIndex });
  },

  setIsAutoplayBlocked: (isAutoplayBlocked) => set({ isAutoplayBlocked }),

  setTrack: (track) => {
    set({
      currentTrack: track,
      durationMs: track.durationMs || 0,
      currentTimeMs: 0,
      activeLineIndex: -1,
      seekTarget: null,
    });
  },

  setLyrics: (lyrics) => {
    const cleanedLyrics = (lyrics || [])
      .filter((line) => line && line.text && !isCreditOrMetadataLine(line.text))
      .map((line) => {
        const cleanText = cleanLyricText(line.text);
        const enhancedWords = (!line.words || line.words.length === 0) && /<\s*\d{1,3}:\d{2}/.test(line.text)
          ? parseEnhancedWordTimings(line.text, line.timeMs)
          : line.words?.map((w, idx) => {
              const cleanW = cleanLyricText(w.text);
              return {
                ...w,
                text: cleanW,
                charCount: cleanW.length,
              };
            }).filter((w) => Boolean(w.text));
        return {
          ...line,
          text: cleanText,
          ...(enhancedWords && enhancedWords.length > 0 ? { words: enhancedWords } : {}),
        };
      })
      .filter((line) => line && line.text && !isCreditOrMetadataLine(line.text));
    const { currentTimeMs, syncOffsetMs } = get();
    const newActiveIndex = findActiveLineIndex(cleanedLyrics, currentTimeMs + syncOffsetMs);
    set({ lyrics: cleanedLyrics, activeLineIndex: newActiveIndex });
  },

  selectDemoTrack: (index: number) => {
    const safeIndex = Math.max(0, Math.min(DEMO_TRACKS.length - 1, index));
    const demo = DEMO_TRACKS[safeIndex];
    const track = demoTrackToCurrentTrack(demo);

    set({
      mode: 'demo',
      demoTrackIndex: safeIndex,
      currentTrack: track,
      lyrics: demo.lyrics,
      durationMs: demo.durationMs,
      currentTimeMs: 0,
      activeLineIndex: 0,
      isPlaying: true,
      seekTarget: 0,
    });
  },

  loadCustomTrack: (track: DemoTrack) => {
    const current = demoTrackToCurrentTrack(track);
    set({
      mode: 'demo',
      currentTrack: current,
      lyrics: track.lyrics,
      durationMs: track.durationMs,
      currentTimeMs: 0,
      activeLineIndex: 0,
      isPlaying: true,
      seekTarget: 0,
    });
  },

  nextTrack: () => {
    const { currentTrack, loadCustomTrack } = get();
    const allIndex = ALL_DEMO_TRACKS.findIndex((t) => t.id === currentTrack.id);
    if (allIndex !== -1) {
      const nextAllIndex = (allIndex + 1) % ALL_DEMO_TRACKS.length;
      loadCustomTrack(ALL_DEMO_TRACKS[nextAllIndex]);
      return;
    }
    loadCustomTrack(ALL_DEMO_TRACKS[0]);
  },

  prevTrack: () => {
    const { currentTrack, loadCustomTrack } = get();
    const allIndex = ALL_DEMO_TRACKS.findIndex((t) => t.id === currentTrack.id);
    if (allIndex !== -1) {
      const prevAllIndex = (allIndex - 1 + ALL_DEMO_TRACKS.length) % ALL_DEMO_TRACKS.length;
      loadCustomTrack(ALL_DEMO_TRACKS[prevAllIndex]);
      return;
    }
    loadCustomTrack(ALL_DEMO_TRACKS[ALL_DEMO_TRACKS.length - 1]);
  },

  seekTo: (timeMs: number) => {
    const maxDuration = get().durationMs !== undefined && get().durationMs !== null ? get().durationMs : Infinity;
    const clamped = Math.max(0, Math.min(maxDuration, timeMs));
    const { lyrics, syncOffsetMs } = get();
    const activeLineIndex = findActiveLineIndex(lyrics, clamped + syncOffsetMs);
    set({
      currentTimeMs: clamped,
      activeLineIndex,
      seekTarget: clamped,
    });
  },

  clearSeekTarget: () => set({ seekTarget: null }),

  setVisualizerMode: (mode) => {
    const validMode = ALL_THEME_MODES.includes(mode) ? mode : 'constellation';
    set({ visualizerMode: validMode });
  },

  cycleVisualizerMode: () => {
    get().cycleTheme();
  },

  cycleTheme: () => {
    const current = get().visualizerMode;
    const currentIndex = THEME_MODES.indexOf(current);
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % THEME_MODES.length;
    set({ visualizerMode: THEME_MODES[nextIndex] });
  },

  toggleHud: () => set((state) => ({ isHudVisible: !state.isHudVisible })),
  setVisualIntensity: (visualIntensity) => set({ visualIntensity }),
  toggleThermalAlbumArt: () => set((state) => ({ isThermalAlbumArtMode: !state.isThermalAlbumArtMode })),
}));
