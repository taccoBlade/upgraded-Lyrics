'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { MultilingualText } from '@/lib/typographyEngine';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { analyzeAlbumArtwork, deriveConfigFromPalette } from '@/lib/albumArtDirectionEngine';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { VisualizerThemeProps } from './ThemeRegistry';

export function SpotifyCard3d({ lyrics: supplied, className = '' }: VisualizerThemeProps) {
  const stored = usePlayerStore((s) => s.lyrics);
  const index = usePlayerStore((s) => s.activeLineIndex);
  const time = usePlayerStore((s) => s.currentTimeMs + s.syncOffsetMs);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const { displayedTrack } = useThemeTransition();
  const track = displayedTrack || currentTrack;
  const reduced = useReducedMotion();
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [accent, setAccent] = useState('#c9a6ec');
  const lyrics = supplied || stored;
  const line = lyrics[index];
  const previous = lyrics[index - 1];
  const next = lyrics[index + 1];
  const words = useMemo(() => line ? computeLineWordTimings(line, next?.timeMs, track.durationMs) : [], [line, next, track.durationMs]);
  const activeWord = resolveWordSyncState(words, time).activeWordIndex;

  useEffect(() => {
    let cancelled = false;
    const fallback = deriveConfigFromPalette(track.palette).palette.accent;
    setAccent(fallback || '#c9a6ec');
    if (!track.albumArt) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => { if (!cancelled) setAccent(analyzeAlbumArtwork(image, track.palette).palette.accent || fallback || '#c9a6ec'); };
    image.src = track.albumArt;
    return () => { cancelled = true; };
  }, [track.albumArt, track.palette]);

  return <div className={`fixed inset-0 overflow-hidden bg-[#08090e] text-white ${className}`}>
    <div aria-hidden="true" className="absolute inset-0 opacity-50 transition-colors duration-1000" style={{ background: `radial-gradient(ellipse at 25% 48%, ${accent}55, transparent 50%), radial-gradient(ellipse at 78% 75%, ${accent}22, transparent 45%)` }} />
    <div aria-hidden="true" className="absolute inset-0 opacity-25" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,.3) .6px, transparent .6px)', backgroundSize: '5px 5px' }} />
    <div className="absolute inset-x-5 bottom-28 top-20 mx-auto flex max-w-7xl flex-col items-center justify-center gap-6 md:inset-x-12 md:bottom-32 md:top-24 md:flex-row md:gap-[8%]" style={{ perspective: '1200px' }}>
      <motion.div onPointerMove={(event) => { if (reduced || event.pointerType !== 'mouse') return; const rect = event.currentTarget.getBoundingClientRect(); setTilt({ x: (0.5 - (event.clientY - rect.top) / rect.height) * 9, y: ((event.clientX - rect.left) / rect.width - 0.5) * 9 }); }} onPointerLeave={() => setTilt({ x: 0, y: 0 })} animate={{ rotateX: reduced ? 0 : tilt.x, rotateY: reduced ? 0 : tilt.y }} transition={{ type: 'spring', stiffness: 130, damping: 20 }} className="relative aspect-square w-[min(52vw,28vh,230px)] shrink-0 md:w-[35vw] md:max-w-[440px]" style={{ transformStyle: 'preserve-3d' }}>
        <div aria-hidden="true" className="absolute inset-[-8%] rounded-full blur-[65px]" style={{ backgroundColor: `${accent}55` }} />
        <div aria-hidden="true" className="absolute inset-[4%] translate-x-[10%] rounded-full border border-white/10 bg-[#111218] shadow-2xl" style={{ backgroundImage: 'repeating-radial-gradient(circle, #15151a 0 2px, #282830 3px, #101014 4px)' }}><div className="absolute inset-[39%] rounded-full border border-white/20" style={{ backgroundColor: accent }} /></div>
        <AnimatePresence mode="wait"><motion.div key={track.albumArt || 'empty'} initial={{ opacity: 0, rotateY: reduced ? 0 : -20 }} animate={{ opacity: 1, rotateY: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.1 : 0.55 }} className="absolute inset-0 overflow-hidden rounded-md border border-white/25 bg-[#171820] shadow-[0_30px_80px_rgba(0,0,0,.7)]" style={{ transformStyle: 'preserve-3d' }}>
          {track.albumArt && <img src={track.albumArt} alt={track.album || track.title} className="h-full w-full object-cover" />}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-black/25 mix-blend-screen" />
        </motion.div></AnimatePresence>
      </motion.div>
      <div className="relative min-w-0 max-w-2xl text-center md:flex-1 md:text-left">
        <div className="mb-3 flex items-center justify-center gap-2 font-mono text-[9px] uppercase tracking-[.25em] text-white/55 md:justify-start"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />{track.artist || 'GATEKEEP.'}</div>
        {previous && <p className="mb-3 line-clamp-2 text-sm text-white/40 sm:text-lg"><MultilingualText text={previous.text} mode="spotify-card-3d" /></p>}
        <AnimatePresence mode="wait">{line && <motion.div key={`${index}-${line.timeMs}`} initial={{ opacity: 0, y: reduced ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -10 }} transition={{ duration: reduced ? 0.1 : 0.35 }} className="flex flex-wrap justify-center gap-x-[.22em] gap-y-1 text-balance text-[clamp(1.5rem,4vw,3.8rem)] font-bold leading-[1.18] tracking-tight md:justify-start">{words.map((word, i) => <span key={word.id} className={`max-w-full break-words transition-opacity duration-300 ${i === activeWord ? 'text-white' : 'text-white/75'}`} style={i === activeWord ? { textShadow: `0 0 28px ${accent}99` } : undefined}><MultilingualText text={word.text} mode="spotify-card-3d" /></span>)}</motion.div>}</AnimatePresence>
        {next && <p className="mt-3 line-clamp-2 text-sm text-white/35 sm:text-lg"><MultilingualText text={next.text} mode="spotify-card-3d" /></p>}
      </div>
    </div>
  </div>;
}
export default SpotifyCard3d;
