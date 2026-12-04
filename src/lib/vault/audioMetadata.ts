/**
 * Lightweight zero-dependency embedded audio metadata parser (M4A/MP4, MP3 ID3v2, FLAC).
 * Designed to run on small byte-range slices (e.g. 128 KB) without buffering full audio files.
 */

export type RecordingVersion =
  | 'original'
  | 'remix'
  | 'live'
  | 'acoustic'
  | 'remaster'
  | 'edited'
  | 'instrumental';

export interface ParsedAudioMetadata {
  title: string;
  artist: string;
  featuredArtists: string[];
  album?: string;
  albumArtist?: string;
  durationMs?: number;
  releaseYear?: number;
  trackNumber?: number;
  genre?: string;
  language?: string;
  isrc?: string;
  audioFormat: string;
  bitrateKbps?: number;
  hasEmbeddedArtwork: boolean;
  recordingVersion: RecordingVersion;
  metadataConfidence: number;
}

const AUDIO_EXT_TO_FORMAT: Record<string, string> = {
  m4a: 'm4a',
  mp4: 'm4a',
  aac: 'aac',
  mp3: 'mp3',
  flac: 'flac',
  ogg: 'ogg',
  opus: 'opus',
  wav: 'wav',
};

export function detectAudioFormat(fileName: string, mimeType?: string): string | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (AUDIO_EXT_TO_FORMAT[ext]) return AUDIO_EXT_TO_FORMAT[ext];
  if (mimeType?.startsWith('audio/')) {
    const sub = mimeType.slice(6).toLowerCase();
    if (sub === 'mpeg') return 'mp3';
    if (sub === 'mp4' || sub === 'x-m4a') return 'm4a';
    if (sub === 'x-flac') return 'flac';
    return sub.split(';')[0];
  }
  return null;
}

export function detectRecordingVersion(title: string): RecordingVersion {
  const lower = title.toLowerCase();
  if (/\b(remix|mix|edit|vip|bootleg)\b/.test(lower)) {
    return /\b(radio edit|clean edit|edited|clean)\b/.test(lower) ? 'edited' : 'remix';
  }
  if (/\b(live|unplugged|session|concert|bbc)\b/.test(lower)) return 'live';
  if (/\b(acoustic|stripped)\b/.test(lower)) return 'acoustic';
  if (/\b(remaster|remastered)\b/.test(lower)) return 'remaster';
  if (/\b(instrumental|karaoke)\b/.test(lower)) return 'instrumental';
  if (/\b(slowed|reverb|sped up|nightcore)\b/.test(lower)) return 'edited';
  return 'original';
}

export function extractFeaturedArtists(title: string): string[] {
  const match = title.match(/\b(?:feat\.?|ft\.?|featuring)\s+([^)\]]+)/i);
  if (!match) return [];
  return match[1]
    .split(/,|&|\band\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length < 80);
}

export function inferArtistFromFileName(fileName: string): string | undefined {
  const base = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/^\d{1,3}\s*[-._]\s*/, '')
    .replace(/_/g, ' ')
    .trim();
  const dashSplit = base.match(/^([^-–|]{2,40}?)\s+[-–|]\s+(.{2,})$/);
  if (dashSplit) return dashSplit[1].trim();
  return undefined;
}

export function cleanFileTitle(fileName: string, artistHint?: string): string {
  let title = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/^\d{1,3}\s*[-._]\s*/, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (artistHint && artistHint.trim().length > 1 && artistHint !== 'Unknown Artist') {
    const escaped = artistHint.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = title
      .replace(new RegExp(`^${escaped}\\s*[-–|:]+\\s*`, 'i'), '')
      .replace(new RegExp(`\\s*[-–|:]+\\s*${escaped}$`, 'i'), '')
      .replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '')
      .replace(/^[-–|:\s]+|[-–|:\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped.length >= 2) title = stripped;
  }

  // Strip common video/upload noise suffixes when falling back to filename
  title = title
    .replace(/\s*[\(\[]?\b(?:official\s+(?:music\s+)?video|official\s+audio|official\s+lyric\s+video|lyric\s+video|music\s+video)\b[\)\]]?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return title;
}

function parseSynchsafeInt(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] & 0x7f) << 21) |
    ((buf[offset + 1] & 0x7f) << 14) |
    ((buf[offset + 2] & 0x7f) << 7) |
    (buf[offset + 3] & 0x7f)
  );
}

function decodeId3Text(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const enc = bytes[0];
  const payload = bytes.subarray(1);
  let text = '';
  if (enc === 0) {
    text = Buffer.from(payload).toString('latin1');
  } else if (enc === 1 || enc === 2) {
    text = new TextDecoder(enc === 1 ? 'utf-16' : 'utf-16be').decode(payload);
  } else {
    text = Buffer.from(payload).toString('utf8');
  }
  return text.replace(/\0+$/g, '').trim();
}

