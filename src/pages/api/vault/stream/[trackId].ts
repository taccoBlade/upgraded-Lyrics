import type { NextApiRequest, NextApiResponse } from 'next';
import { Readable } from 'node:stream';
import { requireAccount } from '@/lib/account/requireAccount';
import {
  appendSignedVaultMediaParams,
  buildCappedVaultRangeHeader,
  verifyVaultMediaToken,
} from '@/lib/vault/mediaToken';
import { GoogleDriveAdapter } from '@/lib/vault/googleDriveAdapter';
import { classifyVaultDriveError } from '@/lib/vault/googleDriveAuth';
import { getSupabaseAdmin } from '@/lib/vault/supabaseAdmin';

export const config = {
  api: {
    responseLimit: false,
  },
  maxDuration: 60,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACK_META_TTL_MS = 5 * 60_000;
const MAX_TRACK_META_CACHE = 500;

interface CachedVaultTrackMeta {
  storage_provider: string;
  storage_file_id: string;
  audio_format: string;
  file_size_bytes: number | null;
  expiresAt: number;
}

const vaultTrackMetaCache = new Map<string, CachedVaultTrackMeta>();

const FORMAT_TO_MIME: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
};

async function checkAccountAuth(req: NextApiRequest, res: NextApiResponse): Promise<boolean> {
  const proto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto']
      : 'http';
  const host = typeof req.headers.host === 'string' ? req.headers.host : 'localhost';
  const fullUrl = new URL(req.url || '/', `${proto}://${host}`).toString();
  const headersInit = new Headers();
  if (typeof req.headers.authorization === 'string') {
    headersInit.set('authorization', req.headers.authorization);
  }
  const denied = await requireAccount(new Request(fullUrl, { headers: headersInit }));
  if (!denied) return true;
  const status = denied.status || 401;
  res
    .status(status)
    .setHeader('Cache-Control', 'private, no-store')
    .json({
      error: status === 503 ? 'Authentication verifier unavailable.' : 'Authentication required.',
      code: status === 503 ? 'ACCOUNT_AUTH_UNAVAILABLE' : 'ACCOUNT_AUTH_REQUIRED',
    });
  return false;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const rawTrackId = Array.isArray(req.query.trackId)
    ? req.query.trackId[0]
    : req.query.trackId ?? '';
  const cleanId = rawTrackId.replace(/^vault:/, '').trim();
  if (!UUID_RE.test(cleanId)) {
    res.status(400).json({ error: 'Invalid track ID.', code: 'INVALID_TRACK_ID' });
    return;
  }

  if (req.query.sign === '1') {
    const ok = await checkAccountAuth(req, res);
    if (!ok) return;
    res.status(200).json({
      url: appendSignedVaultMediaParams(`/api/vault/stream/${cleanId}`, cleanId, 'stream'),
    });
    return;
  }

  if (!verifyVaultMediaToken(req.url || '', cleanId, 'stream')) {
    const ok = await checkAccountAuth(req, res);
    if (!ok) return;
  }

  const abortController = new AbortController();
  let responseFinished = false;
  res.on('finish', () => {
    responseFinished = true;
  });
  res.on('close', () => {
    if (!responseFinished && !res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const now = Date.now();
    let track = vaultTrackMetaCache.get(cleanId);
    if (track && track.expiresAt <= now) {
      vaultTrackMetaCache.delete(cleanId);
      track = undefined;
    }

    if (!track) {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('vault_tracks')
        .select('storage_provider, storage_file_id, audio_format, file_size_bytes, availability_status')
        .eq('id', cleanId)
        .single();

      if (error || !data || data.availability_status !== 'available') {
        res.status(404).json({ error: 'Track not found or unavailable.', code: 'TRACK_UNAVAILABLE' });
        return;
      }
      track = {
        storage_provider: data.storage_provider,
        storage_file_id: data.storage_file_id,
        audio_format: data.audio_format,
        file_size_bytes: typeof data.file_size_bytes === 'number' ? data.file_size_bytes : null,
        expiresAt: now + TRACK_META_TTL_MS,
      };
      if (vaultTrackMetaCache.size >= MAX_TRACK_META_CACHE) {
        const oldestKey = vaultTrackMetaCache.keys().next().value;
        if (oldestKey) vaultTrackMetaCache.delete(oldestKey);
      }
      vaultTrackMetaCache.set(cleanId, track);
    }

    if (track.storage_provider !== 'google_drive') {
      res.status(501).json({ error: 'Unsupported storage provider.', code: 'UNSUPPORTED_PROVIDER' });
      return;
    }

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range : null;
    const rangeHeader = buildCappedVaultRangeHeader(rawRange, track.file_size_bytes);
    const adapter = new GoogleDriveAdapter();
    const upstream = await adapter.openStream(
      track.storage_file_id,
      rangeHeader,
      abortController.signal
    );

    if (!upstream.ok && upstream.status !== 206) {
      const upstreamErr = await upstream.text().catch(() => '');
      const reasonMatch = upstreamErr.match(/"reason"\s*:\s*"([^"]+)"/) || upstreamErr.match(/"message"\s*:\s*"([^"]+)"/);
      const detail = reasonMatch ? `${upstream.status}:${reasonMatch[1]}` : `HTTP ${upstream.status}`;
      console.warn('[vault/stream] Upstream Drive response not OK:', upstream.status, detail, cleanId);
      const code =
        upstream.status === 404 ? 'DRIVE_FILE_NOT_FOUND' : `DRIVE_UPSTREAM_${upstream.status}`;
      res
        .status(upstream.status === 404 ? 404 : 502)
        .json({ error: 'Upstream audio stream unavailable.', code, detail });
      return;
    }

    const status = upstream.status === 206 ? 206 : 200;
    const contentType = FORMAT_TO_MIME[track.audio_format] ?? 'audio/mp4';
    const contentRange = upstream.headers.get('content-range');
    let contentLength = upstream.headers.get('content-length');
    if (!contentLength && contentRange) {
      const m = contentRange.match(/^bytes\s+(\d+)-(\d+)\//i);
      if (m) {
        const start = Number(m[1]);
        const end = Number(m[2]);
        if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
          contentLength = String(end - start + 1);
        }
      }
    }
    if (!contentLength && status === 200 && track.file_size_bytes) {
      contentLength = String(track.file_size_bytes);
    }

    res.status(status);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Vary', 'Range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (req.method === 'HEAD') {
      if (contentLength) res.setHeader('Content-Length', contentLength);
      void upstream.body?.cancel();
      res.end();
      return;
    }

    const parsedLength = contentLength ? Number(contentLength) : 0;
    const shouldBufferChunk =
      status === 206 || (parsedLength > 0 && parsedLength <= 8 * 1024 * 1024);
    if (shouldBufferChunk) {
      const payloadBuf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Length', String(payloadBuf.byteLength));
      res.end(payloadBuf);
      return;
    }

    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (!upstream.body) {
      res.end();
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const nodeStream = Readable.fromWeb(
        upstream.body as Parameters<typeof Readable.fromWeb>[0]
      );
      nodeStream.on('error', reject);
      res.on('error', reject);
      res.on('finish', resolve);
      nodeStream.pipe(res);
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (!res.headersSent) res.status(499).end();
      return;
    }
    const classified = classifyVaultDriveError(err);
    console.error('[vault/stream]', classified.code, classified.detail);
    if (!res.headersSent) {
      res.status(classified.status).json({
        error: classified.error,
        code: classified.code,
        detail: classified.detail,
      });
    } else {
      res.end();
    }
  }
}
