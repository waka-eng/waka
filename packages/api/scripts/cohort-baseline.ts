/**
 * What is real before a cohort arrives (goal `the-week-comes-home`, task B1):
 * active people, who holds three active signals, saves per week, the
 * embedding space they read in, and the rows the room era left. Read-only;
 * no env file is loaded; counts only, no save's words and no ids.
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts [--to 2026-12-23]
 */
import { parseArgs } from 'node:util';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';

import { readCohortBaseline, renderCohortBaseline } from '../src/lib/cohort-baseline.js';

const { values } = parseArgs({ options: { to: { type: 'string' }, help: { type: 'boolean' } } });
if (values.help) {
  console.log('cohort-baseline [--to YYYY-MM-DD]\nRequires explicit DB_CONNECTION_URL. Read-only connection. Prints counts only.');
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error('Set DB_CONNECTION_URL explicitly; no env file is loaded');
  const now = values.to ? new Date(`${values.to}T00:00:00Z`) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error('--to must be YYYY-MM-DD');
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  try {
    process.stdout.write(renderCohortBaseline(await readCohortBaseline(drizzle(client), now), now));
  } finally {
    await client.end();
  }
}
