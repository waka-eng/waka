/**
 * What is real before a cohort arrives (goal `the-week-comes-home`, task B1):
 * active people, who holds three active signals, saves per week, the
 * embedding space they read in, and the rows the room era left. Read-only;
 * no env file is loaded; counts only, no save's words and no ids.
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts [--to 2026-12-23]
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts --mission <cohort group id> [--to ...]
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts --moments [--cohort <cohort group id>] [--to ...]
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts --assumptions <cohort group id>
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/cohort-baseline.ts --outcomes <cohort group id>
 *
 * `--outcomes` prints the program's outcomes report for one cohort: counts
 * of students only, and no figure about fewer than five.
 * `--assumptions` prints the four things that have to be true (goal doc,
 * "What has to be true") for one cohort, as far as each is recorded: counts
 * only, and no count of fewer than five people. With `--to`, the reads at
 * weeks 1, 4 and 12 after the cohort's end are those due by that day.
 * `--mission` prints the mission measure for one cohort instead (counts only).
 * `--moments` prints what the moment after a save came to, per person (saves
 * before and after their first link, outcomes, links shown and opened); with
 * `--cohort`, sums over that cohort's members only, and nothing under the floor.
 */
import { parseArgs } from 'node:util';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';

import { readAssumptions, renderAssumptions } from '../src/lib/cohort-assumptions.js';
import { readOutcomesReport, renderOutcomesReport } from '../src/lib/outcomes-report.js';
import { readCohortBaseline, readCohortMission, readSaveMoments, renderCohortBaseline, renderCohortMission, renderSaveMoments } from '../src/lib/cohort-baseline.js';

const { values } = parseArgs({ options: { to: { type: 'string' }, mission: { type: 'string' }, assumptions: { type: 'string' }, outcomes: { type: 'string' }, moments: { type: 'boolean' }, cohort: { type: 'string' }, help: { type: 'boolean' } } });
if (values.help) {
  console.log('cohort-baseline [--to YYYY-MM-DD] [--mission <cohort group id>] [--assumptions <cohort group id>] [--outcomes <cohort group id>] [--moments [--cohort <cohort group id>]]\nRequires explicit DB_CONNECTION_URL. Read-only connection. Prints counts only.');
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error('Set DB_CONNECTION_URL explicitly; no env file is loaded');
  const now = values.to ? new Date(`${values.to}T00:00:00Z`) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error('--to must be YYYY-MM-DD');
  if (values.cohort !== undefined && (!values.moments || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.cohort))) throw new Error('--cohort goes with --moments and takes a cohort group id (uuid)');
  if (values.mission !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.mission)) throw new Error('--mission takes a cohort group id (uuid)');
  if (values.assumptions !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.assumptions)) throw new Error('--assumptions takes a cohort group id (uuid)');
  if (values.outcomes !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.outcomes)) throw new Error('--outcomes takes a cohort group id (uuid)');
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  try {
    const db = drizzle(client);
    process.stdout.write(values.assumptions
      ? renderAssumptions(await readAssumptions(db, values.assumptions, now), now)
      : values.outcomes
      ? renderOutcomesReport(await readOutcomesReport(db, values.outcomes), now)
      : values.moments
      ? renderSaveMoments(await readSaveMoments(db, now, { groupId: values.cohort }), now)
      : values.mission
      ? renderCohortMission(await readCohortMission(db, values.mission, now), now)
      : renderCohortBaseline(await readCohortBaseline(db, now), now));
  } finally {
    await client.end();
  }
}
