import Papa from 'papaparse';
import { ALL_VISUALIZER_THEMES } from '@/components/visualizer/themes/ThemeRegistry';
import type { VisualizerMode } from '@/stores/usePlayerStore';
import type { DurationPreset } from './productionKit';

export type Song = {
  id: string;
  region: string;
  title: string;
  artist: string;
  startSec: number;
  durationSec: number;
  theme: VisualizerMode;
  spray: boolean;
  audioFile: string;
  startLabel: string;
  hook: string;
  caption: string;
  hashtags: string;
  fullPost: string;
  pinnedComment: string;
  done: boolean;
};

export const checklistKey = 'gatekeep.cinema-checklist.v1';
export const maxCsvBytes = 2_000_000;

export function clock(sec: number) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const fraction = String(ms % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}${fraction ? '.' + fraction : ''}`;
}

export function timing(preset: DurationPreset, song?: Song) {
  const start = preset === 'full' ? 0 : song?.startSec ?? 0;
  const seconds = preset === 'csv' ? song?.durationSec ?? 15 :
    preset === '15' || preset === '30' ? Number(preset) : null;
  return { start, preRoll: Math.max(0, start - 3), seconds };
}

export function firstTheme(raw: string) {
  // Legacy cue lists lock to the first *written* entry, regardless of later offsets.
  const name = raw.split('|')[0].trim().replace(/^\d+(?:\.\d+)?\s*:\s*/, '').toLowerCase();
  return ALL_VISUALIZER_THEMES.find(t => t.name.toLowerCase() === name || t.id === name);
}

const defaultTags = '#Gatekeep #LyricVisualizer #MusicVisualizer #SyncedLyrics #LyricEdits';
const tag = /^#[\p{L}\p{M}\p{N}_]+$/u;

export function defaultCaption(title: string, artist: string, theme: string) {
  return `${title}${artist ? ' by ' + artist : ''} in ${theme}.\nWhich song should I try next?\n\n${defaultTags}`;
}

function parseSeconds(value: string) {
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?s?$/.test(value)) return NaN;
  return value.replace(/s$/, '').split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function parseSongs(csv: string, previous: Song[] = []): Song[] {
  const { data, errors } = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), {
    delimiter: ',', skipEmptyLines: 'greedy',
  });
  if (errors.length) throw new Error('Check CSV quoting. ' + errors[0].message);
  if (data.length < 2) throw new Error('Include a header and at least one song.');
  const headers = data[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  if (new Set(headers).size !== headers.length) throw new Error('Remove duplicate column names.');
  const ids = new Set<string>();
  const done = new Set(previous.filter(s => s.done).map(s => s.id));
  return data.slice(1).map((cells, index) => {
    const get = (name: string) => cells[headers.indexOf(name)]?.trim() ?? '';
    const problem = (detail: string) => new Error(`Row ${index + 2} · ${detail}`);
    if (cells.length !== headers.length) throw problem('Check the column count and quoted commas.');
    const title = get('title') || get('song');
    const artist = get('artist');
    const id = get('id') || `${title}-${artist}`;
    if (!title || !artist) throw problem('Title and artist are required.');
    if (ids.has(id)) throw problem('Use a unique ID for each song.');
    ids.add(id);
    const theme = firstTheme(get('theme') || get('themes'));
    if (!theme) throw problem('Choose one existing Gatekeep theme.');
    const startSec = parseSeconds(get('start_sec') || get('ig_audio_start') || '0');
    const durationSec = parseSeconds(get('duration_sec') || '15');
    if (!Number.isFinite(startSec) || !Number.isFinite(durationSec) || durationSec <= 0 ||
        startSec + durationSec > 86_400) throw problem('Check start_sec and duration_sec.');
    const full = get('ig_full_post');
    const fromPost = full.split(/\s+/).filter(word => tag.test(word)).join(' ');
    const hashtags = get('ig_hashtags') || fromPost || defaultTags;
    const tags = hashtags.split(/\s+/);
    if (tags.length !== 5 || !tags.every(t => tag.test(t)) || (headers.includes('ig_hashtags') && !get('ig_hashtags'))) {
      throw problem('Enter exactly 5 hashtags in ig_hashtags.');
    }
    let body = get('ig_caption') || full;
    for (let i = 0; i < 5; i++) {
      const last = body.lastIndexOf('#');
      if (last < 0 || !tag.test(body.slice(last))) break;
      body = body.slice(0,last).trimEnd();
    }
    const caption = body || `${title} by ${artist} in ${theme.name}.`;
    if (caption.split(/\s+/).some(word => tag.test(word))) throw problem('Put all five hashtags in ig_hashtags.');
    return {
      id, title, artist, region: get('region'), startSec, durationSec, theme: theme.id,
      spray: /^(yes|true|1|y)$/i.test(get('spray')), audioFile: get('audio_file'),
      startLabel: get('ig_audio_start') || clock(startSec), hook: get('ig_hook'),
      caption, hashtags, fullPost: `${caption}\n\n${tags.join(' ')}`,
      pinnedComment: get('pinned_comment'), done: done.has(id),
    };
  });
}

export function loadChecklist(): Song[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(checklistKey) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.flatMap(row => {
      if (!row || typeof row.id !== 'string' || typeof row.title !== 'string' || typeof row.artist !== 'string') return [];
      const theme = firstTheme(String(row.theme || row.themes || ''));
      const startSec = row.startSec ?? parseSeconds(row.startLabel || '0');
      if (!theme || !Number.isFinite(startSec) || !Number.isFinite(row.durationSec)) return [];
      return [{
        ...row, startSec, theme: theme.id, hook: String(row.hook || ''), done: row.done === true,
        fullPost: String(row.fullPost || defaultCaption(row.title, row.artist, theme.name)),
      }];
    });
  } catch {
    return [];
  }
}
