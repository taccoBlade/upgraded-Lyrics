/**
 * Procedural Web Audio API sound effects engine - Permanently Silenced.
 * All sound generation functions are no-ops to ensure a whisper-quiet, distraction-free experience.
 */

export function isSfxMuted(): boolean {
  return true;
}

export function setSfxMuted(_muted: boolean): void {}

export function playMechanicalClick(_volume?: number): void {}

export function playModeWhoosh(_volume?: number): void {}

export function playCopyChime(_volume?: number): void {}