export function parseId3v2Tags(buf: Uint8Array): Partial<ParsedAudioMetadata> {
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return {};
  const major = buf[3];
  const tagSize = parseSynchsafeInt(buf, 6);
  const limit = Math.min(buf.length, 10 + tagSize);
  const out: Partial<ParsedAudioMetadata> = {};
  let pos = 10;

  // Skip extended header if present
  if ((buf[5] & 0x40) !== 0 && pos + 4 <= limit) {
    const extSize = major >= 4 ? parseSynchsafeInt(buf, pos) : Buffer.from(buf).readUInt32BE(pos);
    pos += extSize;
  }

  while (pos + 10 <= limit) {
    const frameId = Buffer.from(buf.subarray(pos, pos + 4)).toString('ascii');
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
    const frameSize =
      major >= 4 ? parseSynchsafeInt(buf, pos + 4) : Buffer.from(buf).readUInt32BE(pos + 4);
    pos += 10;
    if (frameSize <= 0 || pos + frameSize > limit) break;

    const payload = buf.subarray(pos, pos + frameSize);
    if (frameId === 'APIC') {
      out.hasEmbeddedArtwork = true;
    } else if (frameId === 'TIT2') {
      out.title = decodeId3Text(payload);
    } else if (frameId === 'TPE1') {
      out.artist = decodeId3Text(payload);
    } else if (frameId === 'TPE2') {
      out.albumArtist = decodeId3Text(payload);
    } else if (frameId === 'TALB') {
      out.album = decodeId3Text(payload);
    } else if (frameId === 'TCON') {
      out.genre = decodeId3Text(payload);
    } else if (frameId === 'TLAN') {
      out.language = decodeId3Text(payload);
    } else if (frameId === 'TSRC') {
      out.isrc = decodeId3Text(payload);
    } else if (frameId === 'TDRC' || frameId === 'TYER') {
      const y = parseInt(decodeId3Text(payload).slice(0, 4), 10);
      if (y >= 1900 && y <= 2100) out.releaseYear = y;
    } else if (frameId === 'TRCK') {
      const n = parseInt(decodeId3Text(payload).split('/')[0], 10);
      if (Number.isFinite(n) && n > 0) out.trackNumber = n;
    }
    pos += frameSize;
  }
  return out;
}

function findMp4Atoms(
  buf: Buffer,
  start: number,
  end: number,
  targetTypes: Set<string>
): Array<{ type: string; dataStart: number; dataEnd: number }> {
  const hits: Array<{ type: string; dataStart: number; dataEnd: number }> = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    let headerLen = 8;
    if (size === 1 && pos + 16 <= end) {
      size = Number(buf.readBigUInt64BE(pos + 8));
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerLen || pos + size > end) break;
    if (targetTypes.has(type)) {
      hits.push({ type, dataStart: pos + headerLen, dataEnd: pos + size });
    }
    pos += size;
  }
  return hits;
}

function readMp4DataText(buf: Buffer, start: number, end: number): string | undefined {
  const dataAtoms = findMp4Atoms(buf, start, end, new Set(['data']));
  if (dataAtoms.length === 0) return undefined;
  const d = dataAtoms[0];
  if (d.dataEnd - d.dataStart <= 8) return undefined;
  return buf.toString('utf8', d.dataStart + 8, d.dataEnd).replace(/\0+$/g, '').trim() || undefined;
}

