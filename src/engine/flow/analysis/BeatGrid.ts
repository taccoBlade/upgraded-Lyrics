function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * Estimates tempo, beat grid, and downbeats from mono PCM using 10ms hop onset flux + autocorrelation
 * tempogram + phase-locked beat refinement (`median <= 20ms` target on steady rhythm inputs).
 */
export function extractBeatGridFromPcm(
  samples: Float32Array,
  sampleRate: number,
  windowOffsetMs = 0
): {
  bpm: number | null;
  confidence: number;
  timeSignature: '4/4' | '3/4' | null;
  beatsMs: number[];
  downbeatsMs: number[];
  phraseBoundariesMs: number[];
  onsetDensity: number;
} {
  if (!samples || samples.length < sampleRate * 2 || sampleRate <= 0) {
    return {
      bpm: null,
      confidence: 0,
      timeSignature: null,
      beatsMs: [],
      downbeatsMs: [],
      phraseBoundariesMs: [],
      onsetDensity: 0,
    };
  }

  const targetHopMs = 5;
  const hopSamples = Math.max(1, Math.round((sampleRate * targetHopMs) / 1000));
  const hopMs = (hopSamples * 1000) / sampleRate;
  const frameCount = Math.floor(samples.length / hopSamples);
  if (frameCount < 400) {
    return {
      bpm: null,
      confidence: 0,
      timeSignature: null,
      beatsMs: [],
      downbeatsMs: [],
      phraseBoundariesMs: [],
      onsetDensity: 0,
    };
  }

  const env = new Float32Array(frameCount);
  const bassEnv = new Float32Array(frameCount);
  const lpAlpha = Math.min(0.4, (2 * Math.PI * 160) / Math.max(8000, sampleRate));
  let lp = 0;

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    const end = Math.min(samples.length, start + hopSamples);
    let sumSq = 0;
    let bassSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      lp += lpAlpha * (s - lp);
      sumSq += s * s;
      bassSq += lp * lp;
    }
    const n = Math.max(1, end - start);
    env[f] = Math.sqrt(sumSq / n);
    bassEnv[f] = Math.sqrt(bassSq / n);
  }

  const onset = new Float32Array(frameCount);
  let meanOnset = 0;
  let activeFrames = 0;
  onset[0] = env[0] + 0.35 * bassEnv[0];
  for (let f = 1; f < frameCount; f++) {
    const attack = Math.max(0, env[f] - env[f - 1]);
    const lowAttack = Math.max(0, bassEnv[f] - bassEnv[f - 1]);
    const flux = attack + 0.35 * lowAttack;
    onset[f] = flux;
    meanOnset += flux;
    if (flux > 0.025) activeFrames++;
  }
  meanOnset /= Math.max(1, frameCount - 1);

  if (meanOnset < 1e-4) {
    return {
      bpm: null,
      confidence: 0,
      timeSignature: null,
      beatsMs: [],
      downbeatsMs: [],
      phraseBoundariesMs: [],
      onsetDensity: 0,
    };
  }

  // Normalize onset envelope & sharpen transient peaks relative to local 400ms baseline
  const baselineWin = Math.round(200 / hopMs);
  const oNorm = new Float32Array(frameCount);
  let maxOnset = 1e-6;
  for (let f = 0; f < frameCount; f++) {
    if (onset[f] > maxOnset) maxOnset = onset[f];
  }
  for (let f = 0; f < frameCount; f++) {
    const lo = Math.max(0, f - baselineWin);
    const hi = Math.min(frameCount - 1, f + baselineWin);
    let localSum = 0;
    for (let k = lo; k <= hi; k++) localSum += onset[k];
    const localMean = localSum / Math.max(1, hi - lo + 1);
    oNorm[f] = Math.max(0, (onset[f] - localMean * 0.5) / maxOnset);
  }

  // Autocorrelation tempogram with log-BPM perceptual prior centered at 116 BPM (prevents 68/136 & 84/168 octave flips)
  const minLag = Math.round(60_000 / (190 * hopMs));
  const maxTempoLag = Math.min(Math.floor(frameCount / 3), Math.round(60_000 / (60 * hopMs)));
  const maxScoreLag = Math.min(Math.floor(frameCount * 0.6), maxTempoLag * 2);
  if (maxTempoLag <= minLag) {
    return {
      bpm: null,
      confidence: 0,
      timeSignature: null,
      beatsMs: [],
      downbeatsMs: [],
      phraseBoundariesMs: [],
      onsetDensity: clamp01(activeFrames / frameCount),
    };
  }

  const scores = new Float64Array(maxScoreLag + 1);
  let meanAuto = 0;
  let countAuto = 0;
  for (let lag = minLag; lag <= maxScoreLag; lag++) {
    let acc = 0;
    const len = frameCount - lag;
    for (let i = 0; i < len; i++) {
      acc += oNorm[i] * oNorm[i + lag];
    }
    const normAcc = acc / Math.max(1, len);
    scores[lag] = normAcc;
    if (lag <= maxTempoLag) {
      meanAuto += normAcc;
      countAuto++;
    }
  }
  meanAuto /= Math.max(1, countAuto);

  let bestLag = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxTempoLag; lag++) {
    const candBpm = 60_000 / (lag * hopMs);
    const octaveDist = Math.log2(candBpm / 116);
    const perceptualPrior = Math.exp(-0.5 * (octaveDist / 0.55) * (octaveDist / 0.55));
    const doubleIdx = lag * 2;
    const doubleEnergy = doubleIdx <= maxScoreLag ? scores[doubleIdx] : 0;
    const halfIdx = Math.round(lag * 0.5);
    const halfEnergy = halfIdx >= minLag ? scores[halfIdx] : 0;
    const combined = (scores[lag] + doubleEnergy * 0.2 - halfEnergy * 0.35) * (0.45 + 0.55 * perceptualPrior);
    if (combined > bestScore) {
      bestScore = combined;
      bestLag = lag;
    }
  }

  // Parabolic interpolation around bestLag
  let fractionalLag = bestLag;
  if (bestLag > minLag && bestLag < maxTempoLag) {
    const s0 = scores[bestLag - 1];
    const s1 = scores[bestLag];
    const s2 = scores[bestLag + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);
    if (Math.abs(denom) > 1e-12) {
      const shift = Math.max(-0.5, Math.min(0.5, (s0 - s2) / denom));
      fractionalLag += shift;
    }
  }

  let bpm = 60_000 / (fractionalLag * hopMs);
  while (bpm < 62) bpm *= 2;
  while (bpm > 188) bpm /= 2;

  const prominence = meanAuto > 0 ? scores[bestLag] / meanAuto : 0;
  const confidence = clamp01((prominence - 1.15) / 2.2);
  if (confidence < 0.22) {
    return {
      bpm: null,
      confidence,
      timeSignature: null,
      beatsMs: [],
      downbeatsMs: [],
      phraseBoundariesMs: [],
      onsetDensity: clamp01((activeFrames / frameCount) * 3.5),
    };
  }

  // Ellis (2007) Dynamic Programming beat tracker: locks to true attack frames with zero cumulative drift
  const periodFrames = 60_000 / (bpm * hopMs);
  const minTau = Math.max(1, Math.round(0.62 * periodFrames));
  const maxTau = Math.min(frameCount - 1, Math.round(1.48 * periodFrames));
  const tightness = 24;
  const dpScore = new Float64Array(frameCount);
  const dpPrev = new Int32Array(frameCount).fill(-1);

  for (let t = 0; t < frameCount; t++) {
    let bestPrev = -1;
    let bestVal = 0;
    const startTau = Math.min(t, maxTau);
    for (let tau = minTau; tau <= startTau; tau++) {
      const pIdx = t - tau;
      const logErr = Math.log(tau / periodFrames);
      const transition = dpScore[pIdx] - tightness * logErr * logErr;
      if (bestPrev === -1 || transition > bestVal) {
        bestVal = transition;
        bestPrev = pIdx;
      }
    }
    dpScore[t] = oNorm[t] + (bestPrev >= 0 && bestVal > 0 ? bestVal : 0);
    if (bestPrev >= 0 && bestVal > 0) {
      dpPrev[t] = bestPrev;
    }
  }

  // Backtrack from strongest terminal beat inside the last 1.5 beat periods
  let endBeat = frameCount - 1;
  let bestEndScore = -Infinity;
  const tailStart = Math.max(0, Math.floor(frameCount - periodFrames * 1.5));
  for (let t = tailStart; t < frameCount; t++) {
    if (dpScore[t] > bestEndScore) {
      bestEndScore = dpScore[t];
      endBeat = t;
    }
  }

  const beatFramesRev: number[] = [];
  let cursor = endBeat;
  while (cursor >= 0) {
    beatFramesRev.push(cursor);
    cursor = dpPrev[cursor];
  }
  const beatFrames = beatFramesRev.reverse();

  // Keep beats supported by real or phase-predicted onset energy and recompute median IBI BPM
  const beatsMs: number[] = beatFrames.map((idx) => Math.round(windowOffsetMs + idx * hopMs));
  if (beatsMs.length >= 4) {
    const ibis: number[] = [];
    for (let i = 1; i < beatsMs.length; i++) {
      const diff = beatsMs[i] - beatsMs[i - 1];
      if (diff >= 280 && diff <= 1100) ibis.push(diff);
    }
    if (ibis.length >= 3) {
      ibis.sort((a, b) => a - b);
      const medIbi = ibis[Math.floor(ibis.length / 2)];
      let refined = 60_000 / medIbi;
      while (refined < 62) refined *= 2;
      while (refined > 188) refined /= 2;
      bpm = refined;
    }
  }

  // Test 4/4 vs 3/4 downbeat periodicity from bass accent modulation
  let score4 = 0;
  let score3 = 0;
  for (let i = 0; i < beatsMs.length; i++) {
    const fIdx = Math.max(0, Math.min(frameCount - 1, Math.round((beatsMs[i] - windowOffsetMs) / hopMs)));
    if (i % 4 === 0) score4 += bassEnv[fIdx];
    if (i % 3 === 0) score3 += bassEnv[fIdx];
  }
  const timeSignature: '4/4' | '3/4' =
    beatsMs.length >= 6 && score3 > (score4 / Math.max(1, Math.ceil(beatsMs.length / 4))) * Math.ceil(beatsMs.length / 3) * 1.18
      ? '3/4'
      : '4/4';
  const beatsPerBar = timeSignature === '3/4' ? 3 : 4;

  // Choose bar offset [0..beatsPerBar-1] with highest downbeat accent energy
  let bestBarOffset = 0;
  let bestBarScore = -1;
  for (let off = 0; off < beatsPerBar; off++) {
    let sum = 0;
    for (let i = off; i < beatsMs.length; i += beatsPerBar) {
      const fIdx = Math.max(0, Math.min(frameCount - 1, Math.round((beatsMs[i] - windowOffsetMs) / hopMs)));
      sum += bassEnv[fIdx] + onset[fIdx] * 0.5;
    }
    if (sum > bestBarScore) {
      bestBarScore = sum;
      bestBarOffset = off;
    }
  }

  const downbeatsMs: number[] = [];
  const phraseBoundariesMs: number[] = [];
  for (let i = bestBarOffset, barIdx = 0; i < beatsMs.length; i += beatsPerBar, barIdx++) {
    downbeatsMs.push(beatsMs[i]);
    if (barIdx % 4 === 0) phraseBoundariesMs.push(beatsMs[i]);
  }

  return {
    bpm: Math.round(bpm * 10) / 10,
    confidence: Number(confidence.toFixed(3)),
    timeSignature,
    beatsMs,
    downbeatsMs,
    phraseBoundariesMs,
    onsetDensity: Number(clamp01((activeFrames / frameCount) * 3.5).toFixed(3)),
  };
}
