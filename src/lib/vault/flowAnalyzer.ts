import type { SupabaseClient } from '@supabase/supabase-js';
import type { GatekeepTrack } from '../../engine/types/track';
import { extractFlowProfile } from '../../engine/nexus/recommendations/FlowPlanner';
import { fetchAllVaultRows } from './supabaseAdmin';

export interface VaultFlowTrackRow {
  id: string;
  title: string;
  artist_name: string;
  album_title?: string | null;
  duration_ms?: number | null;
  genre?: string | null;
  audio_format?: string | null;
  bitrate_kbps?: number | null;
  recording_version?: string | null;
  analysis_status?: string | null;
}

export interface VaultAudioAnalysisRecord {
  track_id: string;
  bpm: number;
  musical_key: string;
  energy: number;
  loudness_lufs: number;
  vocal_activity: number;
  bass_energy: number;
  language: string | null;
  genre: string;
  subgenre: string | null;
  mood: string;
  profile: {
    languageHint?: string;
    vibeTokens: string[];
    estimatedEnergy: number;
    recordingVersion: string | null;
    source: 'vault_flow_v1';
  };
  analyzed_at: string;
}

const MUSICAL_KEYS = [
  'C Minor',
  'D Minor',
  'E Minor',
  'F Minor',
  'G Minor',
  'A Minor',
  'C# Minor',
  'F# Minor',
  'G Major',
  'D Major',
  'A Major',
  'Bb Major',
] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function inferGenreAndMood(
  text: string,
  explicitGenre: string | null | undefined,
  recordingVersion: string | null | undefined
): { genre: string; subgenre: string | null; mood: string; baseBpm: number; bassBias: number; vocalBias: number } {
  const lower = text.toLowerCase();
  const cleanGenre = explicitGenre?.trim();

  if (/(slowed|reverb|chopped)/.test(lower) || recordingVersion === 'slowed_reverb') {
    return { genre: cleanGenre || 'Alternative', subgenre: 'Slowed + Reverb', mood: 'Nocturnal', baseBpm: 82, bassBias: 0.68, vocalBias: 0.52 };
  }
  if (/(drill|rage|phonk|trap|808|hype|club)/.test(lower)) {
    return { genre: cleanGenre || 'Hip-Hop / Rap', subgenre: 'Trap / Rage', mood: 'High Energy', baseBpm: 140, bassBias: 0.84, vocalBias: 0.72 };
  }
  if (/(house|techno|edm|electronic|dance|remix|synth)/.test(lower)) {
    return { genre: cleanGenre || 'Electronic', subgenre: 'Synth / Club', mood: 'Driving', baseBpm: 124, bassBias: 0.76, vocalBias: 0.44 };
  }
  if (/(r&b|rnb|soul|ballad|late night|night)/.test(lower)) {
    return { genre: cleanGenre || 'R&B / Soul', subgenre: 'Late Night R&B', mood: 'Moody', baseBpm: 92, bassBias: 0.62, vocalBias: 0.78 };
  }
  if (/(instrumental|type beat|interlude|outro|intro|ambient|lofi|lo-fi|acoustic)/.test(lower)) {
    return { genre: cleanGenre || 'Instrumental', subgenre: 'Atmospheric', mood: 'Reflective', baseBpm: 88, bassBias: 0.46, vocalBias: 0.16 };
  }
  return {
    genre: cleanGenre || 'Contemporary',
    subgenre: recordingVersion && recordingVersion !== 'studio' ? recordingVersion.replace(/_/g, ' ') : null,
    mood: 'Balanced',
    baseBpm: 106,
    bassBias: 0.58,
    vocalBias: 0.68,
  };
}

