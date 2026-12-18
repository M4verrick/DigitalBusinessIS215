// All outlets are in one city with a fixed UTC+8 offset and no daylight saving.
// Supporting outlets in other zones would mean storing a time zone per outlet.
export const SALON_OFFSET = '+08:00';
const OFFSET_MS = 8 * 60 * 60 * 1000;

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Local salon date ("YYYY-MM-DD") and minutes after local midnight for an instant.
export function toLocal(instant: Date): { date: string; minute: number; weekday: number } {
  const shifted = new Date(instant.getTime() + OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

export function fromLocal(date: string, minute: number): Date {
  const hh = String(Math.floor(minute / 60)).padStart(2, '0');
  const mm = String(minute % 60).padStart(2, '0');
  return new Date(`${date}T${hh}:${mm}:00${SALON_OFFSET}`);
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// True only for real calendar dates, so "2026-02-31" is rejected.
export function isValidDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}
