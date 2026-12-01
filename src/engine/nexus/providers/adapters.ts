import { DemoProvider } from '../../catalog/DemoProvider';
import { BATHROOM_VIBES_TRACKS } from '../../../data/demoTracks';
import type { GatekeepTrack, StreamDescriptor } from '../../types/track';
import { validateExternalMediaUrl } from '../security/urlValidator';
import { sanitizeMetadataText } from '../security/sanitizer';
import type {
  INexusProviderAdapter,
  NexusFailureCategory,
  NexusProviderDescriptor,
  NexusSearchOptions,
} from '../core/types';

export class NexusProviderError extends Error {
  constructor(
    public readonly providerId: string,
    public readonly category: NexusFailureCategory,
    message: string,
    public readonly retryAfterMs?: number
  ) {
    super(`[${providerId}:${category}] ${message}`);
    this.name = 'NexusProviderError';
  }
}

const DEFAULT_DEMO_TRACKS_FULL: GatekeepTrack[] = BATHROOM_VIBES_TRACKS.map((t) => ({
  id: t.id,
  title: t.title,
  artist: t.artist,
  album: t.album,
  albumArt: t.albumArt,
  durationMs: 25_000,
  palette: t.palette,
  vibeTag: t.vibeTag,
  audioSrc: t.audioSrc,
  provider: 'demo',
}));

function buildSanitizedTrack(raw: GatekeepTrack, allowedHosts: readonly string[], allowRelativeDemo = false): GatekeepTrack {
  const safeStreamUrl = raw.stream?.streamUrl || raw.audioSrc;
  const urlCheck = validateExternalMediaUrl(safeStreamUrl, allowedHosts, { allowRelativeDemo });
  const artCheck = validateExternalMediaUrl(raw.albumArt, allowedHosts, {
    allowRelativeDemo,
    allowWildcardHttps: true,
  });

  return {
    ...raw,
    title: sanitizeMetadataText(raw.title, 200, 'Untitled Track'),
    artist: sanitizeMetadataText(raw.artist, 180, 'Unknown Artist'),
    album: sanitizeMetadataText(raw.album, 180, ''),
    albumArt: artCheck.valid ? artCheck.normalizedUrl || '' : '',
    audioSrc: urlCheck.valid ? urlCheck.normalizedUrl : undefined,
    stream: urlCheck.valid && raw.stream
      ? { ...raw.stream, streamUrl: urlCheck.normalizedUrl! }
      : raw.stream,
  };
}

/** Local bundled zero-cost demo adapter (always available, full Web Audio PCM/DSP). */
export class DemoNexusAdapter implements INexusProviderAdapter {
  readonly descriptor: NexusProviderDescriptor = {
    id: 'demo',
    name: 'GATEKEEP Local Demo',
    roles: ['discovery', 'metadata', 'artwork', 'audio'],
    approvalStatus: 'APPROVED',
    upstreamDependency: 'Same-origin /demo/ assets',
    licenseClass: 'Bundled repository demo assets',
    allowedMediaHosts: ['self'],
    enabledByDefault: true,
    rateLimit: { requestsPerMinute: 1000, dailyQuota: null },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: true,
      permitsSeeking: true,
      permitsPreloading: true,
      permitsCrossfade: true,
      permitsGapless: true,
      permitsWebAudioPCM: true,
      supportsDirectCORS: true,
      supportsByteRangeSeeking: true,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: false,
      allowsCommercialUse: true,
      maxDurationSec: null,
      supportedFormats: ['audio/mpeg'],
      maxBitrateKbps: 320,
      expiresAfterMs: null,
    },
  };

  private readonly provider: DemoProvider;

  constructor(tracks: readonly GatekeepTrack[] = DEFAULT_DEMO_TRACKS_FULL) {
    this.provider = new DemoProvider(tracks);
  }

  isConfigured(): boolean {
    return true;
  }

  async search(options: NexusSearchOptions): Promise<readonly GatekeepTrack[]> {
    const res = await this.provider.search({
      query: options.query,
      limit: options.limit,
      offset: options.offset,
      signal: options.signal,
    });
    return res.tracks.map((t) => buildSanitizedTrack(t, this.descriptor.allowedMediaHosts, true));
  }

  async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor | null> {
    const desc = await this.provider.resolveStream(track);
    const check = validateExternalMediaUrl(desc.streamUrl, this.descriptor.allowedMediaHosts, {
      allowRelativeDemo: true,
    });
    return check.valid ? { ...desc, streamUrl: check.normalizedUrl! } : null;
  }
}

