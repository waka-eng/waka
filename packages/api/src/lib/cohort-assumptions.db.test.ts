/**
 * What has to be true, counted, against real Postgres (goal
 * `the-week-comes-home`, "What has to be true").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `week_readings` and `tonight_lines`; the SQL is what is under test, so rows
 * are written straight in. Readings mix Korean and English, and the result
 * must carry no word of them and no person.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readReadingAccuracy } from './cohort-assumptions.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`a-${Math.random()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', '민지 Kim') RETURNING id`;
  return profile!.id as string;
}
async function cohort(name: string) {
  const [row] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES (${name}, ${`code-${Math.random()}`}, 'cohort') RETURNING id`;
  return row!.id as string;
}
const seat = (groupId: string, profileId: string) => t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${profileId}, 'member')`;
const BODY = '작은 팀이 big company보다 빨리 배운다고 믿는 사람';
async function week(groupId: string, profileId: string, saves: number, locale: string | null, verdict: string | null, novelty: string | null = null) {
  const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profileId}, '당도계 sweetness meter') RETURNING id`;
  await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, locale, verdict, novelty, written_at)
    VALUES (${groupId}, ${profileId}, ${BODY}, ${[save!.id]}, ${saves}, ${locale}, ${verdict}, ${novelty}, now() - (random() * interval '1 hour'))`;
}
async function tonight(groupId: string, profileId: string, evening: string, read: number, locale: string, body: string | null, verdict: string | null) {
  const trace = { rule: 'tonight-2', writer: 'recording', read: Array.from({ length: read }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`), refused: [] };
  await t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, trace, locale, verdict) VALUES (${groupId}, ${profileId}, ${evening}, ${body}, ${JSON.stringify(trace)}::jsonb, ${locale}, ${verdict})`;
}

it('True or Partly by the saves a reading was written from and by language, and "had not seen"', async () => {
  const snuti = await cohort('SNUTI 2027'), other = await cohort('다른 기수');
  const [a, b, c] = [await person(), await person(), await person()];
  for (const p of [a, b, c]) await seat(snuti, p);
  await seat(other, a);
  await week(snuti, a, 3, 'ko-KR', 'true', 'new');
  await week(snuti, a, 4, 'ko-KR', 'not_true');
  await week(snuti, b, 5, 'ko-KR', 'partly', 'knew');
  await week(snuti, b, 9, 'en-US', null);
  await week(snuti, c, 24, 'en-US', 'true', 'new');
  await week(snuti, c, 15, null, 'true', 'knew');
  await week(other, a, 3, 'ko-KR', 'true', 'new');
  await tonight(snuti, a, '2027-01-20', 6, 'ko-KR', '오늘은 당도계 얘기가 남았네요', 'partly');
  await tonight(snuti, b, '2027-01-20', 2, 'ko-KR', 'Short one', null);
  await tonight(snuti, c, '2027-01-20', 12, 'en-US', null, null);

  const rows = await readReadingAccuracy(t.db, snuti);
  const count = (row: (typeof rows)[number]) => [row.written, row.answered, row.trueOrPartly, row.notTrue, row.hadNotSeen];
  const of = (kind: string, bucket: string, locale: string) => { const row = rows.find((r) => r.kind === kind && r.bucket === bucket && r.locale === locale); return row ? count(row) : null; };
  expect(of('week', '3-4', 'ko-KR')).toEqual([2, 2, 1, 1, 1]);
  expect(of('week', '5-7', 'ko-KR')).toEqual([1, 1, 1, 0, 0]);
  expect(of('week', '8-14', 'en-US')).toEqual([1, 0, 0, 0, 0]);
  expect(of('week', '15+', 'en-US')).toEqual([1, 1, 1, 0, 1]);
  expect(of('week', '15+', 'unknown')).toEqual([1, 1, 1, 0, 0]);
  expect(of('tonight', '5-7', 'ko-KR')).toEqual([1, 1, 1, 0, 0]);
  expect(of('tonight', 'under-3', 'ko-KR')).toEqual([1, 0, 0, 0, 0]);
  /* an evening that stayed silent is not a reading */
  expect(of('tonight', '8-14', 'en-US')).toBeNull();
  expect(rows).toHaveLength(7);
  /* counts only: no person, no word */
  const printed = JSON.stringify(rows);
  for (const secret of [a, b, c, '당도계', 'big company', '민지']) expect(printed).not.toContain(secret);
});

it('an empty cohort, an unknown id and a pod read as nothing', async () => {
  const snuti = await cohort('SNUTI 2027');
  const [pod] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('팟', ${`code-${Math.random()}`}, 'pod', ${snuti}) RETURNING id`;
  expect(await readReadingAccuracy(t.db, snuti)).toEqual([]);
  expect(await readReadingAccuracy(t.db, pod!.id)).toEqual([]);
  expect(await readReadingAccuracy(t.db, '00000000-0000-4000-8000-000000000000')).toEqual([]);
});
