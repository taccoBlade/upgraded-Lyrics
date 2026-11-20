'use client';

import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { getAlbumArtConfig } from '@/lib/albumArtDirectionEngine';
import { extractPaletteFromImage, Palette } from '@/lib/colorExtractor';

/**
 * DynamicAlbumArtWatcher
 * 
 * Automatically observes the currently playing song's album art URL.
 * When a song changes or plays on Spotify or Demo mode:
 * 1. Extracts dominant colors, luminescent accents, highlight tones, and ambient backgrounds.
 * 2. Injects dynamic CSS variables directly into document.documentElement:
 *    - --dynamic-accent: dominant vibrant accent
 *    - --dynamic-highlight: high-lightness complementary / sheen tone
 *    - --dynamic-primary: deep primary atmospheric base
 *    - --dynamic-secondary: deep midtone shadow
 *    - --dynamic-bg: deep background void
 *    - --dynamic-glow: calibrated glow color with alpha
 * 3. Updates the player store track's palette ([bg, primary, accent, highlight]) so AmbientShader,
 *    WebGL pipelines, and all theme components adapt seamlessly in real time.
 */
export function DynamicAlbumArtWatcher() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const setTrack = usePlayerStore((s) => s.setTrack);
  const lastProcessedUrl = useRef<string | null>(null);

  useEffect(() => {
    const artUrl = currentTrack?.albumArt;
    if (!artUrl || artUrl === lastProcessedUrl.current) return;
    lastProcessedUrl.current = artUrl;

    let isCancelled = false;

    // Use CORS-safe image loader
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      if (isCancelled) return;
      try {
        // 1. Extract 4-color palette for WebGL shader & store
        const extracted = extractPaletteFromImage(img, currentTrack.palette);

        // 2. Extract full art-direction configuration (temperature, mood, vibrant accent, glow)
        getAlbumArtConfig(artUrl, extracted).then((config) => {
          if (isCancelled || !config?.palette) return;

          const p = config.palette;
          const root = document.documentElement;

          // Inject into document CSS variables for immediate theme & background consumption
          root.style.setProperty('--dynamic-accent', p.accent);
          root.style.setProperty('--dynamic-highlight', p.highlight);
          root.style.setProperty('--dynamic-primary', p.primary);
          root.style.setProperty('--dynamic-secondary', p.secondary);
          root.style.setProperty('--dynamic-bg', p.background);
          root.style.setProperty('--dynamic-glow', p.glow);
          root.style.setProperty('--dynamic-temperature', config.lighting.temperature);

          // Update store palette if changed so WebGL ambient shader transitions smoothly
          const newPalette: Palette = [p.background, p.primary, p.accent, p.highlight];
          const curr = usePlayerStore.getState().currentTrack;
          if (
            curr.id === currentTrack.id &&
            (curr.palette[0] !== newPalette[0] ||
              curr.palette[2] !== newPalette[2])
          ) {
            setTrack({
              ...curr,
              palette: newPalette,
            });
          }
        });
      } catch {
        // Silently handle CORS or image decoding issues
      }
    };

    img.onerror = () => {
      // Fallback on error: maintain current palette
    };

    img.src = artUrl;

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.albumArt, currentTrack?.id, setTrack]);

  return null;
}

export default DynamicAlbumArtWatcher;