/** Approved Audius public discovery/content-node adapter (CORS *, 320 kbps MP3). */
export class AudiusNexusAdapter implements INexusProviderAdapter {
  readonly descriptor: NexusProviderDescriptor = {
    id: 'audius',
    name: 'Audius Network',
    roles: ['discovery', 'metadata', 'artwork', 'audio'],
    approvalStatus: 'APPROVED',
    upstreamDependency: 'Audius Discovery & Content Nodes',
    licenseClass: 'Audius Public API Terms / Creator Uploads',
    allowedMediaHosts: ['discoveryprovider.audius.co', '*.audius.co'],
    enabledByDefault: true,
    rateLimit: { requestsPerMinute: 600, dailyQuota: 16666 },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: true,
      permitsSeeking: true,
      permitsPreloading: true,
      permitsCrossfade: true,
      permitsGapless: false,
      permitsWebAudioPCM: true,
      supportsDirectCORS: true,
      // Empirical 2026-12-01 probe observed status=200 without Content-Range on Range GET
      supportsByteRangeSeeking: false,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: false,
      allowsCommercialUse: false,
      maxDurationSec: null,
      supportedFormats: ['audio/mpeg'],
      maxBitrateKbps: 320,
      expiresAfterMs: 300_000,
    },
  };

  constructor(
    private readonly discoveryNode = 'https://discoveryprovider.audius.co',
    private readonly appName = 'GATEKEEPENGINE'
  ) {}

  isConfigured(): boolean {
    return true;
  }

  async search(options: NexusSearchOptions): Promise<readonly GatekeepTrack[]> {
    const query = (options.query || '').trim();
    if (!query) return [];
    const limit = Math.min(25, Math.max(1, options.limit ?? 12));
    const offset = Math.max(0, options.offset ?? 0);
    const url = `${this.discoveryNode}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=${encodeURIComponent(this.appName)}&limit=${limit}&offset=${offset}`;

    let res: Response;
    try {
      res = await fetch(url, { signal: options.signal ?? AbortSignal.timeout(4500) });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') throw err;
      throw new NexusProviderError('audius', 'transient_timeout', (err as Error)?.message || 'Network timeout');
    }

    if (res.status === 429) {
      const retrySec = Number(res.headers.get('retry-after') || '60');
      throw new NexusProviderError('audius', 'rate_limited', 'Audius rate limit reached', retrySec * 1000);
    }
    if (!res.ok) {
      throw new NexusProviderError('audius', res.status >= 500 ? 'upstream_down' : 'schema_changed', `HTTP ${res.status}`);
    }

    const json = await res.json();
    const rows = Array.isArray(json?.data) ? json.data : [];
    return rows.map((item: any) => {
      const streamUrl = `${this.discoveryNode}/v1/tracks/${item.id}/stream?app_name=${encodeURIComponent(this.appName)}`;
      const candidate: GatekeepTrack = {
        id: `audius:${item.id}`,
        title: String(item.title || ''),
        artist: String(item.user?.name || 'Unknown Artist'),
        album: String(item.genre || 'Audius Single'),
        albumArt: String(item.artwork?.['480x480'] || item.artwork?.['150x150'] || ''),
        durationMs: Math.round((Number(item.duration) || 0) * 1000),
        palette: ['#0A0A10', '#3B1261', '#CC00FF', '#7E22CE'],
        vibeTag: sanitizeMetadataText(item.genre, 40) || undefined,
        audioSrc: streamUrl,
        provider: 'audius',
        stream: {
          streamUrl,
          format: 'audio/mpeg',
          requiresCORS: true,
          isPermitted: true,
          providerId: 'audius',
          bitrateKbps: 320,
        },
      };
      return buildSanitizedTrack(candidate, this.descriptor.allowedMediaHosts);
    });
  }

  async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor | null> {
    const rawId = track.id.startsWith('audius:') ? track.id.slice('audius:'.length) : track.id;
    if (!rawId) return null;
    const streamUrl = `${this.discoveryNode}/v1/tracks/${encodeURIComponent(rawId)}/stream?app_name=${encodeURIComponent(this.appName)}`;
    const check = validateExternalMediaUrl(streamUrl, this.descriptor.allowedMediaHosts);
    if (!check.valid) return null;
    return {
      streamUrl: check.normalizedUrl!,
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: 'audius',
      bitrateKbps: 320,
    };
  }
}

