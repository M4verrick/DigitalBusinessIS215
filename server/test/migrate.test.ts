import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { connect, migrate } from '../src/db.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL; these tests wipe that database.');
const db = connect(process.env.TEST_DATABASE_URL);
after(() => db.end());

test('a database made by the first release upgrades in place and keeps its bookings', async () => {
  const { rows: [{ name }] } = await db.query('SELECT current_database() AS name');
  assert.equal(name, 'salon_test');
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.query(readFileSync(new URL('./schema-v1.sql', import.meta.url), 'utf8'));
  await db.query(`
    INSERT INTO outlets (name, address, area) VALUES ('O', 'A', 'R');
    INSERT INTO users (email, name, password_hash, role) VALUES ('a@example.test', 'A', 'x:y', 'customer');
    INSERT INTO services (name, category, duration_min, price_cents, senior_price_cents) VALUES ('Trim', 'Haircut', 30, 100, 100);
    INSERT INTO stylists (outlet_id, name, level) VALUES (1, 'S', 'stylist');
    INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents)
      VALUES (1, 1, 1, '2030-01-08T10:00+08', '2030-01-08T10:30+08', 100);
    INSERT INTO queue_entries (outlet_id, name, service_id) VALUES (1, 'Kai', 1);`);

  await migrate(db);
  await migrate(db); // starting the API again must also work

  assert.equal((await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n, 1);
  await db.query(`INSERT INTO bookings (queue_entry_id, stylist_id, service_id, starts_at, ends_at, price_cents, style, shade)
    VALUES (1, 1, 1, '2030-01-08T11:00+08', '2030-01-08T11:30+08', 100, 'Bob', '{"name":"Plum"}')`);
  await assert.rejects(db.query(`INSERT INTO bookings (stylist_id, service_id, starts_at, ends_at, price_cents)
    VALUES (1, 1, '2030-01-08T12:00+08', '2030-01-08T12:30+08', 100)`), /bookings_customer_or_walk_in/);
  await assert.rejects(db.query(`INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents)
    VALUES (1, 1, 1, '2030-01-08T10:15+08', '2030-01-08T10:45+08', 100)`), (err: any) => err.code === '23P01');
  await db.query(`INSERT INTO loyalty_redemptions (user_id, outlet_id, booking_id) VALUES (1, 1, 1)`);
});
