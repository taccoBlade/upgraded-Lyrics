'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { VISUALIZER_THEMES, ThemeMeta } from './themes/ThemeRegistry';
import { playModeWhoosh, playMechanicalClick } from '@/lib/soundFx';
import { X, Search, Sparkles, Check, Flame, Film, Terminal, Eye, Layers } from 'lucide-react';

interface VisualizerThemeSelectorProps {
  isOpen: boolean;
  onClose: () => void;
}

export function VisualizerThemeSelector({ isOpen, onClose }: VisualizerThemeSelectorProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = ['All', 'Experimental', 'Editorial', 'Retro', 'Atmospheric', 'Minimal'];

  const filteredThemes = VISUALIZER_THEMES.filter((t) => {
    const matchesCat = selectedCategory === 'All' || t.category === selectedCategory;
    const matchesSearch =
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.tagline.toLowerCase().includes(search.toLowerCase()) ||
      t.id.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const handleSelectTheme = (id: VisualizerMode) => {
    playModeWhoosh();
    setVisualizerMode(id);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            playMechanicalClick();
            onClose();
          }
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-2xl select-none cursor-pointer"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="w-full max-w-5xl max-h-[88vh] bg-[#0A0A0C] border border-white/15 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-white cursor-default"
        >
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between bg-black/40">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center">
                <Sparkles size={18} className="text-cyan-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold font-sans tracking-tight text-white">
                    Visualizer Theme Engines
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-neutral-300 font-semibold">
                    {VISUALIZER_THEMES.length} MODES
                  </span>
                </div>
                <p className="text-xs font-mono text-neutral-400 mt-0.5">
                  Select kinetic typography, analog shaders & velocity camera experiences
                </p>
              </div>
            </div>

            <button
              onClick={() => {
                playMechanicalClick();
                onClose();
              }}
              className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Close (ESC)"
            >
              <X size={20} />
            </button>
          </div>

          {/* Search & Category Filter Bar */}
          <div className="px-4 sm:px-6 py-3 border-b border-white/10 flex flex-col sm:flex-row gap-3 items-center justify-between bg-black/60">
            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search styles, retro, glitch..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-400 transition"
              />
            </div>

            {/* Categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto no-scrollbar py-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    playMechanicalClick();
                    setSelectedCategory(cat);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-mono whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-white text-black font-bold shadow-md'
                      : 'text-neutral-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Theme Grid */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 no-scrollbar">
            {filteredThemes.map((th) => {
              const isActive = visualizerMode === th.id;

              return (
                <div
                  key={th.id}
                  onClick={() => handleSelectTheme(th.id as VisualizerMode)}
                  className={`group relative rounded-2xl border transition-all cursor-pointer flex flex-col overflow-hidden ${
                    isActive
                      ? 'border-white/80 bg-white/[0.08] shadow-[0_0_30px_rgba(255,255,255,0.12)] scale-[1.01]'
                      : 'border-white/10 bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.05] hover:scale-[1.01]'
                  }`}
                >
                  {/* Top Glowing Color Accent Bar */}
                  <div
                    className="w-full h-1"
                    style={{
                      backgroundColor: th.accentColor,
                      boxShadow: isActive ? `0 0 10px ${th.accentColor}` : undefined,
                    }}
                  />

                  {/* Micro Live Preview Canvas / Stage (Aesthetic Signature Preview) */}
                  <div className={`relative h-28 w-full ${th.bgPreviewClass} overflow-hidden p-3 flex flex-col justify-between border-b border-white/5`}>
                    {/* Blended Album Art ghost if available */}
                    {Boolean(currentTrack?.albumArt) && (
                      <div
                        className="absolute inset-0 bg-cover bg-center opacity-25 mix-blend-luminosity filter blur-sm group-hover:scale-110 group-hover:opacity-35 transition-all duration-500"
                        style={{ backgroundImage: `url(${currentTrack.albumArt})` }}
                      />
                    )}

                    {/* Mini Header Inside Preview */}
                    <div className="relative z-10 flex items-center justify-between text-[10px] font-mono tracking-wider opacity-80">
                      <span className="uppercase text-neutral-400 font-bold">{th.category}</span>
                      <span className="text-neutral-400">FX // {th.id}</span>
                    </div>

                    {/* Signature Aesthetic Wordmark / Live Typographic Preview */}
                    <div className="relative z-10 my-auto text-center flex flex-col items-center justify-center py-1">
                      {th.id === 'video-edit' && (
                        <span className="text-2xl font-black italic tracking-tighter uppercase drop-shadow-[0_0_15px_rgba(255,0,60,0.8)] text-white group-hover:scale-110 transition-transform">
                          VELOCITY <span className="text-red-500">3D</span>
                        </span>
                      )}
                      {th.id === 'cyberpunk' && (
                        <span className="text-xl font-mono font-bold tracking-widest text-[#00FFAA] drop-shadow-[0_0_10px_#00FFAA] group-hover:tracking-[0.2em] transition-all">
                          &lt;CRT_CATHODE/&gt;
                        </span>
                      )}
                      {th.id === 'xerox-89' && (
                        <div className="flex gap-1">
                          <span className="bg-white text-black px-1.5 font-mono font-black text-sm uppercase -rotate-2">
                            XEROX
                          </span>
                          <span className="border border-white text-white px-1 font-mono text-sm uppercase rotate-2">
                            1-BIT
                          </span>
                        </div>
                      )}
                      {th.id === 'thermal-flir' && (
                        <span className="text-lg font-black tracking-widest uppercase bg-gradient-to-r from-red-500 via-orange-400 to-yellow-200 bg-clip-text text-transparent group-hover:scale-105 transition-transform">
                          THERMAL FLIR
                        </span>
                      )}
                      {th.id === 'glitchcore' && (
                        <span className="text-xl font-mono font-black tracking-wider text-cyan-400 drop-shadow-[2px_0_0_#ff0055] group-hover:skew-x-6 transition-transform">
                          GL!TCHC0RE
                        </span>
                      )}
                      {th.id === 'swiss-editorial' && (
                        <div className="text-left w-full pl-2">
                          <span className="text-lg font-sans font-black tracking-tighter uppercase text-white leading-none block">
                            SWISS
                          </span>
                          <span className="text-[10px] font-mono tracking-widest text-[#FF3B30] uppercase">
                            MODERNIST GRID
                          </span>
                        </div>
                      )}
                      {th.id === 'vhs-memory' && (
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                          <span className="text-lg font-mono font-bold tracking-wider text-[#FFF8B0] drop-shadow-[2px_2px_0_#000]">
                            REC [SP] 1994
                          </span>
                        </div>
                      )}
                      {th.id === 'liquid-type' && (
                        <span className="text-xl font-black italic tracking-wide text-purple-300 drop-shadow-[0_0_12px_rgba(168,85,247,0.7)] group-hover:scale-105 transition-transform">
                          LIQUID TYPE
                        </span>
                      )}
                      {th.id === 'void' && (
                        <span className="text-base font-light tracking-[0.4em] uppercase text-neutral-300">
                          V O I D
                        </span>
                      )}
                      {th.id === 'riot-zone' && (
                        <span className="text-lg font-black tracking-tight uppercase bg-red-600 text-black px-2 py-0.5 -rotate-3 group-hover:rotate-0 transition-transform">
                          RIOT//PUNK
                        </span>
                      )}
                      {th.id === 'heartbreak' && (
                        <span className="text-lg font-serif italic text-amber-200 tracking-wide">
                          Heartbreak Memory
                        </span>
                      )}
                      {th.id === 'bouncing-ball' && (
                        <div className="flex items-center gap-1.5">
                          <span className="w-3 h-3 rounded-full bg-yellow-400 animate-bounce shadow-md shadow-yellow-400/50" />
                          <span className="text-base font-mono font-bold text-yellow-300">
                            SING-ALONG
                          </span>
                        </div>
                      )}
                      {th.id === 'mirror-world' && (
                        <div className="flex flex-col items-center">
                          <span className="text-base font-bold tracking-widest text-sky-300 uppercase">
                            MIRROR
                          </span>
                          <span className="text-[10px] font-bold tracking-widest text-sky-500 uppercase scale-y-[-1] opacity-60">
                            MIRROR
                          </span>
                        </div>
                      )}
                      {th.id === 'emotional-damage' && (
                        <span className="text-base font-black tracking-wider text-rose-500 uppercase drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]">
                          EMOTIONAL DAMAGE
                        </span>
                      )}
                      {th.id === 'newspaper' && (
                        <div className="border-t border-b border-stone-500/50 py-0.5 px-3">
                          <span className="text-sm font-serif font-black tracking-tight uppercase text-stone-200">
                            THE DAILY GAZETTE
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Mini Bottom Preview Status */}
                    <div className="relative z-10 flex items-center justify-between text-[9px] font-mono text-neutral-400">
                      <span>LIVE SHADER</span>
                      <span style={{ color: th.accentColor }}>● ACTIVE ENG</span>
                    </div>
                  </div>

                  {/* Card Content & Metadata */}
                  <div className="p-4 flex flex-col justify-between flex-1 gap-2 bg-[#0C0C0E]/90">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold tracking-tight text-white group-hover:text-cyan-300 transition-colors">
                          {th.name}
                        </h4>
                        <p className="text-xs text-neutral-400 leading-snug mt-1 font-sans line-clamp-2">
                          {th.tagline}
                        </p>
                      </div>

                      {isActive && (
                        <span className="shrink-0 flex items-center gap-1 text-[10px] font-mono text-cyan-300 font-bold bg-cyan-950/80 px-2 py-0.5 rounded-full border border-cyan-400/50 shadow-sm">
                          <Check size={11} />
                          ACTIVE
                        </span>
                      )}
                    </div>

                    {/* Footer Row */}
                    <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[10px] font-mono text-neutral-400">
                      <span className="uppercase tracking-wider">{th.category}</span>
                      <span className="group-hover:text-white transition-colors">Click to Apply →</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Bar */}
          <div className="p-3.5 sm:p-4 border-t border-white/10 bg-black/60 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span className="flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white font-bold text-[10px]">V</span>
              <span>to cycle themes instantly</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-white font-bold text-[10px]">ESC</span>
              <span>to close</span>
            </span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default VisualizerThemeSelector;
