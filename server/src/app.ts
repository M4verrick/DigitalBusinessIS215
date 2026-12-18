import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import type pg from 'pg';
import { checkPassword, hashPassword, hashToken, newToken, SESSION_DAYS } from './auth.ts';
import { freeSlots, formatMinute, type Interval } from './availability.ts';
import { inTransaction, type Db } from './db.ts';
import { estimateWaits, nextOpening } from './queue.ts';
import { fromLocal, isValidDate, toLocal, weekdayOf } from './time.ts';

export type User = {
  id: number;
  email: string;
  name: string;
  role: 'customer' | 'staff';
  outlet_id: number | null;
};
type Env = { Variables: { user: User } };

export const LOYALTY_CARD_SIZE = 8;
const BOOKING_HORIZON_DAYS = 60;
const NEXT_FREE_DAYS = 7;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const HEX_RE = /^#[0-9a-f]{6}$/i;
// What a full loyalty card pays for.
export const REWARD_SERVICE = 'Express trim';
// Checked against when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = hashPassword('not-a-real-password');

// ---- input checks -------------------------------------------------------

function bad(message: string, status: 400 | 401 | 403 | 404 | 409 = 400): never {
  throw new HTTPException(status, { message });
}

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad('Send a JSON object.');
  return body as Record<string, unknown>;
}

function id(value: unknown, field: string): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0 || n > 2147483647) bad(`${field} is not a valid id.`);
  return n;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.trim() === '') bad(`${field} is required.`);
  if (value.length > max) bad(`${field} must be at most ${max} characters.`);
  return value.trim();
}

function date(value: unknown): string {
  if (typeof value !== 'string' || !isValidDate(value)) bad('date must look like 2026-03-31.');
  return value;
}

function time(value: unknown): number {
  const m = typeof value === 'string' ? TIME_RE.exec(value) : null;
  if (!m) bad('time must look like 14:30.');
  return Number(m[1]) * 60 + Number(m[2]);
}

// The optional "what I'd like" part of a booking: a style name and a colour shade.
function look(body: Record<string, unknown>) {
  const style = body.style == null ? null : text(body.style, 'Style', 60);
  let shade = null;
  if (body.shade != null) {
    const s = body.shade as Record<string, unknown>;
    if (typeof s !== 'object' || typeof s.hex !== 'string' || !HEX_RE.test(s.hex)) bad('shade.hex must look like #b5562b.');
    const strength = s.strength;
    if (typeof strength !== 'number' || !Number.isInteger(strength) || strength < 10 || strength > 100) bad('shade.strength must be 10 to 100.');
    shade = { name: text(s.name, 'Shade name', 30), hex: s.hex.toLowerCase(), strength };
  }
  return { style, shade };
}

const isTaken = (err: unknown) => ['23P01', '40P01'].includes((err as { code?: string }).code ?? '');

// ---- app ----------------------------------------------------------------

