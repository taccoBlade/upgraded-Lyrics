/**
 * Lightweight, zero-dependency JioSaavn search & DES-ECB CDN URL decoder
 * used strictly for metadata/direct-CDN resolution when primary Monochrome streams stall or rate-limit.
 * Audio bytes always stream directly from https://aac.saavncdn.com in the client <audio> element.
 */

const DES_IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];
const DES_FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];
const PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2,
  59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36, 63, 55, 47, 39,
  31, 23, 15, 7, 62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37,
  29, 21, 13, 5, 28, 20, 12, 4,
];
const PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];
const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const EXPAND = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11,
  12, 13, 12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21,
  22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];
const PERM = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25,
];
const SBOX = [
  [[14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7], [0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8], [4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0], [15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13]],
  [[15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10], [3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5], [0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15], [13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9]],
  [[10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8], [13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1], [13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7], [1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12]],
  [[7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15], [13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9], [10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4], [3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14]],
  [[2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9], [14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6], [4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14], [11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3]],
  [[12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11], [10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8], [9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6], [4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13]],
  [[4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1], [13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6], [1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2], [6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12]],
  [[13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7], [1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2], [7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8], [2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11]],
];

const permute = (bits: number[], table: number[]) => table.map((pos) => bits[pos - 1]);
const bytesToBits = (bytes: Uint8Array) => {
  const out: number[] = [];
  for (const byte of bytes) {
    for (let i = 7; i >= 0; i--) out.push((byte >> i) & 1);
  }
  return out;
};
const bitsToBytes = (bits: number[]) => {
  const out = new Uint8Array(bits.length / 8);
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    out[i] = v;
  }
  return out;
};

const SAAVN_SUBKEYS = (() => {
  const kb = bytesToBits(new TextEncoder().encode('38346591'));
  const cd = permute(kb, PC1);
  let c = cd.slice(0, 28);
  let d = cd.slice(28);
  return SHIFTS.map((sh) => {
    c = c.slice(sh).concat(c.slice(0, sh));
    d = d.slice(sh).concat(d.slice(0, sh));
    return permute(c.concat(d), PC2);
  });
})();

function feistel(r: number[], k: number[]) {
  const x = permute(r, EXPAND).map((b, i) => b ^ k[i]);
  const sOut: number[] = [];
  for (let b = 0; b < 8; b++) {
    const chunk = x.slice(b * 6, b * 6 + 6);
    const row = (chunk[0] << 1) | chunk[5];
    const col = (chunk[1] << 3) | (chunk[2] << 2) | (chunk[3] << 1) | chunk[4];
    const val = SBOX[b][row][col];
    for (let i = 3; i >= 0; i--) sOut.push((val >> i) & 1);
  }
  return permute(sOut, PERM);
}

export type SaavnBitrateKbps = 320 | 160 | 96;

