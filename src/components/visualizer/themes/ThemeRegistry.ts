'use client';

import React from 'react';
import { LyricLine } from '@/lib/lrclib';
import type { VisualizerMode } from '@/stores/usePlayerStore';

export interface VisualizerThemeProps {
  lyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
  className?: string;
  isStoryMode?: boolean;
}

export type ThemeId = VisualizerMode;

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  category: 'Experimental' | 'Editorial' | 'Retro' | 'Minimal' | 'Atmospheric';
  tagline: string;
  accentColor: string;
  bgPreviewClass: string;
  previewImage: string;
}

export const VISUALIZER_THEMES: ThemeMeta[] = [
  {
    id: 'constellation',
    previewImage: '/themes/previews/constellation.webp',
    name: 'ASTRAEUS',
    category: 'Atmospheric',
    tagline: 'Titan associated with stars and dusk — kinetic star mapping & celestial drift',
    accentColor: '#E2B857',
    bgPreviewClass: 'bg-[#030308] border border-amber-400/30',
  },
  {
    id: 'js-terminal',
    previewImage: '/themes/previews/js-terminal.webp',
    name: 'DAEMON',
    category: 'Experimental',
    tagline: 'Ancient Greek daimōn, supernatural spirit — V8 execution trace & live developer console',
    accentColor: '#00FF66',
    bgPreviewClass: 'bg-[#0D1117] border border-emerald-500/40',
  },
  {
    id: 'thermal-flir',
    previewImage: '/themes/previews/thermal-flir.webp',
    name: 'PYRAXIS',
    category: 'Atmospheric',
    tagline: 'Inspired by pyr (fire) — Ironbow Luma WebGL shader & dissipation shockwaves',
    accentColor: '#FF7800',
    bgPreviewClass: 'bg-gradient-to-br from-red-950 via-purple-950 to-black',
  },
  {
    id: 'swiss-editorial',
    previewImage: '/themes/previews/swiss-editorial.webp',
    name: 'AXIOMA',
    category: 'Editorial',
    tagline: 'From axiom, fundamental truth — asymmetric Modernist grid & vermillion accent',
    accentColor: '#FF3B30',
    bgPreviewClass: 'bg-neutral-950 border border-neutral-700',
  },
  {
    id: 'void',
    previewImage: '/themes/previews/void.webp',
    name: 'EREBOS',
    category: 'Minimal',
    tagline: 'Primordial darkness — abyssal black, negative space & celestial dust',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-black border border-white/10',
  },
  {
    id: 'riot-zone',
    previewImage: '/themes/previews/riot-zone.webp',
    name: 'ERIS',
    category: 'Experimental',
    tagline: 'Goddess of discord and strife — punk DIY fanzine & rebel collage',
    accentColor: '#E60000',
    bgPreviewClass: 'bg-[#181818] border border-red-600/40',
  },
  {
    id: 'spotify-card-3d',
    previewImage: '/themes/previews/spotify-card-3d.webp',
    name: 'EUPHONIA',
    category: 'Experimental',
    tagline: 'Inspired by euphonia, beautiful sound — foil record sleeve under album spotlight',
    accentColor: '#1DB954',
    bgPreviewClass: 'bg-[#121212] border border-emerald-500/40',
  },
  {
    id: 'xerox-89',
    previewImage: '/themes/previews/xerox-89.webp',
    name: 'MNEMOSYNE',
    category: 'Retro',
    tagline: 'Titaness of memory — typewriter ink & weathered paper archive',
    accentColor: '#F4F4F4',
    bgPreviewClass: 'bg-neutral-900',
  },
  {
    id: 'overworld',
    previewImage: '/themes/previews/overworld.webp',
    name: 'ONEIRIS',
    category: 'Atmospheric',
    tagline: 'Inspired by oneiros, dream — pixel lyrics overlooking the city',
    accentColor: '#55FF55',
    bgPreviewClass: 'bg-[#1a3c1a] border border-emerald-500/50',
  },
  {
    id: 'abyssal-trench',
    previewImage: '/themes/previews/abyssal-trench.webp',
    name: 'THALASSION',
    category: 'Atmospheric',
    tagline: 'Mariana deep pelagic zone — siphonophores & bioluminescent pulses',
    accentColor: '#00F5FF',
    bgPreviewClass: 'bg-gradient-to-b from-[#020b18] via-[#010610] to-[#000205] border border-cyan-500/40',
  },
];

export const TESTING_VISUALIZER_THEMES: ThemeMeta[] = [];

export const ALL_VISUALIZER_THEMES: ThemeMeta[] = VISUALIZER_THEMES;

export function getThemeMeta(id: string): ThemeMeta | undefined {
  return ALL_VISUALIZER_THEMES.find((t) => t.id === id);
}
