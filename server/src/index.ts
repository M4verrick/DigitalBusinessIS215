import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { now } from './clock.ts';
import { connect, migrate } from './db.ts';
import { seed } from './seed.ts';

const db = connect();
await migrate(db);
const { rows } = await db.query('SELECT count(*)::int AS n FROM outlets');
if (rows[0].n === 0) {
  await seed(db, now());
  console.log('Empty database: loaded demo data.');
}

const port = Number(process.env.PORT ?? 8092);
serve({ fetch: createApp(db, now).fetch, port, hostname: '0.0.0.0' }, () =>
  console.log(`API listening on port ${port}${process.env.SALON_CLOCK ? `, clock pinned to ${process.env.SALON_CLOCK}` : ''}`));
