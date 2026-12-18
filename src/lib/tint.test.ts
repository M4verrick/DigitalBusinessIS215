import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hexToRgb, tintHair } from './tint.ts';

test('pixels with no hair confidence are left exactly as they were', () => {
  const pixels = new Uint8ClampedArray([10, 20, 30, 255]);
  tintHair(pixels, new Float32Array([0]), [200, 50, 50], 1);
  assert.deepEqual([...pixels], [10, 20, 30, 255]);
});

test('full confidence moves hair to the chosen colour, shaded by brightness', () => {
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
  tintHair(pixels, new Float32Array([1, 1]), [200, 100, 0], 1);
  assert.deepEqual([...pixels.slice(0, 4)], [70, 35, 0, 255]); // dark hair: 35% of the colour
  assert.ok(pixels[4] > pixels[0], 'bright strands stay brighter than dark ones');
  assert.equal(pixels[7], 255, 'alpha untouched');
});

test('strength and confidence blend between old and new colour', () => {
  const pixels = new Uint8ClampedArray([100, 100, 100, 255]);
  tintHair(pixels, new Float32Array([0.5]), [100, 100, 100], 0.5);
  // 25% blend toward 100 * (0.35 + 0.9 * 100/255)
  assert.equal(pixels[0], Math.round(100 * 0.75 + 100 * (0.35 + 0.9 * (100 / 255)) * 0.25));
});

test('hex colours convert to RGB', () => {
  assert.deepEqual(hexToRgb('#A4492A'), [164, 73, 42]);
});
