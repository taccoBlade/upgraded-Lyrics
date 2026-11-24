# GATEKEEPENGINE V2: Complete TypeScript API Specification & Contracts

**Document ID**: `docs/architecture/API_CONTRACTS.md`  
**Milestone**: Milestone 4 (Phase 1: Architecture Specifications & TypeScript Contracts)  
**Target Repository**: `c:\Users\saumy\Downloads\gatekeep-engine-v2`  
**Feature Branch**: `feature/gatekeep-engine-v2`  
**Author**: Architecture & Contracts Author  
**Date**: 2026-11-24  
**Status**: APPROVED / NORMATIVE  

---

## 1. Executive Summary

This document provides the exhaustive, normative TypeScript API specification for all 6 subsystems and backward-compatibility adapters of GATEKEEPENGINE V2. 

All interfaces, domain models, mathematical formulas, and method contracts adhere to a **strict topological Directed Acyclic Graph (DAG)**:
- **Layer 0**: Core Types (`src/engine/types/`)
- **Layer 1**: Domain Cores (`src/engine/sound/`, `src/engine/catalog/`, `src/engine/sync/`)
- **Layer 2**: Transport & State (`src/engine/playback/`, `src/engine/queue/`)
- **Layer 3**: Runtime & Loop (`src/engine/runtime/`)
- **Layer 4**: Compatibility Adapters (`src/engine/adapters/`)

---

## 2. Layer 0: Core Types (`src/engine/types/`)

### 2.1 Track & Stream Domain Models (`track.ts`)

```typescript
export type TrackId = string;
export type PaletteColors = [string, string, string, string];

export interface StreamDescriptor {
  readonly streamUrl: string;
  readonly format: string;
  readonly requiresCORS: boolean;
  readonly isPermitted: boolean;
  readonly bitrateKbps?: number;
  readonly providerId: string;
  readonly expiresAt?: number;
}

export interface GatekeepTrack {
  readonly id: TrackId;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly albumArt: string;
  readonly durationMs: number;
  readonly palette: PaletteColors;
  readonly vibeTag?: string;
  readonly storyQuote?: string;
  readonly audioSrc?: string;
  readonly spotifyUri?: string;
  readonly provider: string;
  readonly stream?: StreamDescriptor;
  readonly externalUrl?: string;
}

export interface CatalogSearchResult {
  readonly tracks: readonly GatekeepTrack[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly providerId: string;
  readonly latencyMs?: number;
}
```

### 2.2 Playback Domain Models (`playback.ts`)

```typescript
export enum PlaybackState {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  READY = 'READY',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  SEEKING = 'SEEKING',
  BUFFERING = 'BUFFERING',
  ERROR = 'ERROR',
}

export type PlaybackAction =
  | { type: 'LOAD_TRACK'; track: GatekeepTrack; stream?: StreamDescriptor }
  | { type: 'STREAM_RESOLVED'; stream: StreamDescriptor }
  | { type: 'CAN_PLAY' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'SEEK_START'; targetMs: number }
  | { type: 'SEEK_COMPLETE'; positionMs: number }
  | { type: 'WAITING' }
  | { type: 'RESUME_PLAYING' }
  | { type: 'TRACK_ENDED' }
  | { type: 'STOP' }
  | { type: 'ERROR'; error: Error; recoverable: boolean }
  | { type: 'AUTOPLAY_BLOCKED' };

export interface PlaybackStateSnapshot {
  readonly state: PlaybackState;
  readonly currentTrack: GatekeepTrack | null;
  readonly currentTimeMs: number;
  readonly durationMs: number;
  readonly volume: number;
  readonly isMuted: boolean;
  readonly isAutoplayBlocked: boolean;
  readonly bufferedTimeMs: number;
  readonly isSeeking: boolean;
  readonly lastError: Error | null;
  readonly timestamp: number;
}

export type PlaybackEventListener = (snapshot: PlaybackStateSnapshot) => void;

export interface IPlaybackCore {
  readonly snapshot: PlaybackStateSnapshot;
  subscribe(listener: PlaybackEventListener): () => void;
  loadTrack(track: GatekeepTrack, stream?: StreamDescriptor): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  togglePlay(): Promise<void>;
  seekTo(targetMs: number): Promise<void>;
  setVolume(volume: number): void;
  toggleMute(): void;
  stop(): void;
  dispose(): void;
}
```

