'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore, VisualizerMode } from '@/stores/usePlayerStore';
import { useThemeUnlockStore } from '@/stores/useThemeUnlockStore';
import { VISUALIZER_THEMES, ALL_VISUALIZER_THEMES, ThemeMeta } from './themes/ThemeRegistry';
import { playModeWhoosh, playMechanicalClick } from '@/lib/soundFx';
import { triggerHaptic } from '@/lib/haptics';
import { X, Search, Sparkles, Check, Flame, Film, Terminal, Eye, Layers, Lock, Share2 } from 'lucide-react';

interface VisualizerThemeSelectorProps {
  isOpen: boolean;
  onClose: () => void;
}

export function VisualizerThemeSelector({ isOpen, onClose }: VisualizerThemeSelectorProps) {
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isThemeUnlocked = useThemeUnlockStore((s) => s.isThemeUnlocked);
  const openUnlockModal = useThemeUnlockStore((s) => s.openUnlockModal);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = ['All', 'Experimental', 'Editorial', 'Retro', 'Atmospheric', 'Minimal'];

  const filteredThemes = ALL_VISUALIZER_THEMES.filter((t) => {
    const matchesCat = selectedCategory === 'All' || t.category === selectedCategory;
    const matchesSearch =
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.tagline.toLowerCase().includes(search.toLowerCase()) ||
      t.id.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const unlockedCount = ALL_VISUALIZER_THEMES.filter((t) => isThemeUnlocked(t.id as VisualizerMode)).length;

  const handleSelectTheme = (id: VisualizerMode) => {
    if (!isThemeUnlocked(id)) {
      triggerHaptic('medium');
      openUnlockModal(id);
      return;
    }

    triggerHaptic('light');
    playModeWhoosh();
    setVisualizerMode(id);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playMechanicalClick();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                    {unlockedCount} / {VISUALIZER_THEMES.length} UNLOCKED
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
                placeholder="Search styles, retro, minimal..."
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
              const isUnlocked = isThemeUnlocked(th.id as VisualizerMode);

              return (
                <div
                  role="button"
                  tabIndex={0}
                  key={th.id}
                  onClick={() => handleSelectTheme(th.id as VisualizerMode)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      handleSelectTheme(th.id as VisualizerMode);
                    }
                  }}
                  aria-pressed={isActive}
                  className={`group relative rounded-2xl border transition-all cursor-pointer flex flex-col overflow-hidden text-left focus-visible:ring-2 focus-visible:ring-white ${
                    isActive
                      ? 'border-white/80 bg-white/[0.08] shadow-[0_0_30px_rgba(255,255,255,0.12)] scale-[1.01]'
                      : isUnlocked
                      ? 'border-white/10 bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.05] hover:scale-[1.01]'
                      : 'border-white/5 bg-black/40 hover:border-amber-500/30 hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Top Glowing Color Accent Bar */}
                  <div
                    className="w-full h-1"
                    style={{
                      backgroundColor: isUnlocked ? th.accentColor : '#444',
                      boxShadow: isActive ? `0 0 10px ${th.accentColor}` : undefined,
                    }}
                  />

                  {/* Micro Live Preview Canvas / Stage (Aesthetic Signature Preview) */}
                  <div className={`relative h-28 w-full ${th.bgPreviewClass} overflow-hidden p-3 flex flex-col justify-between border-b border-white/5`}>
                    {th.previewImage ? (
                      <img src={th.previewImage} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
                    ) : <>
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
                      {!isUnlocked ? (
                        <span className="flex items-center gap-1 text-[9px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          <Lock size={9} />
                          LOCKED
                        </span>
                      ) : (
                        <span className="text-neutral-400">FX // {th.id}</span>
                      )}
                    </div>

                    {/* Signature Aesthetic Wordmark / Live Typographic Preview */}
                    <div className="relative z-10 my-auto text-center flex flex-col items-center justify-center py-1">
                      {th.id === 'constellation' && (
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#E2B857]" />
                          <span className="text-base font-serif italic text-amber-200 tracking-wider">
                            CONSTELLATION
                          </span>
                        </div>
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
                      {th.id === 'thermal-flir' && (
                        <span className="text-lg font-black tracking-widest uppercase bg-gradient-to-r from-red-500 via-orange-400 to-yellow-200 bg-clip-text text-transparent group-hover:scale-105 transition-transform">
                          THERMAL FLIR
                        </span>
                      )}
                      {th.id === 'riot-zone' && (
                        <span className="text-lg font-black tracking-tight uppercase bg-red-600 text-black px-2 py-0.5 -rotate-3 group-hover:rotate-0 transition-transform">
                          RIOT//PUNK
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
                      {th.id === 'js-terminal' && (
                        <span className="text-xs font-mono font-bold text-[#00FF66] tracking-wider">
                          &gt; node vocal.ast
                        </span>
                      )}
                      {th.id === 'spotify-card-3d' && (
                        <span className="text-sm font-black uppercase text-[#1DB954] tracking-tight">
                          3D SPATIAL
                        </span>
                      )}
                      {th.id === 'void' && (
                        <span className="text-xs font-light tracking-[0.3em] text-neutral-300 uppercase">
                          V O I D
                        </span>
                      )}
                      {th.id === 'overworld' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-minecraft text-[#FFFF55] minecraft-shadow-yellow tracking-wider">
                            THE OVERWORLD
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Mini Bottom Preview Status */}
                    <div className="relative z-10 flex items-center justify-between text-[9px] font-mono text-neutral-400">
                      <span>LIVE SHADER</span>
                      <span style={{ color: th.accentColor }}>● ACTIVE ENG</span>
                    </div>
                    </>}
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

                      {!isUnlocked && (
                        <span className="shrink-0 flex items-center gap-1 text-[10px] font-mono text-amber-300 font-semibold bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-500/40">
                          <Share2 size={10} />
                          SHARE TO UNLOCK
                        </span>
                      )}
                    </div>

                    {/* Footer Row */}
                    <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[10px] font-mono text-neutral-400">
                      <span className="uppercase tracking-wider">{th.category}</span>
                      <span className="group-hover:text-white transition-colors">
                        {isUnlocked ? 'Click to Apply →' : 'Share to Unlock →'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Bar */}
          <div className="p-3.5 sm:p-4 border-t border-white/10 bg-black/60 flex items-center justify-between text-xs font-mono text-neutral-400">
            <span className="flex items-center gap-1.5">
              <span>Click any theme card to activate</span>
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
