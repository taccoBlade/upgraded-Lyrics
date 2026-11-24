'use client';

import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Info, Activity } from 'lucide-react';
import type { DegradationReason } from '@/engine/types/sound';
import { getSpectrumFrequencyData } from '@/lib/audioAnalysis';
import { getSharedSoundCore } from '@/engine/sound';

interface SpectrumCanvasProps {
  isActive: boolean;
  isHudVisible: boolean;
  isPlaying: boolean;
  mode: 'demo' | 'spotify';
  analysisAvailable: boolean;
  degradationReason?: DegradationReason;
  prefersReducedMotion?: boolean;
}

export function getDegradationNotice(
  mode: 'demo' | 'spotify',
  isPlaying: boolean,
  analysisAvailable: boolean,
  degradationReason?: DegradationReason
): { title: string; detail: string; isError: boolean } | null {
  if (mode === 'spotify') {
    return {
      title: 'Spotify DRM Observer Mode',
      detail:
        'Spotify stream runs outside Web Audio — live FFT unavailable; EQ applies to direct catalog & demo streams.',
      isError: false,
    };
  }

  if (!analysisAvailable) {
    if (degradationReason === 'CONTEXT_FAULT') {
      return {
        title: 'AudioContext Suspended',
        detail: 'Click anywhere or press Play to resume live Web Audio DSP.',
        isError: true,
      };
    }
    if (degradationReason === 'UNSUPPORTED') {
      return {
        title: 'Web Audio Unavailable',
        detail: 'Browser audio analysis is unsupported; audio plays via native hardware fallback.',
        isError: true,
      };
    }
    return {
      title: 'CORS Bypass Active',
      detail:
        'Stream lacks CORS headers — live spectrum unavailable (audio plays directly via hardware fallback).',
      isError: false,
    };
  }

  if (!isPlaying) {
    return {
      title: 'Pre-Master Tap Idle',
      detail: 'Press Play to inspect live 256-bin pre-master-gain spectrum.',
      isError: false,
    };
  }

  return null;
}

export function SpectrumCanvas({
  isActive,
  isHudVisible,
  isPlaying,
  mode,
  analysisAvailable,
  degradationReason,
  prefersReducedMotion = false,
}: SpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakReadoutRef = useRef<HTMLSpanElement | null>(null);
  const freqBufferRef = useRef<Uint8Array>(new Uint8Array(128));
  const peakHoldRef = useRef<Float32Array>(new Float32Array(48));

  const notice = getDegradationNotice(mode, isPlaying, analysisAvailable, degradationReason);
  const canAnimate = isActive && isHudVisible && mode === 'demo' && isPlaying && analysisAvailable;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawGrid = (width: number, height: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const y = Math.round((height * i) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    };

    const syncSize = () => {
      const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(240, Math.round(rect.width * dpr));
      const targetH = Math.max(88, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      return { width: canvas.width, height: canvas.height, dpr };
    };

    if (!canAnimate) {
      const { width, height } = syncSize();
      drawGrid(width, height);
      peakHoldRef.current.fill(0);
      if (peakReadoutRef.current) {
        peakReadoutRef.current.textContent = '-90.0 dBFS';
      }
      return;
    }

    let rafId = 0;
    let lastTelemetryEpoch = 0;

    const renderFrame = (now: number) => {
      const { width, height, dpr } = syncSize();
      drawGrid(width, height);

      const bins = getSpectrumFrequencyData(freqBufferRef.current);
      const barCount = 48;
      const gap = 2 * dpr;
      const barWidth = Math.max(2 * dpr, (width - gap * (barCount - 1)) / barCount);

      if (bins) {
        const usableBins = Math.min(112, bins.length);
        const grad = ctx.createLinearGradient(0, height, 0, 0);
        grad.addColorStop(0, 'rgba(16, 185, 129, 0.35)');
        grad.addColorStop(0.65, 'rgba(29, 185, 84, 0.85)');
        grad.addColorStop(1, 'rgba(110, 231, 183, 0.95)');

        for (let i = 0; i < barCount; i++) {
          // Logarithmic bin mapping across 112 usable bins
          const startRatio = Math.pow(i / barCount, 1.35);
          const endRatio = Math.pow((i + 1) / barCount, 1.35);
          const startBin = Math.floor(startRatio * usableBins);
          const endBin = Math.max(startBin + 1, Math.floor(endRatio * usableBins));

          let maxVal = 0;
          for (let b = startBin; b < endBin && b < bins.length; b++) {
            if (bins[b] > maxVal) maxVal = bins[b];
          }
          const norm = maxVal / 255;
          const barHeight = Math.max(2 * dpr, norm * (height - 10 * dpr));
          const x = i * (barWidth + gap);
          const y = height - barHeight;

          // Update peak hold
          if (norm > peakHoldRef.current[i]) {
            peakHoldRef.current[i] = norm;
          } else if (!prefersReducedMotion) {
            peakHoldRef.current[i] = Math.max(0, peakHoldRef.current[i] - 0.012);
          }

          ctx.fillStyle = grad;
          ctx.fillRect(x, y, barWidth, barHeight);

          const peakY = height - Math.max(2 * dpr, peakHoldRef.current[i] * (height - 10 * dpr)) - 2 * dpr;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fillRect(x, peakY, barWidth, 1.5 * dpr);
        }
      }

      if (now - lastTelemetryEpoch >= 100 && peakReadoutRef.current) {
        lastTelemetryEpoch = now;
        const telemetry = getSharedSoundCore().getHeadroomTelemetry();
        peakReadoutRef.current.textContent = `${telemetry.compensatedPeakDbfs.toFixed(1)} dBFS`;
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [canAnimate, prefersReducedMotion]);

  return (
    <div className="relative rounded-xl bg-black/50 border border-white/10 overflow-hidden">
      <div className="flex items-center justify-between px-3 pt-2 pb-1 text-[10px] font-mono text-neutral-400">
        <span className="flex items-center gap-1.5">
          <Activity size={11} className={canAnimate ? 'text-emerald-400' : 'text-neutral-500'} />
          <span>PRE-MASTER-GAIN SPECTRUM (256-BIN)</span>
        </span>
        <span ref={peakReadoutRef} className="tabular-nums text-neutral-300">
          {canAnimate ? '0.0 dBFS' : '-90.0 dBFS'}
        </span>
      </div>

      <div className="relative h-24 sm:h-28 w-full px-2 pb-2">
        <canvas
          ref={canvasRef}
          className="w-full h-full block rounded-lg"
          aria-label="Live pre-master-gain frequency spectrum"
        />

        {notice && (
          <div
            className="absolute inset-x-3 inset-y-1 flex items-center justify-center pointer-events-none"
            data-testid="soundlab-degradation-notice"
          >
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0A0C10]/90 border border-white/10 backdrop-blur-md text-[11px] font-mono text-neutral-200 max-w-[95%] shadow-lg">
              {notice.isError ? (
                <AlertTriangle size={13} className="text-amber-400 shrink-0" />
              ) : (
                <Info size={13} className="text-neutral-300 shrink-0" />
              )}
              <span className="truncate">
                <strong className="text-white">{notice.title}:</strong> {notice.detail}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
