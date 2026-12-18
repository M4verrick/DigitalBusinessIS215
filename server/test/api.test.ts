// HTTP-level tests against a real PostgreSQL test database (TEST_DATABASE_URL).
// The clock is fixed at Tuesday 2030-01-08 09:00 salon time so results are repeatable.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { connect } from '../src/db.ts';
import { DEMO_PASSWORD, resetDatabase, seed } from '../src/seed.ts';
import { fromLocal } from '../src/time.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL; these tests wipe that database.');
const db = connect(process.env.TEST_DATABASE_URL);
let clock = fromLocal('2030-01-08', 9 * 60);
const app = createApp(db, () => clock);

// Seeded ids: Lantern Walk is outlet 1 with stylists 1 (Ren, senior, Mon-Fri 10-19),
// 2 (Mei) and 3 (Jules, 9-18 on Tuesdays). Service 1 is a 30 min trim, 2 a 45 min cut.
const WED = '2030-01-09';

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function login(email: string) {
  const res = await call('POST', '/api/auth/login', undefined, { email, password: DEMO_PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token as string;
}

async function register(email: string) {
  const res = await call('POST', '/api/auth/register', undefined, { email, name: 'Test Person', password: 'long-enough-pw' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.token as string;
}

let ava: string, ben: string, lanternStaff: string, pierStaff: string;

before(async () => {
  await resetDatabase(db, 'salon_test');
  await seed(db, clock);
  [ava, ben, lanternStaff, pierStaff] = await Promise.all([
    login('ava@example.test'), login('ben@example.test'),
    login('staff.lantern@example.test'), login('staff.pier@example.test'),
  ]);
});
after(() => db.end());

describe('accounts', () => {
  test('wrong password and unknown email get the same answer', async () => {
    const a = await call('POST', '/api/auth/login', undefined, { email: 'ava@example.test', password: 'nope-nope' });
    const b = await call('POST', '/api/auth/login', undefined, { email: 'nobody@example.test', password: 'nope-nope' });
    assert.equal(a.status, 401);
    assert.deepEqual(a, b);
  });

  test('register validates input and refuses duplicate emails', async () => {
    assert.equal((await call('POST', '/api/auth/register', undefined, { email: 'x', name: 'X', password: 'long-enough' })).status, 400);
    assert.equal((await call('POST', '/api/auth/register', undefined, { email: 'short@example.test', name: 'X', password: 'short' })).status, 400);
    assert.equal((await call('POST', '/api/auth/register', undefined, { email: 'AVA@example.test', name: 'X', password: 'long-enough' })).status, 409);
  });

  test('logout ends the session', async () => {
    const token = await register('logout@example.test');
    assert.equal((await call('GET', '/api/me', token)).status, 200);
    await call('POST', '/api/auth/logout', token);
    assert.equal((await call('GET', '/api/me', token)).status, 401);
  });
});

describe('availability and booking', () => {
  test('availability lists free quarter hours inside each stylist shift', async () => {
    const res = await call('GET', `/api/availability?outletId=1&serviceId=2&date=${WED}`);
    assert.equal(res.status, 200);
    const ren = res.body.stylists.find((s: any) => s.id === 1);
    assert.equal(ren.slots[0], '10:00');
    assert.equal(ren.slots.at(-1), '18:15'); // 45 min must end by 19:00
    assert.equal(ren.priceCents, 4800); // senior price
    const jules = res.body.stylists.find((s: any) => s.id === 3);
    assert.equal(jules.working, false); // Jules does not work Wednesdays
    assert.deepEqual(jules.slots, []);
  });

  test('next free time per outlet starts after now', async () => {
    const res = await call('GET', '/api/next-free?serviceId=2');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 3);
    assert.deepEqual(res.body[0], {
      outlet: { id: 1, name: 'Mirrorline Lantern Walk' }, date: '2030-01-08', time: '09:15', stylist: { id: 3, name: 'Jules Varga' }, priceCents: 3600,
    });
  });

  test('a booking keeps the style and shade the customer asked for', async () => {
    const shade = { name: 'Plum', hex: '#5E2A4A', strength: 70 };
    const made = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 5, date: '2030-01-10', time: '13:00', style: 'Long layers', shade });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.style, 'Long layers');
    assert.deepEqual(made.body.shade, { ...shade, hex: '#5e2a4a' });
    const bad = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 5, date: '2030-01-10', time: '16:00', shade: { ...shade, hex: 'purple' } });
    assert.equal(bad.status, 400);
    const onATrim = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 1, date: '2030-01-10', time: '16:00', shade });
    assert.equal(onATrim.status, 400);
    assert.match(onATrim.body.error, /colour service/);
    await call('POST', `/api/bookings/${made.body.id}/cancel`, ava);
  });

  test('today only offers times after now, and past dates offer nothing', async () => {
    const today = await call('GET', '/api/availability?outletId=1&serviceId=1&date=2030-01-08');
    const jules = today.body.stylists.find((s: any) => s.id === 3);
    assert.equal(jules.slots[0], '09:15'); // now is 09:00
    const past = await call('GET', '/api/availability?outletId=1&serviceId=1&date=2030-01-07');
    assert.ok(past.body.stylists.every((s: any) => s.slots.length === 0));
  });

  test('booking removes the slot from availability for overlapping times', async () => {
    const made = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 2, date: WED, time: '12:00' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.time, '12:00');
    const res = await call('GET', `/api/availability?outletId=1&serviceId=2&date=${WED}`);
    const ren = res.body.stylists.find((s: any) => s.id === 1);
    for (const taken of ['11:30', '11:45', '12:00', '12:30']) assert.ok(!ren.slots.includes(taken), taken);
    assert.ok(ren.slots.includes('11:15') && ren.slots.includes('12:45'));
  });

  test('bookings outside working hours, off the quarter hour or in the past are refused', async () => {
    for (const time of ['08:00', '18:30', '12:10']) {
      const res = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 2, date: WED, time });
      assert.equal(res.status, 400, time);
    }
    const past = await call('POST', '/api/bookings', ava, { stylistId: 3, serviceId: 1, date: '2030-01-08', time: '08:45' });
    assert.equal(past.status, 400);
  });

  test('simultaneous requests for the same stylist and time: exactly one wins', async () => {
    const tokens = await Promise.all(Array.from({ length: 12 }, (_, i) => register(`racer${i}@example.test`)));
    const results = await Promise.all(tokens.map((t) =>
      call('POST', '/api/bookings', t, { stylistId: 1, serviceId: 2, date: WED, time: '15:00' })));
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, ...Array(11).fill(409)]);
  });

  test('overlapping but not identical requests also cannot both win', async () => {
    const [a, b] = await Promise.all([register('overlap1@example.test'), register('overlap2@example.test')]);
    const results = await Promise.all([
      call('POST', '/api/bookings', a, { stylistId: 1, serviceId: 2, date: WED, time: '16:00' }),
      call('POST', '/api/bookings', b, { stylistId: 1, serviceId: 1, date: WED, time: '16:30' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  });

  test('the database itself rejects an overlapping row, even without the API', async () => {
    await assert.rejects(
      db.query(
        `INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents)
         VALUES (1, 1, 2, $1, $2, 0)`,
        [fromLocal(WED, 12 * 60 + 15), fromLocal(WED, 13 * 60)],
      ),
      (err: any) => err.code === '23P01',
    );
  });

  test('reschedule moves the booking, and cannot land on a taken slot', async () => {
    const made = await call('POST', '/api/bookings', ben, { stylistId: 1, serviceId: 1, date: WED, time: '17:00' });
    const clash = await call('PATCH', `/api/bookings/${made.body.id}`, ben, { date: WED, time: '12:00' });
    assert.equal(clash.status, 409);
    const moved = await call('PATCH', `/api/bookings/${made.body.id}`, ben, { date: WED, time: '17:15' });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.time, '17:15');
    const other = await call('PATCH', `/api/bookings/${made.body.id}`, ben, { date: WED, time: '17:15', stylistId: 2 });
    assert.equal(other.status, 200);
    assert.equal(other.body.stylist.id, 2);
    assert.equal(other.body.priceCents, 2200); // standard stylist price
  });

  test('cancelling frees the slot for someone else', async () => {
    const made = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 1, date: WED, time: '18:00' });
    assert.equal((await call('POST', `/api/bookings/${made.body.id}/cancel`, ava)).body.status, 'cancelled');
    assert.equal((await call('POST', `/api/bookings/${made.body.id}/cancel`, ava)).status, 409);
    const again = await call('POST', '/api/bookings', ben, { stylistId: 1, serviceId: 1, date: WED, time: '18:00' });
    assert.equal(again.status, 201);
  });
});

