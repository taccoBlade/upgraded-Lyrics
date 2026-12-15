import type { CurrentTrack, PlayerState } from '@/stores/usePlayerStore';

export type Device = {
  id: string; name: string; title: string; playing: boolean; volume: number; muted: boolean;
  position: number; duration: number; transferable: boolean; spotify: boolean;
};

export function validLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function isDevice(value: unknown): value is Device {
  const d = value as Device;
  return !!d && typeof d.id === 'string' && /^[a-f0-9-]{36}$/i.test(d.id) &&
    typeof d.name === 'string' && d.name.length <= 60 && typeof d.title === 'string' && d.title.length <= 128 &&
    validLevel(d.volume) && Number.isFinite(d.position) && Number.isFinite(d.duration) &&
    typeof d.playing === 'boolean' && typeof d.muted === 'boolean' &&
    typeof d.transferable === 'boolean' && typeof d.spotify === 'boolean';
}

// Reconstruct catalog sources on the receiving device. Never broadcast signed URLs,
// arbitrary external media, credentials, or references to device-local blobs.
export function portableTrack(input: unknown): CurrentTrack | null {
  const t = input as CurrentTrack;
  if (!t || typeof t.id !== 'string' || t.id.length > 180 || typeof t.title !== 'string' || !t.title ||
      !Number.isFinite(t.durationMs) || t.durationMs < 0 || t.durationMs > 86400000) return null;
  let audioSrc: string | undefined;
  if (/^ytmusic:[\w-]{11}$/.test(t.id)) audioSrc = undefined;
  else if (/^monochrome:[\w-]+$/.test(t.id)) audioSrc = 'https://tracks.monochrome.st/track/' + t.id.slice(11);
  else if (/^vault:[a-z0-9_-]+$/i.test(t.id)) audioSrc = '/api/vault/stream/' + t.id.slice(6);
  else if (typeof t.audioSrc === 'string' && /^\/demo\/[\w/-]+\.mp3$/.test(t.audioSrc)) audioSrc = t.audioSrc;
  else return null;
  const clean = (s: unknown) => typeof s === 'string' ? s.slice(0, 200) : '';
  const art = typeof t.albumArt === 'string' ? t.albumArt.split(/[?#]/)[0] : '';
  return {
    id: t.id, title: clean(t.title), artist: clean(t.artist), album: clean(t.album),
    durationMs: t.durationMs, audioSrc,
    albumArt: /^(?:\/demo\/|https:\/\/(?:[\w-]+\.)*(?:ytimg\.com|ggpht\.com|tidal\.com|mzstatic\.com|scdn\.co)\/)/i.test(art)
      ? art.slice(0, 1024) : '',
    palette: Array.isArray(t.palette) && t.palette.length === 4 && t.palette.every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
      ? t.palette : ['#05050A', '#18181B', '#475569', '#E2E8F0'],
  };
}

export function describeDevice(id: string, name: string, s: PlayerState): Device {
  return {
    id, name, title: s.currentTrack.title.slice(0, 128), playing: s.isPlaying,
    volume: s.volume, muted: s.isMuted, position: s.currentTimeMs, duration: s.durationMs,
    transferable: s.mode === 'demo' && !!portableTrack(s.currentTrack), spotify: s.mode === 'spotify',
  };
}

export type DeviceAction = 'play' | 'pause' | 'next' | 'previous' | 'volume' | 'mute' | 'unmute' | 'seek' | 'move' | 'pull';
