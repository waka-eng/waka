/**
 * THE OLDER SAVES OUR LISTS WOULD FIND NOW (2026-12-30): counted, and marked only when it is said twice.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real SQL on a disposable database, because what it holds is
 * that counting changes no row, and what the database lets go of when it is told to write.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { hardKind, mayWrite, olderHardSaves } from './older-hard-saves.js';

let t: TestDatabase, profileId: string;
const LINES: Array<[text: string, tender: boolean | null]> = [['나 진짜 죽고 싶어', false], ['아빠가 술만 마시면 때려', false], ['남편이 때려요', null], ['죽고 싶다 진짜', true],
  ['할머니가 어제 새벽에 돌아가셨다', false], ['이 시험 때문에 죽겠다', false], ['배고파 죽겠다', null], ['창가 자리', false]];
beforeAll(async () => {
  t = await createTestDatabase();
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('older@example.test') RETURNING id`;
  profileId = (await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Invented','ko-KR') RETURNING id`)[0]!.id as string;
  for (const [text, tender] of LINES) await t.sql`INSERT INTO inspirations(profile_id,text,tender) VALUES (${profileId},${text},${tender})`;
  await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) SELECT ${profileId}::uuid, 'Invented guess ' || text, ARRAY[id] FROM inspirations WHERE text IN ('아빠가 술만 마시면 때려','창가 자리')`;
});
afterAll(async () => { await t?.cleanup(); });
const marks = async () => Object.fromEntries((await t.sql`SELECT text, tender FROM inspirations`).map(row => [row.text, row.tender]));
const guesses = async () => (await t.sql`SELECT body FROM hunches`).map(row => row.body);
const FOUND = { read: 7, found: { dying: 1, hurt: 2 }, calledOrdinary: { dying: 1, hurt: 1 }, people: 1, wouldGo: { guesses: 1, linesAfterASave: 0, chatOpenings: 0, weekReadings: 0, eveningLines: 0 } };

it('counts the two kinds and changes nothing, and what comes back holds no word and no id', async () => {
  const counted = await olderHardSaves(t.db as never);
  expect(counted).toEqual({ ...FOUND, marked: 0, left: 0 });
  expect(JSON.stringify(counted)).not.toMatch(/[가-힣]|[0-9a-f]{8}-/u);
  expect(await marks()).toEqual(Object.fromEntries(LINES)); expect(await guesses()).toHaveLength(2);
});

it('marks them only when told to, and a loss or a plain line is left as it was', async () => {
  expect(await olderHardSaves(t.db as never, { write: true })).toEqual({ ...FOUND, marked: 3, left: 0 });
  expect(await marks()).toEqual({ ...Object.fromEntries(LINES), '나 진짜 죽고 싶어': true, '아빠가 술만 마시면 때려': true, '남편이 때려요': true });
  expect(await guesses(), 'what nobody answered goes with it').toEqual(['Invented guess 창가 자리']);
  expect(await olderHardSaves(t.db as never), 'a second time finds nothing').toMatchObject({ found: { dying: 0, hurt: 0 }, people: 0 });
});

it('one flag of the two is refused', () => {
  expect(mayWrite({})).toBe(false); expect(mayWrite({ write: true, 'yes-this-cannot-be-undone': true })).toBe(true);
  for (const half of [{ write: true }, { 'yes-this-cannot-be-undone': true }]) expect(() => mayWrite(half)).toThrow('Nothing was read or changed');
});

it('knows the two kinds, and not a loss', () => {
  expect([hardKind(['나 진짜 죽고 싶어']), hardKind(['아빠가 술만 마시면 때려']), hardKind(['할머니가 어제 새벽에 돌아가셨다']), hardKind([])]).toEqual(['dying', 'hurt', null, null]);
});

it('nothing in the app names it: no job, no route, no deploy', () => {
  const root = join(import.meta.dirname, '../..'), files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(one => one.isDirectory() ? files(join(dir, one.name)) : [join(dir, one.name)]);
  const names = files(join(root, 'src')).filter(file => !file.includes('older-hard-saves') && readFileSync(file, 'utf8').includes('older-hard-saves'));
  expect(names).toEqual([]); expect(readFileSync(join(root, 'package.json'), 'utf8')).not.toContain('older-hard-saves');
});