export function parseMp4Tags(raw: Uint8Array): Partial<ParsedAudioMetadata> {
  const buf = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  const out: Partial<ParsedAudioMetadata> = {};
  const moovs = findMp4Atoms(buf, 0, buf.length, new Set(['moov']));
  if (moovs.length === 0) return out;
  const moov = moovs[0];

  const mvhds = findMp4Atoms(buf, moov.dataStart, moov.dataEnd, new Set(['mvhd']));
  if (mvhds.length > 0) {
    const m = mvhds[0].dataStart;
    const version = buf[m];
    if (version === 0 && m + 20 <= mvhds[0].dataEnd) {
      const timescale = buf.readUInt32BE(m + 12);
      const duration = buf.readUInt32BE(m + 16);
      if (timescale > 0 && duration > 0) out.durationMs = Math.round((duration / timescale) * 1000);
    } else if (version === 1 && m + 32 <= mvhds[0].dataEnd) {
      const timescale = buf.readUInt32BE(m + 20);
      const duration = Number(buf.readBigUInt64BE(m + 24));
      if (timescale > 0 && duration > 0) out.durationMs = Math.round((duration / timescale) * 1000);
    }
  }

  const udtas = findMp4Atoms(buf, moov.dataStart, moov.dataEnd, new Set(['udta']));
  if (udtas.length === 0) return out;
  const metas = findMp4Atoms(buf, udtas[0].dataStart, udtas[0].dataEnd, new Set(['meta']));
  if (metas.length === 0) return out;
  // FullBox: skip 4 bytes (version + flags) inside meta
  const ilsts = findMp4Atoms(buf, metas[0].dataStart + 4, metas[0].dataEnd, new Set(['ilst']));
  if (ilsts.length === 0) return out;

  const ilst = ilsts[0];
  let pos = ilst.dataStart;
  while (pos + 8 <= ilst.dataEnd) {
    const size = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (size < 8 || pos + size > ilst.dataEnd) break;
    const cStart = pos + 8;
    const cEnd = pos + size;

    if (type === '©nam') out.title = readMp4DataText(buf, cStart, cEnd) ?? out.title;
    else if (type === '©ART') out.artist = readMp4DataText(buf, cStart, cEnd) ?? out.artist;
    else if (type === 'aART') out.albumArtist = readMp4DataText(buf, cStart, cEnd) ?? out.albumArtist;
    else if (type === '©alb') out.album = readMp4DataText(buf, cStart, cEnd) ?? out.album;
    else if (type === '©gen') out.genre = readMp4DataText(buf, cStart, cEnd) ?? out.genre;
    else if (type === 'covr') out.hasEmbeddedArtwork = true;
    else if (type === '©day') {
      const txt = readMp4DataText(buf, cStart, cEnd);
      const y = txt ? parseInt(txt.slice(0, 4), 10) : NaN;
      if (y >= 1900 && y <= 2100) out.releaseYear = y;
    } else if (type === 'trkn') {
      const dataAtoms = findMp4Atoms(buf, cStart, cEnd, new Set(['data']));
      if (dataAtoms.length > 0 && dataAtoms[0].dataEnd - dataAtoms[0].dataStart >= 12) {
        const trk = buf.readUInt16BE(dataAtoms[0].dataStart + 10);
        if (trk > 0) out.trackNumber = trk;
      }
    }
    pos += size;
  }
  return out;
}

