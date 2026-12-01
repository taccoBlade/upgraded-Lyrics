import type {
  INexusProviderAdapter,
  NexusProviderDescriptor,
  NexusSearchOptions,
} from '../core/types';
import type { GatekeepTrack, StreamDescriptor } from '../../types/track';

export function makeTestTrack(overrides: Partial<GatekeepTrack> = {}): GatekeepTrack {
  return {
    id: overrides.id ?? 'test:1',
    title: overrides.title ?? 'Midnight City',
    artist: overrides.artist ?? 'M83',
    album: overrides.album ?? "Hurry Up, We're Dreaming",
    albumArt: overrides.albumArt ?? '',
    durationMs: overrides.durationMs ?? 243_000,
    palette: overrides.palette ?? ['#0f172a', '#1e293b', '#334155', '#64748b'],
    vibeTag: overrides.vibeTag ?? 'Electronic',
    provider: overrides.provider ?? 'audius',
    audioSrc: overrides.audioSrc ?? 'https://discoveryprovider.audius.co/v1/tracks/1/stream?app_name=GATEKEEPENGINE',
    spotifyUri: overrides.spotifyUri,
    stream: overrides.stream ?? {
      streamUrl: overrides.audioSrc ?? 'https://discoveryprovider.audius.co/v1/tracks/1/stream?app_name=GATEKEEPENGINE',
      format: 'audio/mpeg',
      requiresCORS: true,
      isPermitted: true,
      providerId: overrides.provider ?? 'audius',
      bitrateKbps: 320,
    },
  };
}

export class MockNexusAdapter implements INexusProviderAdapter {
  public searchCalls = 0;

  constructor(
    public readonly descriptor: NexusProviderDescriptor,
    private readonly onSearch: (options: NexusSearchOptions) => Promise<readonly GatekeepTrack[]>,
    private readonly onResolve?: (track: GatekeepTrack) => Promise<StreamDescriptor | null>
  ) {}

  isConfigured(): boolean {
    return true;
  }

  async search(options: NexusSearchOptions): Promise<readonly GatekeepTrack[]> {
    this.searchCalls++;
    return this.onSearch(options);
  }

  async resolveStream(track: GatekeepTrack): Promise<StreamDescriptor | null> {
    if (this.onResolve) return this.onResolve(track);
    return track.stream ?? null;
  }
}
