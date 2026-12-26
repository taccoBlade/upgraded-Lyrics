/**
 * GATEKEEP FLOW — Cinematic Visual Transition Domain Types
 * Layer 0/1 visual contracts observing authoritative FLOW audio state without controlling playback.
 */

export type FlowVisualPhase =
  | 'idle'
  | 'preparing'
  | 'departing'
  | 'blending'
  | 'arriving'
  | 'complete'
  | 'cancelled';

export type FlowTransitionIntensity = 'subtle' | 'cinematic' | 'climactic';
export type FlowTransitionKind = 'flow_mix' | 'manual_skip' | 'theme_switch';

export type ArtworkTransitionStyle =
  | 'celestial-warp'
  | 'botanical-reclaim'
  | 'negative-space-eclipse'
  | 'conversational-portrait'
  | 'crt-scan-slice'
  | 'thermal-cool-bloom'
  | 'editorial-shutter'
  | 'vinyl-sleeve-pivot'
  | 'photocopier-halftone'
  | 'horizon-veil'
  | 'depth-refocus'
  | 'ripped-poster-collage'
  | 'world-press-plate';

export type LyricTransitionStyle =
  | 'starlight-scatter'
  | 'botanical-bloom'
  | 'tracking-silence'
  | 'thread-chapter'
  | 'stdout-flush'
  | 'thermal-decay'
  | 'grid-reposition'
  | 'sleeve-echo'
  | 'ink-fade'
  | 'pixel-drift'
  | 'z-depth-dissolve'
  | 'ransom-slam'
  | 'world-press-shift';

export type EnvironmentTransitionStyle =
  | 'starfield-convergence'
  | 'nocturnal-canopy'
  | 'hairline-stillness'
  | 'midnight-pulse'
  | 'phosphor-trace'
  | 'ironbow-convection'
  | 'vermillion-grid'
  | 'amber-spotlight'
  | 'tungsten-sweep'
  | 'dusk-mist'
  | 'optical-haze'
  | 'spray-vandal-tear'
  | 'atlas-shutter-wipe';

export interface ThemeFlowVariant {
  readonly id: string;
  readonly label: string;
  readonly cameraDirection: 'inward' | 'outward' | 'lateral' | 'vertical' | 'static';
  readonly maskAngleDeg: number;
  readonly warpBias: number;
}

export interface ThemeFlowDirectorSpec {
  readonly themeId: string;
  readonly displayName: string;
  readonly visualDna: string;
  readonly accentColor: string;
  readonly artworkStyle: ArtworkTransitionStyle;
  readonly lyricStyle: LyricTransitionStyle;
  readonly environmentStyle: EnvironmentTransitionStyle;
  readonly manualSkipMs: number;
  readonly departureWindowMs: number;
  readonly arrivalWindowMs: number;
  readonly mobileBudgetMode: 'lean-gpu' | 'single-canvas' | 'minimal-dom';
  readonly reducedMotionMode: 'opacity-crossdissolve' | 'step-cut';
  readonly variants: readonly ThemeFlowVariant[];
}

export interface FlowVisualState {
  readonly phase: FlowVisualPhase;
  readonly kind: FlowTransitionKind;
  readonly intensity: FlowTransitionIntensity;
  readonly variantIndex: number;
  readonly variantId: string;
  readonly outgoingTrackId: string | null;
  readonly incomingTrackId: string | null;
  readonly outgoingTitle: string;
  readonly incomingTitle: string;
  readonly outgoingArtist: string;
  readonly incomingArtist: string;
  readonly outgoingAlbumArt: string;
  readonly incomingAlbumArt: string;
  readonly incomingAlbumArtReady: boolean;
  readonly outgoingPositionMs: number;
  readonly incomingPositionMs: number;
  readonly outgoingDurationMs: number;
  readonly incomingDurationMs: number;
  readonly transitionProgress: number;
  readonly departProgress: number;
  readonly blendProgress: number;
  readonly arriveProgress: number;
  readonly outgoingGain: number;
  readonly incomingGain: number;
  readonly gainDerived: boolean;
  readonly cueOutMs: number;
  readonly cueInMs: number;
  readonly transitionDurationMs: number;
  readonly activeThemeId: string;
  readonly strategy: string | null;
  readonly confidence: number;
  readonly prefersReducedMotion: boolean;
  readonly isMobile: boolean;
}

export interface FlowVisualFrameSnapshot {
  readonly phase: FlowVisualPhase;
  readonly kind: FlowTransitionKind;
  readonly intensity: FlowTransitionIntensity;
  readonly intensityScalar: number;
  readonly variantIndex: number;
  readonly variantId: string;
  readonly depart: number;
  /** Artwork and scenery follow the musical handoff. Progress remains on the media clock. */
  readonly blend: number;
  readonly arrive: number;
  /** Musical emphasis for the active theme's own lighting and motion. */
  readonly accent: number;
  readonly progress: number;
  readonly outgoingGain: number;
  readonly incomingGain: number;
  readonly incomingPositionMs: number;
  readonly outgoingPositionMs: number;
  readonly transitionDurationMs: number;
  readonly activeThemeId: string;
  readonly incomingAlbumArt: string;
  readonly outgoingAlbumArt: string;
  readonly incomingTitle: string;
  readonly incomingArtist: string;
  readonly strategy: string | null;
  readonly isActive: boolean;
  readonly isPaused: boolean;
}

export interface FlowLyricLine {
  readonly timeMs: number;
  readonly text: string;
}

export interface FlowLyricArbitration {
  readonly mode: 'outgoing_only' | 'dual_overlap' | 'incoming_only' | 'instrumental_silence';
  readonly primarySource: 'outgoing' | 'incoming';
  readonly primaryLine: FlowLyricLine | null;
  readonly primaryOpacity: number;
  readonly secondarySource: 'outgoing' | 'incoming' | null;
  readonly secondaryLine: FlowLyricLine | null;
  readonly secondaryOpacity: number;
  readonly waitingForIncomingVocal: boolean;
}
