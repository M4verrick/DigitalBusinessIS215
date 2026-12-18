// Demo data: an invented salon brand with invented outlets, people and prices.
// Run directly with `node src/seed.ts` to wipe the database and reseed it.
import { LOYALTY_CARD_SIZE } from './app.ts';
import { hashPassword } from './auth.ts';
import { freeSlots } from './availability.ts';
import { now } from './clock.ts';
import { connect, migrate, type Db } from './db.ts';
import { fromLocal, toLocal, weekdayOf } from './time.ts';

export const DEMO_PASSWORD = 'salon-demo-1';

const outlets = [
  { name: 'Mirrorline Lantern Walk', address: '12 Lantern Walk, #02-14', area: 'Riverside' },
  { name: 'Mirrorline Cobble Lane', address: '3 Cobble Lane', area: 'Old Market' },
  { name: 'Mirrorline Pier Road', address: '88 Pier Road, #01-03', area: 'Harbourfront' },
];

// [name, category, minutes, stylist price, senior price] in whole dollars.
const services: [string, string, number, number, number][] = [
  ['Express trim', 'Haircut', 30, 22, 30],
  ['Cut and style', 'Haircut', 45, 36, 48],
  ['Restyle consultation and cut', 'Haircut', 60, 52, 68],
  ['Root touch-up colour', 'Colouring', 60, 70, 88],
  ['Full colour', 'Colouring', 90, 110, 135],
  ['Highlights', 'Colouring', 120, 150, 180],
  ['Scalp and repair treatment', 'Treatment', 45, 45, 55],
  ['Soft perm', 'Perming', 120, 140, 170],
];

// [outlet index, name, level, weekdays (0 = Sunday), start hour, end hour]
const stylists: [number, string, 'stylist' | 'senior', number[], number, number][] = [
  [0, 'Ren Okafor', 'senior', [1, 2, 3, 4, 5], 10, 19],
  [0, 'Mei Tan', 'stylist', [0, 3, 4, 5, 6], 11, 20],
  [0, 'Jules Varga', 'stylist', [0, 1, 2, 6], 9, 18],
  [1, 'Aria Lindqvist', 'senior', [2, 3, 4, 5, 6], 10, 19],
  [1, 'Theo Mensah', 'stylist', [0, 1, 2, 3, 6], 10, 19],
  [2, 'Noor Haddad', 'senior', [0, 1, 4, 5, 6], 11, 20],
  [2, 'Sam Ito', 'stylist', [1, 2, 3, 4, 5], 9, 18],
];

