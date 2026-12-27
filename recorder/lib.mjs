import Papa from 'papaparse';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const THEME_ALIASES = {
  stellar: 'constellation',
  constellation: 'constellation',
  'js terminal': 'js-terminal',
  'js-terminal': 'js-terminal',
  terminal: 'js-terminal',
  ghost: 'js-terminal',
  thermal: 'thermal-flir',
  'thermal-flir': 'thermal-flir',
  pyraxis: 'thermal-flir',
  editorial: 'swiss-editorial',
  'swiss-editorial': 'swiss-editorial',
  axiom: 'swiss-editorial',
  void: 'void',
  vinyl: 'spotify-card-3d',
  'spotify-card-3d': 'spotify-card-3d',
  euphonia: 'spotify-card-3d',
  typewriter: 'xerox-89',
  'xerox-89': 'xerox-89',
  echo: 'xerox-89',
  'craft world': 'overworld',
  overworld: 'overworld',
  dream: 'overworld',
  flora: 'type-garden',
  'type-garden': 'type-garden',
  depth: 'depth-flow',
  'depth-flow': 'depth-flow',
  'left on read': 'unsent',
  unsent: 'unsent',
  atlas: 'atlas',
  punk: 'vandal',
  vandal: 'vandal',
};

export function resolveThemeId(input) {
  const key = String(input || '').trim().toLowerCase().replace(/\.$/, '');
  if (!Object.hasOwn(THEME_ALIASES, key)) throw new Error('Unknown theme: ' + key);
  return THEME_ALIASES[key];
}

export function parseCsvRows(csvText) {
  const {data,errors} = Papa.parse(csvText.replace(/^\uFEFF/, ''), {
    delimiter:',', header:true, skipEmptyLines:'greedy', transformHeader: h => h.trim().toLowerCase(),
    transform: field => field.trim(),
  });
  if (errors.length) throw new Error(errors[0].message);
  if (!data.length || data.length > 200) throw new Error('Select 1 to 200 songs.');
  const ids = new Set();
  return data.map((obj,index) => {
    const id = (obj.id || 'song-' + (index+1)).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g,'');
    if (!id || id.length > 100 || ids.has(id) || !obj.title || !obj.artist) throw new Error('Check ID, title and artist on row ' + (index+2));
    ids.add(id);
    const startSec = Number(obj.start_sec || 0);
    const durationSec = Number(obj.duration_sec || 15);
    if (!Number.isFinite(startSec+durationSec) || startSec < 0 || durationSec <= 0 || durationSec > 3600) {
      throw new Error('Invalid cue for ' + id);
    }
    if (obj.ig_hashtags !== undefined && !/^(?:#[\p{L}\p{M}\p{N}_]+\s+){4}#[\p{L}\p{M}\p{N}_]+$/u.test(obj.ig_hashtags)) {
      throw new Error(id + ' needs exactly five hashtags.');
    }
    const theme = (obj.theme || obj.themes || '').split('|')[0].replace(/^\s*\d+(\.\d+)?\s*:\s*/, '').trim();
    return {
      id, title: obj.title, artist: obj.artist, region: obj.region || '', startSec, durationSec,
      theme, themeId: resolveThemeId(theme), spray: /^(yes|true|1|y)$/i.test(obj.spray),
      audioFile: obj.audio_file || '', hook: obj.ig_hook || '', caption: obj.ig_caption || '',
      hashtags: obj.ig_hashtags || '', post: obj.ig_full_post || '', comment: obj.pinned_comment || '',
      startLabel: obj.ig_audio_start || '',
    };
  });
}

export function findFfmpeg() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['ffmpeg'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const first = out.split(/\r?\n/).find((l) => l.trim().length > 0);
    if (first && fs.existsSync(first.trim())) return first.trim();
  } catch {}
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const wgDir = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wgDir)) {
      const stack = [wgDir];
      while (stack.length) {
        const cur = stack.pop();
        let entries = [];
        try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) {
          const full = path.join(cur, e.name);
          if (e.isDirectory()) stack.push(full);
          else if (e.name.toLowerCase() === 'ffmpeg.exe') return full;
        }
      }
    }
  }
  return null;
}

export function parseLrc(lrc) {
  const out = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const m = raw.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m) continue;
    const text = m[3].trim();
    if (!text) continue;
    out.push({ timeMs: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text });
  }
  return out;
}

export async function fetchTrackMetadata(song, assetsDir, signal) {
  const query = `${song.title} ${song.artist}`.trim();
  fs.mkdirSync(assetsDir, { recursive: true });
  let lyrics = [];
  let durationMs = 0;
  let album = song.title;
  const norm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
  const matches = item => norm(item.trackName || item.name) === norm(song.title) && norm(item.artistName) === norm(song.artist);
  const timeout = () => signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);

  const lrcPath = path.resolve('recorder/audio',song.id+'.lrc');
  if (fs.existsSync(lrcPath) && !fs.lstatSync(lrcPath).isSymbolicLink()) {
    lyrics = parseLrc(fs.readFileSync(lrcPath,'utf8'));
  }
  if (!lyrics.length) try {
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': 'GatekeepRecorder/1.0' },
      signal: timeout(),
    });
    const list = await res.json();
    const hit = Array.isArray(list) ? list.find(d => d.syncedLyrics && matches(d)) : null;
    if (hit) {
      lyrics = parseLrc(hit.syncedLyrics);
      if (hit.duration) durationMs = Math.round(hit.duration * 1000);
      if (hit.albumName) album = hit.albumName;
    }
  } catch (err) {
    console.warn(`[metadata] LRCLIB failed for "${query}":`, err.message);
  }

  let albumArt = '';
  signal?.throwIfAborted();
  const artFile = path.join(assetsDir, `${song.id}.jpg`);
  try {
    if (fs.existsSync(artFile)) {
      albumArt = `/assets/${song.id}.jpg`;
    } else {
      const ires = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=3`, {
        signal: timeout(),
      });
      const idata = await ires.json();
      const ihit = idata.results?.find(matches);
      if (!durationMs && ihit?.trackTimeMillis) durationMs = ihit.trackTimeMillis;
      if (ihit?.artworkUrl100) {
        const hi = ihit.artworkUrl100.replace('100x100bb', '600x600bb');
        const img = await fetch(hi, {signal:timeout()});
        if (img.ok) {
          fs.writeFileSync(artFile, Buffer.from(await img.arrayBuffer()));
          albumArt = `/assets/${song.id}.jpg`;
        }
        album = ihit.collectionName || album;
      }
    }
  } catch (err) {
    console.warn(`[metadata] artwork failed for "${query}":`, err.message);
  }

  signal?.throwIfAborted();

  return {
    id: song.id,
    region: song.region,
    title: song.title,
    artist: song.artist,
    album,
    durationMs,
    albumArt,
    lyrics,
  };
}

// CRC-32 table for zero-dependency stored ZIP archive (MP4s are already compressed).
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const data = entry.data;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8); // store (no recompression)
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}
