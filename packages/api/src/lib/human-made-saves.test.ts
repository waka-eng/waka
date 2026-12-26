/**
 * A SAVE IS MADE BY ITS PERSON, ONE AT A TIME (goal `the-week-comes-home`,
 * "What has to be true", assumption 1: never a save the person did not
 * deliberately make). Every place the API creates a row in `inspirations` is
 * listed here with the act behind it. A new place fails this test until it is
 * added with its act, which is the moment to ask whether a person chose it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 *
 * NOT ENFORCED HERE: a capture key (`read_capture`) may post a save for its
 * person through the same route a press uses. The key is made by the person
 * and each call names one save, but no press per item is proven.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const MADE_BY: Record<string, string> = {
  'routes/inspirations-capture.ts': 'the save press (and the share door and capture keys, one save a call)',
  'lib/moment-notes.ts': 'a mark the student presses in their own note',
  'routes/inspirations-deleted.ts': 'the person restoring a save they deleted',
  'routes/principles.ts': 'words the person typed as a principle, kept as a save instead',
};
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name))
    : /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [join(dir, entry.name)] : []);
}

it('every place a save is created is listed with the act behind it', () => {
  const creates = /\.insert\(\s*inspirations\s*\)|INSERT\s+INTO\s+"?inspirations"?[\s(]/i;
  const found = files(SRC).filter((file) => creates.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort();
  expect(found).toEqual(Object.keys(MADE_BY).sort());
});

it('no scheduled or queued job creates a save', () => {
  const found = files(join(SRC, 'queue')).filter((file) => /insert\(\s*inspirations\s*\)/.test(readFileSync(file, 'utf8')));
  expect(found).toEqual([]);
});