export async function seed(db: Db, at = now()): Promise<void> {
  const password = hashPassword(DEMO_PASSWORD);
  const outletIds: number[] = [];
  for (const o of outlets) {
    const { rows } = await db.query('INSERT INTO outlets (name, address, area) VALUES ($1, $2, $3) RETURNING id', [o.name, o.address, o.area]);
    outletIds.push(rows[0].id);
  }
  const serviceIds: number[] = [];
  for (const [name, category, minutes, price, senior] of services) {
    const { rows } = await db.query(
      'INSERT INTO services (name, category, duration_min, price_cents, senior_price_cents) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [name, category, minutes, price * 100, senior * 100],
    );
    serviceIds.push(rows[0].id);
  }
  const stylistIds: number[] = [];
  for (const [outlet, name, level, days, from, to] of stylists) {
    const { rows } = await db.query('INSERT INTO stylists (outlet_id, name, level) VALUES ($1, $2, $3) RETURNING id', [outletIds[outlet], name, level]);
    stylistIds.push(rows[0].id);
    for (const day of days) {
      await db.query('INSERT INTO working_hours VALUES ($1, $2, $3, $4)', [rows[0].id, day, from * 60, to * 60]);
    }
  }

  const user = async (email: string, name: string, role: string, outletId: number | null) => {
    const { rows } = await db.query(
      'INSERT INTO users (email, name, password_hash, role, outlet_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [email, name, password, role, outletId],
    );
    return rows[0].id as number;
  };
  const ava = await user('ava@example.test', 'Ava Chen', 'customer', null);
  const ben = await user('ben@example.test', 'Ben Hartley', 'customer', null);
  const cleo = await user('cleo@example.test', 'Cleo Ramos', 'customer', null);
  await user('staff.lantern@example.test', 'Lantern Walk Front Desk', 'staff', outletIds[0]);
  await user('staff.cobble@example.test', 'Cobble Lane Front Desk', 'staff', outletIds[1]);
  await user('staff.pier@example.test', 'Pier Road Front Desk', 'staff', outletIds[2]);

  // A few upcoming bookings at Lantern Walk, today if anyone is still working, else tomorrow.
  const today = toLocal(at);
  const tomorrow = toLocal(new Date(at.getTime() + 86400_000)).date;
  const copper = { name: 'Copper', hex: '#b5562b', strength: 60 };
  // [customer, stylist, service, style, shade]
  const plan: [number, number, number, string | null, object | null][] = [
    [ava, 0, 1, 'Long layers', null], [ben, 1, 0, null, null], [ben, 2, 0, null, null], [cleo, 1, 4, null, copper],
  ];
  for (const [customer, stylistIndex, serviceIndex, style, shade] of plan) {
    const [, , level, , from, to] = stylists[stylistIndex];
    const [, , minutes, price, senior] = services[serviceIndex];
    for (const day of [today.date, tomorrow]) {
      const shift = stylists[stylistIndex][3].includes(weekdayOf(day)) ? { start: from * 60, end: to * 60 } : undefined;
      const { rows: busy } = await db.query(
        `SELECT starts_at, ends_at FROM bookings WHERE stylist_id = $1 AND starts_at >= $2 AND starts_at < $3`,
        [stylistIds[stylistIndex], fromLocal(day, 0), fromLocal(day, 1440)],
      );
      const busyMinutes = busy.map((b) => ({ start: toLocal(b.starts_at).minute, end: toLocal(b.ends_at).minute }));
      const slot = freeSlots(shift, busyMinutes, minutes, day === today.date ? today.minute + 60 : 0)[0];
      if (slot === undefined) continue;
      await db.query(
        `INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents, style, shade)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [customer, stylistIds[stylistIndex], serviceIds[serviceIndex], fromLocal(day, slot), fromLocal(day, slot + minutes),
          (level === 'senior' ? senior : price) * 100, style, shade],
      );
      break;
    }
  }

  // Two walk-ins already waiting at Lantern Walk.
  await db.query(`INSERT INTO queue_entries (outlet_id, name, service_id, joined_at) VALUES ($1, 'Kai', $2, $3), ($1, 'Lou', $4, $3)`,
    [outletIds[0], serviceIds[0], at, serviceIds[1]]);

  // Past visits, each with its stamp: two on Ava's card, a full card for Ben.
  const pastVisits = async (customer: number, count: number, every: number, stylist: number) => {
    for (let i = 1; i <= count; i++) {
      const start = new Date(at.getTime() - i * every * 86400_000);
      const { rows } = await db.query(
        `INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents, status)
         VALUES ($1, $2, $3, $4, $5, 3600, 'completed') RETURNING id`,
        [customer, stylistIds[stylist], serviceIds[1], start, new Date(start.getTime() + 45 * 60000)],
      );
      await db.query('INSERT INTO loyalty_stamps (user_id, booking_id) VALUES ($1, $2)', [customer, rows[0].id]);
    }
  };
  await pastVisits(ava, 2, 30, 1);
  await pastVisits(ben, LOYALTY_CARD_SIZE, 21, 2);
}

// Drops every table, but only in the database named, so a test run or a mistyped URL can
// never wipe the wrong one.
export async function resetDatabase(db: Db, onlyIf: string): Promise<void> {
  const { rows: [{ name }] } = await db.query('SELECT current_database() AS name');
  if (name !== onlyIf) throw new Error(`Refusing to wipe database "${name}": expected "${onlyIf}".`);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(db);
}

// `node src/seed.ts` reseeds the demo database; `node src/seed.ts salon_test` the test one.
if (import.meta.main) {
  const db = connect();
  await resetDatabase(db, process.argv[2] ?? 'salon');
  await seed(db, now());
  console.log(`Seeded demo data. Demo password for every demo account: ${DEMO_PASSWORD}`);
  await db.end();
}
