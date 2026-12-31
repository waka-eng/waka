/**
 * WHO KEPT THE SAME IS WORKED OUT ONCE FOR A WHOLE PROGRAM, AND SAYS WHAT IT SAID BEFORE. The reading for one person
 * at a time stands in `test/helpers/who-else-before.ts` as it was; both are asked about every save of programs made at
 * random, with people blocked, stopped, nameless and with a second profile, saves judged tender or answered in
 * private, lists, links, equal vectors and two models.
 *
 * AND NOTHING KEPT OUTLIVES WHAT IT RESTS ON: each thing it rests on is changed alone, and the kept answer is not
 * used; a kept answer that is wrong can name fewer people and never one who may not be named.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The database is real.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import postgres from 'postgres';
import { PgDialect } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { programOf, type ProgramOf } from '../../test/helpers/program-of.js';
import { readWhoElseEach as before } from '../../test/helpers/who-else-before.js';
import * as schema from '../db/index.js';
import { leaveCohort } from './cohorts.js';
import { eraseAccount } from './account-erasure.js';
import { readWhoElseEach } from './who-else.js';

let t: TestDatabase, pool: ReturnType<typeof postgres>, many: TestDatabase['db'];
beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  pool = postgres(url.toString(), { max: 25, onnotice: () => undefined }); many = drizzle(pool, { schema });
});
afterAll(async () => { await pool?.end(); await t?.cleanup(); });

const mineOf = (hall: ProgramOf, id: string) => hall.saves.filter((save) => save.by === id).map((save) => save.id);
type Read = (db: never, input: { inspirationIds: string[]; profileId: string; groupId?: string }) => Promise<Map<string, unknown[]>>;
/** Every save asked about, and who is named under it, those that name nobody left out. */
async function says(read: Read, hall: ProgramOf, id: string, within = true) {
  const said = await read(t.db as never, { inspirationIds: mineOf(hall, id), profileId: id, ...(within ? { groupId: hall.groupId } : {}) });
  return Object.fromEntries([...said].filter(([, named]) => named.length).sort(([a], [b]) => (a < b ? -1 : 1)));
}

it('the same people, in the same order, as one reading each', async () => {
  let named = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const hall = await programOf(t.sql, seed, { people: 4 + (seed % 5) * 6, each: 1 + (seed % 4), width: 2 + (seed % 3) * 3 });
    for (const id of hall.people) {
      const was = await says(before as Read, hall, id);
      named += Object.keys(was).length;
      expect(await says(readWhoElseEach as Read, hall, id), `program ${seed}`).toEqual(was);
      if (seed % 8 === 0) expect(await says(readWhoElseEach as Read, hall, id, false), `program ${seed}, whatever program it is in`).toEqual(was);
    }
  }
  expect(named).toBeGreaterThan(300);
}, 300_000);

it('and across two programs one save stands in', async () => {
  const one = await programOf(t.sql, 101), two = await programOf(t.sql, 102), id = one.people[1]!;
  await t.sql`INSERT INTO group_members(group_id, profile_id) VALUES(${two.groupId}, ${id})`;
  await t.sql`INSERT INTO group_inspirations(group_id, profile_id, inspiration_id) SELECT ${two.groupId}, profile_id, id FROM inspirations WHERE profile_id = ${id}`;
  expect(await says(readWhoElseEach as Read, one, id, false)).toEqual(await says(before as Read, one, id, false));
});

const kept = async (hall: ProgramOf) => (await t.sql`SELECT without, made_from, read_at::text AS read_at, said FROM group_alike WHERE group_id = ${hall.groupId} ORDER BY without`) as unknown as Array<{ without: string; made_from: string; read_at: string; said: { people: string[]; saves: Record<string, number[]> } }>;

