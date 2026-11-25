'use client';

import React, { useState, useRef } from 'react';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { triggerHaptic } from '@/lib/haptics';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  FileCode,
  Play,
  Plus,
  ListPlus,
  RotateCcw,
  Check,
  AlertCircle,
  HelpCircle,
  Loader2,
  X,
  Music,
  ArrowRight,
  Disc3,
  BookmarkCheck,
} from 'lucide-react';
import type { MatchedImportTrack } from '@/engine/library/types';
import type { GatekeepTrack } from '@/engine/types/track';

export function MigrateView() {
  const [inputUrl, setInputUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [activeMode, setActiveMode] = useState<'url' | 'file' | 'text'>('url');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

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

  const isAuthenticated = useSpotifyStore((s) => s.isAuthenticated);

  const handleStartUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputUrl.trim()) return;
    triggerHaptic('medium');
    await startImport('spotify_url', inputUrl.trim());
  };

  const handleStartTextImport = async () => {
    if (!pasteText.trim()) return;
    triggerHaptic('medium');
    await startImport('text_list', pasteText.trim());
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    triggerHaptic('medium');

    const name = file.name.toLowerCase();
    if (name.endsWith('.csv')) {
      await startImport('exportify_csv', file);
    } else if (name.endsWith('.json')) {
      await startImport('spotify_json', file);
    } else {
      await startImport('text_list', file);
    }
  };

  const handleApply = async (
    action: 'play_now' | 'add_to_queue' | 'play_next' | 'replace_queue' | 'save_playlist'
  ) => {
    triggerHaptic('medium');
    await applyImportResults(action);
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
      resetImport();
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
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#0E0E12] border border-white/[0.08]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-neutral-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
              {matchedImport.coverArt ? (
                <img src={matchedImport.coverArt} alt={matchedImport.playlistName} className="w-full h-full object-cover" />
              ) : (
                <Disc3 className="w-6 h-6 text-neutral-500" />
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[9px] font-mono tracking-widest uppercase text-neutral-400">
                IMPORT SUMMARY // READY
              </span>
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {matchedImport.playlistName}
              </h2>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-neutral-300 border border-white/10">
                  {matchedImport.tracks.length} Tracks
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
                  {matchedCount} Matched
                </span>
                {reviewCount > 0 && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/20">
                    {reviewCount} Review
                  </span>
                )}
                {unavailableCount > 0 && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/20">
                    {unavailableCount} Unavailable
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={resetImport}
            className="text-xs font-mono text-neutral-400 hover:text-white px-2.5 py-1 rounded bg-white/[0.03] hover:bg-white/[0.08] transition"
          >
            Start Over
          </button>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleApply('play_now')}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-neutral-200 text-black text-xs font-semibold tracking-wide transition shadow-[0_2px_12px_rgba(255,255,255,0.2)] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-black" />
            <span>PLAY NOW</span>
          </button>

          <button
            type="button"
            onClick={() => handleApply('add_to_queue')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ADD TO QUEUE</span>
          </button>

          <button
            type="button"
            onClick={() => handleApply('play_next')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <ListPlus className="w-3.5 h-3.5" />
            <span>PLAY NEXT</span>
          </button>

          <button
            type="button"
            onClick={() => handleApply('replace_queue')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>REPLACE QUEUE</span>
          </button>

          <button
            type="button"
            onClick={() => handleApply('save_playlist')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition cursor-pointer ml-auto"
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-neutral-300" />
            <span>SAVE PLAYLIST</span>
          </button>
        </div>

        {feedbackMessage && (
          <div className="p-3 text-center text-xs font-mono bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 rounded-xl">
            {feedbackMessage}
          </div>
        )}

        {/* Matched Tracks List */}
        <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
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
        <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-white animate-spin" />
        </div>

        <div className="space-y-1.5 max-w-md">
          <span className="text-[10px] font-mono tracking-widest uppercase text-neutral-400">
            IMPORTING // DETERMINISTIC MATCHING
          </span>
          <h3 className="text-base sm:text-lg font-bold text-white">
            Resolving {importProgress.current} of {importProgress.total} tracks
          </h3>
          <p className="text-xs text-neutral-400 truncate font-mono">
            {importProgress.currentTrackName}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="w-full max-w-md h-2 rounded-full bg-white/[0.08] overflow-hidden border border-white/10">
          <div
            className="h-full bg-white transition-all duration-200 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Live Counters */}
        <div className="flex items-center gap-3 text-[11px] font-mono">
          <span className="text-neutral-300">{importProgress.matched} Matched</span>
          <span className="text-neutral-500">•</span>
          <span className="text-neutral-300">{importProgress.review} Review</span>
          <span className="text-neutral-500">•</span>
          <span className="text-neutral-300">{importProgress.unavailable} Unavailable</span>
        </div>

        <button
          type="button"
          onClick={cancelImport}
          className="px-4 py-1.5 rounded-full text-xs font-mono text-neutral-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] transition cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }

  // Default Input Form
  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="space-y-1">
        <span className="text-[10px] font-mono font-bold tracking-[0.25em] text-white">
          MIGRATE.
        </span>
        <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
          Your taste travels with you.
        </h2>
        <p className="text-xs text-neutral-400 max-w-lg">
          Paste any Spotify playlist link or upload a file. GATEKEEP automatically matches recordings to our lossless catalog with zero account lock-in.
        </p>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex items-center gap-2 border-b border-white/[0.06] pb-2">
        <button
          type="button"
          onClick={() => setActiveMode('url')}
          className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition cursor-pointer font-mono ${
            activeMode === 'url'
              ? 'bg-white text-black font-semibold'
              : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <span>Spotify URL / Link</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('file')}
          className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition cursor-pointer font-mono ${
            activeMode === 'file'
              ? 'bg-white text-black font-semibold'
              : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Exportify CSV / JSON</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('text')}
          className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition cursor-pointer font-mono ${
            activeMode === 'text'
              ? 'bg-white text-black font-semibold'
              : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Paste Tracklist</span>
        </button>
      </div>

      {error && (
        <div className="p-3 text-xs bg-rose-950/30 border border-rose-900/40 text-rose-300 rounded-xl leading-relaxed">
          {error}
        </div>
      )}

      {/* 1. Spotify URL Mode */}
      {activeMode === 'url' && (
        <form onSubmit={handleStartUrlImport} className="space-y-4">
          <div className="space-y-2">
            <label className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 block">
              Spotify Playlist Link or URI
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/... or spotify:playlist:..."
                className="flex-1 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-white/30 font-sans"
              />
              <button
                type="submit"
                disabled={!inputUrl.trim() || isImporting}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-40 text-black text-xs font-semibold tracking-wide transition cursor-pointer shadow-[0_2px_12px_rgba(255,255,255,0.2)]"
              >
                IMPORT
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] text-[11px] text-neutral-400 leading-relaxed">
            <span className="font-semibold text-neutral-300">Spotify Developer-Mode Note: </span>
            {isAuthenticated ? (
              <span>Your connected Spotify account will be used to read your playlist metadata.</span>
            ) : (
              <span>
                Due to Spotify’s 2026 API restrictions on unauthenticated apps, you can connect your Spotify account in the top right, or export your playlist in 5 seconds via Exportify (free CSV) and switch to the “Exportify CSV” tab above!
              </span>
            )}
          </div>
        </form>
      )}

      {/* 2. File Upload Mode (Exportify CSV / JSON) */}
      {activeMode === 'file' && (
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className="group p-8 rounded-2xl border-2 border-dashed border-white/10 hover:border-white/30 bg-white/[0.02] hover:bg-white/[0.04] transition flex flex-col items-center justify-center text-center cursor-pointer space-y-2.5"
          >
            <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Upload className="w-5 h-5 text-neutral-400 group-hover:text-white" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Click to upload playlist file</p>
              <p className="text-xs text-neutral-400 mt-0.5">Supports Exportify CSV, Spotify JSON, or GATEKEEP backup</p>
            </div>
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
              .CSV • .JSON • .TXT
            </span>
          </div>
        </div>
      )}

      {/* 3. Plain Text Tracklist Mode */}
      {activeMode === 'text' && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 block">
              Paste Tracklist (One song per line)
            </label>
            <textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="e.g.&#10;The Weeknd - Blinding Lights&#10;Frank Ocean - Pink + White&#10;Arijit Singh - Tum Hi Ho&#10;Daft Punk - One More Time"
              className="w-full bg-white/[0.03] border border-white/10 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-white/30 font-mono resize-none leading-relaxed"
            />
          </div>

          <button
            type="button"
            onClick={handleStartTextImport}
            disabled={!pasteText.trim() || isImporting}
            className="px-5 py-2.5 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-40 text-black text-xs font-semibold tracking-wide transition cursor-pointer shadow-[0_2px_12px_rgba(255,255,255,0.2)]"
          >
            PARSE & MATCH TRACKS
          </button>
        </div>
      )}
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
    <div className="group p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.05] flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono text-neutral-400 w-5 text-center shrink-0">
          {index.toString().padStart(2, '0')}
        </span>

        {/* Thumbnail */}
        <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
          {item.candidateTrack?.albumArt ? (
            <img src={item.candidateTrack.albumArt} alt={item.original.title} className="w-full h-full object-cover" />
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
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 shrink-0">
                MATCHED ({Math.round(item.confidence * 100)}%)
              </span>
            )}
            {item.status === 'NEEDS_REVIEW' && (
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/20 shrink-0">
                REVIEW NEEDED
              </span>
            )}
            {item.status === 'UNAVAILABLE' && (
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 border border-rose-500/20 shrink-0">
                UNAVAILABLE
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
            <p className="text-[10px] text-amber-400/90 font-mono mt-0.5">
              ⚠ {item.versionConflictReason}
            </p>
          )}
        </div>

        {/* Alternative Candidates Switcher */}
        {item.alternativeCandidates && item.alternativeCandidates.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAlternatives((prev) => !prev)}
            className="text-[10px] font-mono px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-neutral-300 transition cursor-pointer"
          >
            {showAlternatives ? 'Hide' : `${item.alternativeCandidates.length} Alts`}
          </button>
        )}
      </div>

      {/* Alternative candidate picker */}
      {showAlternatives && item.alternativeCandidates && (
        <div className="pl-8 pt-1.5 space-y-1 border-t border-white/[0.05]">
          <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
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
              <span className="text-[10px] font-mono text-neutral-300 shrink-0">SELECT</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default MigrateView;
