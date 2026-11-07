'use client';

/**
 * Procedural Web Audio API sound generator for Study HUD.
 * Generates Vinyl Crackle, Rain on Window, and Brown Noise completely in-browser
 * with zero external MP3 dependencies.
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private isInitialized = false;

  // Nodes for Vinyl Crackle
  private vinylGain: GainNode | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;
  private crackleInterval: number | null = null;

  // Nodes for Rain
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  // Nodes for Brown Noise
  private brownGain: GainNode | null = null;
  private brownSource: AudioBufferSourceNode | null = null;

  private masterGain: GainNode | null = null;

  private initContext() {
    if (this.ctx) return;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    this.ctx = new AudioContextClass();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);
  }

  public async start() {
    if (!this.ctx) {
      this.initContext();
    }
    if (!this.ctx) return;

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Will resume on next user gesture
      }
    }

    if (!this.isInitialized) {
      this.setupVinylCrackle();
      this.setupRain();
      this.setupBrownNoise();
      this.isInitialized = true;
    }
  }

  /**
   * Vinyl Crackle Generator:
   * Generates low-level filtered vinyl hiss and randomized dust pop spikes.
   */
  private setupVinylCrackle() {
    if (!this.ctx || !this.masterGain) return;

    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    // Filtered surface hiss
    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 0.15;
    }

    this.vinylSource = this.ctx.createBufferSource();
    this.vinylSource.buffer = buffer;
    this.vinylSource.loop = true;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(2200, this.ctx.currentTime);
    bandpass.Q.setValueAtTime(1.2, this.ctx.currentTime);

    this.vinylGain = this.ctx.createGain();
    this.vinylGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.vinylSource.connect(bandpass);
    bandpass.connect(this.vinylGain);
    this.vinylGain.connect(this.masterGain);
    this.vinylSource.start();

    // Procedural random needle pops & crackles
    this.crackleInterval = window.setInterval(() => {
      if (!this.ctx || !this.vinylGain || !this.masterGain || this.vinylGain.gain.value <= 0.01) return;
      if (Math.random() < 0.65) {
        const osc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(80 + Math.random() * 600, this.ctx.currentTime);

        const popVolume = (0.05 + Math.random() * 0.18) * this.vinylGain.gain.value;
        popGain.gain.setValueAtTime(popVolume, this.ctx.currentTime);
        popGain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.015 + Math.random() * 0.025);

        osc.connect(popGain);
        popGain.connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.05);
      }
    }, 70);
  }

  /**
   * Rain on Window Generator:
   * Bandpass and lowpass filtered noise with dual-frequency modulation to simulate droplets.
   */
  private setupRain() {
    if (!this.ctx || !this.masterGain) return;

    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }

    this.rainSource = this.ctx.createBufferSource();
    this.rainSource.buffer = buffer;
    this.rainSource.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(1400, this.ctx.currentTime);

    const highpass = this.ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(250, this.ctx.currentTime);

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.rainSource.connect(lowpass);
    lowpass.connect(highpass);
    highpass.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    this.rainSource.start();
  }

  /**
   * Brown Noise Generator:
   * 1/f^2 integration providing a soft, deep, comforting rumble for acoustic isolation.
   */
  private setupBrownNoise() {
    if (!this.ctx || !this.masterGain) return;

    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 5;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 1.5;
    }

    this.brownSource = this.ctx.createBufferSource();
    this.brownSource.buffer = buffer;
    this.brownSource.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(450, this.ctx.currentTime);

    this.brownGain = this.ctx.createGain();
    this.brownGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.brownSource.connect(lowpass);
    lowpass.connect(this.brownGain);
    this.brownGain.connect(this.masterGain);
    this.brownSource.start();
  }

  public setVolumes(volumes: { vinyl: number; rain: number; brown: number }, isMuted: boolean) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const vinylTarget = isMuted ? 0 : volumes.vinyl;
    const rainTarget = isMuted ? 0 : volumes.rain;
    const brownTarget = isMuted ? 0 : volumes.brown;

    if (this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(vinylTarget, now, 0.05);
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.05);
    }
    if (this.brownGain) {
      this.brownGain.gain.setTargetAtTime(brownTarget, now, 0.05);
    }
  }

  public stop() {
    if (this.crackleInterval) {
      clearInterval(this.crackleInterval);
      this.crackleInterval = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      try {
        this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.isInitialized = false;
    }
  }
}

// Singleton audio engine instance for the app
let ambientEngineInstance: AmbientAudioEngine | null = null;

export function getAmbientEngine(): AmbientAudioEngine {
  if (!ambientEngineInstance && typeof window !== 'undefined') {
    ambientEngineInstance = new AmbientAudioEngine();
  }
  return ambientEngineInstance!;
}