it('is worked out once, and again as soon as any one thing it rests on is another', async () => {
  const hall = await programOf(t.sql, 7, { plain: true, people: 9 }), [asker, other, third] = hall.people as [string, string, string], theirs = mineOf(hall, other)[0]!;
  const read = () => says(readWhoElseEach as Read, hall, asker);
  await read(); const first = await kept(hall); await read(); await says(readWhoElseEach as Read, hall, third);
  expect(await kept(hall)).toEqual(first); expect(first).toHaveLength(1);
  const changes: Array<[string, () => Promise<unknown>]> = [
    ['the words of a compared save', () => t.sql`UPDATE inspirations SET text = 'foghorn 새로운 말' WHERE id = ${theirs}`],
    ['a save judged tender', () => t.sql`UPDATE inspirations SET tender = true, tender_revision = 1 WHERE id = ${theirs}`],
    ['which reading judged it', () => t.sql`UPDATE inspirations SET tender_revision = 2 WHERE id = ${theirs}`],
    ['judged not to be', () => t.sql`UPDATE inspirations SET tender = false WHERE id = ${theirs}`],
    ['its place in memory', () => t.sql`UPDATE inspiration_embeddings SET input_hash = 'another', updated_at = now() WHERE inspiration_id = (SELECT inspiration_id FROM inspiration_embeddings WHERE profile_id = ${other} LIMIT 1)`],
    ['a private answer under it', () => t.sql`INSERT INTO reflections(profile_id, inspiration_id, question, answer) VALUES(${other}, ${theirs}, 'Why', 'Mine')`],
    ['a link under it', () => t.sql`INSERT INTO attachments(profile_id, inspiration_id, type, url) VALUES(${other}, ${theirs}, 'link', 'https://example.com/z')`],
    ['the talk it stands under', () => t.sql`UPDATE group_inspirations SET group_moment_id = NULL WHERE inspiration_id = (SELECT inspiration_id FROM group_inspirations WHERE group_id = ${hall.groupId} AND group_moment_id IS NOT NULL LIMIT 1)`],
    ['a yes to the notice', () => t.sql`INSERT INTO group_consents(group_id, profile_id, notice_version, locale) VALUES(${hall.groupId}, ${other}, 'one', 'ko-KR')`],
    ['a yes withdrawn', () => t.sql`UPDATE group_consents SET withdrawn_at = now() WHERE group_id = ${hall.groupId} AND profile_id = ${other}`],
    ['the program itself', () => t.sql`UPDATE groups SET updated_at = now() + interval '1 second' WHERE id = ${hall.groupId}`],
    ['a save taken out', () => t.sql`DELETE FROM group_inspirations WHERE inspiration_id = ${theirs}`],
    ['a save deleted', () => t.sql`DELETE FROM inspirations WHERE id = ${mineOf(hall, other)[1]!}`],
    ['the rule', () => t.sql`UPDATE group_alike SET made_from = md5('an older rule') WHERE group_id = ${hall.groupId}`],
    ['a seat taken away', () => t.sql`DELETE FROM group_members WHERE group_id = ${hall.groupId} AND profile_id = ${other}`],
  ];
  for (const [what, change] of changes) {
    const was = (await kept(hall))[0]!; await change();
    expect(await read(), what).toEqual(await says(before as Read, hall, asker));
    const now = (await kept(hall))[0]!;
    expect(now.read_at, what).not.toBe(was.read_at); if (what !== 'the rule') expect(now.made_from, what).not.toBe(was.made_from);
  }
});

it('a block, either way round, is another answer for those two and leaves the others’ alone', async () => {
  for (const way of [0, 1]) {
    const hall = await programOf(t.sql, 20 + way, { plain: true, people: 8, each: 4 }), [a, b, c] = hall.people as [string, string, string];
    await says(readWhoElseEach as Read, hall, a); const all = await kept(hall);
    await t.sql`INSERT INTO people_blocks(blocker_id, blocked_id) VALUES(${way ? a : b}, ${way ? b : a})`;
    for (const [one, other] of [[a, b], [b, a]] as const) {
      const said = await says(readWhoElseEach as Read, hall, one);
      expect(said).toEqual(await says(before as Read, hall, one)); expect(JSON.stringify(said)).not.toContain(other);
    }
    await says(readWhoElseEach as Read, hall, c);
    const now = await kept(hall); expect(now).toHaveLength(3); expect(now[0]).toEqual(all[0]);
  }
});

it('a kept answer that is wrong names fewer, never somebody who may not be named', async () => {
  const hall = await programOf(t.sql, 30, { plain: true, people: 8, each: 4 }), asker = hall.people[0]!, own = mineOf(hall, asker);
  await says(readWhoElseEach as Read, hall, asker);
  /* Everybody, under every save: with a fingerprint that stands, as if something it rests on had been forgotten. */
  const [stranger] = await t.sql`INSERT INTO profiles(account_id, type, name) SELECT account_id, 'agent', 'Not here' FROM profiles WHERE id = ${asker} RETURNING id`;
  const everybody = [...hall.people, stranger!.id as string];
  await t.sql`UPDATE group_alike SET said = ${JSON.stringify({ people: everybody, saves: Object.fromEntries(own.map((id) => [id, everybody.map((_, at) => at)])) })}::text::jsonb WHERE group_id = ${hall.groupId}`;
  const said = JSON.stringify(await says(readWhoElseEach as Read, hall, asker));
  for (const id of hall.people.slice(1)) expect(said).toContain(id);
  expect(said).not.toContain(asker); expect(said).not.toContain(stranger!.id);
});