export function parseFlacTags(raw: Uint8Array): Partial<ParsedAudioMetadata> {
  const buf = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  if (buf.length < 8 || buf.toString('ascii', 0, 4) !== 'fLaC') return {};
  const out: Partial<ParsedAudioMetadata> = {};
  let pos = 4;
  while (pos + 4 <= buf.length) {
    const header = buf[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const len = (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3];
    pos += 4;
    if (pos + len > buf.length) break;

    if (blockType === 0 && len >= 18) {
      const sampleRate = (buf.readUInt32BE(pos + 10) >>> 12) & 0xfffff;
      const totalSamplesHi = buf[pos + 13] & 0x0f;
      const totalSamplesLo = buf.readUInt32BE(pos + 14);
      const totalSamples = totalSamplesHi * 0x100000000 + totalSamplesLo;
      if (sampleRate > 0 && totalSamples > 0) {
        out.durationMs = Math.round((totalSamples / sampleRate) * 1000);
      }
    } else if (blockType === 4 && len >= 8) {
      const vendorLen = buf.readUInt32LE(pos);
      let cPos = pos + 4 + vendorLen;
      if (cPos + 4 <= pos + len) {
        const count = buf.readUInt32LE(cPos);
        cPos += 4;
        for (let i = 0; i < count && cPos + 4 <= pos + len; i++) {
          const itemLen = buf.readUInt32LE(cPos);
          cPos += 4;
          if (cPos + itemLen > pos + len) break;
          const comment = buf.toString('utf8', cPos, cPos + itemLen);
          cPos += itemLen;
          const eq = comment.indexOf('=');
          if (eq === -1) continue;
          const key = comment.slice(0, eq).toUpperCase();
          const val = comment.slice(eq + 1).trim();
          if (key === 'TITLE') out.title = val;
          else if (key === 'ARTIST') out.artist = val;
          else if (key === 'ALBUM') out.album = val;
          else if (key === 'ALBUMARTIST') out.albumArtist = val;
          else if (key === 'GENRE') out.genre = val;
          else if (key === 'ISRC') out.isrc = val;
          else if (key === 'DATE' || key === 'YEAR') {
            const y = parseInt(val.slice(0, 4), 10);
            if (y >= 1900 && y <= 2100) out.releaseYear = y;
          } else if (key === 'TRACKNUMBER') {
            const n = parseInt(val.split('/')[0], 10);
            if (Number.isFinite(n) && n > 0) out.trackNumber = n;
          }
        }
      }
    } else if (blockType === 6) {
      out.hasEmbeddedArtwork = true;
    }
    pos += len;
    if (isLast) break;
  }
  return out;
}

export function extractEmbeddedArtworkFromBytes(
  raw: Uint8Array,
  format: string
): { bytes: Uint8Array; mimeType: string } | null {
  const buf = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  if (format === 'm4a' || format === 'aac' || format === 'mp4') {
    const moovs = findMp4Atoms(buf, 0, buf.length, new Set(['moov']));
    if (moovs.length === 0) return null;
    const udtas = findMp4Atoms(buf, moovs[0].dataStart, moovs[0].dataEnd, new Set(['udta']));
    if (udtas.length === 0) return null;
    const metas = findMp4Atoms(buf, udtas[0].dataStart, udtas[0].dataEnd, new Set(['meta']));
    if (metas.length === 0) return null;
    const ilsts = findMp4Atoms(buf, metas[0].dataStart + 4, metas[0].dataEnd, new Set(['ilst']));
    if (ilsts.length === 0) return null;
    const covrs = findMp4Atoms(buf, ilsts[0].dataStart, ilsts[0].dataEnd, new Set(['covr']));
    if (covrs.length === 0) return null;
    const datas = findMp4Atoms(buf, covrs[0].dataStart, covrs[0].dataEnd, new Set(['data']));
    if (datas.length === 0 || datas[0].dataEnd - datas[0].dataStart <= 8) return null;
    const dataType = buf.readUInt32BE(datas[0].dataStart);
    const img = raw.subarray(datas[0].dataStart + 8, datas[0].dataEnd);
    return { bytes: img, mimeType: dataType === 14 ? 'image/png' : 'image/jpeg' };
  }
  if (format === 'mp3' && buf.length >= 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const major = buf[3];
    const limit = Math.min(buf.length, 10 + parseSynchsafeInt(buf, 6));
    let pos = 10;
    while (pos + 10 <= limit) {
      const frameId = buf.toString('ascii', pos, pos + 4);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize = major >= 4 ? parseSynchsafeInt(buf, pos + 4) : buf.readUInt32BE(pos + 4);
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > limit) break;
      if (frameId === 'APIC') {
        const mimeEnd = buf.indexOf(0, pos + 1);
        if (mimeEnd > pos + 1 && mimeEnd < pos + frameSize) {
          const mime = buf.toString('latin1', pos + 1, mimeEnd) || 'image/jpeg';
          // skip picture type (1 byte) + description (null-terminated)
          let descEnd = buf.indexOf(0, mimeEnd + 2);
          if (descEnd === -1 || descEnd >= pos + frameSize) descEnd = mimeEnd + 1;
          return { bytes: raw.subarray(descEnd + 1, pos + frameSize), mimeType: mime };
        }
      }
      pos += frameSize;
    }
  }
  return null;
}

export function parseAudioMetadataFromBytes(
  headerBytes: Uint8Array,
  opts: { fileName: string; mimeType?: string; folderArtistHint?: string; sizeBytes?: number }
): ParsedAudioMetadata {
  const format = detectAudioFormat(opts.fileName, opts.mimeType) ?? 'unknown';
  let parsed: Partial<ParsedAudioMetadata> = {};
  if (format === 'm4a' || format === 'aac') parsed = parseMp4Tags(headerBytes);
  else if (format === 'mp3') parsed = parseId3v2Tags(headerBytes);
  else if (format === 'flac') parsed = parseFlacTags(headerBytes);

  const hasEmbeddedTitle = Boolean(parsed.title?.trim());
  const hasEmbeddedArtist = Boolean(parsed.artist?.trim());
  const artist =
    parsed.artist?.trim() ||
    opts.folderArtistHint?.trim() ||
    inferArtistFromFileName(opts.fileName) ||
    'Unknown Artist';
  const title = parsed.title?.trim() || cleanFileTitle(opts.fileName, artist);
  const bitrateKbps =
    parsed.durationMs && parsed.durationMs > 0 && opts.sizeBytes && opts.sizeBytes > 0
      ? Math.round((opts.sizeBytes * 8) / parsed.durationMs)
      : undefined;

  return {
    title,
    artist,
    featuredArtists: extractFeaturedArtists(title),
    album: parsed.album,
    albumArtist: parsed.albumArtist,
    durationMs: parsed.durationMs,
    releaseYear: parsed.releaseYear,
    trackNumber: parsed.trackNumber,
    genre: parsed.genre,
    language: parsed.language,
    isrc: parsed.isrc,
    audioFormat: format,
    bitrateKbps,
    hasEmbeddedArtwork: Boolean(parsed.hasEmbeddedArtwork),
    recordingVersion: detectRecordingVersion(title),
    metadataConfidence: hasEmbeddedTitle && hasEmbeddedArtist ? 0.95 : hasEmbeddedTitle ? 0.8 : 0.6,
  };
}