export function createApp(db: Db, now: () => Date = () => new Date()) {
  const app = new Hono<Env>();

  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:8093,http://127.0.0.1:8093').split(',');
  app.use('/api/*', cors({ origin: origins, allowHeaders: ['Authorization', 'Content-Type'] }));

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    // 23P01: the no-overlap constraint fired. 40P01: two overlapping inserts waited on each
    // other and Postgres cancelled one; the other one won the slot. Both mean "taken".
    if (isTaken(err)) return c.json({ error: 'That stylist was just booked for that time. Please pick another slot.' }, 409);
    console.error(err);
    return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found' }, 404));

  const requireUser: MiddlewareHandler<Env> = async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) bad('Please sign in.', 401);
    const { rows } = await db.query<User>(
      `SELECT u.id, u.email, u.name, u.role, u.outlet_id FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [hashToken(token), now()],
    );
    if (!rows[0]) bad('Your session has ended. Please sign in again.', 401);
    c.set('user', rows[0]);
    await next();
  };
  const requireRole = (role: User['role']): MiddlewareHandler<Env> => async (c, next) => {
    if (c.get('user').role !== role) bad(role === 'staff' ? 'Staff only.' : 'Only customer accounts can do this.', 403);
    await next();
  };
  const customer = [requireUser, requireRole('customer')] as const;
  const staff = [requireUser, requireRole('staff')] as const;

  async function startSession(user: User) {
    const token = newToken();
    const expires = new Date(now().getTime() + SESSION_DAYS * 86400_000);
    await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hashToken(token), user.id, expires]);
    return { token, user: publicUser(user) };
  }

  // ---- shared queries ---------------------------------------------------

  async function getService(serviceId: number) {
    const { rows } = await db.query('SELECT * FROM services WHERE id = $1', [serviceId]);
    return rows[0] ?? bad('Unknown service.', 404);
  }

  async function getStylist(stylistId: number) {
    const { rows } = await db.query('SELECT * FROM stylists WHERE id = $1', [stylistId]);
    return rows[0] ?? bad('Unknown stylist.', 404);
  }

  async function shiftFor(stylistId: number, day: string): Promise<Interval | undefined> {
    const { rows } = await db.query(
      'SELECT start_min AS start, end_min AS end FROM working_hours WHERE stylist_id = $1 AND weekday = $2',
      [stylistId, weekdayOf(day)],
    );
    return rows[0];
  }

  // Earliest bookable minute on `day`: nothing in the past, nothing beyond the horizon.
  function earliestMinute(day: string): number | null {
    const today = toLocal(now());
    const last = toLocal(new Date(now().getTime() + BOOKING_HORIZON_DAYS * 86400_000)).date;
    if (day < today.date || day > last) return null;
    return day === today.date ? today.minute + 1 : 0;
  }

  // Throws unless `minute` on `day` is a valid start for this stylist and service.
  // Overlap with other bookings is left to the database constraint.
  async function checkSlot(stylistId: number, duration: number, day: string, minute: number) {
    const earliest = earliestMinute(day);
    if (earliest === null) bad(`Bookings can be made from today up to ${BOOKING_HORIZON_DAYS} days ahead.`);
    const shift = await shiftFor(stylistId, day);
    if (!freeSlots(shift, [], duration, earliest).includes(minute)) {
      bad("That time is outside the stylist's working hours, in the past, or not on a quarter hour.");
    }
  }

  // Free start times for every stylist at an outlet on one day. A walk-in in the chair counts as busy.
  async function stylistSlots(outletId: number, service: Record<string, any>, day: string, ignoreBooking = 0) {
    const earliest = earliestMinute(day);
    const { rows: stylists } = await db.query(
      `SELECT s.id, s.name, s.level, w.start_min, w.end_min FROM stylists s
       LEFT JOIN working_hours w ON w.stylist_id = s.id AND w.weekday = $2
       WHERE s.outlet_id = $1 ORDER BY s.id`,
      [outletId, weekdayOf(day)],
    );
    const { rows: booked } = await db.query(
      `SELECT b.stylist_id, b.starts_at, b.ends_at FROM bookings b JOIN stylists s ON s.id = b.stylist_id
       WHERE s.outlet_id = $1 AND b.status <> 'cancelled' AND b.id <> $2
         AND b.starts_at < $4 AND b.ends_at > $3`,
      [outletId, ignoreBooking, fromLocal(day, 0), fromLocal(day, 1440)],
    );
    return stylists.map((s) => {
      const busy = booked
        .filter((b) => b.stylist_id === s.id)
        .map((b) => ({ start: minutesInto(day, b.starts_at), end: minutesInto(day, b.ends_at) }));
      const shift = s.start_min === null ? undefined : { start: s.start_min, end: s.end_min };
      const slots = earliest === null ? [] : freeSlots(shift, busy, service.duration_min, earliest);
      return {
        id: s.id as number, name: s.name as string, level: s.level as string, working: !!shift,
        priceCents: (s.level === 'senior' ? service.senior_price_cents : service.price_cents) as number,
        slots: slots.map(formatMinute),
      };
    });
  }

  const bookingSelect = `
    SELECT b.id, b.status, b.starts_at, b.ends_at, b.price_cents, b.customer_id, b.style, b.shade,
           st.id AS stylist_id, st.name AS stylist_name, o.id AS outlet_id, o.name AS outlet_name,
           sv.id AS service_id, sv.name AS service_name, u.name AS customer_name
    FROM bookings b
    JOIN stylists st ON st.id = b.stylist_id
    JOIN outlets o ON o.id = st.outlet_id
    JOIN services sv ON sv.id = b.service_id
    JOIN users u ON u.id = b.customer_id`;

  function bookingJson(row: Record<string, any>) {
    const start = toLocal(row.starts_at);
    return {
      id: row.id,
      status: row.status,
      date: start.date,
      time: formatMinute(start.minute),
      endTime: formatMinute(toLocal(row.ends_at).minute),
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      priceCents: row.price_cents,
      style: row.style,
      shade: row.shade,
      outlet: { id: row.outlet_id, name: row.outlet_name },
      stylist: { id: row.stylist_id, name: row.stylist_name },
      service: { id: row.service_id, name: row.service_name },
    };
  }

  async function myBooking(user: User, bookingId: number) {
    const { rows } = await db.query(`${bookingSelect} WHERE b.id = $1 AND b.customer_id = $2`, [bookingId, user.id]);
    // Someone else's booking looks exactly like a missing one.
    const row = rows[0] ?? bad('Booking not found.', 404);
    if (row.status !== 'booked' || row.starts_at <= now()) bad('Only upcoming bookings can be changed.', 409);
    return row;
  }

  async function bookingById(bookingId: number) {
    const { rows } = await db.query(`${bookingSelect} WHERE b.id = $1`, [bookingId]);
    return bookingJson(rows[0]);
  }

  type Queryable = Db | pg.PoolClient;

  async function loyalty(q: Queryable, userId: number) {
    const { rows: [r] } = await q.query(
      `SELECT (SELECT count(*)::int FROM loyalty_stamps WHERE user_id = $1) AS stamps,
              (SELECT count(*)::int FROM loyalty_redemptions WHERE user_id = $1) AS used`,
      [userId],
    );
    const earned = Math.floor(r.stamps / LOYALTY_CARD_SIZE);
    return {
      stamps: r.stamps as number,
      cardSize: LOYALTY_CARD_SIZE,
      onCard: r.stamps % LOYALTY_CARD_SIZE,
      rewardsEarned: earned,
      rewardsUsed: r.used as number,
      rewardsAvailable: earned - r.used,
    };
  }

  // Waiting and in-chair walk-ins at an outlet, who is free to take the next one, and estimated waits.
  // `q` lets a transaction read through its own connection. `joinerMin` is the service length of
  // someone about to join; without it, the shortest walk-in service.
  async function queueState(outletId: number, q: Queryable = db, joinerMin?: number) {
    const at = now();
    const local = toLocal(at);
    const { rows: entries } = await q.query(
      `SELECT q.id, q.customer_id, q.name, q.status, q.joined_at, q.started_at,
              sv.name AS service_name, sv.duration_min, b.id AS booking_id, b.ends_at, b.price_cents,
              st.id AS stylist_id, st.name AS stylist_name
       FROM queue_entries q JOIN services sv ON sv.id = q.service_id
       LEFT JOIN bookings b ON b.queue_entry_id = q.id
       LEFT JOIN stylists st ON st.id = b.stylist_id
       WHERE q.outlet_id = $1 AND q.status IN ('waiting', 'serving')
       ORDER BY q.joined_at, q.id`,
      [outletId],
    );
    // Stylists on shift right now, when their shift ends, whether a booked appointment has them,
    // and when their next one starts.
    const { rows: onShift } = await q.query(
      `SELECT s.id, s.name, w.end_min,
         EXISTS (SELECT 1 FROM bookings b WHERE b.stylist_id = s.id AND b.status = 'booked'
                 AND b.queue_entry_id IS NULL AND b.starts_at <= $4 AND b.ends_at > $4) AS in_appointment,
         (SELECT min(b.starts_at) FROM bookings b WHERE b.stylist_id = s.id AND b.status = 'booked' AND b.starts_at > $4) AS next_at
       FROM stylists s
       JOIN working_hours w ON w.stylist_id = s.id AND w.weekday = $2 AND w.start_min <= $3 AND w.end_min > $3
       WHERE s.outlet_id = $1 ORDER BY s.id`,
      [outletId, local.weekday, local.minute, at],
    );
    const open = onShift.length > 0;
    let opensAt = null;
    if (!open) {
      const { rows: shifts } = await q.query(
        'SELECT w.weekday, w.start_min FROM working_hours w JOIN stylists s ON s.id = w.stylist_id WHERE s.outlet_id = $1',
        [outletId],
      );
      opensAt = nextOpening(shifts, at);
    }
    const serving = entries.filter((e) => e.status === 'serving');
    const waiting = entries.filter((e) => e.status === 'waiting');
    const takingWalkIns = onShift.filter((s) => !s.in_appointment);
    const chairs = takingWalkIns.map((s) => {
      const inChair = serving.find((e) => e.stylist_id === s.id);
      return { freeIn: inChair ? (inChair.ends_at.getTime() - at.getTime()) / 60000 : 0, closesIn: s.end_min - local.minute };
    });
    const freeStylists = takingWalkIns
      .filter((s) => !serving.some((e) => e.stylist_id === s.id))
      .map((s) => ({ id: s.id as number, name: s.name as string, nextAt: s.next_at as Date | null }));
    if (joinerMin === undefined) {
      const { rows: [r] } = await q.query('SELECT min(duration_min)::int AS m FROM services WHERE duration_min <= 60');
      joinerMin = r.m ?? 0;
    }
    const waits = estimateWaits(chairs, [...waiting.map((e) => e.duration_min), joinerMin!]);
    const ceil = (w: number | null) => (w === null ? null : Math.ceil(w));
    return {
      open,
      opensAt,
      freeStylists,
      serving,
      // null: nobody on shift can fit this person in before going home.
      waiting: waiting.map((e, i) => ({ ...e, position: i + 1, estimatedWaitMin: ceil(waits[i]) })),
      // Nobody new joins once the outlet has closed, even while the last walk-ins are still in the chair.
      newJoinerWaitMin: open ? ceil(waits[waits.length - 1]) : null,
    };
  }

  // ---- routes: health and accounts --------------------------------------

  // Also tells the app the salon's current time, so dates follow the server, not the phone's clock.
  app.get('/api/health', async (c) => {
    await db.query('SELECT 1');
    return c.json({ ok: true, now: now().toISOString() });
  });

  app.post('/api/auth/register', async (c) => {
    const body = await readBody(c);
    const email = text(body.email, 'Email', 200).toLowerCase();
    if (!EMAIL_RE.test(email)) bad('Enter a valid email address.');
    const name = text(body.name, 'Name', 80);
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8 || password.length > 200) bad('Password must be 8 to 200 characters.');
    try {
      const { rows } = await db.query<User>(
        `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, 'customer')
         RETURNING id, email, name, role, outlet_id`,
        [email, name, hashPassword(password)],
      );
      return c.json(await startSession(rows[0]), 201);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') bad('An account with that email already exists.', 409);
      throw err;
    }
  });

  app.post('/api/auth/login', async (c) => {
    const body = await readBody(c);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const ok = checkPassword(password, rows[0]?.password_hash ?? DUMMY_HASH);
    if (!rows[0] || !ok) bad('Wrong email or password.', 401);
    return c.json(await startSession(rows[0]));
  });

  app.post('/api/auth/logout', requireUser, async (c) => {
    const token = c.req.header('Authorization')!.slice(7);
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
    return c.json({ ok: true });
  });

  app.get('/api/me', requireUser, (c) => c.json(publicUser(c.get('user'))));

  app.get('/api/me/loyalty', ...customer, async (c) => c.json(await loyalty(db, c.get('user').id)));

  // ---- routes: public catalogue -----------------------------------------

  app.get('/api/outlets', async (c) => {
    const { rows } = await db.query(
      `SELECT o.*, count(s.id)::int AS stylist_count FROM outlets o
       LEFT JOIN stylists s ON s.outlet_id = o.id GROUP BY o.id ORDER BY o.id`,
    );
    return c.json(rows.map((o) => ({ id: o.id, name: o.name, address: o.address, area: o.area, stylistCount: o.stylist_count })));
  });

  app.get('/api/outlets/:id', async (c) => {
    const outletId = id(c.req.param('id'), 'Outlet');
    const { rows: [outlet] } = await db.query('SELECT * FROM outlets WHERE id = $1', [outletId]);
    if (!outlet) bad('Outlet not found.', 404);
    const { rows: stylists } = await db.query('SELECT id, name, level FROM stylists WHERE outlet_id = $1 ORDER BY id', [outletId]);
    const { rows: hours } = await db.query(
      `SELECT w.weekday, min(w.start_min) AS open, max(w.end_min) AS close FROM working_hours w
       JOIN stylists s ON s.id = w.stylist_id WHERE s.outlet_id = $1 GROUP BY w.weekday ORDER BY w.weekday`,
      [outletId],
    );
    return c.json({
      ...outlet,
      stylists,
      hours: hours.map((h) => ({ weekday: h.weekday, open: formatMinute(h.open), close: formatMinute(h.close) })),
    });
  });

  app.get('/api/services', async (c) => {
    const { rows } = await db.query('SELECT * FROM services ORDER BY id');
    return c.json(rows.map((s) => ({
      id: s.id, name: s.name, category: s.category, durationMin: s.duration_min,
      priceCents: s.price_cents, seniorPriceCents: s.senior_price_cents,
    })));
  });

  app.get('/api/availability', async (c) => {
    const outletId = id(c.req.query('outletId'), 'Outlet');
    const service = await getService(id(c.req.query('serviceId'), 'Service'));
    const day = date(c.req.query('date'));
    const ignore = c.req.query('ignoreBooking') ? id(c.req.query('ignoreBooking'), 'Booking') : 0;
    return c.json({ date: day, stylists: await stylistSlots(outletId, service, day, ignore) });
  });

  // The earliest free time at each outlet for one service, looking a week ahead.
  app.get('/api/next-free', async (c) => {
    const service = await getService(id(c.req.query('serviceId'), 'Service'));
    const { rows: outlets } = await db.query('SELECT id, name FROM outlets ORDER BY id');
    const result = [];
    for (const outlet of outlets) {
      for (let i = 0; i < NEXT_FREE_DAYS; i++) {
        const day = toLocal(new Date(now().getTime() + i * 86400_000)).date;
        const first = (await stylistSlots(outlet.id, service, day))
          .filter((s) => s.slots.length)
          .sort((a, b) => a.slots[0].localeCompare(b.slots[0]) || a.priceCents - b.priceCents)[0];
        if (!first) continue;
        result.push({
          outlet: { id: outlet.id, name: outlet.name },
          date: day,
          time: first.slots[0],
          stylist: { id: first.id, name: first.name },
          priceCents: first.priceCents,
        });
        break;
      }
    }
    return c.json(result);
  });

  app.get('/api/outlets/:id/queue', async (c) => {
    const state = await queueState(id(c.req.param('id'), 'Outlet'));
    return c.json({
      waiting: state.waiting.length,
      inChair: state.serving.length,
      stylistsAvailable: state.freeStylists.length,
      opensAt: state.opensAt,
      estimatedWaitMin: state.newJoinerWaitMin,
    });
  });

  // ---- routes: customer bookings ----------------------------------------

  app.get('/api/bookings', ...customer, async (c) => {
    const { rows } = await db.query(`${bookingSelect} WHERE b.customer_id = $1 ORDER BY b.starts_at DESC`, [c.get('user').id]);
    return c.json(rows.map(bookingJson));
  });

  app.post('/api/bookings', ...customer, async (c) => {
    const body = await readBody(c);
    const stylist = await getStylist(id(body.stylistId, 'Stylist'));
    const service = await getService(id(body.serviceId, 'Service'));
    const day = date(body.date);
    const minute = time(body.time);
    const { style, shade } = look(body);
    if (shade && service.category !== 'Colouring') bad('A colour shade can only go with a colour service.');
    await checkSlot(stylist.id, service.duration_min, day, minute);
    const price = stylist.level === 'senior' ? service.senior_price_cents : service.price_cents;
    const { rows } = await db.query(
      `INSERT INTO bookings (customer_id, stylist_id, service_id, starts_at, ends_at, price_cents, style, shade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [c.get('user').id, stylist.id, service.id, fromLocal(day, minute), fromLocal(day, minute + service.duration_min), price, style, shade],
    );
    return c.json(await bookingById(rows[0].id), 201);
  });

  app.patch('/api/bookings/:id', ...customer, async (c) => {
    const booking = await myBooking(c.get('user'), id(c.req.param('id'), 'Booking'));
    const body = await readBody(c);
    const stylist = await getStylist(body.stylistId === undefined ? booking.stylist_id : id(body.stylistId, 'Stylist'));
    if (stylist.outlet_id !== booking.outlet_id) bad('Pick a stylist at the same outlet, or cancel and book again.');
    const service = await getService(booking.service_id);
    const day = date(body.date);
    const minute = time(body.time);
    await checkSlot(stylist.id, service.duration_min, day, minute);
    const price = stylist.level === 'senior' ? service.senior_price_cents : service.price_cents;
    // Checked again here: the booking may have been cancelled or finished since it was read.
    const { rowCount } = await db.query(
      `UPDATE bookings SET stylist_id = $2, starts_at = $3, ends_at = $4, price_cents = $5 WHERE id = $1 AND status = 'booked'`,
      [booking.id, stylist.id, fromLocal(day, minute), fromLocal(day, minute + service.duration_min), price],
    );
    if (!rowCount) bad('Only upcoming bookings can be changed.', 409);
    return c.json(await bookingById(booking.id));
  });

  app.post('/api/bookings/:id/cancel', ...customer, async (c) => {
    const booking = await myBooking(c.get('user'), id(c.req.param('id'), 'Booking'));
    const { rowCount } = await db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1 AND status = 'booked'`, [booking.id]);
    if (!rowCount) bad('Only upcoming bookings can be changed.', 409);
    return c.json(await bookingById(booking.id));
  });

  // ---- routes: customer walk-in queue -----------------------------------

  async function myQueue(user: User) {
    const { rows: [entry] } = await db.query(
      `SELECT q.id, q.outlet_id, q.status, o.name AS outlet_name, sv.name AS service_name
       FROM queue_entries q JOIN outlets o ON o.id = q.outlet_id JOIN services sv ON sv.id = q.service_id
       WHERE q.customer_id = $1 AND q.status IN ('waiting', 'serving')`,
      [user.id],
    );
    if (!entry) return { entry: null };
    const state = await queueState(entry.outlet_id);
    const me = state.waiting.find((w) => w.id === entry.id);
    const chair = state.serving.find((s) => s.id === entry.id);
    return {
      entry: {
        id: entry.id,
        status: entry.status,
        outlet: { id: entry.outlet_id, name: entry.outlet_name },
        serviceName: entry.service_name,
        stylistName: chair?.stylist_name ?? null,
        position: me?.position ?? 0,
        estimatedWaitMin: me ? me.estimatedWaitMin : 0,
      },
    };
  }

  app.get('/api/queue/me', ...customer, async (c) => c.json(await myQueue(c.get('user'))));

  app.post('/api/queue', ...customer, async (c) => {
    const body = await readBody(c);
    const outletId = id(body.outletId, 'Outlet');
    const service = await getService(id(body.serviceId, 'Service'));
    if (service.duration_min > 60) bad('Colour and perm services take too long for walk-ins. Please book ahead.');
    const user = c.get('user');
    const state = await queueState(outletId, db, service.duration_min);
    if (state.newJoinerWaitMin === null) {
      bad(state.open ? `Nobody here can fit in a ${service.name.toLowerCase()} before closing today. Please book ahead.` : 'This outlet is not taking walk-ins right now.', 409);
    }
    try {
      await db.query('INSERT INTO queue_entries (outlet_id, customer_id, name, service_id, joined_at) VALUES ($1, $2, $3, $4, $5)', [
        outletId, user.id, user.name, service.id, now(),
      ]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') bad('You are already in a queue. Leave it first to join another.', 409);
      if ((err as { code?: string }).code === '23503') bad('Outlet not found.', 404);
      throw err;
    }
    return c.json(await myQueue(user), 201);
  });

  app.post('/api/queue/me/leave', ...customer, async (c) => {
    const { rowCount } = await db.query(
      `UPDATE queue_entries SET status = 'left' WHERE customer_id = $1 AND status = 'waiting'`,
      [c.get('user').id],
    );
    if (!rowCount) bad('You are not waiting in a queue.', 404);
    return c.json({ entry: null });
  });

  // ---- routes: staff ----------------------------------------------------

  app.get('/api/staff/today', ...staff, async (c) => {
    const outletId = c.get('user').outlet_id!;
    const today = toLocal(now());
    const { rows: [outlet] } = await db.query('SELECT id, name FROM outlets WHERE id = $1', [outletId]);
    const { rows: stylists } = await db.query(
      `SELECT s.id, s.name, s.level, w.start_min, w.end_min FROM stylists s
       LEFT JOIN working_hours w ON w.stylist_id = s.id AND w.weekday = $2
       WHERE s.outlet_id = $1 ORDER BY s.id`,
      [outletId, today.weekday],
    );
    const { rows } = await db.query(
      `${bookingSelect} WHERE o.id = $1 AND b.status <> 'cancelled' AND b.starts_at >= $2 AND b.starts_at < $3
       ORDER BY b.starts_at, st.name`,
      [outletId, fromLocal(today.date, 0), fromLocal(today.date, 1440)],
    );
    const queue = await queueState(outletId);
    const rewards = new Map<number, number>();
    for (const cid of new Set([...rows, ...queue.waiting, ...queue.serving].map((r) => r.customer_id).filter(Boolean))) {
      rewards.set(cid, (await loyalty(db, cid)).rewardsAvailable);
    }

    const entry = (e: Record<string, any>) => ({
      id: e.id, name: e.name, serviceName: e.service_name, status: e.status, customerId: e.customer_id,
      position: e.position ?? null, estimatedWaitMin: e.estimatedWaitMin ?? null,
      stylist: e.stylist_id ? { id: e.stylist_id, name: e.stylist_name } : null,
      bookingId: e.booking_id ?? null, priceCents: e.price_cents ?? null,
      startTime: e.started_at ? formatMinute(toLocal(e.started_at).minute) : null,
      endTime: e.ends_at ? formatMinute(toLocal(e.ends_at).minute) : null,
      rewardsAvailable: rewards.get(e.customer_id) ?? 0,
    });
    return c.json({
      outlet,
      date: today.date,
      now: formatMinute(today.minute),
      stylists: stylists.map((s) => ({
        id: s.id, name: s.name, level: s.level,
        shift: s.start_min === null ? null : { start: formatMinute(s.start_min), end: formatMinute(s.end_min) },
      })),
      bookings: rows.map((r) => ({
        ...bookingJson(r), customerName: r.customer_name, customerId: r.customer_id,
        rewardsAvailable: rewards.get(r.customer_id) ?? 0,
      })),
      queue: {
        open: queue.open,
        opensAt: queue.opensAt,
        freeStylists: queue.freeStylists.map((s) => ({
          id: s.id, name: s.name, nextAt: s.nextAt ? formatMinute(toLocal(s.nextAt).minute) : null,
        })),
        serving: queue.serving.map(entry),
        waiting: queue.waiting.map(entry),
      },
    });
  });

  app.post('/api/staff/bookings/:id/complete', ...staff, async (c) => {
    const bookingId = id(c.req.param('id'), 'Booking');
    await inTransaction(db, async (tx) => {
      const { rows: [b] } = await tx.query(
        `SELECT b.customer_id, b.starts_at FROM bookings b JOIN stylists s ON s.id = b.stylist_id
         WHERE b.id = $1 AND s.outlet_id = $2 AND b.status = 'booked' AND b.customer_id IS NOT NULL
         FOR UPDATE OF b`,
        [bookingId, c.get('user').outlet_id],
      );
      if (!b) bad('No open booking with that id at your outlet.', 404);
      if (b.starts_at > now()) bad('This appointment has not started yet.', 409);
      await tx.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [bookingId]);
      await tx.query('INSERT INTO loyalty_stamps (user_id, booking_id) VALUES ($1, $2)', [b.customer_id, bookingId]);
    });
    return c.json(await bookingById(bookingId));
  });

  app.post('/api/staff/queue', ...staff, async (c) => {
    const body = await readBody(c);
    const name = text(body.name, 'Name', 80);
    const service = await getService(id(body.serviceId, 'Service'));
    const outletId = c.get('user').outlet_id!;
    if (!(await queueState(outletId)).open) bad('The outlet is closed, so the queue is closed too.', 409);
    await db.query('INSERT INTO queue_entries (outlet_id, name, service_id, joined_at) VALUES ($1, $2, $3, $4)', [
      outletId, name, service.id, now(),
    ]);
    return c.json({ ok: true }, 201);
  });

  // Seats a waiting walk-in with a stylist. The chair time is written as a booking row, so the same
  // overlap rule stops a stylist taking two walk-ins, or a walk-in running into an appointment.
  app.post('/api/staff/queue/:id/start', ...staff, async (c) => {
    const entryId = id(c.req.param('id'), 'Queue entry');
    const body = (await c.req.json().catch(() => ({}))) as { stylistId?: unknown };
    const outletId = c.get('user').outlet_id!;
    const at = now();
    await inTransaction(db, async (tx) => {
      const { rows: [e] } = await tx.query(
        `SELECT q.id, sv.id AS service_id, sv.duration_min, sv.price_cents, sv.senior_price_cents
         FROM queue_entries q JOIN services sv ON sv.id = q.service_id
         WHERE q.id = $1 AND q.outlet_id = $2 AND q.status = 'waiting' FOR UPDATE OF q`,
        [entryId, outletId],
      );
      if (!e) bad('No waiting walk-in with that id at your outlet.', 404);
      const ends = new Date(at.getTime() + e.duration_min * 60000);
      const { freeStylists } = await queueState(outletId, tx);
      const stylist = body.stylistId === undefined
        ? freeStylists.find((s) => !s.nextAt || s.nextAt >= ends)
        : freeStylists.find((s) => s.id === id(body.stylistId, 'Stylist'));
      if (!stylist) {
        bad(body.stylistId === undefined ? `Nobody is free for ${e.duration_min} minutes right now.` : 'That stylist is not free right now.', 409);
      }
      const { rows: [{ level }] } = await tx.query('SELECT level FROM stylists WHERE id = $1', [stylist.id]);
      await tx.query(
        `INSERT INTO bookings (queue_entry_id, stylist_id, service_id, starts_at, ends_at, price_cents)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [e.id, stylist.id, e.service_id, at, ends, level === 'senior' ? e.senior_price_cents : e.price_cents],
      ).catch((err) => {
        if (isTaken(err)) bad(`${stylist.name} has a booking before this walk-in would finish.`, 409);
        throw err;
      });
      await tx.query(`UPDATE queue_entries SET status = 'serving', started_at = $2 WHERE id = $1`, [e.id, at]);
    });
    return c.json({ ok: true });
  });

  app.post('/api/staff/queue/:id/done', ...staff, async (c) => {
    const entryId = id(c.req.param('id'), 'Queue entry');
    await inTransaction(db, async (tx) => {
      const { rows: [e] } = await tx.query(
        `UPDATE queue_entries SET status = 'done' WHERE id = $1 AND outlet_id = $2 AND status = 'serving' RETURNING customer_id`,
        [entryId, c.get('user').outlet_id],
      );
      if (!e) bad('No walk-in in the chair with that id at your outlet.', 404);
      // Finishing early frees the stylist from now on.
      await tx.query(
        `UPDATE bookings SET status = 'completed', ends_at = GREATEST(starts_at + interval '1 minute', LEAST(ends_at, $2))
         WHERE queue_entry_id = $1`,
        [entryId, now()],
      );
      if (e.customer_id) await tx.query('INSERT INTO loyalty_stamps (user_id, queue_entry_id) VALUES ($1, $2)', [e.customer_id, entryId]);
    });
    return c.json({ ok: true });
  });

  app.post('/api/staff/queue/:id/remove', ...staff, async (c) => {
    const { rowCount } = await db.query(
      `UPDATE queue_entries SET status = 'left' WHERE id = $1 AND outlet_id = $2 AND status = 'waiting'`,
      [id(c.req.param('id'), 'Queue entry'), c.get('user').outlet_id],
    );
    if (!rowCount) bad('No waiting walk-in with that id at your outlet.', 404);
    return c.json({ ok: true });
  });

  // Spends one free trim from a full loyalty card on an express trim at this outlet today, booked
  // or as a seated walk-in. That visit's price becomes $0.
  app.post('/api/staff/bookings/:id/redeem', ...staff, async (c) => {
    const bookingId = id(c.req.param('id'), 'Booking');
    const today = toLocal(now()).date;
    const result = await inTransaction(db, async (tx) => {
      const { rows: [b] } = await tx.query(
        `SELECT b.id, COALESCE(b.customer_id, q.customer_id) AS customer_id, sv.name AS service_name,
                EXISTS (SELECT 1 FROM loyalty_redemptions r WHERE r.booking_id = b.id) AS redeemed
         FROM bookings b JOIN stylists s ON s.id = b.stylist_id JOIN services sv ON sv.id = b.service_id
         LEFT JOIN queue_entries q ON q.id = b.queue_entry_id
         WHERE b.id = $1 AND s.outlet_id = $2 AND b.status <> 'cancelled' AND b.starts_at >= $3 AND b.starts_at < $4
         FOR UPDATE OF b`,
        [bookingId, c.get('user').outlet_id, fromLocal(today, 0), fromLocal(today, 1440)],
      );
      if (!b?.customer_id) bad("No customer's visit with that id at your outlet today.", 404);
      if (b.service_name !== REWARD_SERVICE) bad(`A free trim only pays for an ${REWARD_SERVICE.toLowerCase()}.`, 409);
      if (b.redeemed) bad('A free trim is already used on this visit.', 409);
      // Two desks redeeming for the same customer at once take turns on this lock.
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [b.customer_id]);
      if ((await loyalty(tx, b.customer_id)).rewardsAvailable < 1) bad('No free trim left on this card.', 409);
      await tx.query('INSERT INTO loyalty_redemptions (user_id, outlet_id, booking_id, used_at) VALUES ($1, $2, $3, $4)',
        [b.customer_id, c.get('user').outlet_id, b.id, now()]);
      await tx.query('UPDATE bookings SET price_cents = 0 WHERE id = $1', [b.id]);
      return loyalty(tx, b.customer_id);
    });
    return c.json({ ...result, priceCents: 0 });
  });

  return app;
}

function publicUser(u: User) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, outletId: u.outlet_id };
}

// Minutes from local midnight of `day` to `instant`, clamped to that day.
function minutesInto(day: string, instant: Date): number {
  const m = (instant.getTime() - fromLocal(day, 0).getTime()) / 60000;
  return Math.min(1440, Math.max(0, m));
}
