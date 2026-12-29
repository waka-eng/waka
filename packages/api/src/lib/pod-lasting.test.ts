/**
 * WHAT STAYS OF A POD: the two comparisons made at approval, and who may
 * name the record (goal `the-week-comes-home`, "What has to be true",
 * assumption 3: groups formed this way last without living in the same
 * place).
 *
 *   - CITIES ARE COMPARED IN A NORMAL FORM, and only "same", "different" or
 *     "not said" comes out: never the city.
 *   - A POD'S ORIGIN READS BOTH-SIDED PAIRS ONLY. The writer is handed pairs
 *     who both said "keep talking" and names no table an answer lives in, so
 *     one person's "not now" or one-sided yes cannot reach the record.
 *   - NOBODY IS SERVED THE RECORD. Only the files listed here name its
 *     table; no route file does.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions, and the
 * source read off disk. The rows are held in `routes/pod-lasting.db.test.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

import { citiesOf, cityKey, originOf } from './pod-lasting.js';

const SRC = fileURLToPath(new URL('..', import.meta.url));
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name))
    : /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [join(dir, entry.name)] : []);
}
const naming = (shape: RegExp) => files(SRC).filter((file) => shape.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort();

it('one city written two ways is one city', () => {
  for (const same of [['Seoul', '서울', ' seoul ', '서울시', '서울특별시', 'Seoul, Korea', 'SEOUL (Gangnam)'], ['부산', 'Busan', '부산광역시', 'Busan City'], ['San Francisco', 'SF', 'san-francisco'], ['Pangyo', '  pangyo']]) {
    expect(new Set(same.map(cityKey)).size, same.join(' / ')).toBe(1);
  }
  expect(cityKey('서울')).not.toBe(cityKey('부산'));
  expect(cityKey('Suwon')).not.toBe(cityKey('Seoul'));
  for (const nothing of [null, undefined, '', '   ', ', Korea']) expect(cityKey(nothing)).toBeNull();
});

it('same, different, or not enough said to tell; never the city', () => {
  expect(citiesOf(['Seoul', '서울시', '서울'])).toBe('same');
  expect(citiesOf(['Seoul', 'Busan', null])).toBe('different');
  expect(citiesOf(['Seoul', '부산'])).toBe('different');
  /* one member did not say: it cannot be called the same city */
  expect(citiesOf(['Seoul', '서울', null])).toBe('not_said');
  expect(citiesOf([null, null])).toBe('not_said');
  expect(citiesOf(['Seoul'])).toBe('not_said');
  expect(citiesOf([])).toBe('not_said');
});

it('a pod is "mutual" only when two of ITS members both said keep talking', () => {
  expect(originOf(['a', 'b', 'c'], [['a', 'b']])).toBe('mutual');
  /* a pair with one of them outside the pod is not this pod's */
  expect(originOf(['a', 'c', 'd'], [['a', 'b']])).toBe('shared_saves');
  expect(originOf(['a', 'b'], [])).toBe('shared_saves');
});

it('the writer reads no answer: it is handed both-sided pairs, and names no table an answer or a save lives in', () => {
  const writer = readFileSync(join(SRC, 'lib/pod-lasting.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(writer).not.toMatch(/cohort_meeting_answers|cohortMeetingAnswers|cohort_meetings|inspirations|pod_opt_ins|podOptIns|profiles|profile_id/);
  /* and the approval hands it nothing but those pairs */
  const approval = readFileSync(join(SRC, 'lib/pods.ts'), 'utf8');
  expect(approval).toMatch(/origin: originOf\(chosen, await readMutualPairs\(/);
  const pairs = readFileSync(join(SRC, 'lib/meetings.ts'), 'utf8');
  expect(pairs.slice(pairs.indexOf('export async function readMutualPairs'), pairs.indexOf('export async function readMeetingTotals'))).toMatch(/a\.answer = 'keep_talking'\) = 2/);
});

it('only the listed files name the record, no route file does, and it is written in three places', () => {
  const found = naming(/pod_lasting|podLasting/).filter((file) => file !== 'db/index.ts');
  /* the table, the two counts-only readers (each with the floor), and the one writer */
  expect(found).toEqual(['db/schema-pods.ts', 'lib/cohort-assumptions.ts', 'lib/outcomes-report.ts', 'lib/pod-lasting.ts', 'lib/profile-export.ts']);
  /* the export names it once, to say why it is left out of a person's file, and never reads it (2026-12-29) */
  expect(readFileSync(join(SRC, 'lib/profile-export.ts'), 'utf8').match(/pod_lasting|\S*podLasting.*?"[^"]+"/g)).toEqual(['podLasting: "about a pod, no person in it"']);
  expect(naming(/\brecordPodFormed\s*\(/)).toEqual(['lib/pod-lasting.ts', 'lib/pods.ts']);
  expect(naming(/\brecordPodStepAnswer\s*\(/)).toEqual(['lib/pod-lasting.ts', 'lib/pod-steps.ts']);
  expect(naming(/\brecordPodStepWritten\s*\(/)).toEqual(['lib/pod-lasting.ts', 'lib/pod-steps.ts']);
});
