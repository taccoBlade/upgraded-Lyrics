'use client';
import { CrossfadeSetting } from '@/components/player/CrossfadeSetting';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  SlidersHorizontal,
  X,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Radio,
  Headphones,
  Plus,
  Trash2,
} from 'lucide-react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { ISO_EQ_FREQUENCIES, SOUND_LAB_PRESETS } from '@/engine/sound';
import { triggerHaptic } from '@/lib/haptics';
import { playMechanicalClick } from '@/lib/soundFx';
import { SpectrumCanvas } from './SpectrumCanvas';

interface SoundLabDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function formatIsoFrequency(hz: number): string {
  if (hz >= 1000) {
    return `${hz / 1000}k Hz`;
  }
  return `${hz} Hz`;
}

export function getHeadroomStatus(peakCombinedGainDb: number, preAttenuationGainDb: number): {
  code: 'SAFE' | 'ATTENUATING' | 'CLIP_GUARD';
  label: string;
  colorClass: string;
  barClass: string;
} {
  if (preAttenuationGainDb < 0 && peakCombinedGainDb > 18) {
    return {
      code: 'CLIP_GUARD',
      label: 'CLIP GUARD',
      colorClass: 'text-rose-300 border-rose-500/40 bg-rose-500/15',
      barClass: 'bg-rose-400',
    };
  }
  if (preAttenuationGainDb < 0) {
    return {
      code: 'ATTENUATING',
      label: 'ATTENUATING ΔG',
      colorClass: 'text-amber-300 border-amber-500/40 bg-amber-500/15',
      barClass: 'bg-amber-400',
    };
  }
  return {
    code: 'SAFE',
    label: 'SAFE',
    colorClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/15',
    barClass: 'bg-emerald-400',
  };
}