describe('access control', () => {
  test('customers only ever see their own bookings', async () => {
    const mine = await call('GET', '/api/bookings', ava);
    const avaId = (await call('GET', '/api/me', ava)).body.id;
    const { rows } = await db.query('SELECT customer_id FROM bookings WHERE id = ANY($1)', [mine.body.map((b: any) => b.id)]);
    assert.ok(rows.length > 0 && rows.every((r) => r.customer_id === avaId));
  });

  test("customer B cannot change or cancel customer A's booking", async () => {
    const made = await call('POST', '/api/bookings', ava, { stylistId: 1, serviceId: 1, date: WED, time: '10:00' });
    assert.equal((await call('POST', `/api/bookings/${made.body.id}/cancel`, ben)).status, 404);
    assert.equal((await call('PATCH', `/api/bookings/${made.body.id}`, ben, { date: WED, time: '10:15' })).status, 404);
    const still = await call('GET', '/api/bookings', ava);
    assert.equal(still.body.find((b: any) => b.id === made.body.id).status, 'booked');
  });

  test('only staff see the staff view; signed-out users see nothing private', async () => {
    assert.equal((await call('GET', '/api/staff/today')).status, 401);
    assert.equal((await call('GET', '/api/staff/today', ava)).status, 403);
    assert.equal((await call('GET', '/api/bookings')).status, 401);
    assert.equal((await call('GET', '/api/bookings', 'made-up-token')).status, 401);
    assert.equal((await call('GET', '/api/staff/today', lanternStaff)).status, 200);
  });

  test('staff cannot book, and cannot act on another outlet', async () => {
    assert.equal((await call('POST', '/api/bookings', lanternStaff, { stylistId: 1, serviceId: 1, date: WED, time: '13:00' })).status, 403);
    const today = await call('GET', '/api/staff/today', lanternStaff);
    const someBooking = today.body.bookings[0];
    assert.ok(someBooking, 'seed puts a booking at Lantern Walk today');
    assert.equal((await call('POST', `/api/staff/bookings/${someBooking.id}/complete`, pierStaff)).status, 404);
  });
});