### 2.3 Sound & Web Audio DSP Domain Models (`sound.ts`)

```typescript
export type DegradationReason =
  | 'CORS_RESTRICTION'
  | 'CONTEXT_FAULT'
  | 'MUTED_OR_PAUSED'
  | 'UNSUPPORTED';

export interface AudioEnergy {
  readonly bass: number;       // 0.0 to 1.0 (Bins 0-19 ~ 0-3445 Hz, weighted to 0-689 Hz)
  readonly mid: number;        // 0.0 to 1.0 (Bins 20-70 ~ 3445-12058 Hz)
  readonly treble: number;     // 0.0 to 1.0 (Bins 71-127 ~ 12230-22050 Hz)
  readonly overall: number;    // 0.0 to 1.0 (0.50*bass + 0.35*mid + 0.15*treble)
  readonly analysisAvailable: boolean;
  readonly degradationReason?: DegradationReason;
}

export interface EqualizerBand {
  readonly index: number;
  readonly frequencyHz: number;
  readonly type: 'lowshelf' | 'peaking' | 'highshelf';
  readonly gainDb: number;
  readonly q: number;
}

export interface EqualizerPreset {
  readonly id: string;
  readonly name: string;
  readonly gainsDb: readonly number[];
}

export interface SoundCoreState {
  readonly isInitialized: boolean;
  readonly contextState: 'suspended' | 'running' | 'closed' | 'uninitialized';
  readonly analysisAvailable: boolean;
  readonly degradationReason?: DegradationReason;
  readonly masterVolume: number;
  readonly preAttenuationGainDb: number;
  readonly bands: readonly EqualizerBand[];
}

export interface ISoundCore {
  readonly state: SoundCoreState;
  initialize(dspAudio: HTMLAudioElement, nativeAudio: HTMLAudioElement): Promise<void>;
  routeStream(streamUrl: string, expectedCORS: boolean): Promise<void>;
  getAudioEnergy(): AudioEnergy;
  setBandGain(bandIndex: number, gainDb: number): void;
  applyPreset(preset: EqualizerPreset): void;
  resetEqualizer(): void;
  setMasterVolume(volume: number): void;
  resumeContext(): Promise<void>;
  dispose(): void;
}
```

### 2.4 Sync & Lyrics Domain Models (`sync.ts`)

```typescript
export interface LyricWordTiming {
  readonly text: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly id?: string;
  readonly charCount?: number;
  readonly isEstimated?: boolean;
}

export interface LyricLine {
  readonly timeMs: number;
  readonly text: string;
  readonly words?: readonly LyricWordTiming[];
  readonly isEstimated?: boolean;
}

export interface SyncedWord {
  readonly id: string;
  readonly text: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly charCount: number;
  readonly isPunch?: boolean;
  readonly isEstimated: boolean;
}

export interface WordSyncState {
  readonly words: readonly SyncedWord[];
  readonly activeWordIndex: number;
  readonly activeWord: SyncedWord | null;
  readonly progress: number;
  readonly wordProgress: number;
  readonly isWaitingForVocal: boolean;
  readonly leadInProgress: number;
  readonly inTransitToNext: boolean;
  readonly transitProgress: number;
  readonly nextWord: SyncedWord | null;
}

export interface SyncCoreConfig {
  readonly syncOffsetMs: number;
  readonly enableOnsetAttackMargin: boolean;
  readonly enableCjkSegmentation: boolean;
}

export interface ISyncCore {
  readonly config: SyncCoreConfig;
  setSyncOffsetMs(offsetMs: number): void;
  loadLyrics(lines: readonly LyricLine[], trackDurationMs: number): void;
  findActiveLineIndex(currentTimeMs: number): number;
  resolveWordSyncState(currentTimeMs: number, activeLineIndex: number): WordSyncState;
  segmentWords(text: string): readonly string[];
  dispose(): void;
}
```

### 2.5 Runtime & Frame Bus Domain Models (`runtime.ts`)

