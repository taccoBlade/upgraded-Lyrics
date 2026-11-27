/**
 * GATEKEEPENGINE V2 - Public API & Subsystem Contracts
 * Strict topological DAG:
 * Layer 0: Types & Domain Models
 * Layer 1: Sound / DSP, Catalog / Providers, Sync / Lyrics
 * Layer 2: Playback FSM, Queue Management
 * Layer 3: Runtime 60 FPS Frame Bus
 * Layer 4: Backward-Compatible Adapters
 */

// Layer 0: Types
export * from './types/index';

// Layer 1: Sound / DSP Subsystem
export * from './sound/index';

// Layer 1: Catalog / Provider Registry Subsystem
export * from './catalog/index';

// Layer 1: Lyrics & Vocal Sync Subsystem
export * from './sync/index';

// Layer 2: Playback FSM Subsystem
export * from './playback/index';

// Layer 2: Queue Management Subsystem
export * from './queue/index';

// Layer 3: Runtime 60 FPS Frame Bus Subsystem
export * from './runtime/index';

// Layer 3+: Cinematic Director (The Drop, Outros, Daily Everchanging)
export * from './director/index';
export * from './moments/index';

// Layer 4: Backward-Compatibility Adapters
export * from './adapters/index';
