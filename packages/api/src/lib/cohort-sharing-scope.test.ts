/**
 * WHO PLACES A SAVE, WHO TAKES ONE OUT, AND WHO MAY READ THE RECORD OF IT
 * (goal `the-week-comes-home`, "What has to be true", assumption 2: people
 * will share what they want when they control who sees it). A path that
 * breaks one of these rules fails here until somebody reads it:
 *
 *   - NEVER A SAVE VISIBLE BY DEFAULT. A save enters a cohort only through
 *     `placeInCohort`, and every caller of it is listed with the act of the
 *     student behind it. A new caller, or another insert into
 *     `group_inspirations`, fails until it is listed.
 *   - EVERY WAY OUT IS WRITTEN DOWN. Every file that removes a placement is
 *     listed and must call the record in the same file. A save deleted
 *     outright (the cascade) is written down by the delete door.
 *   - THE RECORD IS THE STUDENT'S. Only the files listed here name the
 *     record's tables: its one writer, the person's own export, and the
 *     counts-only reader. No route file names them, so no classmate and no
 *     organizer is served a row.
 *   - APPEND-ONLY. No code rewrites or deletes a line.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 *
 * NOT ENFORCED HERE: a row removed by a cascade this file does not know of
 * (a group deleted with its members) leaves no take-out line; its lines go
 * with the group. The payloads and the SQL are held in
 * `routes/cohort-sharing-record.db.test.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name))
    : /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [join(dir, entry.name)] : []);
}
const naming = (shape: RegExp) => files(SRC).filter((file) => shape.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort();

/** Every caller of `placeInCohort`, and the student's act behind it. */
const PLACED_BY: Record<string, string> = {
  'lib/cohorts.ts': 'defines it',
  'routes/cohorts.ts': 'the student turns "In the cohort" on for one save',
  'lib/moment-notes.ts': 'the student marks a line in a talk with "In the cohort" on',
};
/** Every file that removes a placement, and why the save came out. */
const TAKEN_OUT_BY: Record<string, string> = {
  'lib/cohorts.ts': 'the student takes one out (chosen), or leaves the cohort (left)',
  'lib/group-departure.ts': 'the student erases their account, or an unproven setup is taken back (left)',
};
/** Every file that may name the record's tables. */
const RECORD_READ_BY: Record<string, string> = {
  'db/schema-cohort-sharing.ts': 'the tables',
  'lib/cohort-sharing-record.ts': 'the one writer',
  'lib/profile-export.ts': 'the person\'s own data export',
  'lib/cohort-assumptions.ts': 'counts only, with the small-number floor',
};
const RECORD = /group_placement_events|groupPlacementEvents|who_else_first_shown|whoElseFirstShown|group_tallies|groupTallies/;

it('a save enters a cohort only through a listed act of its owner', () => {
  expect(naming(/\bplaceInCohort\s*\(/)).toEqual(Object.keys(PLACED_BY).sort());
  expect(naming(/\.insert\(\s*groupInspirations\s*\)|INSERT\s+INTO\s+"?group_inspirations"?/i)).toEqual(['lib/cohorts.ts']);
  /* and nothing queued or scheduled places one */
  expect(files(join(SRC, 'queue')).filter((file) => /placeInCohort|groupInspirations/.test(readFileSync(file, 'utf8')))).toEqual([]);
});

/* What comes from outside WAKA is private, whatever the address says (2026-12-29). A share with
   `?to=cohort`, cohorts on, is sent for real in `routes/share-door.db.test.ts`: it places nothing
   and saves privately. Here, that the door has nothing to place one with, and reads no address. */
it('the share door can put nothing in a cohort, and reads nothing its address says', () => {
  for (const file of ['routes/share-door.ts', 'lib/share-door.ts']) {
    const source = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source, file).not.toMatch(/placeInCohort|groupInspirations|group_inspirations|createCohort\w*Routes|visibility/);
    expect(source, file).not.toMatch(/\.(query|queries|param|url|path)\b|searchParams/);
  }
  const told = readFileSync(join(SRC, 'routes/share-door.db.test.ts'), 'utf8');
  expect(told).toContain("it('?to=cohort, cohorts on, a program and a talk under way: nothing is placed, and it is saved privately'");
});

it('every file that removes a placement is listed and writes it down', () => {
  const removes = naming(/\.delete\(\s*groupInspirations\s*\)|DELETE\s+FROM\s+"?group_inspirations"?/i);
  expect(removes).toEqual(Object.keys(TAKEN_OUT_BY).sort());
  for (const file of removes) {
    const source = readFileSync(join(SRC, file), 'utf8');
    const deletes = source.match(/\.delete\(\s*groupInspirations\s*\)/g)?.length ?? 0;
    expect(source.match(/await recordTakenOut\(/g)?.length ?? 0, file).toBe(deletes);
  }
  /* the one door that deletes a save writes down that it left its cohorts, before the row goes */
  expect(naming(/\.delete\(\s*inspirations\s*\)/)).toEqual(['routes/inspirations-editing.ts']);
  const door = readFileSync(join(SRC, 'routes/inspirations-editing.ts'), 'utf8');
  expect(door.indexOf('await recordSaveDeleted(')).toBeGreaterThan(0);
  expect(door.indexOf('await recordSaveDeleted(')).toBeLessThan(door.search(/\.delete\(\s*inspirations\s*\)/));
});

it('only the listed files name the record, and no route file does', () => {
  const found = naming(RECORD).filter((file) => file !== 'db/index.ts');
  expect(found).toEqual(Object.keys(RECORD_READ_BY).sort());
  expect(found.filter((file) => file.startsWith('routes/'))).toEqual([]);
});

it('no code rewrites or deletes a line of the record', () => {
  expect(naming(/\.(update|delete)\(\s*(groupPlacementEvents|whoElseFirstShown)\s*\)|(UPDATE|DELETE\s+FROM)\s+"?(group_placement_events|who_else_first_shown)"?/i)).toEqual([]);
});
