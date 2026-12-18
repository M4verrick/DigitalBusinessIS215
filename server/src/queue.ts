import { formatMinute } from './availability.ts';
import { toLocal } from './time.ts';

// A stylist taking walk-ins: free in `freeIn` minutes, finished for the day in `closesIn` minutes.
export type Chair = { freeIn: number; closesIn: number };

// Estimated wait for each person in a walk-in queue, in order.
//
// Each person goes to whichever stylist frees up first among those who can still finish
// them before the end of their shift; that moment is their wait. Someone nobody can fit
// in today gets null and does not hold up the people behind them.
export function estimateWaits(chairs: Chair[], durations: number[]): (number | null)[] {
  const freeAt = chairs.map((c) => Math.max(0, c.freeIn));
  return durations.map((duration) => {
    let best = -1;
    for (let i = 0; i < chairs.length; i++) {
      if (freeAt[i] + duration > chairs[i].closesIn) continue;
      if (best < 0 || freeAt[i] < freeAt[best]) best = i;
    }
    if (best < 0) return null;
    const wait = freeAt[best];
    freeAt[best] += duration;
    return wait;
  });
}

// The next time any of these weekly shifts starts after `at`, as a salon date and time; null with no shifts at all.
export function nextOpening(shifts: { weekday: number; start_min: number }[], at: Date): { date: string; time: string } | null {
  const { minute } = toLocal(at);
  for (let day = 0; day <= 7; day++) {
    const { date, weekday } = toLocal(new Date(at.getTime() + day * 86_400_000));
    const starts = shifts.filter((w) => w.weekday === weekday && (day > 0 || w.start_min > minute)).map((w) => w.start_min);
    if (starts.length) return { date, time: formatMinute(Math.min(...starts)) };
  }
  return null;
}
