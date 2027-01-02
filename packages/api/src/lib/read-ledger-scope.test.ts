/**
 * WHO MAY NAME THE READ LEDGER, AND WHICH DOORS STAND BEHIND IT (goal
 * `the-week-comes-home`, "What has to be true", assumption 4: WAKA can be
 * paid for without selling the people in it). A path that breaks one of
 * these fails here until somebody reads it:
 *
 *   - THE LEDGER IS THE PERSON'S. Only the files listed here name the table:
 *     its one writer, the person's own export and the counts-only reader. No
 *     route file names it, so nobody is served a line.
 *   - APPEND-ONLY. No code rewrites or deletes a line.
 *   - EVERY COHORT ROUTE STANDS BEHIND THE DOOR. The cohort router mounts
 *     `readLedger` on every path, after the session is known and before any
 *     route; the one cohort route under `/api/inspirations` mounts it on its
 *     own path. Every route of the file is listed here as naming another
 *     person (and so in `READ_DOORS`) or not; a new route fails until it is
 *     listed, and `routes/read-ledger.db.test.ts` calls every one of them
 *     and checks the lines against what was actually served.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 *
 * NOT ENFORCED HERE: a route file other than `cohorts.ts` that served one
 * person's data to another would not pass this door. `organizer-reads.test.ts`
 * fails when another route file checks for an organizer; the rest of the API
 * serves a session its own profile.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

import { ADMIN_READ_DOORS, LIST_READ_DOORS, READ_DOORS } from './read-ledger.js';

const SRC = fileURLToPath(new URL('..', import.meta.url));
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name))
    : /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [join(dir, entry.name)] : []);
}
const naming = (shape: RegExp) => files(SRC).filter((file) => shape.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort();

/** Every file that may name the ledger's table. */
const LEDGER_NAMED_BY: Record<string, string> = {
  'db/schema-read-ledger.ts': 'the table',
  'lib/read-ledger.ts': 'the one writer',
  'lib/profile-export.ts': 'the person\'s own data export',
  'lib/cohort-assumptions.ts': 'counts only, with the small-number floor',
};
const LEDGER = /group_read_ledger|groupReadLedger/;

/** Every cohort route whose answer holds nobody but the asker (their own things, a schedule, a count, or nothing). */
const NO_OTHER_PERSON = [
  'GET /join/:code', 'POST /join/:code/decline', 'GET /', 'POST /', 'POST /join', 'POST /:groupId/leave',
  'GET /:groupId/moments', 'PUT /:groupId/moments',
  'POST /:groupId/moments/:momentId/recording', 'POST /:groupId/moments/:momentId/recording/arrived', 'POST /:groupId/moments/:momentId/recording/transcript', 'DELETE /:groupId/moments/:momentId/recording',
  'GET /:groupId/week-reading', 'GET /:groupId/week-reading/offer', 'POST /:groupId/week-reading', 'PUT /:groupId/week-reading/:readingId/answer',
  'GET /:groupId/tonight', 'PUT /:groupId/tonight/:lineId/answer',
  'POST /:groupId/pod-steps', 'GET /:groupId/reading-totals', 'GET /:groupId/meeting-totals', 'GET /:groupId/outcomes', 'GET /:groupId/month-on', 'POST /:groupId/meetings',
  'GET /:id/groups/:groupId', 'PUT /:id/groups/:groupId', 'DELETE /:id/groups/:groupId',
  /* the week's teams, buses and tours: the list, one's own choice from it, and totals under the floor */
  'GET /:groupId/groupings', 'PUT /:groupId/groupings', 'PUT /:groupId/groupings/mine', 'GET /:groupId/grouping-totals',
  /* putting one's own principle in the cohort and taking it out answer with a yes or a no and nobody (principles-find-people, phase 5) */
  'PUT /:groupId/principles/:principleId', 'DELETE /:groupId/principles/:principleId',
  /* cohort shared-list authoring: counts-only (heldBack floor) or writes, never any person's id or words (goal broadcast-lists, phase 2) */
  'GET /:groupId/lists', 'POST /:groupId/lists', 'PUT /:groupId/lists/:listId', 'POST /:groupId/lists/:listId/publish', 'POST /:groupId/lists/:listId/archive',
];

/** Every admin-cohort route whose answer holds counts or writes only, never another person's id or name. */
const ADMIN_NO_OTHER_PERSON = [
  'PUT /:groupId/join-link', // whether the link is open, of the program itself
  'GET /',
  'POST /',
  'POST /broadcast',
  'GET /broadcast/sources',
  'GET /broadcast/tiro/workspaces',
  'GET /broadcast/tiro/recordings',
  'POST /broadcast/extract',
  'DELETE /:groupId/members/:profileId',
  'GET /:groupId/lists',
  'POST /:groupId/lists',
  'PUT /:groupId/lists/:listId',
  'POST /:groupId/lists/:listId/publish',
  'POST /:groupId/lists/:listId/archive',
];

/** Every shared-list reader route whose answer holds no other person's id or name. */
const LIST_NO_OTHER_PERSON = [
  'GET /',
  'GET /items',
  'GET /lines',
  'PUT /items/:itemId/dismiss',
  'DELETE /items/:itemId/dismiss',
  'PUT /:id/opened',
  'PUT /:id/cue-dismissed',
];

