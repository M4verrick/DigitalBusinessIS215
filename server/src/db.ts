import { readFileSync } from 'node:fs';
import pg from 'pg';

export type Db = pg.Pool;

export function connect(url = process.env.DATABASE_URL): Db {
  if (!url) throw new Error('DATABASE_URL is not set');
  return new pg.Pool({ connectionString: url, max: 10 });
}

export async function migrate(db: Db): Promise<void> {
  await db.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
}

// Runs `fn` inside one transaction and rolls back if it throws.
export async function inTransaction<T>(db: Db, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