/** Decrypts JioSaavn's encrypted_media_url directly to a CORS-enabled HTTPS CDN URL at the requested AAC bitrate. */
export function decryptSaavnUrl(encryptedMediaUrl: string, bitrate: SaavnBitrateKbps = 320): string | null {
  if (!encryptedMediaUrl) return null;
  try {
    const raw =
      typeof Buffer !== 'undefined'
        ? Uint8Array.from(Buffer.from(encryptedMediaUrl, 'base64'))
        : Uint8Array.from(atob(encryptedMediaUrl), (c) => c.charCodeAt(0));
    if (raw.length === 0 || raw.length % 8 !== 0) return null;
    const dec = new Uint8Array(raw.length);
    for (let off = 0; off < raw.length; off += 8) {
      const blk = permute(bytesToBits(raw.slice(off, off + 8)), DES_IP);
      let l = blk.slice(0, 32);
      let r = blk.slice(32);
      for (let round = 15; round >= 0; round--) {
        const f = feistel(r, SAAVN_SUBKEYS[round]);
        const nextR = l.map((b, i) => b ^ f[i]);
        l = r;
        r = nextR;
      }
      dec.set(bitsToBytes(permute(r.concat(l), DES_FP)), off);
    }
    const pad = dec[dec.length - 1];
    const unpadded = pad >= 1 && pad <= 8 ? dec.slice(0, dec.length - pad) : dec;
    const suffix = bitrate === 160 ? '_160.mp4' : bitrate === 96 ? '_96.mp4' : '_320.mp4';
    const url = new TextDecoder().decode(unpadded).replace(/_96\.mp4$/, suffix).replace(/^http:\/\//, 'https://');
    return url.startsWith('https://') ? url : null;
  } catch {
    return null;
  }
}

const decodeEntities = (text: string) =>
  text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

const norm = (value: string) =>
  decodeEntities(value)
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const UNWANTED_MODIFIERS = [
  'instrumental',
  'karaoke',
  'slowed',
  'reverb',
  '8d',
  'nightcore',
  'sped up',
  'lofi',
  'remix',
  'female reply',
  'cover',
];

function extractSaavnArtists(item: any): string[] {
  const primary = item?.more_info?.artistMap?.primary_artists;
  if (Array.isArray(primary) && primary.length > 0) {
    return primary.map((a: any) => norm(String(a?.name || ''))).filter(Boolean);
  }
  const raw = String(item?.more_info?.primary_artists || item?.primary_artists || item?.singers || '');
  return raw
    .split(/[,&]/)
    .map((s) => norm(s))
    .filter(Boolean);
}

/** Selects the highest-confidence exact studio track match from a JioSaavn search results array. */
export function selectExactJioSaavnMatch(
  results: readonly any[],
  track: { title: string; artist: string; durationMs?: number },
  bitrate: SaavnBitrateKbps = 320,
  maxDurationDiffMs = 20_000
): string | null {
  const srcTitleRaw = decodeEntities(track.title).toLowerCase();
  const cleanTitle = norm(track.title);
  const srcArtists = track.artist
    .split(/[,&]/)
    .map((a) => norm(a))
    .filter(Boolean);
  const primaryArtist = srcArtists[0];
  if (!cleanTitle || !primaryArtist) return null;

  for (const item of results) {
    const rawTitle = decodeEntities(String(item?.song || item?.title || ''));
    const lowerTitle = rawTitle.toLowerCase();
    if (!rawTitle) continue;
    if (UNWANTED_MODIFIERS.some((m) => lowerTitle.includes(m) && !srcTitleRaw.includes(m))) {
      continue;
    }

    const candTitle = norm(rawTitle);
    const titleMatch =
      candTitle === cleanTitle ||
      (cleanTitle.length >= 4 &&
        (candTitle.startsWith(`${cleanTitle} `) || cleanTitle.startsWith(`${candTitle} `)));
    if (!titleMatch) continue;

    const candArtists = extractSaavnArtists(item);
    const artistMatch =
      candArtists.length > 0 &&
      srcArtists.some((sa) =>
        candArtists.some((ca) => ca === sa || (ca.length >= 4 && sa.length >= 4 && (ca.includes(sa) || sa.includes(ca))))
      );
    if (!artistMatch) continue;

    const durSec = Number(item?.more_info?.duration ?? item?.duration);
    if (track.durationMs && Number.isFinite(durSec) && durSec > 0 && Math.abs(track.durationMs - durSec * 1000) > maxDurationDiffMs) {
      continue;
    }

    const enc = item?.more_info?.encrypted_media_url || item?.encrypted_media_url;
    if (typeof enc === 'string' && enc) {
      const decrypted = decryptSaavnUrl(enc, bitrate);
      if (decrypted) return decrypted;
    }
  }

  return null;
}

/** Queries JioSaavn's public metadata catalog and returns a direct AAC CDN URL if exact match exists. */
export async function searchJioSaavnDirectStream(
  track: { title: string; artist: string; durationMs?: number },
  signal?: AbortSignal,
  bitrate: SaavnBitrateKbps = 320,
  maxDurationDiffMs = 20_000
): Promise<string | null> {
  const cleanTitle = norm(track.title);
  const primaryArtist = norm(track.artist.split(/[,&]/)[0] || track.artist);
  if (!cleanTitle || !primaryArtist) return null;

  const query = `${cleanTitle} ${primaryArtist}`.trim();
  const url = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&cc=in&includeMetaTags=1&n=8&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    return selectExactJioSaavnMatch(results, track, bitrate, maxDurationDiffMs);
  } catch {
    return null;
  }
}
