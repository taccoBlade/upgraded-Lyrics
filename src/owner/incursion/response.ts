import type { FrameSnapshot } from '@/engine/types/runtime';

const unit = (x = 0) => Number.isFinite(x) ? Math.max(0, Math.min(x, 1)) : 0;
const follow = (level: number, target: number, dt: number, attack: number, tail: number) =>
  target + (level - target) * Math.exp(-dt / (target > level ? attack : tail));

// Split the fast kick from the bass bed. A sustained note lifts the field,
// without retriggering an impact on every frame of the same note.
export class Response {
  private floor = 0;
  private impulse = 0;
  private body = 0;
  private voice = 0;
  private air = 0;
  private wave = 1;
  private strength = 0;

  sample(snap: Pick<FrameSnapshot, 'pulse' | 'director' | 'isPlaying'>, dt: number, reset: boolean, reduced: boolean) {
    const p = snap.pulse;
    const active = p.analysisAvailable && !reduced;
    const low = active ? Math.max(unit(p.bass), unit(p.subBass)) : 0;
    if (reset || !active) {
      this.floor = low;
      this.impulse = this.body = this.voice = this.air = this.strength = 0;
      this.wave = 1;
    } else if (snap.isPlaying && dt > 0) {
      const attack = Math.max(unit((low - this.floor - .043) * 3.1), unit(snap.director?.dropRelease));
      this.floor = follow(this.floor, low, dt, 164, 123);
      this.impulse = Math.max(attack, this.impulse * Math.exp(-dt / 168));
      this.body = follow(this.body, low, dt, 74, 310);
      this.voice = follow(this.voice, unit(p.mid), dt, 46, 146);
      this.air = follow(this.air, unit(p.treble), dt, 18, 92);
      this.wave = unit(this.wave + dt / 690);
      if (attack > .39 && this.wave > .47) {
        this.wave = 0;
        this.strength = attack;
      }
    }
    return {
      attack: this.impulse, body: this.body, voice: this.voice, air: this.air,
      wave: this.wave, strength: this.strength * (1 - this.wave),
    };
  }
}

export type Sound = ReturnType<Response['sample']>;
