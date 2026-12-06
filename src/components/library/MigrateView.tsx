'use client';

import React, { useState, useRef } from 'react';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { triggerHaptic } from '@/lib/haptics';
import {
  Upload,
  Play,
  Plus,
  ListPlus,
  RotateCcw,
  Check,
  AlertCircle,
  HelpCircle,
  Loader2,
  Music,
  ArrowRight,
  Disc3,
  BookmarkCheck,
} from 'lucide-react';
import type { MatchedImportTrack } from '@/engine/library/types';
import type { GatekeepTrack } from '@/engine/types/track';

export function MigrateView() {
  const [matchRecordings, setMatchRecordings] = useState(true);
  const [unifiedInput, setUnifiedInput] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [exportLists, setExportLists] = useState<{ name: string; items: unknown[] }[]>([]);
  const [chosenList, setChosenList] = useState(0);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isImporting = useLibraryStore((s) => s.isImporting);
  const importProgress = useLibraryStore((s) => s.importProgress);
  const matchedImport = useLibraryStore((s) => s.matchedImport);
  const error = useLibraryStore((s) => s.error);
  const startImport = useLibraryStore((s) => s.startImport);
  const cancelImport = useLibraryStore((s) => s.cancelImport);
  const resetImport = useLibraryStore((s) => s.resetImport);
  const applyImportResults = useLibraryStore((s) => s.applyImportResults);
  const updateMatchedCandidate = useLibraryStore((s) => s.updateMatchedCandidate);

  const handleStartUnifiedImport = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!unifiedInput.trim() || isImporting) return;
    triggerHaptic('medium');
    await startImport('auto', unifiedInput.trim(), matchRecordings);
  };

  const processFile = async (file: File) => {
    triggerHaptic('medium');
    setExportLists([]);
    if (file.size > 16 * 1024 * 1024) {
      useLibraryStore.setState({ error: 'Choose a playlist file under 16 MB.' });
      return;
    }
    const name = file.name.toLowerCase();
    if (name.endsWith('.json')) {
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data.version && Array.isArray(data.playlists) && data.playlists.length > 1) {
          setExportLists(data.playlists.filter((p: { items?: unknown[] }) => Array.isArray(p?.items)));
          setChosenList(0);
          return;
        }
        await startImport('spotify_json', text, matchRecordings);
      } catch {
        useLibraryStore.setState({ error: 'Choose a valid Spotify playlist JSON file.' });
      }
      return;
    }
    await startImport('auto', file, matchRecordings);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processFile(file);
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await processFile(file);
      return;
    }
    const droppedText = e.dataTransfer?.getData('text/plain');
    if (droppedText?.trim()) {
      setUnifiedInput(droppedText);
    }
  };

  const handleApply = async (
    action: 'play_now' | 'add_to_queue' | 'play_next' | 'replace_queue' | 'save_playlist'
  ) => {
    triggerHaptic('medium');
    if (saving) return;
    setSaving(true);
    try { await applyImportResults(action); }
    catch { setFeedbackMessage('Could not save the playlist. Retry when storage is available.'); setSaving(false); return; }
    setFeedbackMessage(
      action === 'play_now'
        ? 'Playing playlist now!'
        : action === 'add_to_queue'
        ? 'Added matched tracks to queue!'
        : action === 'play_next'
        ? 'Playlist queued to play next!'
        : action === 'replace_queue'
        ? 'Replaced playback queue!'
        : 'Saved to Your Playlists!'
    );
    setTimeout(() => {
      setFeedbackMessage(null);
      if (useLibraryStore.getState().matchedImport?.importId === matchedImport?.importId) resetImport();
      setSaving(false);
    }, 1800);
  };

  // If match results are ready, show confirmation & review screen
  if (matchedImport) {
    const matchedCount = matchedImport.tracks.filter((t) => t.status === 'MATCHED').length;
    const reviewCount = matchedImport.tracks.filter((t) => t.status === 'NEEDS_REVIEW').length;
    const unavailableCount = matchedImport.tracks.filter((t) => t.status === 'UNAVAILABLE').length;

    return (
      <div className="space-y-5">
        {/* Header Summary */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded bg-[#0E0E12] border border-white/[0.08]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded bg-neutral-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
              {matchedImport.coverArt ? (
                <img loading="lazy" decoding="async" src={matchedImport.coverArt} alt={matchedImport.playlistName} className="w-full h-full object-cover" />
              ) : (
                <Disc3 className="w-6 h-6 text-neutral-500" />
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[9px] font-sans  text-neutral-400">
                Import summary
              </span>
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {matchedImport.playlistName}
              </h2>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-white/[0.06] text-neutral-300 border border-white/10">
                  {matchedImport.tracks.length} Tracks
                </span>
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-white/[0.05] text-neutral-300 border border-white/10">
                  {matchedCount} Matched
                </span>
                {reviewCount > 0 && (
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-white/[0.05] text-neutral-300 border border-white/10">
                    {reviewCount} Review
                  </span>
                )}
                {unavailableCount > 0 && (
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-white/[0.05] text-neutral-300 border border-white/10">
                    {unavailableCount} Unavailable
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={resetImport}
            className="text-xs font-sans text-neutral-400 hover:text-white px-2.5 py-1 rounded bg-white/[0.03] hover:bg-white/[0.08] transition"
          >
            Start Over
          </button>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={saving || !matchedCount}
            onClick={() => handleApply('play_now')}
            className="flex items-center gap-2 px-4 py-2 rounded-sm bg-white hover:bg-neutral-200 text-black text-xs font-semibold tracking-wide transition  cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-black" />
            <span>Play now</span>
          </button>

          <button
            type="button"
            disabled={saving || !matchedCount}
            onClick={() => handleApply('add_to_queue')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add to queue</span>
          </button>

          <button
            type="button"
            disabled={saving || !matchedCount}
            onClick={() => handleApply('play_next')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span>Play next</span>
          </button>

          <button
            type="button"
            disabled={saving || !matchedCount}
            onClick={() => handleApply('replace_queue')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replace queue</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleApply('save_playlist')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer ml-auto"
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-neutral-300" />
            <span>Save playlist</span>
          </button>
        </div>

        {feedbackMessage && (
          <div className="p-3 text-center text-xs font-sans bg-white/[0.05] border border-white/10 text-neutral-300 rounded">
            {feedbackMessage}
          </div>
        )}

        {/* Matched Tracks List */}
        <div className="space-y-1.5">
          {matchedImport.tracks.map((item, idx) => (
            <MatchedRowItem
              key={`match-${idx}-${item.original.title}`}
              item={item}
              index={idx + 1}
              onSelectCandidate={(cand) => updateMatchedCandidate(idx, cand)}
            />
          ))}
        </div>
      </div>
    );
  }

  // Active Real-Time Progress View
  if (isImporting && importProgress) {
    const pct = Math.round((importProgress.current / importProgress.total) * 100);

    return (
      <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-5">
        <div className="w-14 h-14 rounded bg-white/[0.04] border border-white/10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-white animate-spin" />
        </div>

        <div className="space-y-1.5 max-w-md">
          <span className="text-[10px] font-sans  text-neutral-400">
            Matching recordings
          </span>
          <h3 className="text-base sm:text-lg font-bold text-white">
            Resolving {importProgress.current} of {importProgress.total} tracks
          </h3>
          <p className="text-xs text-neutral-400 truncate font-sans">
            {importProgress.currentTrackName}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="w-full max-w-md h-2 rounded-sm bg-white/[0.08] overflow-hidden border border-white/10">
          <div
            className="h-full bg-white transition-all duration-200 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Live Counters */}
        <div className="flex items-center gap-3 text-[11px] font-sans">
          <span className="text-neutral-300">{importProgress.matched} Matched</span>
          <span className="text-neutral-500">•</span>
          <span className="text-neutral-300">{importProgress.review} Review</span>
          <span className="text-neutral-500">•</span>
          <span className="text-neutral-300">{importProgress.unavailable} Unavailable</span>
        </div>

        <button
          type="button"
          onClick={cancelImport}
          className="px-4 py-1.5 rounded-sm text-xs font-sans text-neutral-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] transition cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }

  // Default Input Form
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
          Import playlist or songs
        </h2>
        <p className="text-xs text-neutral-400 max-w-xl">
          Paste any Spotify, YouTube, YouTube Music, Apple Music, JioSaavn, Deezer, SoundCloud, or Tidal link, a song list, or drop a CSV/JSON file in one place.
        </p>
      </div>

      {error && (
        <div className="p-3 text-xs bg-white/[0.05] border border-white/10 text-neutral-300 rounded leading-relaxed">
          {error}
        </div>
      )}

      {exportLists.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded bg-white/[0.03] border border-white/10 text-xs">
          <select
            aria-label="Playlist in export"
            className="max-w-full bg-neutral-900 border border-white/15 rounded px-2.5 py-1.5 text-white"
            value={chosenList}
            onChange={(e) => setChosenList(Number(e.target.value))}
          >
            {exportLists.map((list, i) => (
              <option key={i} value={i}>
                {list.name} ({list.items.length})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="px-3 py-1.5 rounded bg-white text-black font-semibold cursor-pointer"
            onClick={() =>
              startImport(
                'spotify_json',
                JSON.stringify({ playlists: [exportLists[chosenList]] }),
                matchRecordings
              )
            }
          >
            Import selected playlist
          </button>
        </div>
      )}

      <form onSubmit={handleStartUnifiedImport} className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingFile) setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDropFile}
          className={`rounded border transition ${
            isDraggingFile
              ? 'border-white/50 bg-white/[0.06]'
              : 'border-white/10 bg-white/[0.02]'
          }`}
        >
          <textarea
            id="unified-migrate-input"
            aria-label="Paste playlist link, tracklist, or drop a file"
            rows={6}
            value={unifiedInput}
            onChange={(e) => setUnifiedInput(e.target.value)}
            placeholder={
              'Paste anything here:\n• Spotify / YouTube / YouTube Music / Apple Music / JioSaavn / Deezer / Tidal / SoundCloud link\n• Multiple links or plain track names (one per line, e.g. Arijit Singh - Tum Hi Ho)\n• Or drop a CSV / JSON / TXT file here'
            }
            className="w-full bg-transparent px-4 py-3 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none font-sans resize-y leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-t border-white/[0.06] bg-white/[0.015]">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-neutral-300 hover:text-white transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload CSV / JSON / TXT</span>
              </button>
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={matchRecordings}
                  onChange={(e) => setMatchRecordings(e.target.checked)}
                />
                <span>Match tracks</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!unifiedInput.trim() || isImporting}
              className="px-5 py-2 rounded bg-white hover:bg-neutral-200 disabled:opacity-40 text-black text-xs font-semibold tracking-wide transition cursor-pointer"
            >
              {isImporting ? 'Importing...' : 'Match & Import'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

interface MatchedRowItemProps {
  item: MatchedImportTrack;
  index: number;
  onSelectCandidate: (candidate: GatekeepTrack) => void;
}

function MatchedRowItem({ item, index, onSelectCandidate }: MatchedRowItemProps) {
  const [showAlternatives, setShowAlternatives] = useState(false);

  return (
    <div className="group p-2.5 rounded bg-white/[0.02] border border-white/[0.05] flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-sans text-neutral-400 w-5 text-center shrink-0">
          {index.toString().padStart(2, '0')}
        </span>

        {/* Thumbnail */}
        <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
          {item.candidateTrack?.albumArt ? (
            <img loading="lazy" decoding="async" src={item.candidateTrack.albumArt} alt={item.original.title} className="w-full h-full object-cover" />
          ) : (
            <Music className="w-4 h-4 text-neutral-600" />
          )}
        </div>

        {/* Track info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-xs sm:text-sm font-semibold text-white truncate">
              {item.candidateTrack ? item.candidateTrack.title : item.original.title}
            </p>
            {item.status === 'MATCHED' && (
              <span className="text-[9px] font-sans px-1.5 py-0.2 rounded bg-white/[0.05] text-neutral-300 border border-white/10 shrink-0">
                Matched ({Math.round(item.confidence * 100)}%)
              </span>
            )}
            {item.status === 'NEEDS_REVIEW' && (
              <span className="text-[9px] font-sans px-1.5 py-0.2 rounded bg-white/[0.05] text-neutral-300 border border-white/10 shrink-0">
                Needs review
              </span>
            )}
            {item.status === 'UNAVAILABLE' && (
              <span className="text-[9px] font-sans px-1.5 py-0.2 rounded bg-white/[0.05] text-neutral-300 border border-white/10 shrink-0">
                Unavailable
              </span>
            )}
          </div>
          <p className="text-[11px] text-neutral-400 truncate mt-0.5">
            {item.candidateTrack ? item.candidateTrack.artist : item.original.artist}
            {item.original.title !== item.candidateTrack?.title && item.candidateTrack && (
              <span className="text-neutral-400 italic"> (Imported: {item.original.title} — {item.original.artist})</span>
            )}
          </p>
          {item.versionConflictReason && (
            <p className="text-[10px] text-neutral-300/90 font-sans mt-0.5">
              ⚠ {item.versionConflictReason}
            </p>
          )}
        </div>

        {/* Alternative Candidates Switcher */}
        {item.alternativeCandidates && item.alternativeCandidates.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAlternatives((prev) => !prev)}
            className="text-[10px] font-sans px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-neutral-300 transition cursor-pointer"
          >
            {showAlternatives ? 'Hide' : `${item.alternativeCandidates.length} Alts`}
          </button>
        )}
      </div>

      {/* Alternative candidate picker */}
      {showAlternatives && item.alternativeCandidates && (
        <div className="pl-8 pt-1.5 space-y-1 border-t border-white/[0.05]">
          <p className="text-[10px] font-sans text-neutral-400 uppercase tracking-widest">
            Select alternative candidate:
          </p>
          {item.alternativeCandidates.map((alt) => (
            <div
              key={alt.id}
              onClick={() => {
                onSelectCandidate(alt);
                setShowAlternatives(false);
              }}
              className="flex items-center justify-between p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] cursor-pointer text-xs transition"
            >
              <div className="truncate min-w-0 pr-2">
                <span className="text-white font-medium">{alt.title}</span>
                <span className="text-neutral-400 text-[11px]"> • {alt.artist} ({alt.album})</span>
              </div>
              <span className="text-[10px] font-sans text-neutral-300 shrink-0">SELECT</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default MigrateView;
