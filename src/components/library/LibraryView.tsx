'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getLibraryRepository } from '@/engine/library/repository';
import { getLibraryDb } from '@/engine/library/db';
import { triggerHaptic } from '@/lib/haptics';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { ProfileButton } from '@/components/modals/LoginGateModal';
import { TrackRow } from '@/components/catalog/TrackRow';
import { catalog } from '@/components/catalog/useCatalogSelection';
import {
  Heart,
  Clock,
  ListMusic,
  Plus,
  Play,
  Shuffle,
  Trash2,
  Edit2,
  Download,
  Upload,
  Music,
  Disc3,
  Check,
  ListPlus,
  ArrowLeft,
  X,
} from 'lucide-react';
import type { GatekeepTrack } from '@/engine/types/track';
import type { DbPlaylist } from '@/engine/library/types';

export function LibraryView() {
  const [subTab, setSubTab] = useState<'playlists' | 'favourites' | 'history'>('playlists');
  const [ordering,setOrdering]=useState(false);
  const [editing,setEditing]=useState(false);
  const [rename,setRename]=useState('');
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultTracks, setVaultTracks] = useState<GatekeepTrack[]>([]);
  const [vaultTotal, setVaultTotal] = useState(0);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultPaging, setVaultPaging] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);

  const fileRestoreRef = useRef<HTMLInputElement | null>(null);
  const vaultAbortRef = useRef<AbortController | null>(null);

  const playlists = useLibraryStore((s) => s.playlists);
  const activePlaylist = useLibraryStore((s) => s.activePlaylist);
  const favourites = useLibraryStore((s) => s.favourites);
  const history = useLibraryStore((s) => s.history);
  const isInitialized = useLibraryStore((s) => s.isInitialized);
  const initLibrary = useLibraryStore((s) => s.initLibrary);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const renamePlaylist = useLibraryStore((s) => s.renamePlaylist);
  const loadPlaylistDetails = useLibraryStore((s) => s.loadPlaylistDetails);
  const removeTrackFromPlaylist = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const toggleFavourite = useLibraryStore((s) => s.toggleFavourite);
  const exportBackup = useLibraryStore((s) => s.exportBackup);
  const importBackup = useLibraryStore((s) => s.importBackup);
  const clearAllData = useLibraryStore((s) => s.clearAllData);

  const playGatekeepTrack = usePlayerStore((s) => s.playGatekeepTrack);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const playNext = usePlayerStore((s) => s.playNext);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isSearchDrawerOpen = usePlayerStore((s) => s.isSearchDrawerOpen);
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const isVaultLibraryEnabled = usePlayerStore((s) => s.isVaultLibraryEnabled);
  const setIsVaultLibraryEnabled = usePlayerStore((s) => s.setIsVaultLibraryEnabled);
  const vaultModeActive = canUseVaultLibrary && isVaultLibraryEnabled && !activePlaylist;

  useEffect(() => {
    if (!isInitialized) {
      initLibrary();
    }
  }, [isInitialized, initLibrary]);

  useEffect(() => {
    if (!vaultModeActive || !isSearchDrawerOpen) return;
    const controller = new AbortController();
    vaultAbortRef.current = controller;
    setVaultLoading(true);
    setVaultError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await catalog.search(
          {
            query: vaultQuery.trim() || 'all',
            limit: 48,
            offset: 0,
            source: 'vault',
            signal: controller.signal,
          },
          true
        );
        if (!controller.signal.aborted) {
          setVaultTracks([...res.tracks]);
          setVaultTotal(res.total);
          setVaultLoading(false);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setVaultError(err instanceof Error ? err.message : 'Unable to load Vault library.');
          setVaultLoading(false);
        }
      }
    }, vaultQuery.trim() ? 180 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [vaultModeActive, vaultQuery, isSearchDrawerOpen]);

  const loadMoreVaultTracks = async () => {
    if (vaultPaging || vaultTracks.length >= vaultTotal) return;
    setVaultPaging(true);
    try {
      const res = await catalog.search(
        {
          query: vaultQuery.trim() || 'all',
          limit: 48,
          offset: vaultTracks.length,
          source: 'vault',
          signal: vaultAbortRef.current?.signal,
        },
        true
      );
      setVaultTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const merged = [...prev];
        for (const t of res.tracks) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            merged.push(t);
          }
        }
        return merged;
      });
      setVaultTotal(res.total);
    } finally {
      setVaultPaging(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim()) return;
    triggerHaptic('light');
    await createPlaylist(newPlaylistTitle.trim());
    setNewPlaylistTitle('');
    setIsCreating(false);
  };

  async function moveList(id: string, direction: -1 | 1) {
    try {
      await getLibraryRepository().movePlaylist(id,direction);
      await useLibraryStore.getState().loadPlaylists();
    } catch {setFeedback('Could not change playlist order. Reopen the library and retry.');}
  }
  const handlePlayAll = (tracks: (GatekeepTrack | null)[], shuffle = false, playlistId?: string) => {
    const valid = tracks.filter((t): t is GatekeepTrack => Boolean(t));
    if (valid.length === 0) return;
    triggerHaptic('medium');

    const toPlay = shuffle ? [...valid].sort(() => Math.random() - 0.5) : valid;
    usePlayerStore.getState().clearQueue();
    playGatekeepTrack(toPlay[0], playlistId, playlistId || toPlay.length > 1 ? 'saved_playlist' : 'user_queue');
    for (let i = 1; i < toPlay.length; i++) {
      addToQueue(toPlay[i], playlistId || toPlay.length > 1 ? 'saved_playlist' : 'user_queue');
    }
    if (!shuffle && usePlayerStore.getState().isFlowEnabled) {
      usePlayerStore.getState().optimizePlaylistQueueForFlow();
    }
  };

  const playFromCollection = (tracks: (GatekeepTrack | null)[], selectedTrack: GatekeepTrack, playlistId?: string) => {
    const valid = tracks.filter((t): t is GatekeepTrack => Boolean(t));
    const startIdx = valid.findIndex((t) => t.id === selectedTrack.id);
    if (startIdx < 0) {
      usePlayerStore.getState().clearQueue();
      playGatekeepTrack(selectedTrack, playlistId);
      return;
    }
    const ordered = [valid[startIdx], ...valid.slice(startIdx + 1), ...valid.slice(0, startIdx)];
    handlePlayAll(ordered.slice(0, 60), false, playlistId);
  };

  const handleExportBackup = async () => {
    triggerHaptic('light');
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gatekeep_library_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Library backup exported successfully!');
      setTimeout(() => setFeedback(null), 2500);
    } catch (err: any) {
      alert(`Export failed: ${err?.message}`);
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    triggerHaptic('light');
    try {
      if(file.size>16*1024*1024)throw new Error('Choose a file smaller than 16 MB.');
      const text = await file.text();
      const res = await importBackup(text);
      setFeedback(`Restored ${res.importedPlaylists} playlists & ${res.importedFavourites} liked songs!`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      alert(`Restore failed: ${err?.message || 'Invalid backup file'}`);
    }
  };

  const formatDuration = (ms: number) => {
    const sec = Math.floor(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // If a playlist is actively selected, view its entries
  if (activePlaylist) {
    return (
      <div className="space-y-4">
        {/* Playlist Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => useLibraryStore.setState({ activePlaylist: null })}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-neutral-300 hover:text-white transition cursor-pointer"
              aria-label="Back to playlists"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate font-sans">
                {activePlaylist.title}
              </h2>
              <p className="text-[10px] font-sans text-neutral-400">
                {activePlaylist.entries.length} Tracks {activePlaylist.isImported ? '• Imported' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayAll(activePlaylist.entries.map((e) => e.track), false, activePlaylist.id)}
              disabled={!activePlaylist.entries.some(e=>e.track)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-lime-300 hover:bg-lime-200 disabled:opacity-40 text-black text-xs font-semibold tracking-wide transition cursor-pointer"
            >
              <Play className="w-3 h-3 fill-black" />
              <span>Play All</span>
            </button>

            <button
              type="button"
              onClick={() => handlePlayAll(activePlaylist.entries.map((e) => e.track), true, activePlaylist.id)}
              disabled={!activePlaylist.entries.some(e=>e.track)}
              className="p-1.5 rounded-sm bg-white/[0.05] hover:bg-white/[0.1] text-neutral-300 hover:text-white transition cursor-pointer"
              title="Shuffle Play"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={async () => {
                if (confirm(`Delete playlist "${activePlaylist.title}"?`)) {
                  await deletePlaylist(activePlaylist.id);
                }
              }}
              className="p-1.5 rounded-sm bg-white/[0.05] hover:bg-white/[0.05] text-neutral-400 hover:text-neutral-300 transition cursor-pointer"
              title="Delete Playlist"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-neutral-300">
          <button onClick={()=>{setRename(activePlaylist.title);setEditing(!editing);}}>{editing?'Done editing':'Edit playlist'}</button>
          <button onClick={async()=>{try{const id=await getLibraryRepository().duplicatePlaylist(activePlaylist.id);await useLibraryStore.getState().loadPlaylists();await loadPlaylistDetails(id);setEditing(false);}catch{setFeedback('Could not duplicate playlist.');}}}>Duplicate</button>
          <button disabled={!activePlaylist.entries.some(e=>e.track)} onClick={()=>{activePlaylist.entries.forEach(e=>{if(e.track)addToQueue(e.track);});setFeedback('Added playable tracks to queue.');}}>Queue playlist</button>
        </div>
        {feedback && <p role="status" className="text-xs text-neutral-400">{feedback}</p>}
        {editing && <form className="flex gap-3" onSubmit={async e=>{e.preventDefault();if(rename.trim())await renamePlaylist(activePlaylist.id,rename.trim());}}>
          <input className="min-w-0 flex-1 bg-neutral-900 p-2" aria-label="Playlist name" required maxLength={512} value={rename} onChange={e=>setRename(e.target.value)}/><button>Rename</button>
        </form>}
        {/* Playlist Tracks List */}
        <div className="space-y-1">
          {activePlaylist.entries.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500 font-sans">
              Playlist is empty. Add tracks from Discover or Search.
            </div>
          ) : (
            activePlaylist.entries.map((entry, idx) => {
              const track = entry.track;
              const move=async (direction:number)=>{
                const ids=activePlaylist.entries.map(e=>e.id);
                [ids[idx],ids[idx+direction]]=[ids[idx+direction],ids[idx]];
                try{await useLibraryStore.getState().reorderPlaylist(activePlaylist.id,ids);}catch{setFeedback('Playlist changed. Reopen it and retry.');}
              };
              const order=editing && <span className="flex gap-1"><button type="button" aria-label={'Move '+entry.originalTitle+' up'} disabled={idx===0} onClick={()=>move(-1)}>↑</button><button type="button" aria-label={'Move '+entry.originalTitle+' down'} disabled={idx===activePlaylist.entries.length-1} onClick={()=>move(1)}>↓</button></span>;
              if (!track) return <div key={entry.id} className="flex items-center gap-3 border-b border-white/10 py-3 text-sm">
                {order}<span className="text-neutral-400">{idx + 1}</span>
                <div className="min-w-0 flex-1"><p>{entry.originalTitle}</p><p className="text-xs text-neutral-400">{entry.originalArtist}</p></div>
                <small className="text-neutral-400">{entry.matchStatus === 'NEEDS_REVIEW' ? 'Needs review' : 'Unmatched'}</small>
                <button type="button" aria-label={`Remove ${entry.originalTitle}`} onClick={() => removeTrackFromPlaylist(entry.id)}><X size={14} /></button>
              </div>;
              const isCurrent = currentTrack.id === track.id;

              return (
                <div
                  key={entry.id}
                  className={`group flex items-center gap-3 px-3 py-2 rounded transition-all ${
                    isCurrent ? 'bg-white/[0.08] border border-lime-300/30' : 'hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  {order}<span className="text-[10px] font-sans text-neutral-400 w-5 text-center shrink-0">
                    {(idx + 1).toString().padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={() => playFromCollection(activePlaylist.entries.map((item) => item.track), track, activePlaylist.id)}
                    className="relative w-9 h-9 rounded-lg overflow-hidden bg-neutral-900 border border-white/15 shrink-0 flex items-center justify-center cursor-pointer"
                  >
                    {track.albumArt ? (
                      <img loading="lazy" decoding="async" src={track.albumArt} alt={track.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music className="w-4 h-4 text-neutral-500" />
                    )}
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <Play className="w-3.5 h-3.5 text-lime-300 fill-lime-300" />
                    </div>
                  </button>

                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => playFromCollection(activePlaylist.entries.map((item) => item.track), track, activePlaylist.id)}>
                    <p className={`text-xs sm:text-sm font-semibold truncate ${isCurrent ? 'text-lime-300' : 'text-neutral-100 group-hover:text-white'}`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-neutral-300 truncate mt-0.5">
                      {track.artist} {track.album ? `• ${track.album}` : ''}
                    </p>
                  </div>

                  <span className="text-xs font-sans text-neutral-300 tabular-nums shrink-0">
                    {formatDuration(track.durationMs)}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => playNext(track)}
                      className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/[0.08]"
                      title="Play Next"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addToQueue(track)}
                      className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/[0.08]"
                      title="Add to Queue"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTrackFromPlaylist(entry.id)}
                      className="p-1 rounded text-neutral-400 hover:text-neutral-300 hover:bg-white/[0.05]"
                      title="Remove from Playlist"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {canUseVaultLibrary && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
          <div className="inline-flex items-center rounded-md bg-white/[0.04] p-0.5 border border-white/[0.08]">
            <button
              type="button"
              aria-pressed={!isVaultLibraryEnabled}
              onClick={() => {
                triggerHaptic('light');
                setIsVaultLibraryEnabled(false);
              }}
              className={`px-3 py-1 text-xs rounded transition cursor-pointer font-sans ${
                !isVaultLibraryEnabled
                  ? 'bg-white text-black font-semibold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              Personal Library
            </button>
            <button
              type="button"
              aria-pressed={isVaultLibraryEnabled}
              onClick={() => {
                triggerHaptic('light');
                setIsVaultLibraryEnabled(true);
              }}
              className={`px-3 py-1 text-xs rounded transition cursor-pointer font-sans ${
                isVaultLibraryEnabled
                  ? 'bg-emerald-400 text-black font-semibold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              Vault Library{vaultTotal > 0 ? ` (${vaultTotal})` : ''}
            </button>
          </div>
          <span className="text-[11px] font-mono text-neutral-400">
            {isVaultLibraryEnabled ? 'Drive Vault · FLOW Analyzed' : 'Synced Playlists & Likes'}
          </span>
        </div>
      )}

      {vaultModeActive ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="search"
              value={vaultQuery}
              onChange={(e) => setVaultQuery(e.target.value)}
              placeholder="Filter Vault tracks, artists, albums..."
              aria-label="Filter Vault library"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-white/[0.04] border border-white/[0.1] text-xs text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-400/60"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={vaultTracks.length === 0}
                onClick={() => {
                  usePlayerStore.getState().clearQueue();
                  handlePlayAll(vaultTracks, false);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition disabled:opacity-40 cursor-pointer"
              >
                <Play className="w-3 h-3" fill="currentColor" />
                <span>Play All</span>
              </button>
              <button
                type="button"
                disabled={vaultTracks.length === 0}
                onClick={() => {
                  usePlayerStore.getState().clearQueue();
                  handlePlayAll(vaultTracks, true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-neutral-200 transition disabled:opacity-40 cursor-pointer"
              >
                <Shuffle className="w-3 h-3" />
                <span>Shuffle</span>
              </button>
              <ProfileButton />
            </div>
          </div>

          {vaultError && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {vaultError}
            </div>
          )}

          {vaultLoading ? (
            <p className="py-10 text-center text-xs text-neutral-400" role="status">
              Loading Vault recordings...
            </p>
          ) : vaultTracks.length === 0 ? (
            <p className="py-10 text-center text-xs text-neutral-400">
              No matching Vault tracks found.
            </p>
          ) : (
            <>
              <div className="space-y-1">
                {vaultTracks.map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={idx}
                    detail={`${track.artist}${track.vibeTag ? ` · ${track.vibeTag}` : ''}`}
                    onPlay={(selected, selectedIdx) => {
                      triggerHaptic('medium');
                      usePlayerStore.getState().clearQueue();
                      const queueTail = vaultTracks.slice(selectedIdx + 1, selectedIdx + 25);
                      handlePlayAll([selected, ...queueTail], false);
                    }}
                  />
                ))}
              </div>
              {vaultTracks.length < vaultTotal && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={vaultPaging}
                    onClick={() => void loadMoreVaultTracks()}
                    className="px-4 py-1.5 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-neutral-200 transition disabled:opacity-40 cursor-pointer"
                  >
                    {vaultPaging ? 'Loading...' : `Load more Vault tracks (${vaultTracks.length} / ${vaultTotal})`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          {/* Sub navigation rail */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.1] pb-2.5">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setSubTab('playlists')}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 transition cursor-pointer font-sans ${
              subTab === 'playlists'
                ? 'text-lime-300 border-b-2 border-lime-300 font-semibold'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Playlists ({playlists.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('favourites')}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 transition cursor-pointer font-sans ${
              subTab === 'favourites'
                ? 'text-lime-300 border-b-2 border-lime-300 font-semibold'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>Liked ({favourites.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 transition cursor-pointer font-sans ${
              subTab === 'history'
                ? 'text-lime-300 border-b-2 border-lime-300 font-semibold'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>History ({history.length})</span>
          </button>
        </div>

        {subTab==='playlists' && playlists.length>1 && <button type="button" className="text-xs text-neutral-300" aria-pressed={ordering} onClick={()=>setOrdering(!ordering)}>{ordering?'Done':'Reorder playlists'}</button>}
        <ProfileButton />
        {subTab === 'playlists' && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sans text-neutral-200 hover:text-white transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-2.5 text-xs font-sans bg-white/[0.05] border border-white/10 text-neutral-300 rounded text-center">
          {feedback}
        </div>
      )}

      {/* Create Playlist Modal / Input */}
      {isCreating && (
        <form onSubmit={handleCreatePlaylist} className="p-3 rounded bg-white/[0.03] border border-white/10 flex items-center gap-2">
          <input
            type="text"
            autoFocus
            value={newPlaylistTitle}
            onChange={(e) => setNewPlaylistTitle(e.target.value)}
            placeholder="Playlist title..."
            className="flex-1 bg-transparent text-sm text-white focus:outline-none"
          />
          <button type="submit" className="px-3 py-1 rounded-lg bg-white text-black text-xs font-semibold cursor-pointer">
            Create
          </button>
          <button type="button" onClick={() => setIsCreating(false)} className="p-1 text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {/* 1. PLAYLISTS VIEW */}
      {subTab === 'playlists' && (
        <div>
          {playlists.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Disc3 className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-xs text-neutral-400">No playlists saved yet.</p>
              <p className="text-[10px] text-neutral-500">Create a playlist or import one from the Migrate tab.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playlists.map((pl, index) => (
                <div
                  key={pl.id}
                  className="group p-3 rounded bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.1] hover:border-lime-300/35 transition flex items-center justify-between cursor-pointer"
                >
                  <button type="button" onClick={() => loadPlaylistDetails(pl.id)} className="flex flex-1 items-center gap-3 min-w-0 text-left">
                    <div className="w-11 h-11 rounded-lg bg-neutral-900 border border-white/15 overflow-hidden shrink-0 flex items-center justify-center">
                      {pl.coverArt ? (
                        <img loading="lazy" decoding="async" src={pl.coverArt} alt={pl.title} className="w-full h-full object-cover" />
                      ) : (
                        <Disc3 className="w-5 h-5 text-neutral-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-lime-300 transition-colors">
                        {pl.title}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-sans text-neutral-300">
                          {pl.trackCount} tracks
                        </span>
                        {pl.isImported && (
                          <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-lime-300/10 text-lime-300">
                            Imported
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  {ordering && <span className="flex gap-2">
                    <button type="button" aria-label={'Move '+pl.title+' earlier'} disabled={index===0} onClick={()=>moveList(pl.id,-1)}>↑</button>
                    <button type="button" aria-label={'Move '+pl.title+' later'} disabled={index===playlists.length-1} onClick={()=>moveList(pl.id,1)}>↓</button>
                  </span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. LIKED SONGS VIEW */}
      {subTab === 'favourites' && (
        <div className="space-y-1">
          {favourites.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Heart className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-xs text-neutral-400">No liked songs yet.</p>
              <p className="text-[10px] text-neutral-500">Tap the heart on any track to add it here.</p>
            </div>
          ) : (
            favourites.map((track, idx) => (
              <div
                key={`fav-${track.id}-${idx}`}
                className="group flex items-center gap-3 px-3 py-2 rounded bg-white/[0.015] hover:bg-white/[0.05] border border-transparent hover:border-white/[0.06] transition"
              >
                <span className="text-[10px] font-sans text-neutral-400 w-5 text-center shrink-0">
                  {(idx + 1).toString().padStart(2, '0')}
                </span>

                <button
                  type="button"
                  onClick={() => playFromCollection(favourites, track)}
                  className="relative w-9 h-9 rounded-lg overflow-hidden bg-neutral-900 border border-white/10 shrink-0 flex items-center justify-center cursor-pointer"
                >
                  {track.albumArt ? (
                    <img loading="lazy" decoding="async" src={track.albumArt} alt={track.title} className="w-full h-full object-cover" />
                  ) : (
                    <Music className="w-4 h-4 text-neutral-600" />
                  )}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <Play className="w-3.5 h-3.5 text-white fill-white" />
                  </div>
                </button>

                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => playFromCollection(favourites, track)}>
                  <p className="text-xs sm:text-sm font-semibold text-white group-hover:text-lime-300 transition-colors truncate">
                    {track.title}
                  </p>
                  <p className="text-[11px] text-neutral-300 truncate mt-0.5">
                    {track.artist} {track.album ? `• ${track.album}` : ''}
                  </p>
                </div>

                <span className="text-xs font-sans text-neutral-300 tabular-nums shrink-0">
                  {formatDuration(track.durationMs)}
                </span>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleFavourite(track)}
                    className="p-1 rounded text-lime-300 hover:text-lime-200 transition"
                    title="Unlike"
                  >
                    <Heart className="w-3.5 h-3.5 fill-current text-lime-300" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addToQueue(track)}
                    className="p-1 rounded text-neutral-400 hover:text-white"
                    title="Add to Queue"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. LISTENING HISTORY VIEW */}
      {subTab === 'history' && (
        <div className="space-y-1">
          {history.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Clock className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-xs text-neutral-400">Listening history is empty.</p>
              <p className="text-[10px] text-neutral-500">Tracks played on GATEKEEP appear here automatically.</p>
            </div>
          ) : (
            history.map((item, idx) => (
              <div
                key={item.id || idx}
                className="group flex items-center gap-3 px-3 py-2 rounded bg-white/[0.015] hover:bg-white/[0.05] border border-transparent hover:border-white/[0.06] transition"
              >
                <button
                  type="button"
                  onClick={() => playFromCollection(history.map((h) => h.track), item.track)}
                  className="relative w-9 h-9 rounded-lg overflow-hidden bg-neutral-900 border border-white/10 shrink-0 flex items-center justify-center cursor-pointer"
                >
                  {item.track.albumArt ? (
                    <img loading="lazy" decoding="async" src={item.track.albumArt} alt={item.track.title} className="w-full h-full object-cover" />
                  ) : (
                    <Music className="w-4 h-4 text-neutral-600" />
                  )}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <Play className="w-3.5 h-3.5 text-white fill-white" />
                  </div>
                </button>

                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => playFromCollection(history.map((h) => h.track), item.track)}>
                  <p className="text-xs sm:text-sm font-semibold text-white group-hover:text-lime-300 transition-colors truncate">
                    {item.track.title}
                  </p>
                  <p className="text-[11px] text-neutral-300 truncate mt-0.5">
                    {item.track.artist}
                  </p>
                </div>

                <span className="text-[10px] font-sans text-neutral-400 shrink-0">
                  {new Date(item.playedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Backup & Storage Actions Footer */}
      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10px] font-sans text-neutral-400">
        <input
          ref={fileRestoreRef}
          type="file"
          accept=".json"
          onChange={handleRestoreBackup}
          className="hidden"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/[0.03] hover:bg-white/[0.08] text-neutral-300 hover:text-white transition cursor-pointer"
            title="Export full library backup as JSON"
          >
            <Download className="w-3 h-3" />
            <span>EXPORT BACKUP</span>
          </button>

          <button
            type="button"
            onClick={() => fileRestoreRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/[0.03] hover:bg-white/[0.08] text-neutral-300 hover:text-white transition cursor-pointer"
            title="Restore library from JSON backup"
          >
            <Upload className="w-3 h-3" />
            <span>RESTORE</span>
          </button>
        </div>

        <button
          type="button"
          onClick={async () => {
            if (confirm(getLibraryDb().name==='gatekeep-library'?'Clear this guest library?':'Clear this account library across synced devices?')) {
              await clearAllData();
              setFeedback('Library cleared.');
              setTimeout(() => setFeedback(null), 2000);
            }
          }}
          className="text-neutral-500 hover:text-neutral-300 transition cursor-pointer"
        >
          Clear library
        </button>
      </div>
        </>
      )}
    </div>
  );
}

export default LibraryView;
