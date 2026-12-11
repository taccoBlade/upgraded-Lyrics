/**
 * GATEKEEPENGINE V2 - Persistent Personal Library & Migration Store
 * Manages saved playlists, liked tracks, listening history, and active MIGRATE jobs.
 */

import { create } from 'zustand';
import { getLibraryRepository, type ILibraryRepository } from '@/engine/library/repository';
import type {
  DbPlaylist,
  DbPlaylistEntry,
  DbHistoryItem,
  MatchedImportTrack,
  RawImportPlaylist,
  GatekeepLibraryBackup,
} from '@/engine/library/types';
import type { GatekeepTrack } from '@/engine/types/track';
import { CatalogMatcher } from '@/engine/library/matching';
import { MonochromeProvider } from '@/engine/catalog/MonochromeProvider';
import type { ICatalogProvider } from '@/engine/types/catalog';
import { musicRequestHeaders } from '@/lib/account/client';
import { getMusicPage, youtubeVideoId } from '@/lib/youtubeMusic';
import { isFeatureEntitledForCurrentIdentity } from '@/lib/account/entitlements';
import {
  SpotifyParser,
  ExportifyCsvParser,
  TextTracklistParser,
  JsonPlaylistParser,
  detectPlatformUrl,
  detectUnifiedInputFormat,
} from '@/engine/library/importer';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';

export interface LibraryState {
  playlists: DbPlaylist[];
  activePlaylist: (DbPlaylist & { entries: (DbPlaylistEntry & { track: GatekeepTrack | null })[] }) | null;
  favourites: GatekeepTrack[];
  history: DbHistoryItem[];
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;

  // Active MIGRATE Import Session
  isImporting: boolean;
  importProgress: {
    current: number;
    total: number;
    matched: number;
    review: number;
    unavailable: number;
    currentTrackName: string;
  } | null;
  matchedImport: {
    importId: string;
    playlistName: string;
    sourceUrl?: string;
    coverArt?: string;
    tracks: MatchedImportTrack[];
  } | null;

  // Actions
  initLibrary: () => Promise<void>;
  loadPlaylists: () => Promise<void>;
  loadPlaylistDetails: (playlistId: string) => Promise<void>;
  createPlaylist: (title: string, description?: string, coverArt?: string) => Promise<DbPlaylist>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, newTitle: string) => Promise<void>;
  addTracksToPlaylist: (playlistId: string, tracks: GatekeepTrack[]) => Promise<void>;
  removeTrackFromPlaylist: (entryId: string) => Promise<void>;
  reorderPlaylist: (playlistId: string, orderedEntryIds: string[]) => Promise<void>;
  toggleFavourite: (track: GatekeepTrack) => Promise<boolean>;
  isFavourite: (trackId: string) => boolean;
  recordHistory: (track: GatekeepTrack, durationPlayedMs: number, completed: boolean) => Promise<void>;

  // MIGRATE Actions
  startImport: (
    type: 'auto' | 'spotify_url' | 'platform_url' | 'exportify_csv' | 'spotify_json' | 'text_list' | 'gatekeep_backup',
    input: string | File, matchRecordings?: boolean
  ) => Promise<void>;
  cancelImport: () => void;
  updateMatchedCandidate: (index: number, newCandidate: GatekeepTrack) => void;
  applyImportResults: (
    action: 'play_now' | 'add_to_queue' | 'play_next' | 'replace_queue' | 'save_playlist'
  ) => Promise<void>;
  resetImport: () => void;

  // Backup & Privacy
  exportBackup: () => Promise<GatekeepLibraryBackup>;
  importBackup: (backupJson: string) => Promise<{ importedPlaylists: number; importedFavourites: number }>;
  clearAllData: () => Promise<void>;
}

let activeAbortController: AbortController | null = null;

