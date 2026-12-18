export const SLOT_STEP_MIN = 15;

export type Interval = { start: number; end: number }; // minutes after local midnight

// Start times (in minutes) where a service of `duration` fits inside the shift,
// does not overlap any busy interval, and starts no earlier than `earliest`.
// Starts are aligned to the quarter hour.
export function freeSlots(
  shift: Interval | undefined,
  busy: Interval[],
  duration: number,
  earliest = 0,
): number[] {
  if (!shift) return [];
  const slots: number[] = [];
  const first = Math.ceil(Math.max(shift.start, earliest) / SLOT_STEP_MIN) * SLOT_STEP_MIN;
  for (let start = first; start + duration <= shift.end; start += SLOT_STEP_MIN) {
    const end = start + duration;
    if (!busy.some((b) => start < b.end && b.start < end)) slots.push(start);
  }
  return slots;
}

export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
