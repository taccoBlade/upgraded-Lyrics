/**
 * Main-thread client orchestrating Moment analysis inside a Web Worker (with graceful fallback),
 * reusing already-cached audio blobs without initiating redundant full-track downloads.
 */

import type { LyricLine } from '@/lib/lrclib';
import { getCachedEngineBlobUrl } from '@/engine/runtime/EngineOrchestrator';
import { analyzeTrackMoments, extractAudioTimelineForMoments } from './MomentAnalyzer';
import type { MomentAnalysisResult } from './types';
import type { MomentWorkerResponse } from './momentAnalyzer.worker';

let activeRequestId = 0;
let workerInstance: Worker | null = null;

function getOrCreateWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./momentAnalyzer.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return workerInstance;
}

async function decodeCachedBlobIfAvailable(audioSrc?: string): Promise<AudioBuffer | null> {
  if (!audioSrc || typeof window === 'undefined') return null;
  // Never initiate new network downloads solely for moment detection:
  // only read an already-cached local blob URL from EngineOrchestrator.
  const cachedUrl = audioSrc.startsWith('blob:') ? audioSrc : getCachedEngineBlobUrl(audioSrc);
  if (!cachedUrl) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(cachedUrl);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    ctx = new AudioCtx();
    return await ctx.decodeAudioData(arr);
  } catch {
    return null;
  } finally {
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }
}

export async function runTrackMomentAnalysis(
  trackId: string,
  lyrics: readonly LyricLine[],
  durationMs: number,
  audioSrc?: string,
  signal?: AbortSignal
): Promise<MomentAnalysisResult> {
  const reqId = ++activeRequestId;
  const decoded = await decodeCachedBlobIfAvailable(audioSrc);
  if (signal?.aborted || reqId !== activeRequestId) {
    throw new DOMException('Moment analysis cancelled', 'AbortError');
  }

  let mono: Float32Array | undefined;
  let sampleRate: number | undefined;
  if (decoded) {
    sampleRate = decoded.sampleRate || 44100;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
    mono = new Float32Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) {
      mono[i] = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
    }
  }

  const worker = getOrCreateWorker();
  if (worker) {
    return new Promise<MomentAnalysisResult>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        cleanup();
        reject(new DOMException('Moment analysis cancelled', 'AbortError'));
      };
      const onMsg = (ev: MessageEvent<MomentWorkerResponse>) => {
        if (ev.data.requestId !== reqId) return;
        cleanup();
        resolve(ev.data.result);
      };
      const onErr = () => {
        cleanup();
        const timeline = mono && sampleRate ? extractAudioTimelineForMoments(trackId, mono, sampleRate) : null;
        resolve(analyzeTrackMoments(trackId, lyrics, timeline, durationMs));
      };

      signal?.addEventListener('abort', onAbort, { once: true });
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);

      const transfer: Transferable[] = mono ? [mono.buffer] : [];
      worker.postMessage(
        { requestId: reqId, trackId, lyrics, durationMs, pcmSamples: mono, sampleRate },
        transfer
      );
    });
  }

  const timeline = mono && sampleRate ? extractAudioTimelineForMoments(trackId, mono, sampleRate) : null;
  return analyzeTrackMoments(trackId, lyrics, timeline, durationMs);
}

export function cancelPendingMomentAnalysis(): void {
  activeRequestId++;
}
