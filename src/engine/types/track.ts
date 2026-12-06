/**
 * GATEKEEPENGINE V2 - Domain Types: Track & Catalog
 * Layer 0: Core Types (Zero dependencies)
 */

export type TrackId = string;

export type PaletteColors = [string, string, string, string];

export interface StreamDescriptor {
  /** Resolved playable stream URL (direct CDN or local asset) */
  readonly streamUrl: string;
  /** Audio container/codec format (e.g. 'audio/mpeg', 'audio/mp4') */
  readonly format: string;
  /** Whether the stream requires and provides valid CORS headers (Access-Control-Allow-Origin: *) */
  readonly requiresCORS: boolean;
  /** Whether playback of this stream is legally permitted without proxy relay */
  readonly isPermitted: boolean;
  /** Optional bitrate in kbps (e.g. 128, 192, 320) */
  readonly bitrateKbps?: number;
  /** Provider identifier that resolved this stream */
  readonly providerId: string;
  /** Timestamp when the stream URL expires (if tokenized), in epoch ms */
  readonly expiresAt?: number;
  /** Optional ordered mirror URLs if primary stream host fails or rate-limits */
  readonly fallbackUrls?: readonly string[];
}

export interface GatekeepTrack {
  /** Unique track identifier across providers */
  readonly id: TrackId;
  /** Primary track title */
  readonly title: string;
  /** Primary artist or performing ensemble */
  readonly artist: string;
  /** Album or release collection name */
  readonly album: string;
  /** Album art image URL */
  readonly albumArt: string;
  /** Total track duration in milliseconds */
  readonly durationMs: number;
  /** 4-color palette extracted from album art [darkBase, primaryAccent, secondaryAccent, textHighlight] */
  readonly palette: PaletteColors;
  /** Optional mood/vibe classification tag */
  readonly vibeTag?: string;
  /** Optional analyzed FLOW metadata from vault_audio_analysis */
  readonly flowAnalysis?: {
    readonly bpm?: number;
    readonly musicalKey?: string;
    readonly energy?: number;
    readonly mood?: string;
    readonly genre?: string;
    readonly subgenre?: string;
    readonly language?: string;
  };
  /** Optional narrative quote or context snippet */
  readonly storyQuote?: string;
  /** Optional direct audio source (for local demo assets) */
  readonly audioSrc?: string;
  /** Optional Spotify URI for observer mode or metadata cross-referencing */
  readonly spotifyUri?: string;
  /** Originating provider ID (e.g. 'demo', 'audius', 'jamendo', 'spotify') */
  readonly provider: string;
  /** Stream descriptor if already resolved */
  readonly stream?: StreamDescriptor;
  /** Optional external web link to track page */
  readonly externalUrl?: string;
}

export interface CatalogSearchResult {
  /** Array of normalized tracks matching the query */
  readonly tracks: readonly GatekeepTrack[];
  /** Total number of matching results available on provider */
  readonly total: number;
  /** Query offset for pagination */
  readonly offset: number;
  /** Maximum items per page */
  readonly limit: number;
  /** Originating provider ID */
  readonly providerId: string;
  /** Search execution latency in milliseconds */
  readonly latencyMs?: number;
}
