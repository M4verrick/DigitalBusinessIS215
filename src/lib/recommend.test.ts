import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recommend, STYLES, type Answers } from './recommend.ts';

// Same names and prices as the seeded price list.
const services = [
  { id: 1, name: 'Express trim', priceCents: 2200 },
  { id: 2, name: 'Cut and style', priceCents: 3600 },
  { id: 3, name: 'Restyle consultation and cut', priceCents: 5200 },
  { id: 6, name: 'Highlights', priceCents: 15000 },
  { id: 8, name: 'Soft perm', priceCents: 14000 },
];
const base: Answers = { face: 'round', hair: 'straight', upkeep: 'high', budget: 'any' };

test('a style that suits the face shape outranks one that does not', () => {
  const { picks } = recommend(base, services);
  assert.equal(picks.length, 3);
  assert.ok(picks.every((p) => p.score === 6), 'top three all match face, hair and upkeep');
  assert.match(picks[0].reason, /^Suits a round face/);
});

test('hair type rules a style out', () => {
  const { picks, ruledOut } = recommend({ ...base, hair: 'coily' }, services);
  assert.ok(picks.every((p) => STYLES.find((s) => s.name === p.style)!.hair.includes('coily')));
  assert.ok(ruledOut.some((r) => r.style === 'Long layers' && r.why === 'is not suited to coily hair'));
});

test('low upkeep rules out styles that need more', () => {
  const { picks, ruledOut } = recommend({ ...base, upkeep: 'low' }, services);
  assert.ok(picks.every((p) => STYLES.find((s) => s.name === p.style)!.upkeep === 'low'));
  assert.ok(ruledOut.some((r) => r.style === 'Tapered fade' && /high upkeep/.test(r.why)));
});

test('budget uses live prices and rules out anything above it', () => {
  const { picks, ruledOut } = recommend({ ...base, budget: 'under40' }, services);
  assert.ok(picks.length > 0);
  assert.ok(picks.every((p) => p.service.priceCents <= 4000));
  assert.ok(ruledOut.some((r) => r.style === 'Face-framing highlights' && /\$150/.test(r.why)));
});

test('ties go to the cheaper service, and every pick gives its reason', () => {
  const { picks } = recommend({ face: 'long', hair: 'straight', upkeep: 'medium', budget: 'any' }, services);
  assert.equal(picks[0].style, 'Curtain fringe'); // same score as others, cheapest at $22
  for (const p of picks) assert.match(p.reason, /^Suits a long face: .+\.$/);
});

test('without a face-shape match the reason is the hair type', () => {
  const { picks } = recommend({ face: 'long', hair: 'curly', upkeep: 'low', budget: 'any' }, services);
  assert.equal(picks[0].style, 'Shaped curls');
  const fade = recommend({ face: 'heart', hair: 'coily', upkeep: 'high', budget: 'any' }, services).picks.find((p) => p.style === 'Tapered fade');
  assert.equal(fade?.reason, 'Works with coily hair at the upkeep you want.');
});

test('a style whose service is not on the price list is never suggested', () => {
  const { picks } = recommend({ face: 'long', hair: 'straight', upkeep: 'low', budget: 'any' }, services.filter((s) => s.name !== 'Soft perm'));
  assert.ok(!picks.some((p) => p.style === 'Soft perm waves'));
});

test('nothing fits: no picks, and the closest reachable style', () => {
  const { picks, ruledOut, closest } = recommend({ face: 'oval', hair: 'coily', upkeep: 'low', budget: 'under40' }, services);
  assert.deepEqual(picks, []);
  assert.ok(ruledOut.length > 0);
  // The closest match is one the customer could reach by changing upkeep or budget, not hair type.
  assert.equal(closest?.style, 'Tapered fade');
  assert.equal(closest?.why, 'needs high upkeep, more than you want');
});