/** Jamendo Creative Commons adapter — inactive until valid owner clientId is authorized. */
export class JamendoNexusAdapter implements INexusProviderAdapter {
  readonly descriptor: NexusProviderDescriptor = {
    id: 'jamendo',
    name: 'Jamendo Creative Commons',
    roles: ['discovery', 'metadata', 'artwork', 'audio'],
    approvalStatus: 'REQUIRES_AUTHORIZATION',
    upstreamDependency: 'Jamendo API v3',
    licenseClass: 'Non-commercial Creative Commons free tier',
    allowedMediaHosts: ['prod-1.storage.jamendo.com', '*.storage.jamendo.com', 'api.jamendo.com'],
    enabledByDefault: false,
    rateLimit: { requestsPerMinute: 60, dailyQuota: 1100 },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: true,
      permitsSeeking: true,
      permitsPreloading: true,
      permitsCrossfade: true,
      permitsGapless: true,
      permitsWebAudioPCM: true,
      supportsDirectCORS: true,
      supportsByteRangeSeeking: true,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: true,
      allowsCommercialUse: false,
      maxDurationSec: null,
      supportedFormats: ['audio/mpeg'],
      maxBitrateKbps: 192,
      expiresAfterMs: null,
    },
  };

  constructor(private readonly clientId?: string) {}

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientId !== 'demo_client_id');
  }

  async search(options: NexusSearchOptions): Promise<readonly GatekeepTrack[]> {
    if (!this.isConfigured()) {
      throw new NexusProviderError('jamendo', 'auth_revoked', 'Valid NEXT_PUBLIC_JAMENDO_CLIENT_ID required');
    }
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(this.clientId!)}&format=json&limit=${options.limit ?? 12}&search=${encodeURIComponent(options.query)}&audioformat=mp32`;
    const res = await fetch(url, { signal: options.signal ?? AbortSignal.timeout(4500) });
    if (!res.ok) {
      throw new NexusProviderError('jamendo', 'upstream_down', `HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json?.headers?.status === 'failed') {
      const msg = String(json?.headers?.error_message || 'Jamendo API rejected request');
      throw new NexusProviderError('jamendo', 'auth_revoked', msg);
    }
    const rows = Array.isArray(json?.results) ? json.results : [];
    return rows.map((item: any) =>
      buildSanitizedTrack(
        {
          id: `jamendo:${item.id}`,
          title: String(item.name || ''),
          artist: String(item.artist_name || 'Unknown Artist'),
          album: String(item.album_name || 'Jamendo Release'),
          albumArt: String(item.album_image || item.image || ''),
          durationMs: Math.round((Number(item.duration) || 0) * 1000),
          palette: ['#0f172a', '#1e293b', '#334155', '#64748b'],
          audioSrc: String(item.audio || ''),
          provider: 'jamendo',
          stream: {
            streamUrl: String(item.audio || ''),
            format: 'audio/mpeg',
            requiresCORS: true,
            isPermitted: true,
            providerId: 'jamendo',
            bitrateKbps: 192,
          },
        },
        this.descriptor.allowedMediaHosts
      )
    );
  }
}

/** Legacy broken Monochrome quarantine stub — reports unavailable without live mirror storms. */
export class MonochromeQuarantinedAdapter implements INexusProviderAdapter {
  readonly descriptor: NexusProviderDescriptor = {
    id: 'monochrome',
    name: 'Monochrome / HiFi Mirrors (Quarantined)',
    roles: ['discovery', 'audio'],
    approvalStatus: 'UNAVAILABLE',
    upstreamDependency: 'Unofficial TIDAL / HiFi-API community mirrors',
    licenseClass: 'Unauthorized / Upstream Offline',
    allowedMediaHosts: [],
    enabledByDefault: false,
    rateLimit: { requestsPerMinute: 0, dailyQuota: 0 },
    capabilities: {
      supportsSearch: false,
      permitsFullStreaming: false,
      permitsBackgroundPlayback: false,
      permitsSeeking: false,
      permitsPreloading: false,
      permitsCrossfade: false,
      permitsGapless: false,
      permitsWebAudioPCM: false,
      supportsDirectCORS: false,
      supportsByteRangeSeeking: false,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: false,
      allowsCommercialUse: false,
      maxDurationSec: null,
      supportedFormats: [],
      maxBitrateKbps: 0,
      expiresAfterMs: null,
    },
  };

