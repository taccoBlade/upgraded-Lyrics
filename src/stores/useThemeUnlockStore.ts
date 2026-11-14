import { create } from 'zustand';
import { VisualizerMode, THEME_MODES } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { triggerHaptic } from '@/lib/haptics';

const STORAGE_KEY = 'gatekeep_unlocked_themes';

// 3 Default Starter Themes Unlocked Out of the Box
export const DEFAULT_UNLOCKED_THEMES: VisualizerMode[] = [
  'constellation',
  'swiss-editorial',
  'spotify-card-3d',
];

export const AUTHORIZED_CLIENT_ID =
  process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || 'd34e3ccc73914f0c8a1462f2520a66c2';

export function isAuthorizedClientIdConfigured(): boolean {
  if (typeof window === 'undefined') return true;
  const storeId = useSpotifyStore.getState().clientId;
  const storedId = localStorage.getItem('vibesync_spotify_client_id') || '';
  const current = (storeId || storedId).trim();
  return Boolean(current && current === AUTHORIZED_CLIENT_ID.trim());
}

interface ThemeUnlockState {
  unlockedThemes: VisualizerMode[];
  pendingUnlockTheme: VisualizerMode | null;
  isUnlockModalOpen: boolean;
  openUnlockModal: (theme: VisualizerMode) => void;
  closeUnlockModal: () => void;
  isThemeUnlocked: (theme: VisualizerMode) => boolean;
  isClientAuthorized: () => boolean;
  unlockTheme: (theme: VisualizerMode) => void;
  unlockAll: () => void;
  shareToUnlock: (theme: VisualizerMode) => Promise<boolean>;
}

function getStoredUnlockedThemes(): VisualizerMode[] {
  if (typeof window === 'undefined') return DEFAULT_UNLOCKED_THEMES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UNLOCKED_THEMES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((t): t is VisualizerMode => THEME_MODES.includes(t));
      // Ensure default themes are always included
      return Array.from(new Set([...DEFAULT_UNLOCKED_THEMES, ...valid]));
    }
  } catch {
    // Fallback
  }
  return DEFAULT_UNLOCKED_THEMES;
}

function persistUnlockedThemes(themes: VisualizerMode[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(themes));
  } catch {
    // Storage quota or private mode fallback
  }
}

export const useThemeUnlockStore = create<ThemeUnlockState>((set, get) => ({
  unlockedThemes: DEFAULT_UNLOCKED_THEMES,
  pendingUnlockTheme: null,
  isUnlockModalOpen: false,

  openUnlockModal: (theme: VisualizerMode) => {
    set({ pendingUnlockTheme: theme, isUnlockModalOpen: true });
  },

  closeUnlockModal: () => {
    set({ isUnlockModalOpen: false, pendingUnlockTheme: null });
  },

  isThemeUnlocked: (theme: VisualizerMode) => {
    // If Spotify is authenticated, all themes are unlocked!
    const isSpotifyAuthed = useSpotifyStore.getState().isAuthenticated;
    if (isSpotifyAuthed) return true;

    // Check if in unlocked list
    return get().unlockedThemes.includes(theme);
  },

  isClientAuthorized: () => isAuthorizedClientIdConfigured(),

  unlockTheme: (theme: VisualizerMode) => {
    const current = get().unlockedThemes;
    if (!current.includes(theme)) {
      const updated = [...current, theme];
      persistUnlockedThemes(updated);
      set({ unlockedThemes: updated });
      triggerHaptic('success');
    }
  },

  unlockAll: () => {
    persistUnlockedThemes([...THEME_MODES]);
    set({ unlockedThemes: [...THEME_MODES] });
    triggerHaptic('success');
  },

  shareToUnlock: async (theme: VisualizerMode): Promise<boolean> => {
    if (!isAuthorizedClientIdConfigured()) {
      return false;
    }

    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://gatekeep.saumya.space';
    const shareData = {
      title: 'GATEKEEP — Spotify Synced Lyrics Visualizer',
      text: `Watching lyrics come alive on GATEKEEP 🎧 Check out the ${theme.replace('-', ' ').toUpperCase()} visualizer:`,
      url: shareUrl,
    };

    let shared = false;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
        shared = true;
      } catch (err: unknown) {
        // User aborted or native share failed, fallback to clipboard
        if ((err as Error)?.name !== 'AbortError') {
          shared = false;
        } else {
          // Even if user completed or dismissed native share dialog, reward unlock
          shared = true;
        }
      }
    }

    if (!shared && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${shareData.text} ${shareData.url}`);
        shared = true;
      } catch {
        shared = true; // Still reward engagement
      }
    }

    // Always unlock upon share action
    get().unlockTheme(theme);
    get().closeUnlockModal();
    return true;
  },
}));

// Initialize storage on client mount
if (typeof window !== 'undefined') {
  const initial = getStoredUnlockedThemes();
  useThemeUnlockStore.setState({ unlockedThemes: initial });
}