```typescript
export interface FrameSnapshot {
  readonly timeMs: number;
  readonly pulse: AudioEnergy;
  readonly sync: WordSyncState;
  readonly deltaTimeMs: number;
  readonly frameIndex: number;
  readonly clockTimeMs: number;
  readonly isPlaying: boolean;
}

export type FrameBusSubscriber = (snapshot: FrameSnapshot) => void;

export interface RuntimeClockState {
  readonly targetFps: number;
  readonly frameBudgetMs: number;
  readonly minDeltaTimeMs: number;
  readonly maxDeltaTimeMs: number;
  readonly animationClockMs: number;
  readonly frameCount: number;
  readonly droppedFrames: number;
}

export interface IFrameBus {
  readonly subscriberCount: number;
  readonly clockState: RuntimeClockState;
  subscribe(subscriber: FrameBusSubscriber): () => void;
  start(): void;
  stop(): void;
  broadcast(snapshot: FrameSnapshot): void;
  dispose(): void;
}
```

### 2.6 Catalog Provider Registry Models (`catalog.ts`)

```typescript
export interface CatalogSearchQuery {
  readonly query: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly genre?: string;
  readonly locale?: string;
}

export interface ProviderCapabilities {
  readonly supportsSearch: boolean;
  readonly permitsFullStreaming: boolean;
  readonly supportsDirectCORS: boolean;
  readonly requiresAuthentication: boolean;
  readonly supportsByteRangeSeeking: boolean;
}

export interface ICatalogProvider {
  readonly id: string;
  readonly name: string;
  readonly capabilities: ProviderCapabilities;
  search(query: CatalogSearchQuery): Promise<CatalogSearchResult>;
  getTrack(trackId: string): Promise<GatekeepTrack | null>;
  resolveStream(track: GatekeepTrack): Promise<StreamDescriptor>;
  dispose?(): void;
}

export interface IProviderRegistry {
  registerProvider(provider: ICatalogProvider): void;
  unregisterProvider(providerId: string): boolean;
  getProvider(providerId: string): ICatalogProvider | undefined;
  getAllProviders(): readonly ICatalogProvider[];
  search(query: CatalogSearchQuery, preferredProviderId?: string): Promise<CatalogSearchResult>;
  resolveStream(track: GatekeepTrack): Promise<StreamDescriptor>;
}
```

### 2.7 Queue Management Models (`queue.ts`)

```typescript
export type RepeatMode = 'off' | 'track' | 'queue';

export interface QueueState {
  readonly currentTrack: GatekeepTrack | null;
  readonly currentIndex: number;
  readonly queue: readonly GatekeepTrack[];
  readonly history: readonly GatekeepTrack[];
  readonly repeatMode: RepeatMode;
  readonly isShuffled: boolean;
  readonly originalOrder: readonly GatekeepTrack[];
}

export type QueueEventListener = (state: QueueState) => void;

export interface IQueueManager {
  readonly state: QueueState;
  subscribe(listener: QueueEventListener): () => void;
  setQueue(tracks: readonly GatekeepTrack[], startIndex?: number): void;
  enqueue(track: GatekeepTrack, playNext?: boolean): void;
  dequeue(index: number): boolean;
  clearQueue(): void;
  next(): GatekeepTrack | null;
  prev(): GatekeepTrack | null;
  jumpTo(index: number): GatekeepTrack | null;
  setRepeatMode(mode: RepeatMode): void;
  cycleRepeatMode(): RepeatMode;
  toggleShuffle(): boolean;
  dispose(): void;
}
```

---

## 3. Layer 1: Subsystem Algorithms & Helper Functions

### 3.1 Sound DSP Math (`src/engine/sound/index.ts`)
- **`calculateBiquadQ(octaveBandwidth: number): number`**  
  Derives $Q = \sqrt{2^N} / (2^N - 1)$. For $N = 1$ octave, returns $\sqrt{2} \approx 1.41421356$.
- **`computePreAttenuationGain(bandGainsDb: readonly number[]): number`**  
  Simulates frequency response over 30 test frequencies across the series biquad cascade. Computes excess gain above $+12.0\text{ dB}$ and returns $\Delta G = -\max(0, \text{peakCombinedGain} - 12.0\text{ dB})$.
- **`calculateAudioEnergy(frequencyData: Uint8Array, analysisAvailable?: boolean, degradationReason?: DegradationReason): AudioEnergy`**  
  Normalizes 128 bins into 4 psychoacoustic energy bands:
  - Bass (0-19 bins): $60\%$ average + $40\%$ sub-bass (0-3 bins)
  - Mid (20-70 bins): vocal formants and fundamentals
  - Treble (71-127 bins): high-frequency air
  - Overall: $0.50 \cdot \text{bass} + 0.35 \cdot \text{mid} + 0.15 \cdot \text{treble}$