export const useLibraryStore = create<LibraryState>((set, get) => ({
  playlists: [],
  activePlaylist: null,
  favourites: [],
  history: [],
  isInitialized: false,
  isLoading: false,
  error: null,

  isImporting: false,
  importProgress: null,
  matchedImport: null,

  initLibrary: async () => {
    if (get().isInitialized) return;
    set({ isLoading: true });
    try {
      const repo = getLibraryRepository();
      const [playlists, favourites, history] = await Promise.all([
        repo.getPlaylists(),
        repo.getFavourites(),
        repo.getListeningHistory(50),
      ]);
      if (repo !== getLibraryRepository()) return;
      set({
        playlists,
        favourites,
        history,
        isInitialized: true,
        isLoading: false,
      });
    } catch (err: any) {
      console.warn('[useLibraryStore] Failed to init library:', err);
      set({ isInitialized: true, isLoading: false, error: err?.message || 'Storage unavailable' });
    }
  },

  loadPlaylists: async () => {
    const repo = getLibraryRepository();
    const playlists = await repo.getPlaylists();
    if (repo === getLibraryRepository()) set({ playlists });
  },

  loadPlaylistDetails: async (playlistId: string) => {
    set({ isLoading: true });
    const repo = getLibraryRepository();
    const [playlist, entries] = await Promise.all([
      repo.getPlaylist(playlistId),
      repo.getPlaylistEntries(playlistId),
    ]);
    if (repo !== getLibraryRepository()) return;
    if (playlist) {
      set({
        activePlaylist: {
          ...playlist,
          entries,
        },
        isLoading: false,
      });
    } else {
      set({ activePlaylist: null, isLoading: false });
    }
  },

  createPlaylist: async (title: string, description = '', coverArt = '') => {
    const repo = getLibraryRepository();
    const created = await repo.createPlaylist(title, description, coverArt, false);
    await get().loadPlaylists();
    return created;
  },

  deletePlaylist: async (playlistId: string) => {
    const repo = getLibraryRepository();
    await repo.deletePlaylist(playlistId);
    const { activePlaylist } = get();
    if (activePlaylist?.id === playlistId) {
      set({ activePlaylist: null });
    }
    await get().loadPlaylists();
  },

  renamePlaylist: async (playlistId: string, newTitle: string) => {
    const repo = getLibraryRepository();
    await repo.renamePlaylist(playlistId, newTitle);
    await get().loadPlaylists();
    const { activePlaylist } = get();
    if (activePlaylist?.id === playlistId) {
      set({ activePlaylist: { ...activePlaylist, title: newTitle.trim() } });
    }
  },

  addTracksToPlaylist: async (playlistId: string, tracks: GatekeepTrack[]) => {
    const repo = getLibraryRepository();
    const items = tracks.map((track) => ({
      track,
      matchStatus: 'MATCHED' as const,
      matchConfidence: 1.0,
    }));
    await repo.addTracksToPlaylist(playlistId, items);
    await get().loadPlaylists();
    if (get().activePlaylist?.id === playlistId) {
      await get().loadPlaylistDetails(playlistId);
    }
  },

  removeTrackFromPlaylist: async (entryId: string) => {
    const repo = getLibraryRepository();
    await repo.removeTrackFromPlaylist(entryId);
    const { activePlaylist } = get();
    if (activePlaylist) {
      await get().loadPlaylistDetails(activePlaylist.id);
    }
    await get().loadPlaylists();
  },

  reorderPlaylist: async (playlistId: string, orderedEntryIds: string[]) => {
    const repo = getLibraryRepository();
    await repo.reorderPlaylistTracks(playlistId, orderedEntryIds);
    if (get().activePlaylist?.id === playlistId) {
      await get().loadPlaylistDetails(playlistId);
    }
  },

  toggleFavourite: async (track: GatekeepTrack) => {
    const repo = getLibraryRepository();
    const added = await repo.toggleFavourite(track);
    const favourites = await repo.getFavourites();
    if (repo === getLibraryRepository()) set({ favourites });
    return added;
  },

  isFavourite: (trackId: string) => {
    return get().favourites.some((f) => f.id === trackId);
  },

  recordHistory: async (track: GatekeepTrack, durationPlayedMs: number, completed: boolean) => {
    const repo = getLibraryRepository();
    await repo.recordListeningHistory(track, durationPlayedMs, completed);
    const history = await repo.getListeningHistory(50);
    if (repo === getLibraryRepository()) set({ history });
  },

  startImport: async (type, input, matchRecordings=true) => {
    if (activeAbortController) {
      activeAbortController.abort();
    }
    const controller = new AbortController();
    activeAbortController = controller;

    set({
      isImporting: true,
      importProgress: null,
      matchedImport: null,
      error: null,
    });

    try {
      const extractPlatformPlaylist = async (
        targetUrl: string
      ): Promise<RawImportPlaylist> => {
        const spotifyPlaylistId = SpotifyParser.extractPlaylistId(targetUrl);
        if (spotifyPlaylistId) {
          const token = useSpotifyStore.getState().accessToken;
          if (token) {
            try {
              const apiResult = await SpotifyParser.fetchPlaylistWithToken(
                spotifyPlaylistId,
                token,
                controller.signal
              );
              if (apiResult.tracks.length > 0) return apiResult;
            } catch {
              // Fall back seamlessly to public server extractor below when token expired/editorial
            }
          }
        }

        let headers: HeadersInit = { 'Content-Type': 'application/json' };
        try {
          headers = { 'Content-Type': 'application/json', ...(await musicRequestHeaders()) };
        } catch {
          // Proceed cleanly in dev mode; server enforces account auth when enabled
        }

        const res = await fetch('/api/migrate/extract', {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: targetUrl }),
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          playlist?: RawImportPlaylist;
          error?: string;
        };
        if (!res.ok || !data?.playlist?.tracks?.length) {
          throw new Error(data?.error || 'Could not fetch tracks from this playlist link.');
        }
        return data.playlist;
      };

      const createLiveCatalogProvider = (): ICatalogProvider => {
        const vault = new MonochromeProvider();
        const found = new Map<string, GatekeepTrack>();
        return {
          id: 'migrate-catalog',
          name: 'GATEKEEP Catalog',
          capabilities: { supportsSearch: true, permitsFullStreaming: true, supportsDirectCORS: false,
            requiresAuthentication: true, supportsByteRangeSeeking: true },
          search: async (opts) => {
            if (usePlayerStore.getState().isVaultLibraryEnabled && isFeatureEntitledForCurrentIdentity('vaultLibrary'))
              return vault.search({ query: opts.query, limit: opts.limit, source: 'vault', signal: opts.signal });
            const started = performance.now();
            const page = await getMusicPage({ q: opts.query }, opts.signal);
            const tracks = page.tracks.slice(0, opts.limit ?? 20);
            tracks.forEach(track => found.set(track.id, track));
            return { tracks, total: tracks.length, offset: 0, limit: opts.limit ?? 20,
              providerId: 'youtube-music', latencyMs: performance.now() - started };
          },
          getTrack: async (id) => found.get(id) ?? (id.startsWith('vault:') ? vault.getTrack(id) : null),
          resolveStream: async (track) => {
            const videoId = youtubeVideoId(track.id);
            if (!videoId) return vault.resolveStream(track);
            return { streamUrl: `/api/music/stream?videoId=${videoId}`, format: 'audio/mp4',
              requiresCORS: true, isPermitted: true, providerId: 'youtube-music' };
          },
        };
      };

      let rawPlaylist: RawImportPlaylist;

      if (type === 'auto') {
        if (typeof input !== 'string') {
          const text = await input.text();
          const lower = input.name.toLowerCase();
          if (lower.endsWith('.csv')) {
            rawPlaylist = ExportifyCsvParser.parseCsv(
              text,
              input.name.replace(/\.[^/.]+$/, '') || 'Exportify Playlist'
            );
          } else if (lower.endsWith('.json')) {
            rawPlaylist = JsonPlaylistParser.parseJson(
              text,
              input.name.replace(/\.[^/.]+$/, '') || 'Imported Playlist'
            );
          } else {
            const fmt = detectUnifiedInputFormat(text);
            if (fmt === 'csv') {
              rawPlaylist = ExportifyCsvParser.parseCsv(text, 'Exportify Playlist');
            } else if (fmt === 'json') {
              rawPlaylist = JsonPlaylistParser.parseJson(text);
            } else if (fmt === 'url') {
              const found = detectPlatformUrl(text.trim());
              if (!found) throw new Error('Unsupported or invalid playlist URL.');
              rawPlaylist = await extractPlatformPlaylist(found.url);
            } else {
              rawPlaylist = TextTracklistParser.parseText(
                text,
                input.name.replace(/\.[^/.]+$/, '') || 'Imported Tracklist'
              );
            }
          }
        } else {
          const fmt = detectUnifiedInputFormat(input);
          if (fmt === 'json') {
            rawPlaylist = JsonPlaylistParser.parseJson(input);
          } else if (fmt === 'csv') {
            rawPlaylist = ExportifyCsvParser.parseCsv(input);
          } else if (fmt === 'url') {
            const found = detectPlatformUrl(input.trim());
            if (!found) throw new Error('Unsupported or invalid playlist URL.');
            rawPlaylist = await extractPlatformPlaylist(found.url);
          } else if (fmt === 'mixed_urls') {
            const lines = input
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean);
            const combinedTracks = [];
            let firstTitle = '';
            let coverArt: string | undefined;
            const plainLines: string[] = [];

            for (const line of lines.slice(0, 40)) {
              const link = detectPlatformUrl(line);
              if (link) {
                try {
                  const extracted = await extractPlatformPlaylist(link.url);
                  if (!firstTitle) firstTitle = extracted.name;
                  if (!coverArt) coverArt = extracted.coverArt;
                  for (const t of extracted.tracks) {
                    combinedTracks.push({
                      ...t,
                      originalPosition: combinedTracks.length,
                    });
                  }
                } catch {
                  // Continue extracting remaining links cleanly
                }
              } else {
                plainLines.push(line);
              }
            }

            if (plainLines.length > 0) {
              const parsedPlain = TextTracklistParser.parseText(plainLines.join('\n'));
              for (const t of parsedPlain.tracks) {
                combinedTracks.push({
                  ...t,
                  originalPosition: combinedTracks.length,
                });
              }
            }

            if (combinedTracks.length === 0) {
              throw new Error(
                'Could not fetch tracks from those links. Ensure playlists are public or paste track names directly.'
              );
            }

            rawPlaylist = {
              name: lines.length === 1 && firstTitle ? firstTitle : 'Imported Mix',
              coverArt,
              tracks: combinedTracks,
            };
          } else {
            rawPlaylist = TextTracklistParser.parseText(input);
          }
        }
      } else if (type === 'spotify_url' || type === 'platform_url') {
        const urlStr = typeof input === 'string' ? input.trim() : '';
        const found = detectPlatformUrl(urlStr);
        if (!found) {
          throw new Error(
            'Invalid playlist link. Paste a Spotify, YouTube, YouTube Music, Apple Music, JioSaavn, Deezer, Tidal, or SoundCloud URL.'
          );
        }
        rawPlaylist = await extractPlatformPlaylist(found.url);
      } else if (type === 'exportify_csv') {
        const text = typeof input === 'string' ? input : await (input as File).text();
        rawPlaylist = ExportifyCsvParser.parseCsv(text, (input as File)?.name?.replace(/\.[^/.]+$/, '') || 'Exportify Playlist');
      } else if (type === 'spotify_json') {
        const text = typeof input === 'string' ? input : await (input as File).text();
        rawPlaylist = JsonPlaylistParser.parseJson(text);
      } else if (type === 'text_list') {
        const text = typeof input === 'string' ? input : await (input as File).text();
        rawPlaylist = TextTracklistParser.parseText(text);
      } else if (type === 'gatekeep_backup') {
        const text = typeof input === 'string' ? input : await (input as File).text();
        rawPlaylist = JsonPlaylistParser.parseJson(text, 'GATEKEEP Backup');
      } else {
        throw new Error('Unsupported import source type.');
      }

      if (!rawPlaylist.tracks || rawPlaylist.tracks.length === 0) {
        throw new Error('No tracks found in the provided playlist.');
      }

      if(rawPlaylist.tracks.length>10000)throw new Error('Choose a playlist with at most 10,000 recordings.');
      const identity=JSON.stringify([rawPlaylist.sourceUrl||rawPlaylist.name,rawPlaylist.tracks.map(t=>[t.spotifyId,t.title,t.artist,t.album])]);
      const importId='import-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity))),b=>b.toString(16).padStart(2,'0')).join('');
      // Match imports to the same music catalog used by discovery.
      const matcher = new CatalogMatcher(createLiveCatalogProvider());
      const matchedTracks = matchRecordings ? await matcher.matchAll(rawPlaylist.tracks, {
        concurrency: 2,
        signal: controller.signal,
        onProgress: (prog) => {
          if (!controller.signal.aborted) set({ importProgress: prog });
        },
      }) : rawPlaylist.tracks.map(original=>({original,status:'UNAVAILABLE' as const,confidence:0,candidateTrack:null}));

      if (controller.signal.aborted) return;
      set({
        isImporting: false,
        matchedImport: {
          importId,
          playlistName: rawPlaylist.name,
          sourceUrl: rawPlaylist.sourceUrl,
          coverArt: rawPlaylist.coverArt,
          tracks: matchedTracks,
        },
      });
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      set({
        isImporting: false,
        importProgress: null,
        error: err?.message || 'Failed to import playlist.',
      });
    }
  },

  cancelImport: () => {
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
    set({ isImporting: false, importProgress: null });
  },

  updateMatchedCandidate: (index: number, newCandidate: GatekeepTrack) => {
    const { matchedImport } = get();
    if (!matchedImport || !matchedImport.tracks[index]) return;

    const updated = [...matchedImport.tracks];
    const prev = updated[index];
    updated[index] = {
      ...prev,
      candidateTrack: newCandidate,
      status: 'MATCHED',
      confidence: 1.0,
      versionConflictReason: undefined,
    };

    set({
      matchedImport: {
        ...matchedImport,
        tracks: updated,
      },
    });
  },

  applyImportResults: async (action) => {
    const { matchedImport } = get();
    if (!matchedImport) return;

    // Filter valid matched playable tracks
    const playableTracks = matchedImport.tracks
      .filter(m => m.status === 'MATCHED')
      .map((m) => m.candidateTrack)
      .filter((t): t is GatekeepTrack => Boolean(t && t.stream?.isPermitted !== false && (t.audioSrc || t.stream?.streamUrl)));

    const repo=getLibraryRepository();
    await repo.saveImport(matchedImport.importId, matchedImport.playlistName, matchedImport.tracks, matchedImport.sourceUrl, matchedImport.coverArt);
    if (repo!==getLibraryRepository()) return;
    const player = usePlayerStore.getState();

    if (action === 'play_now') {
      if (playableTracks.length > 0) {
        player.playGatekeepTrack(playableTracks[0]);
        for (let i = 1; i < playableTracks.length; i++) {
          player.addToQueue(playableTracks[i]);
        }
      }
    } else if (action === 'add_to_queue') {
      for (const t of playableTracks) {
        player.addToQueue(t);
      }
    } else if (action === 'play_next') {
      for (let i = playableTracks.length - 1; i >= 0; i--) {
        player.playNext(playableTracks[i]);
      }
    } else if (action === 'replace_queue') {
      player.clearQueue();
      if (playableTracks.length > 0) {
        player.playGatekeepTrack(playableTracks[0]);
        for (let i = 1; i < playableTracks.length; i++) {
          player.addToQueue(playableTracks[i]);
        }
      }
    }

    await get().loadPlaylists();
  },

  resetImport: () => {
    set({
      isImporting: false,
      importProgress: null,
      matchedImport: null,
      error: null,
    });
  },

  exportBackup: async () => {
    const repo = getLibraryRepository();
    return await repo.exportBackup();
  },

  importBackup: async (backupJson: string) => {
    const repo = getLibraryRepository();
    const backup: GatekeepLibraryBackup = JSON.parse(backupJson);
    const result = await repo.importBackup(backup);
    await get().loadPlaylists();
    const favourites = await repo.getFavourites();
    if (repo===getLibraryRepository()) set({ favourites });
    return result;
  },

  clearAllData: async () => {
    const repo = getLibraryRepository();
    await repo.clearAllData();
    set({
      playlists: [],
      activePlaylist: null,
      favourites: [],
      history: [],
      matchedImport: null,
    });
  },
}));
