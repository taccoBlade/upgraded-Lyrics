/**
 * Web Worker for non-blocking PCM feature extraction + Moment detection.
 */

import type { LyricLine } from '@/lib/lrclib';
import { analyzeTrackMoments, extractAudioTimelineForMoments } from './MomentAnalyzer';
import type { MomentAnalysisResult } from './types';

export interface MomentWorkerRequest {
  readonly requestId: number;
  readonly trackId: string;
  readonly lyrics: readonly LyricLine[];
  readonly durationMs: number;
  readonly pcmSamples?: Float32Array;
  readonly sampleRate?: number;
}

export interface MomentWorkerResponse {
  readonly requestId: number;
  readonly result: MomentAnalysisResult;
}

if (typeof self !== 'undefined' && typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function') {
  self.onmessage = (event: MessageEvent<MomentWorkerRequest>) => {
    const { requestId, trackId, lyrics, durationMs, pcmSamples, sampleRate } = event.data;
    const timeline =
      pcmSamples && sampleRate
        ? extractAudioTimelineForMoments(trackId, pcmSamples, sampleRate)
        : null;
    const result = analyzeTrackMoments(trackId, lyrics, timeline, durationMs);
    (self as unknown as { postMessage: (msg: MomentWorkerResponse) => void }).postMessage({
      requestId,
      result,
    });
  };
}
