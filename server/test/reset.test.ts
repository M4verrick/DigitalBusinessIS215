import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resetDatabase } from '../src/seed.ts';

test('the test reset refuses to wipe any database but the one named', async () => {
  const sent: string[] = [];
  const db = { query: async (sql: string) => (sent.push(sql), { rows: [{ name: 'salon' }] }) };
  await assert.rejects(resetDatabase(db as any, 'salon_test'), /Refusing to wipe database "salon"/);
  assert.ok(!sent.some((sql) => sql.includes('DROP')));
});
