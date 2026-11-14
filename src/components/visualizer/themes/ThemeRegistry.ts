'use client';

import React from 'react';
import { LyricLine } from '@/lib/lrclib';

export interface VisualizerThemeProps {
  lyrics?: LyricLine[];
  onLineClick?: (timeMs: number) => void;
  className?: string;
  isStoryMode?: boolean;
}

export type ThemeId =
  | 'constellation'
  | 'js-terminal'
  | 'spotify-card-3d'
  | 'swiss-editorial'
  | 'thermal-flir'
  | 'riot-zone'
  | 'xerox-89'
  | 'liquid-type'
  | 'void'
  | 'emotional-damage'
  | 'video-edit'
  | 'apple-spatial';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  category: 'Experimental' | 'Editorial' | 'Retro' | 'Minimal' | 'Atmospheric';
  tagline: string;
  accentColor: string;
  bgPreviewClass: string;
}

export const VISUALIZER_THEMES: ThemeMeta[] = [
  {
    id: 'constellation',
    name: 'Constellation',
    category: 'Atmospheric',
    tagline: 'Kinetic star mapping, geometric word links and celestial drift',
    accentColor: '#E2B857',
    bgPreviewClass: 'bg-[#030308] border border-amber-400/30',
  },
  {
    id: 'js-terminal',
    name: 'JavaScript Terminal',
    category: 'Experimental',
    tagline: 'V8 Execution Trace, AST Tokens & Live Developer Console',
    accentColor: '#00FF66',
    bgPreviewClass: 'bg-[#0D1117] border border-emerald-500/40',
  },
  {
    id: 'spotify-card-3d',
    name: '3D Spotify Card',
    category: 'Experimental',
    tagline: 'Perspective Card Tilt, Specular Gloss & Real-Time Waveforms',
    accentColor: '#1DB954',
    bgPreviewClass: 'bg-[#121212] border border-emerald-500/40',
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    category: 'Editorial',
    tagline: 'Asymmetric Modernist Grid, Vermillion Accent & Grotesk Type',
    accentColor: '#FF3B30',
    bgPreviewClass: 'bg-neutral-950 border border-neutral-700',
  },
  {
    id: 'thermal-flir',
    name: 'Thermal FLIR',
    category: 'Atmospheric',
    tagline: 'Ironbow Luma WebGL Shader & Dissipation Shockwaves',
    accentColor: '#FF7800',
    bgPreviewClass: 'bg-gradient-to-br from-red-950 via-purple-950 to-black',
  },
  {
    id: 'riot-zone',
    name: 'Riot Zone',
    category: 'Experimental',
    tagline: 'Punk DIY Fanzine, Torn Paper Cutouts, Tape & Rebel Collage',
    accentColor: '#E60000',
    bgPreviewClass: 'bg-[#181818] border border-red-600/40',
  },
  {
    id: 'xerox-89',
    name: 'Xerox 89',
    category: 'Retro',
    tagline: '1-Bit Floyd-Steinberg Dither & Ransom Note Cutouts',
    accentColor: '#F4F4F4',
    bgPreviewClass: 'bg-neutral-900',
  },
  {
    id: 'liquid-type',
    name: 'Liquid Type',
    category: 'Experimental',
    tagline: 'Viscous SVG Displacement, Caustic Ripples & Elastic Letterforms',
    accentColor: '#A855F7',
    bgPreviewClass: 'bg-[#080312] border border-purple-500/30',
  },
  {
    id: 'void',
    name: 'Void',
    category: 'Minimal',
    tagline: 'Abyssal Black, Negative Space, Celestial Dust & Weightless Drift',
    accentColor: '#E2E8F0',
    bgPreviewClass: 'bg-black border border-white/10',
  },
  {
    id: 'emotional-damage',
    name: 'Emotional Damage',
    category: 'Atmospheric',
    tagline: 'Psychological Dissociation, Fractured Polygons & Memory Echos',
    accentColor: '#881337',
    bgPreviewClass: 'bg-[#0A0407] border border-rose-900/40',
  },
  {
    id: 'video-edit',
    name: 'Velocity 3D',
    category: 'Experimental',
    tagline: 'After Effects Camera Rig & Brutalist Kinetic Typography',
    accentColor: '#FF003C',
    bgPreviewClass: 'bg-gradient-to-br from-purple-900 to-black',
  },
  {
    id: 'apple-spatial',
    name: 'Spatial Lines',
    category: 'Minimal',
    tagline: 'VisionOS Parallax Layers, Blur Dissolve & Ambient Floating Type',
    accentColor: '#38BDF8',
    bgPreviewClass: 'bg-slate-950 border border-sky-500/20',
  },
];

export function getThemeMeta(id: string): ThemeMeta | undefined {
  return VISUALIZER_THEMES.find((t) => t.id === id);
}