  isConfigured(): boolean {
    return false;
  }

  async search(): Promise<readonly GatekeepTrack[]> {
    throw new NexusProviderError('monochrome', 'upstream_down', 'Upstream Monochrome service unavailable (quarantined)');
  }
}

/** Static descriptor stubs awaiting explicit owner decision before activation. */
export const PENDING_AUTHORIZATION_DESCRIPTORS: readonly NexusProviderDescriptor[] = [
  {
    id: 'musicbrainz',
    name: 'MusicBrainz + Cover Art Archive',
    roles: ['identity', 'metadata', 'artwork'],
    approvalStatus: 'REQUIRES_AUTHORIZATION',
    upstreamDependency: 'MusicBrainz WS/2 (strict <=1 req/s)',
    licenseClass: 'CC0 Core Metadata / Requires User-Agent & Throttle',
    allowedMediaHosts: ['musicbrainz.org', 'coverartarchive.org'],
    enabledByDefault: false,
    rateLimit: { requestsPerMinute: 40, dailyQuota: null, minSpacingMs: 1500 },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: false,
      permitsBackgroundPlayback: false,
      permitsSeeking: false,
      permitsPreloading: false,
      permitsCrossfade: false,
      permitsGapless: false,
      permitsWebAudioPCM: false,
      supportsDirectCORS: true,
      supportsByteRangeSeeking: false,
      requiresVisibleMediaElement: false,
      requiresUserAuth: false,
      requiresAppCredentials: false,
      allowsCommercialUse: true,
      maxDurationSec: 0,
      supportedFormats: [],
      maxBitrateKbps: 0,
      expiresAfterMs: null,
    },
  },
  {
    id: 'youtube-iframe',
    name: 'YouTube Data API v3 + Official IFrame',
    roles: ['discovery', 'metadata', 'artwork', 'audio'],
    approvalStatus: 'REQUIRES_AUTHORIZATION',
    upstreamDependency: 'Google YouTube Data API v3 & IFrame Player API',
    licenseClass: 'YouTube API Services ToS (visible video required; 100 searches/day free)',
    allowedMediaHosts: ['www.googleapis.com', 'www.youtube.com', 'www.youtube-nocookie.com'],
    enabledByDefault: false,
    rateLimit: { requestsPerMinute: 60, dailyQuota: 100 },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: false,
      permitsSeeking: true,
      permitsPreloading: false,
      permitsCrossfade: false,
      permitsGapless: false,
      permitsWebAudioPCM: false,
      supportsDirectCORS: false,
      supportsByteRangeSeeking: false,
      requiresVisibleMediaElement: true,
      requiresUserAuth: false,
      requiresAppCredentials: true,
      allowsCommercialUse: true,
      maxDurationSec: null,
      supportedFormats: ['iframe/youtube'],
      maxBitrateKbps: 256,
      expiresAfterMs: null,
    },
  },
  {
    id: 'opensubsonic-byos',
    name: 'Navidrome / Jellyfin OpenSubsonic (BYO Server)',
    roles: ['discovery', 'metadata', 'artwork', 'audio'],
    approvalStatus: 'REQUIRES_AUTHORIZATION',
    upstreamDependency: 'User Self-Hosted Navidrome / Jellyfin Server',
    licenseClass: 'User-Owned Media Server (Zero GATEKEEP Hosting)',
    allowedMediaHosts: [],
    enabledByDefault: false,
    rateLimit: { requestsPerMinute: 1200, dailyQuota: null },
    capabilities: {
      supportsSearch: true,
      permitsFullStreaming: true,
      permitsBackgroundPlayback: true,
      permitsSeeking: true,
      permitsPreloading: true,
      permitsCrossfade: true,
      permitsGapless: true,
      permitsWebAudioPCM: true,
      supportsDirectCORS: true,
      supportsByteRangeSeeking: true,
      requiresVisibleMediaElement: false,
      requiresUserAuth: true,
      requiresAppCredentials: false,
      allowsCommercialUse: true,
      maxDurationSec: null,
      supportedFormats: ['audio/flac', 'audio/mpeg', 'audio/ogg', 'audio/mp4'],
      maxBitrateKbps: 1411,
      expiresAfterMs: null,
    },
  },
];
