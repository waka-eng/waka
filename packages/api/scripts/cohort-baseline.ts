/**
 * What is real before a cohort arrives (goal `the-week-comes-home`, task B1):
 * active people, who holds three active signals, saves per week, the
 * embedding space they read in, and the rows the room era left. Read-only;
 * no env file is loaded; counts only, no save's words and no ids.
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts [--to 2026-12-23]
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts --mission <cohort group id> [--to ...]
 *
 * `--mission` prints the mission measure for one cohort instead (counts only).
 */
import { parseArgs } from 'node:util';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';

import { readCohortBaseline, readCohortMission, renderCohortBaseline, renderCohortMission } from '../src/lib/cohort-baseline.js';

const { values } = parseArgs({ options: { to: { type: 'string' }, mission: { type: 'string' }, help: { type: 'boolean' } } });
if (values.help) {
  console.log('cohort-baseline [--to YYYY-MM-DD] [--mission <cohort group id>]\nRequires explicit DB_CONNECTION_URL. Read-only connection. Prints counts only.');
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error('Set DB_CONNECTION_URL explicitly; no env file is loaded');
  const now = values.to ? new Date(`${values.to}T00:00:00Z`) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error('--to must be YYYY-MM-DD');
  if (values.mission !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.mission)) throw new Error('--mission takes a cohort group id (uuid)');
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  try {
    const db = drizzle(client);
    process.stdout.write(values.mission
      ? renderCohortMission(await readCohortMission(db, values.mission, now), now)
      : renderCohortBaseline(await readCohortBaseline(db, now), now));
  } finally {
    await client.end();
  }
}
