import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeSlots } from '../src/availability.ts';
import { fromLocal, isValidDate, toLocal, weekdayOf } from '../src/time.ts';

const shift = { start: 600, end: 720 }; // 10:00 to 12:00

test('an empty shift offers every quarter hour where the service still fits', () => {
  assert.deepEqual(freeSlots(shift, [], 60), [600, 615, 630, 645, 660]);
});

test('no shift means no slots', () => {
  assert.deepEqual(freeSlots(undefined, [], 30), []);
});

test('a service longer than the shift never fits', () => {
  assert.deepEqual(freeSlots(shift, [], 150), []);
});

test('slots overlapping a booking are removed, touching ends are allowed', () => {
  // Booked 10:30 to 11:00. A 30 min service may end at 10:30 or start at 11:00.
  assert.deepEqual(freeSlots(shift, [{ start: 630, end: 660 }], 30), [600, 660, 675, 690]);
});

test('past times are skipped and the first slot rounds up to the next quarter hour', () => {
  assert.deepEqual(freeSlots(shift, [], 30, 641), [645, 660, 675, 690]);
});

test('salon time helpers use UTC+8 and reject impossible dates', () => {
  const instant = fromLocal('2030-01-08', 9 * 60 + 30);
  assert.equal(instant.toISOString(), '2030-01-08T01:30:00.000Z');
  assert.deepEqual(toLocal(instant), { date: '2030-01-08', minute: 570, weekday: 2 });
  assert.equal(weekdayOf('2030-01-08'), 2);
  assert.equal(isValidDate('2030-02-29'), false);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2030-13-01'), false);
});