- **`generateProceduralHarmonicPulse(timeMs: number, isPlaying: boolean, degradationReason?: DegradationReason): AudioEnergy`**  
  Synthesizes multi-frequency harmonic sines when real-time analysis is unavailable.

### 3.2 Lyrics Synchronization Algorithms (`src/engine/sync/index.ts`)
- **`calculateVocalOnsetMargin(gapMs: number, isWordSynced?: boolean): number`**  
  Enforces GATEKEEP Rule 3. Returns $0\text{ ms}$ for word-synced formats. For standard line LRC, returns:
  $$\min\left(0.18 \times \Delta T_{\text{gap}}, \text{clamp}\left(120\text{ ms}, 380\text{ ms}, \text{round}\left(\Delta T_{\text{gap}} \times 0.075\right)\right)\right)$$
- **`calculateWordPhoneticWeight(wordText: string): number`**  
  Calculates duration weight factoring in character length, unstressed function words ($0.6\times$), multisyllabic words ($1.25\times$), and punctuation bonuses ($+1.6$ for commas, $+2.4$ for terminal punctuation).
- **`CjkSegmenterCache.getInstance(): ICjkSegmenterCache`**  
  Module-level singleton wrapping `Intl.Segmenter` with an LRU/bounded cache (max 250 entries). Eliminates Long Task LT-05.
- **`findActiveLineIndex(lyrics: readonly LyricLine[], effectiveTimeMs: number): number`**  
  $O(\log N)$ binary search returning active lyric line.
- **`calculateTransitProgress(currentTimeMs: number, wordEndMs: number, nextWordStartMs: number): number`**  
  Cubic smoothstep easing ($3t^2 - 2t^3$) across inter-word gaps.

---

## 4. Layer 2: Transport & State Management

### 4.1 Playback FSM Transition Validation (`src/engine/playback/index.ts`)
- **`canTransition(from: PlaybackState, to: PlaybackState): boolean`**  
  Validates against `VALID_PLAYBACK_TRANSITIONS` table.
- **`playbackStateReducer(currentState: PlaybackState, action: PlaybackAction): PlaybackState`**  
  Deterministic state transitions.
- **`shouldTriggerTrackEnd(currentTimeSeconds: number, durationSeconds: number, lastTrackChangeEpochMs: number, nowEpochMs?: number): boolean`**  
  Cooldown guard preventing skip storms (checks 2500ms cooldown, 2.0s elapsed minimum, and 1.5s proximity to end).

### 4.2 Queue Traversal & Shuffling (`src/engine/queue/index.ts`)
- **`shuffleArray<T>(items: readonly T[]): T[]`**  
  Pure Fisher-Yates array permutation.
- **`cycleRepeatMode(current: RepeatMode): RepeatMode`**  
  Cycles: `'off'` $\to$ `'queue'` $\to$ `'track'` $\to$ `'off'`.
- **`QueueManager`**  
  Complete in-memory `IQueueManager` implementation managing current track, playlist queue, shuffle state, and bounded history.

---

## 5. Layer 3: Runtime 60 FPS Frame Bus

### 5.1 Timing Clamping & Clock Contracts (`src/engine/runtime/index.ts`)
- **`clampDeltaTime(rawDeltaTimeMs: number, minMs?: number, maxMs?: number): number`**  
  Clamps frame delta to $[8.0\text{ ms}, 50.0\text{ ms}]$.
- **`ThrottledReactBridge`**  
  Bridges 60 Hz playback updates to React at a throttled 10 Hz (100 ms) cadence.
- **`FrameBus`**  
  Direct-to-visualizer distribution loop advancing the monotonic animation clock strictly by $16.667\text{ ms}$ per tick (Rule 2).

---

## 6. Layer 4: Backward Compatibility Adapters

### 6.1 Zustand Store Facade (`src/engine/adapters/index.ts`)
- **`mapGatekeepTrackToCurrentTrack(track: GatekeepTrack): CurrentTrack`**  
  Converts V2 domain track into legacy `CurrentTrack` with safe fallbacks (`EMPTY_TRACK`).
- **`mapCurrentTrackToGatekeepTrack(legacy: CurrentTrack, provider?: string): GatekeepTrack`**  
  Converts legacy track into V2 domain model.
- **`IPlayerStoreShim`**  
  Facade interface matching `usePlayerStore` properties and actions.