export function formatBalanceLabel(pan: number): string {
  if (Math.abs(pan) < 0.03) return 'Center';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L ${pct}%` : `R ${pct}%`;
}

export function SoundLabDrawer({ isOpen, onClose }: SoundLabDrawerProps) {
  const isHudVisible = usePlayerStore((s) => s.isHudVisible);
  const mode = usePlayerStore((s) => s.mode);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const eqBandsDb = usePlayerStore((s) => s.eqBandsDb);
  const activeEqPresetId = usePlayerStore((s) => s.activeEqPresetId);
  const savedCustomPresets = usePlayerStore((s) => s.savedCustomPresets);
  const preampGainDb = usePlayerStore((s) => s.preampGainDb);
  const stereoBalance = usePlayerStore((s) => s.stereoBalance);
  const isMono = usePlayerStore((s) => s.isMono);
  const peakCombinedGainDb = usePlayerStore((s) => s.peakCombinedGainDb);
  const preAttenuationGainDb = usePlayerStore((s) => s.preAttenuationGainDb);
  const analysisAvailable = usePlayerStore((s) => s.analysisAvailable);
  const degradationReason = usePlayerStore((s) => s.degradationReason);

  const setEqBandGain = usePlayerStore((s) => s.setEqBandGain);
  const applyEqPreset = usePlayerStore((s) => s.applyEqPreset);
  const saveCustomPreset = usePlayerStore((s) => s.saveCustomPreset);
  const deleteCustomPreset = usePlayerStore((s) => s.deleteCustomPreset);
  const resetEq = usePlayerStore((s) => s.resetEq);
  const setPreampGainDb = usePlayerStore((s) => s.setPreampGainDb);
  const setStereoBalance = usePlayerStore((s) => s.setStereoBalance);
  const toggleMono = usePlayerStore((s) => s.toggleMono);

  const [newPresetName, setNewPresetName] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());

  useEffect(() => {
    if (!isOpen || !isHudVisible) return;
    const focusTimer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playMechanicalClick();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isHudVisible, onClose]);

  const headroomStatus = getHeadroomStatus(peakCombinedGainDb, preAttenuationGainDb);
  const headroomMarginDb = Math.round((12.0 - peakCombinedGainDb) * 100) / 100;
  const meterFillPct = Math.max(4, Math.min(100, ((peakCombinedGainDb + 12) / 36) * 100));
  const meterAriaNow = Math.max(-12, Math.min(36, Math.round(peakCombinedGainDb * 10) / 10));

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('light');
    playMechanicalClick();
    saveCustomPreset(newPresetName);
    setNewPresetName('');
  };

  return (
    <AnimatePresence>
      {isOpen && isHudVisible && (
        <div className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-3 sm:p-6">
        {/* Backdrop */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/75 backdrop-blur-md"
          aria-hidden="true"
        />

        {/* Glassmorphic Sound Lab Panel */}
        <motion.section
          role="dialog"
          aria-modal="true"
          aria-label="Sound Lab Equalizer and DSP Controls"
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 12 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.05 }
              : { type: 'spring', damping: 28, stiffness: 350 }
          }
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-[780px] max-h-[88vh] flex flex-col bg-[#08090E]/95 backdrop-blur-2xl border border-white/15 rounded-2xl sm:rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.92)] overflow-hidden text-white"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-white/10 bg-white/[0.02] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
                <SlidersHorizontal size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-white">
                    SOUND LAB
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                      mode === 'demo' && analysisAvailable
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {mode === 'demo' && analysisAvailable ? 'LIVE DSP' : 'BYPASS / DEGRADED'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-neutral-400 truncate">
                  10-Band ISO Parametric EQ • Auto-Headroom ΔG • Pre-Master Tap
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  playMechanicalClick();
                  resetEq();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-neutral-300 hover:text-white transition cursor-pointer"
                title="Reset EQ, Preamp, Balance & Mono"
                aria-label="Reset Sound Lab"
              >
                <RotateCcw size={12} />
                <span className="hidden sm:inline">Reset</span>
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => {
                  playMechanicalClick();
                  onClose();
                }}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Close Sound Lab (Esc / E)"
                aria-label="Close Sound Lab"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* Live Pre-Master-Gain Spectrum */}
            <SpectrumCanvas
              isActive={isOpen}
              isHudVisible={isHudVisible}
              isPlaying={isPlaying}
              mode={mode}
              analysisAvailable={analysisAvailable}
              degradationReason={degradationReason}
              prefersReducedMotion={prefersReducedMotion}
            />

            {/* Headroom & Clipping Protection Meter */}
            <div
              className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5 space-y-2"
              data-testid="soundlab-headroom-meter"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-semibold ${headroomStatus.colorClass}`}
                  >
                    {headroomStatus.code === 'SAFE' && <ShieldCheck size={12} />}
                    {headroomStatus.code === 'ATTENUATING' && <ShieldAlert size={12} />}
                    {headroomStatus.code === 'CLIP_GUARD' && <AlertTriangle size={12} />}
                    <span>{headroomStatus.label}</span>
                  </span>
                  <span className="text-neutral-400">
                    Headroom Margin:{' '}
                    <strong className="text-neutral-200 tabular-nums">
                      {headroomMarginDb >= 0 ? `+${headroomMarginDb.toFixed(1)}` : headroomMarginDb.toFixed(1)} dB
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-neutral-400">
                    Peak Boost:{' '}
                    <strong className="text-white">
                      {peakCombinedGainDb >= 0 ? '+' : ''}
                      {peakCombinedGainDb.toFixed(1)} dB
                    </strong>
                  </span>
                  <span className="text-neutral-400">
                    Auto ΔG:{' '}
                    <strong className={preAttenuationGainDb < 0 ? 'text-amber-300' : 'text-emerald-300'}>
                      {preAttenuationGainDb.toFixed(2)} dB
                    </strong>
                  </span>
                </div>
              </div>

              <div
                role="meter"
                aria-valuenow={meterAriaNow}
                aria-valuemin={-12}
                aria-valuemax={36}
                aria-label="Headroom and clipping guard"
                aria-valuetext={`${peakCombinedGainDb >= 0 ? '+' : ''}${peakCombinedGainDb.toFixed(1)} dB (${headroomStatus.label})`}
                className="relative h-2 rounded-full bg-white/10 overflow-hidden"
              >
                <div
                  className={`h-full transition-all duration-150 ${headroomStatus.barClass}`}
                  style={{ width: `${meterFillPct}%` }}
                />
                {/* +12 dB ceiling marker (at 24/36 = 66.7%) */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white/60"
                  style={{ left: '66.67%' }}
                  title="+12.0 dB Pre-Attenuation Threshold"
                />
              </div>
            </div>

            {/* Presets & Save Custom */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  Equalizer Presets
                </span>
                <form onSubmit={handleSaveCustom} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder="Save preset name..."
                    maxLength={28}
                    aria-label="Custom preset name"
                    className="h-7 w-36 sm:w-44 px-2.5 rounded-lg bg-black/50 border border-white/10 text-[11px] text-white placeholder:text-neutral-500 focus:outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono inline-flex items-center gap-1 transition cursor-pointer"
                    aria-label="Save custom preset"
                  >
                    <Plus size={12} />
                    <span>Save</span>
                  </button>
                </form>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Equalizer preset profiles">
                {SOUND_LAB_PRESETS.map((preset) => {
                  const active = activeEqPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        triggerHaptic('light');
                        playMechanicalClick();
                        applyEqPreset(preset.id);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono transition cursor-pointer border ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                          : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={activeEqPresetId === 'custom'}
                  onClick={() => {
                    triggerHaptic('light');
                    playMechanicalClick();
                    applyEqPreset('custom');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono transition cursor-pointer border ${
                    activeEqPresetId === 'custom'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                  }`}
                >
                  Custom
                </button>

                {savedCustomPresets.map((preset) => {
                  const active = activeEqPresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-xl border text-xs font-mono overflow-hidden ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                          : 'bg-white/5 text-neutral-300 border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          triggerHaptic('light');
                          playMechanicalClick();
                          applyEqPreset(preset.id);
                        }}
                        className="px-2.5 py-1.5 hover:bg-white/5 cursor-pointer"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomPreset(preset.id)}
                        className="px-1.5 py-1.5 text-neutral-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                        aria-label={`Delete custom preset ${preset.name}`}
                        title="Delete preset"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 10-Band ISO Graphic EQ Sliders */}
            <div className="rounded-xl bg-black/35 border border-white/10 p-3 sm:p-4 overflow-x-auto">
              <div className="min-w-[540px] grid grid-cols-10 gap-2">
                {ISO_EQ_FREQUENCIES.map((freqHz, idx) => {
                  const gain = eqBandsDb[idx] ?? 0;
                  const freqLabel = formatIsoFrequency(freqHz);
                  return (
                    <div key={freqHz} className="flex flex-col items-center gap-2 min-w-[44px]">
                      <span className="text-[11px] font-mono tabular-nums text-neutral-200">
                        {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                      </span>

                      <div className="relative h-32 w-full flex items-center justify-center">
                        <div
                          className="absolute inset-x-3 top-1/2 h-px bg-white/20 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={gain}
                          onChange={(e) => setEqBandGain(idx, parseFloat(e.target.value))}
                          onDoubleClick={() => setEqBandGain(idx, 0)}
                          aria-label={`${freqLabel} band gain`}
                          aria-valuetext={`${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB`}
                          title={`${freqLabel}: ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB (double-click to reset)`}
                          className="h-28 w-6 accent-[#1DB954] cursor-pointer"
                          style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                        />
                      </div>

                      <span className="text-[10px] font-mono text-neutral-400 whitespace-nowrap">
                        {freqLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <section className="space-y-2">
              <h2 className="text-xs font-semibold text-neutral-400">Playback</h2>
              <CrossfadeSetting />
            </section>
            {/* Stage & Output Controls: Preamp, Stereo Balance, Mono Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Preamp Gain */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <label htmlFor="soundlab-preamp" className="text-neutral-300 font-semibold">
                    Preamp Gain
                  </label>
                  <span className="tabular-nums text-emerald-300">
                    {preampGainDb > 0 ? `+${preampGainDb.toFixed(1)}` : preampGainDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  id="soundlab-preamp"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={preampGainDb}
                  onChange={(e) => setPreampGainDb(parseFloat(e.target.value))}
                  onDoubleClick={() => setPreampGainDb(0)}
                  aria-label="Preamp Gain"
                  aria-valuetext={`${preampGainDb >= 0 ? '+' : ''}${preampGainDb.toFixed(1)} dB`}
                  className="w-full h-1.5 accent-[#1DB954] cursor-pointer"
                />
                <div className="flex justify-between text-[9px] font-mono text-neutral-500">
                  <span>-12 dB</span>
                  <span>0 dB</span>
                  <span>+12 dB</span>
                </div>
              </div>

              {/* Stereo Balance */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <label htmlFor="soundlab-balance" className="text-neutral-300 font-semibold">
                    Stereo Balance
                  </label>
                  <span className="tabular-nums text-neutral-200">{formatBalanceLabel(stereoBalance)}</span>
                </div>
                <input
                  id="soundlab-balance"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={stereoBalance}
                  onChange={(e) => setStereoBalance(parseFloat(e.target.value))}
                  onDoubleClick={() => setStereoBalance(0)}
                  aria-label="Stereo Balance"
                  aria-valuetext={formatBalanceLabel(stereoBalance)}
                  className="w-full h-1.5 accent-[#1DB954] cursor-pointer"
                />
                <div className="flex justify-between text-[9px] font-mono text-neutral-500">
                  <span>Left (-1)</span>
                  <span>Center</span>
                  <span>Right (+1)</span>
                </div>
              </div>

              {/* Mono Downmix Toggle */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-neutral-200">
                    {isMono ? (
                      <Radio size={13} className="text-emerald-400 shrink-0" />
                    ) : (
                      <Headphones size={13} className="text-neutral-400 shrink-0" />
                    )}
                    <span>Channel Mode</span>
                  </div>
                  <p className="text-[10px] font-mono text-neutral-400 mt-0.5">
                    {isMono ? 'Mono Sum (L+R)/2' : 'Stereo True Dual'}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isMono}
                  aria-label="Mono downmix toggle"
                  onClick={() => {
                    triggerHaptic('light');
                    playMechanicalClick();
                    toggleMono();
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold border transition cursor-pointer shrink-0 ${
                    isMono
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                  }`}
                >
                  {isMono ? 'MONO' : 'STEREO'}
                </button>
              </div>
            </div>
          </div>
        </motion.section>
      </div>
      )}
    </AnimatePresence>
  );
}

export default SoundLabDrawer;