it('holds ids and nothing anybody wrote', async () => {
  const hall = await programOf(t.sql, 31, { plain: true });
  await says(readWhoElseEach as Read, hall, hall.people[0]!);
  const [row] = await kept(hall), ids = new Set([...hall.people, ...hall.saves.map((save) => save.id)]);
  expect(Object.keys(row!.said).sort()).toEqual(['people', 'saves']);
  for (const id of [...row!.said.people, ...Object.keys(row!.said.saves)]) expect(ids.has(id)).toBe(true);
  expect(Object.values(row!.said.saves).flat().every(Number.isInteger)).toBe(true);
});

it('many who come first at once: one works it out, and all are told the same as alone', async () => {
  const hall = await programOf(t.sql, 40, { plain: true, people: 40, each: 3 }), was = new Map<string, unknown>();
  for (const id of hall.people) was.set(id, await says(before as Read, hall, id));
  const large: string[] = []; (pool.options as { debug?: unknown }).debug = (_: number, query: string) => { if (/AS vectors/.test(query)) large.push(query); };
  const all = await Promise.all(hall.people.map(async (id) => [id, await readWhoElseEach(many as never, { inspirationIds: mineOf(hall, id), profileId: id, groupId: hall.groupId })] as const));
  for (const [id, said] of all) expect(Object.fromEntries([...said].filter(([, named]) => named.length).sort(([a], [b]) => (a < b ? -1 : 1)))).toEqual(was.get(id));
  expect(large).toHaveLength(1);
});

it('twenty leave, and twenty erase their account, at the same moment as others read: nobody waits for ever, no id is left', async () => {
  const hall = await programOf(t.sql, 50, { plain: true, people: 60, each: 2 }), away = await programOf(t.sql, 51, { plain: true, people: 6 });
  await says(readWhoElseEach as Read, hall, hall.people[0]!); await says(readWhoElseEach as Read, away, away.people[0]!); const elsewhere = await kept(away);
  const leaving = hall.people.slice(1, 21), erasing = hall.people.slice(21, 41), staying = hall.people.slice(41);
  const accounts = await t.sql`SELECT account_id FROM profiles WHERE id = ANY(${erasing}::uuid[])`;
  await Promise.all([...leaving.map((id) => leaveCohort(many as never, hall.groupId, id)), ...accounts.map((row) => eraseAccount(row.account_id as string, { db: many } as never)),
    ...staying.map((id) => readWhoElseEach(many as never, { inspirationIds: mineOf(hall, id), profileId: id, groupId: hall.groupId }))]);
  expect(await t.sql`SELECT 1 FROM group_members WHERE profile_id = ANY(${[...leaving, ...erasing]}::uuid[])`).toHaveLength(0);
  await says(readWhoElseEach as Read, hall, staying[0]!);
  const left = JSON.stringify(await kept(hall)); for (const id of [...leaving, ...erasing]) expect(left).not.toContain(id);
  expect(await kept(away)).toEqual(elsewhere);
}, 60_000);

it.each(['leaves', 'erases their account'])('somebody %s after it was read and before it is kept: they are not named, and no id of theirs is left', async (how) => {
  const hall = await programOf(t.sql, how.length + 60, { plain: true, people: 8, each: 3 }), [asker, other] = hall.people as [string, string], dialect = new PgDialect();
  type Asks = { execute: (query: Parameters<PgDialect['sqlToQuery']>[0]) => Promise<unknown>; transaction: (body: (tx: Asks) => unknown) => Promise<unknown> };
  const held = (db: Asks): Asks => ({
    transaction: (body) => db.transaction((tx) => body(held(tx))),
    execute: async (query) => {
      if (/INSERT INTO group_alike/.test(dialect.sqlToQuery(query).sql)) {
        const [own] = await t.sql`SELECT account_id FROM profiles WHERE id = ${other}`;
        await (how === 'leaves' ? leaveCohort(many as never, hall.groupId, other) : eraseAccount(own!.account_id as string, { db: many } as never));
      }
      return db.execute(query);
    },
  });
  const said = await readWhoElseEach(held(many as unknown as Asks) as never, { inspirationIds: mineOf(hall, asker), profileId: asker, groupId: hall.groupId });
  expect(JSON.stringify([...said])).not.toContain(other); expect(JSON.stringify(await kept(hall))).not.toContain(other);
});
