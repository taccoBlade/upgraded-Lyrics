import type { DjMixPresetId, DjTransitionBars } from '@/engine/flow/djMixEngine';

export interface OwnerStudioConfig {
  syncOffsetMs: number;
  flowEnabled: boolean;
  flowPreset: DjMixPresetId;
  flowBars: DjTransitionBars;
  flowSmartSkip: boolean;
}

export const DEFAULT_OWNER_STUDIO_CONFIG: OwnerStudioConfig = {
  syncOffsetMs: 0,
  flowEnabled: true,
  flowPreset: 'auto',
  flowBars: 'auto',
  flowSmartSkip: true,
};

const VALID_PRESETS = new Set<DjMixPresetId>([
  'auto',
  'cut_in_fade_out',
  'bass_swap',
  'filter_sweep',
  'fade',
]);

export function sanitizeOwnerStudioConfig(
  raw: unknown,
  fallback: OwnerStudioConfig = DEFAULT_OWNER_STUDIO_CONFIG
): OwnerStudioConfig {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawOffset = Number(input.syncOffsetMs);
  const syncOffsetMs = Number.isFinite(rawOffset)
    ? Math.max(-2000, Math.min(2000, Math.round(rawOffset / 10) * 10))
    : fallback.syncOffsetMs;

  const flowEnabled =
    typeof input.flowEnabled === 'boolean' ? input.flowEnabled : fallback.flowEnabled;

  const rawPreset = input.flowPreset as DjMixPresetId;
  const flowPreset = VALID_PRESETS.has(rawPreset) ? rawPreset : fallback.flowPreset;

  const rawBars = input.flowBars;
  const flowBars: DjTransitionBars =
    rawBars === 'auto' || rawBars === 2 || rawBars === 4 || rawBars === 8
      ? rawBars
      : fallback.flowBars;

  const flowSmartSkip =
    typeof input.flowSmartSkip === 'boolean' ? input.flowSmartSkip : fallback.flowSmartSkip;

  return {
    syncOffsetMs,
    flowEnabled,
    flowPreset,
    flowBars,
    flowSmartSkip,
  };
}