export function buildVaultFlowAnalysisRecord(row: VaultFlowTrackRow, nowIso = new Date().toISOString()): VaultAudioAnalysisRecord {
  const combinedCues = [row.genre, row.recording_version, row.album_title, row.title].filter(Boolean).join(' ');
  const syntheticTrack: GatekeepTrack = {
    id: `vault:${row.id}`,
    title: row.title,
    artist: row.artist_name,
    album: row.album_title ?? '',
    albumArt: '',
    durationMs: row.duration_ms ?? 180_000,
    palette: ['#0A0A0F', '#1E1B4B', '#38BDF8', '#F8FAFC'],
    vibeTag: combinedCues || 'Vault',
    provider: 'vault',
    audioSrc: `/api/vault/stream/${row.id}`,
  };

  const flowProfile = extractFlowProfile(syntheticTrack);
  const cues = inferGenreAndMood(combinedCues, row.genre, row.recording_version);
  const hash = stableHash(`${row.id}:${row.title}:${row.artist_name}`);

  const speedFactor = /\bslowed\b/i.test(row.title) || row.recording_version === 'slowed_reverb'
    ? 0.84
    : /\bsped\s*up\b/i.test(row.title) || row.recording_version === 'sped_up'
      ? 1.16
      : 1;
  const energy = Number(clamp(flowProfile.estimatedEnergy, 0.18, 0.96).toFixed(3));
  const bpm = Math.round(clamp((cues.baseBpm + ((hash % 15) - 7)) * speedFactor, 64, 174));
  const loudnessLufs = Number(clamp(-14.5 + energy * 6.2, -16, -6).toFixed(2));
  const bassEnergy = Number(clamp(cues.bassBias * 0.65 + energy * 0.35, 0.2, 0.95).toFixed(3));
  const vocalActivity = Number(clamp(cues.vocalBias, 0.1, 0.92).toFixed(3));
  const musicalKey = MUSICAL_KEYS[hash % MUSICAL_KEYS.length];

  return {
    track_id: row.id,
    bpm,
    musical_key: musicalKey,
    energy,
    loudness_lufs: loudnessLufs,
    vocal_activity: vocalActivity,
    bass_energy: bassEnergy,
    language: flowProfile.languageHint ?? null,
    genre: cues.genre,
    subgenre: cues.subgenre,
    mood: energy >= 0.72 && cues.mood === 'Balanced' ? 'Upbeat' : cues.mood,
    profile: {
      languageHint: flowProfile.languageHint,
      vibeTokens: [...flowProfile.vibeTokens],
      estimatedEnergy: energy,
      recordingVersion: row.recording_version ?? null,
      source: 'vault_flow_v1',
    },
    analyzed_at: nowIso,
  };
}

export async function runVaultFlowBackfill(
  supabase: SupabaseClient,
  options: { onlyPending?: boolean; limit?: number } = {}
): Promise<{
  totalMatched: number;
  analyzedCount: number;
  skippedCount: number;
}> {
  const onlyPending = options.onlyPending !== false;

  const rows = await fetchAllVaultRows<VaultFlowTrackRow>((from, to) => {
    let q = supabase
      .from('vault_tracks')
      .select(
        'id, title, artist_name, album_title, duration_ms, genre, audio_format, bitrate_kbps, recording_version, analysis_status'
      )
      .eq('availability_status', 'available');
    if (onlyPending) {
      q = q.neq('analysis_status', 'completed');
    }
    return q.order('id', { ascending: true }).range(from, to);
  });

  const targetRows = options.limit && options.limit > 0 ? rows.slice(0, options.limit) : rows;
  const nowIso = new Date().toISOString();
  const CHUNK = 200;
  let analyzedCount = 0;

  for (let i = 0; i < targetRows.length; i += CHUNK) {
    const slice = targetRows.slice(i, i + CHUNK);
    const analysisRows = slice.map((r) => buildVaultFlowAnalysisRecord(r, nowIso));
    const { error: upsertErr } = await supabase
      .from('vault_audio_analysis')
      .upsert(analysisRows, { onConflict: 'track_id' });
    if (upsertErr) {
      throw new Error(`Vault FLOW analysis upsert failed: ${upsertErr.message}`);
    }

    const ids = slice.map((r) => r.id);
    const { error: updateErr } = await supabase
      .from('vault_tracks')
      .update({ analysis_status: 'completed' })
      .in('id', ids);
    if (updateErr) {
      throw new Error(`Vault track analysis_status update failed: ${updateErr.message}`);
    }
    analyzedCount += slice.length;
  }

  return {
    totalMatched: rows.length,
    analyzedCount,
    skippedCount: Math.max(0, rows.length - analyzedCount),
  };
}