describe('walk-in queue and loyalty', () => {
  test('queue estimates follow the stylists on shift right now', async () => {
    // 09:00 Tuesday at Lantern Walk: only Jules is on shift. Seeded line: 30 min trim, then 45 min cut.
    const outlet = await call('GET', '/api/outlets/1/queue');
    assert.deepEqual(outlet.body, { waiting: 2, inChair: 0, stylistsAvailable: 1, opensAt: null, estimatedWaitMin: 75 });

    const joined = await call('POST', '/api/queue', ben, { outletId: 1, serviceId: 1 });
    assert.equal(joined.status, 201);
    assert.equal(joined.body.entry.position, 3);
    assert.equal(joined.body.entry.estimatedWaitMin, 75);
    assert.equal((await call('POST', '/api/queue', ben, { outletId: 2, serviceId: 1 })).status, 409);

    // Staff seat the first walk-in; ten minutes later the estimates move.
    const today = await call('GET', '/api/staff/today', lanternStaff);
    const first = today.body.queue.waiting[0];
    assert.equal((await call('POST', `/api/staff/queue/${first.id}/start`, lanternStaff)).status, 200);
    clock = fromLocal('2030-01-08', 9 * 60 + 10);
    const me = await call('GET', '/api/queue/me', ben);
    assert.equal(me.body.entry.position, 2);
    assert.equal(me.body.entry.estimatedWaitMin, 65); // 20 min left in the chair + 45 min cut
    const seated = (await call('GET', '/api/staff/today', lanternStaff)).body.queue.serving[0];
    assert.deepEqual(seated.stylist, { id: 3, name: 'Jules Varga' });
    assert.deepEqual([seated.startTime, seated.endTime], ['09:00', '09:30']);
  });

  test('a stylist with a walk-in in the chair cannot take another, or a booking over it', async () => {
    // 09:10: Jules, the only stylist on shift, has Kai until 09:30.
    assert.equal((await call('GET', '/api/outlets/1/queue')).body.stylistsAvailable, 0);
    const today = await call('GET', '/api/staff/today', lanternStaff);
    const lou = today.body.queue.waiting.find((e: any) => e.name === 'Lou');
    assert.equal((await call('POST', `/api/staff/queue/${lou.id}/start`, lanternStaff)).status, 409);
    assert.equal((await call('POST', `/api/staff/queue/${lou.id}/start`, lanternStaff, { stylistId: 3 })).status, 409);
    const jules = (await call('GET', '/api/availability?outletId=1&serviceId=1&date=2030-01-08')).body.stylists.find((s: any) => s.id === 3);
    assert.ok(!jules.slots.includes('09:15') && jules.slots.includes('09:30'));
    assert.equal((await call('POST', '/api/bookings', ava, { stylistId: 3, serviceId: 1, date: '2030-01-08', time: '09:15' })).status, 409);
  });

  test('long colour services cannot join the walk-in queue', async () => {
    const res = await call('POST', '/api/queue', ava, { outletId: 1, serviceId: 5 }); // 90 min full colour
    assert.equal(res.status, 400);
  });

  test('a closed outlet takes no walk-ins', async () => {
    // Pier Road on Tuesday: Sam works 9-18, Noor does not. At 08:00 nobody is on shift.
    clock = fromLocal('2030-01-08', 8 * 60);
    const res = await call('GET', '/api/outlets/3/queue');
    assert.equal(res.body.estimatedWaitMin, null);
    assert.deepEqual(res.body.opensAt, { date: '2030-01-08', time: '09:00' });
    assert.equal((await call('POST', '/api/queue', ava, { outletId: 3, serviceId: 1 })).status, 409);
    clock = fromLocal('2030-01-08', 9 * 60 + 10);
  });

  test('finishing a visit adds one stamp to the customer card', async () => {
    const before = (await call('GET', '/api/me/loyalty', ben)).body.stamps;
    const today = await call('GET', '/api/staff/today', lanternStaff);
    assert.equal((await call('POST', `/api/staff/queue/${today.body.queue.serving[0].id}/done`, lanternStaff)).status, 200);
    const bensEntry = today.body.queue.waiting.find((e: any) => e.name === 'Ben Hartley');
    assert.equal((await call('POST', `/api/staff/queue/${bensEntry.id}/start`, lanternStaff)).status, 200);
    assert.equal((await call('POST', `/api/staff/queue/${bensEntry.id}/done`, lanternStaff)).status, 200);
    assert.equal((await call('POST', `/api/staff/queue/${bensEntry.id}/done`, lanternStaff)).status, 404);
    const loyalty = (await call('GET', '/api/me/loyalty', ben)).body;
    assert.equal(loyalty.stamps, before + 1);
    assert.equal((await call('GET', '/api/queue/me', ben)).body.entry, null);
  });

  test('a booking can only be completed once it has started, and stamps the card once', async () => {
    const today = await call('GET', '/api/staff/today', lanternStaff);
    const booking = today.body.bookings.find((b: any) => b.status === 'booked');
    assert.equal(booking.time, '10:00');
    assert.equal((await call('POST', `/api/staff/bookings/${booking.id}/complete`, lanternStaff)).status, 409);
    clock = fromLocal('2030-01-08', 10 * 60 + 5);
    const res = await call('POST', `/api/staff/bookings/${booking.id}/complete`, lanternStaff);
    assert.equal(res.body.status, 'completed');
    assert.equal((await call('POST', `/api/staff/bookings/${booking.id}/complete`, lanternStaff)).status, 404);
  });

  test('a full card pays for one express trim at that outlet today, and nothing else', async () => {
    const sheet = (await call('GET', '/api/staff/today', lanternStaff)).body;
    const bensTrim = sheet.bookings.find((b: any) => b.customerName === 'Ben Hartley');
    const avasCut = sheet.bookings.find((b: any) => b.customerName === 'Ava Chen');
    assert.equal(bensTrim.service.name, 'Express trim');
    assert.equal(bensTrim.rewardsAvailable, 1);
    const tomorrow = (await call('GET', '/api/bookings', ben)).body.find((b: any) => b.date === '2030-01-09');
    assert.equal((await call('POST', `/api/staff/bookings/${tomorrow.id}/redeem`, lanternStaff)).status, 404);
    assert.equal((await call('POST', `/api/staff/bookings/${bensTrim.id}/redeem`, pierStaff)).status, 404);
    const notATrim = await call('POST', `/api/staff/bookings/${avasCut.id}/redeem`, lanternStaff);
    assert.equal(notATrim.status, 409);
    assert.match(notATrim.body.error, /only pays for an express trim/);

    const used = await call('POST', `/api/staff/bookings/${bensTrim.id}/redeem`, lanternStaff);
    assert.equal(used.status, 200);
    assert.equal(used.body.rewardsAvailable, 0);
    assert.equal((await call('POST', `/api/staff/bookings/${bensTrim.id}/redeem`, lanternStaff)).status, 409);
    const after = (await call('GET', '/api/staff/today', lanternStaff)).body.bookings.find((b: any) => b.id === bensTrim.id);
    assert.equal(after.priceCents, 0);
    assert.equal((await call('GET', '/api/me/loyalty', ben)).body.rewardsUsed, 1);
  });

  test('nobody is told to wait past closing, or let in if they cannot be seen today', async () => {
    // Tuesday 18:20 at Lantern Walk: only Ren is on shift, until 19:00. Lou (a 45 min cut) is still waiting.
    clock = fromLocal('2030-01-08', 18 * 60 + 20);
    const lou = (await call('GET', '/api/staff/today', lanternStaff)).body.queue.waiting.find((e: any) => e.name === 'Lou');
    assert.equal(lou.estimatedWaitMin, null);
    assert.equal((await call('GET', '/api/outlets/1/queue')).body.estimatedWaitMin, 0);
    const cut = await call('POST', '/api/queue', ava, { outletId: 1, serviceId: 2 });
    assert.equal(cut.status, 409);
    assert.match(cut.body.error, /before closing/);
    assert.equal((await call('POST', '/api/queue', ava, { outletId: 1, serviceId: 1 })).status, 201);
    assert.equal((await call('POST', '/api/queue/me/leave', ava)).status, 200);
  });

  test('the queue closes with the outlet, even while the last walk-in is in the chair', async () => {
    // Tuesday 18:50 at Lantern Walk: only Ren is still on shift, until 19:00.
    clock = fromLocal('2030-01-08', 18 * 60 + 50);
    assert.equal((await call('POST', '/api/staff/queue', lanternStaff, { name: 'Noa', serviceId: 1 })).status, 201);
    const noa = (await call('GET', '/api/staff/today', lanternStaff)).body.queue.waiting.find((e: any) => e.name === 'Noa');
    assert.equal((await call('POST', `/api/staff/queue/${noa.id}/start`, lanternStaff, { stylistId: 1 })).status, 200);

    clock = fromLocal('2030-01-08', 19 * 60 + 5);
    const queue = (await call('GET', '/api/outlets/1/queue')).body;
    assert.equal(queue.inChair, 1);
    assert.equal(queue.estimatedWaitMin, null);
    assert.deepEqual(queue.opensAt, { date: '2030-01-09', time: '10:00' });
    assert.equal((await call('POST', '/api/queue', ava, { outletId: 1, serviceId: 1 })).status, 409);
    assert.equal((await call('POST', '/api/staff/queue', lanternStaff, { name: 'Late', serviceId: 1 })).status, 409);
    assert.equal((await call('POST', `/api/staff/queue/${noa.id}/done`, lanternStaff)).status, 200);
  });

  test('seating a walk-in works with a single database connection', { timeout: 5000 }, async () => {
    // The seat transaction must read the queue through its own connection, not wait for another.
    clock = fromLocal('2030-01-08', 11 * 60);
    const tiny = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
    const tinyApp = createApp(tiny, () => clock);
    const send = async (path: string, token?: string, body?: unknown) => (await tinyApp.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body ?? {}),
    })).json() as any;
    try {
      const { token } = await send('/api/auth/login', undefined, { email: 'staff.cobble@example.test', password: DEMO_PASSWORD });
      await send('/api/staff/queue', token, { name: 'Rui', serviceId: 1 });
      const { rows: [rui] } = await db.query(`SELECT id FROM queue_entries WHERE name = 'Rui'`);
      assert.deepEqual(await send(`/api/staff/queue/${rui.id}/start`, token), { ok: true });
    } finally {
      await tiny.end();
    }
  });

  test('loyalty card shows stamps toward the next reward', async () => {
    const res = await call('GET', '/api/me/loyalty', ava);
    assert.equal(res.body.cardSize, 8);
    assert.equal(res.body.onCard, res.body.stamps % 8);
  });
});