it('only the listed files name the ledger, and no route file does', () => {
  const found = naming(LEDGER).filter((file) => file !== 'db/index.ts');
  expect(found).toEqual(Object.keys(LEDGER_NAMED_BY).sort());
  expect(found.filter((file) => file.startsWith('routes/'))).toEqual([]);
});

it('no code rewrites or deletes a line of the ledger', () => {
  expect(naming(/\.(update|delete)\(\s*groupReadLedger\s*\)|(UPDATE|DELETE\s+FROM)\s+"?group_read_ledger"?/i)).toEqual([]);
});

it('every cohort route is listed as naming another person or not, and the ones that do are doors of the ledger', () => {
  const source = readFileSync(join(SRC, 'routes/cohorts.ts'), 'utf8');
  const declared = [...source.matchAll(/routes\.(get|put|post|delete|patch)\('([^']+)'/g)].map((match) => `${match[1]!.toUpperCase()} ${match[2]}`);
  expect([...declared].sort()).toEqual([...Object.keys(READ_DOORS), ...NO_OTHER_PERSON].sort());
  expect(Object.keys(READ_DOORS).filter((route) => NO_OTHER_PERSON.includes(route))).toEqual([]);
});

it('the door stands in front of every cohort route: mounted on every path of the cohort router before any route, and on the one path under a save', () => {
  const source = readFileSync(join(SRC, 'routes/cohorts.ts'), 'utf8');
  const [cohort, placement] = source.split('export function createCohortPlacementRoutes');
  const everywhere = cohort!.indexOf("routes.use('*', readLedger(");
  expect(everywhere).toBeGreaterThan(0);
  expect(everywhere).toBeGreaterThan(cohort!.lastIndexOf('humanSessionsOnly(c, next)'));
  expect(everywhere).toBeLessThan(cohort!.search(/routes\.(get|put|post|delete|patch)\('/));
  /* under `/api/inspirations` the router shares its mount with others, so the door is on the doors' own paths */
  const underSave = Object.keys(READ_DOORS).map((route) => route.split(' ')[1]!).filter((path) => placement!.includes(`'${path}'`));
  expect(underSave).toEqual(['/:id/who-else']);
  for (const path of underSave) expect(placement).toContain(`routes.use('${path}', readLedger(`);
  /* and nothing else in the API mounts or writes it */
  expect(naming(/\breadLedger\s*\(|\bnoteReads\s*\(/)).toEqual(['lib/read-ledger.ts', 'routes/admin-cohorts.ts', 'routes/cohorts.ts', 'routes/lists.ts']);
});

it('every shared-list route is listed as naming another person or not, and stands behind readLedger', () => {
  const source = readFileSync(join(SRC, 'routes/lists.ts'), 'utf8');
  const declared = [...source.matchAll(/routes\.(get|put|post|delete|patch)\('([^']+)'/g)].map(
    (match) => `${match[1]!.toUpperCase()} ${match[2]}`,
  );
  expect([...declared].sort()).toEqual([...Object.keys(LIST_READ_DOORS), ...LIST_NO_OTHER_PERSON].sort());
  expect(Object.keys(LIST_READ_DOORS).filter((route) => LIST_NO_OTHER_PERSON.includes(route))).toEqual([]);
  const mounted = source.indexOf('readLedger({');
  expect(mounted).toBeGreaterThan(source.indexOf("routes.use('*', humanSessionsOnly)"));
  expect(mounted).toBeLessThan(source.search(/routes\.(get|put|post|delete|patch)\('/));
});

it('every admin-cohort route is listed as naming another person or not, and stands behind readLedger', () => {
  const source = readFileSync(join(SRC, 'routes/admin-cohorts.ts'), 'utf8');
  const extractSource = readFileSync(join(SRC, 'routes/admin-broadcast-extract.ts'), 'utf8');
  const declared = [
    ...[...source.matchAll(/routes\.(get|put|post|delete|patch)\('([^']+)'/g)].map(
      (match) => `${match[1]!.toUpperCase()} ${match[2]}`,
    ),
    ...[...extractSource.matchAll(/routes\.(get|put|post|delete|patch)\('([^']+)'/g)].map(
      (match) => `${match[1]!.toUpperCase()} /broadcast${match[2]}`,
    ),
  ];
  expect([...declared].sort()).toEqual([...Object.keys(ADMIN_READ_DOORS), ...ADMIN_NO_OTHER_PERSON].sort());
  expect(Object.keys(ADMIN_READ_DOORS).filter((route) => ADMIN_NO_OTHER_PERSON.includes(route))).toEqual([]);
  const mounted = source.indexOf('readLedger({');
  expect(mounted).toBeGreaterThan(source.indexOf("routes.use('*', adminAuthorization)"));
  expect(mounted).toBeLessThan(source.search(/routes\.(get|put|post|delete|patch)\('/));
  expect(source.indexOf("routes.route(\n    '/broadcast'")).toBeGreaterThan(mounted);
});
