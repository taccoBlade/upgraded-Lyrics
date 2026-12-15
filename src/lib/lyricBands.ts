export function bandLevel(data: Uint8Array, sampleRate: number, low: number, high: number) {
  const hz = sampleRate / (2 * data.length);
  const start = Math.ceil(low / hz);
  const end = Math.min(data.length, Math.floor(high / hz) + 1);
  let sum = 0;
  for (let i = start; i < end; i++) sum += data[i];
  return sum / (255 * Math.max(1, end - start));
}

export class LyricBands {
  bass = 0;
  mids = 0;
  highs = 0;

  update(data: Uint8Array, rate: number, elapsedMs: number) {
    // 80% history at 60 Hz, with the same decay time on other displays.
    const mix = 1 - Math.pow(0.8, elapsedMs * 0.06);
    const bass = bandLevel(data, rate, 20, 80);
    const highs = bandLevel(data, rate, 6000, 14000);
    const attack = Math.max(bass - this.bass, highs - this.highs);
    const kick = bass > 0.48 && bass - this.bass > 0.14;
    this.bass += (bass - this.bass) * mix;
    this.mids += (bandLevel(data, rate, 300, 3000) - this.mids) * mix;
    this.highs += (highs - this.highs) * mix;
    return { kick, attack };
  }
}
