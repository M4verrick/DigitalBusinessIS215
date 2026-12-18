import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateWaits, nextOpening } from '../src/queue.ts';
import { fromLocal } from '../src/time.ts';

const open = (freeIn = 0) => ({ freeIn, closesIn: Infinity });

test('one free stylist serves the line one after another', () => {
  assert.deepEqual(estimateWaits([open()], [30, 45, 20]), [0, 30, 75]);
});

test('two stylists share the line, each person goes to whoever frees up first', () => {
  assert.deepEqual(estimateWaits([open(), open()], [30, 45, 20, 10]), [0, 0, 30, 45]);
});

test('people already in the chair hold their stylist for their remaining time', () => {
  assert.deepEqual(estimateWaits([open(10), open(25)], [30, 15]), [10, 25]);
});

test('an overrun appointment does not give a negative wait', () => {
  assert.deepEqual(estimateWaits([open(-5)], [30]), [0]);
});

test('no stylist available means no estimate', () => {
  assert.deepEqual(estimateWaits([], [30]), [null]);
});

test('nobody is promised a seat after the stylists go home', () => {
  // Mei finishes in 40 minutes. A 30 min trim fits; a 45 min cut behind it does not, and does not block a later trim on a longer shift.
  assert.deepEqual(estimateWaits([{ freeIn: 0, closesIn: 40 }], [30, 45]), [0, null]);
  assert.deepEqual(estimateWaits([{ freeIn: 0, closesIn: 40 }, { freeIn: 20, closesIn: 120 }], [30, 45, 30]), [0, 20, 65]);
});

test('the next opening is later today, or the first shift on a later day', () => {
  const shifts = [{ weekday: 2, start_min: 600 }, { weekday: 2, start_min: 540 }, { weekday: 5, start_min: 660 }]; // Tue, Fri
  assert.deepEqual(nextOpening(shifts, fromLocal('2030-01-08', 480)), { date: '2030-01-08', time: '09:00' });
  assert.deepEqual(nextOpening(shifts, fromLocal('2030-01-08', 1200)), { date: '2030-01-11', time: '11:00' });
  assert.deepEqual(nextOpening(shifts.slice(0, 2), fromLocal('2030-01-08', 1200)), { date: '2030-01-15', time: '09:00' }); // same weekday next week
  assert.equal(nextOpening([], fromLocal('2030-01-08', 480)), null);
});
