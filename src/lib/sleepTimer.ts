export type SleepChoice = 15 | 30 | 60 | 'end';
export type SleepTimer = {
  choice: SleepChoice;
  deadline: number | null;
  trackId: string;
  fadeMs: number;
};

type Clock = { currentTimeMs: number; durationMs: number; currentTrack: { id: string; durationMs?: number } };

function trackRemaining(clock: Clock) {
  const duration = clock.durationMs || clock.currentTrack.durationMs;
  return duration && duration > 0 ? Math.max(0, duration - clock.currentTimeMs) : Infinity;
}

export function startSleepTimer(choice: SleepChoice, clock: Clock, now = Date.now()): SleepTimer {
  return {
    choice,
    deadline: choice === 'end' ? null : now + choice * 60000,
    trackId: clock.currentTrack.id,
    fadeMs: choice === 'end' ? Math.max(1, Math.min(45000, trackRemaining(clock))) : 45000,
  };
}

export function sleepFrame(timer: SleepTimer, clock: Clock, now = Date.now()) {
  const remaining = timer.deadline === null
    ? timer.trackId === clock.currentTrack.id ? trackRemaining(clock) : 0
    : Math.max(0, timer.deadline - now);
  // Reach silence just before the native ended event, even on a coarse playback clock.
  const lead = Math.min(250, timer.fadeMs * 0.1);
  const x = Math.min(1, Math.max(0, (remaining - lead) / (timer.fadeMs - lead)));
  return { remaining, gain: x * x * (3 - 2 * x), expired: remaining <= lead };
}
