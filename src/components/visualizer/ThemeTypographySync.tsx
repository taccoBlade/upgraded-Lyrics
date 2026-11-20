'use client';

import { useEffect } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { THEME_TYPOGRAPHY_CONFIG, MULTILINGUAL_FALLBACK_STACK, MONO_FALLBACK_STACK } from '@/lib/typographyEngine';

/**
 * Global Dynamic Typography Sync
 * Listens to active visualizerMode and injects theme-specific typography properties
 * directly into the document root. This ensures instant real-time font updates on theme change
 * with zero page reload and zero layout shift.
 */
export function ThemeTypographySync() {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const spec = THEME_TYPOGRAPHY_CONFIG[visualizerMode] || THEME_TYPOGRAPHY_CONFIG.constellation;
    const root = document.documentElement;

    // 1. Dynamic Font Family Variables
    root.style.setProperty('--theme-lyrics-font-name', spec.lyricsFont);
    root.style.setProperty('--theme-lyrics-font', `"${spec.lyricsFont}", ${MULTILINGUAL_FALLBACK_STACK}`);
    root.style.setProperty('--theme-metadata-font-name', spec.metadataFont);
    root.style.setProperty('--theme-metadata-font', `"${spec.metadataFont}", ${MONO_FALLBACK_STACK}`);

    // Dynamic Font Family Aliases (ensures .font-bowlby, .font-rajdhani, etc. are bound globally)
    root.style.setProperty('--font-bowlby', '"Bowlby One SC", Impact, sans-serif');
    root.style.setProperty('--font-rajdhani', '"Rajdhani", sans-serif');
    root.style.setProperty('--font-archivo', '"Archivo", sans-serif');
    root.style.setProperty('--font-manrope', '"Manrope", sans-serif');
    root.style.setProperty('--font-silkscreen', '"Silkscreen", monospace');
    root.style.setProperty('--font-plus-jakarta', '"Plus Jakarta Sans", sans-serif');
    root.style.setProperty('--font-space-grotesk', '"Space Grotesk", sans-serif');

    // 2. Art Direction Metrics
    root.style.setProperty('--theme-letter-spacing', spec.letterSpacing);
    root.style.setProperty('--theme-word-spacing', spec.wordSpacing);
    root.style.setProperty('--theme-line-height', spec.lineHeight);
    root.style.setProperty('--theme-text-transform', spec.textTransform);
    root.style.setProperty('--theme-font-weight', String(spec.fontWeight));

    // 3. Document Dataset & Classes
    root.dataset.visualizerTheme = visualizerMode;
  }, [visualizerMode]);

  return null;
}

export default ThemeTypographySync;
