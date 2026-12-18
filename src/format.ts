import { serverNow } from './api';
import type { Opening, OutletQueue } from './types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "2030-01-09" -> "Wed 9 Jan". Dates are salon dates, so no time zone maths here.
export function formatDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[weekday]} ${d} ${MONTHS[m - 1]}`;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// "2030-01-09" -> { weekday: 'Wed', day: 9, month: 'January 2030' }
export function dayParts(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return { weekday: DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], day: d, month: `${MONTH_NAMES[m - 1]} ${y}` };
}

// "Today", "Tomorrow" or "Wed 9 Jan".
export function dayLabel(date: string): string {
  return date === salonDate() ? 'Today' : date === salonDate(1) ? 'Tomorrow' : formatDay(date);
}

// Today's salon date (UTC+8) plus `offset` days, as "YYYY-MM-DD".
export function salonDate(offset = 0): string {
  return new Date(serverNow().getTime() + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
}

// "opens at 10:00", "opens tomorrow at 10:00" or "opens Sat 20 Dec at 10:00".
export function opensLabel(at: NonNullable<Opening>): string {
  const day = at.date === salonDate() ? '' : at.date === salonDate(1) ? 'tomorrow ' : `${formatDay(at.date)} `;
  return `opens ${day}at ${at.time}`;
}

// No estimate means nobody can take a walk-in: either the outlet is shut or every stylist has a booking.
export function walkInLabel(queue: OutletQueue): string {
  if (queue.estimatedWaitMin === null) return queue.opensAt ? 'Closed' : 'Fully booked';
  return waitLabel(queue.estimatedWaitMin);
}

export function waitLabel(min: number | null): string {
  if (min === null) return 'not known yet';
  if (min === 0) return 'No wait';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
}
