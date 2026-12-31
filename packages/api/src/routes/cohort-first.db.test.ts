/**
 * A TALK'S PAGE IS SENT WHAT IT SHOWS, AND NOT THE SAME THING TWICE. Until "more" is pressed that is the reader's own
 * and the first few of the others'. The read record says who was read by whom, from what was sent; so it says who was
 * shown, and nobody the page never drew. A page that says back what it has is told "the same", which names nobody.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the session, and in one test the clock, to come
 * back the next day. The database is real.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { programOf, type ProgramOf } from '../../test/helpers/program-of.js';
import type { AuthEnv } from '../lib/middleware.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await t?.cleanup(); });

interface Sent { same?: true; seen?: string; more?: boolean; mine?: Array<{ alsoBy: Array<{ profileId: string }> }>; others?: Array<{ inspirationId: string; saver: { profileId: string } }>; placed?: Array<{ inspirationId: string }>; saves?: Array<{ inspirationId: string; mine: boolean; saver: { profileId: string } }> }
async function ask(who: string, path: string): Promise<Sent> {
  const app = new Hono<AuthEnv>();
  app.route('/g', createCohortRoutes({ getDatabase: () => t.db as never, available: () => true, mayOrganize: () => false,
    authMiddleware: async (c, next) => { c.set('session', { sessionId: who, account: { id: who, email: 'one@example.test' }, profile: { id: who, accountId: who, type: 'human', name: 'One', preferredLocale: 'ko-KR' } } as never); await next(); } }));
  const answer = await app.request(path); expect(answer.status).toBe(200);
  return await answer.json() as Sent;
}
const readBy = async (who: string, door: string) => (await t.sql`SELECT read_profile_id AS id FROM group_read_ledger WHERE reader_profile_id = ${who} AND door = ${door}`).map((row) => row.id as string).sort();
const field = (hall: ProgramOf, q = '') => `/g/${hall.groupId}/field?moment=${hall.talk}${q}`;
const after = (hall: ProgramOf, q = '') => `/g/${hall.groupId}/moments/${hall.talk}/after?${q}`;
/** Everybody has something of theirs under the first talk, and the one asking marked theirs in a note. */
async function hallOf(seed: number) {
  const hall = await programOf(t.sql, seed, { plain: true, people: 14, each: 2 }), me = hall.people[3]!;
  await t.sql`UPDATE group_inspirations SET group_moment_id = ${hall.talk} WHERE group_id = ${hall.groupId}`;
  const [note] = await t.sql`INSERT INTO notes(profile_id, group_moment_id, text) VALUES(${me}, ${hall.talk}, 'mine') RETURNING id`;
  await t.sql`INSERT INTO inspiration_note_origins(profile_id, inspiration_id, note_id, line_start, line_end) SELECT profile_id, id, ${note!.id}, 0, 1 FROM inspirations WHERE profile_id = ${me}`;
  return { hall, me, mine: hall.saves.filter((save) => save.by === me).map((save) => save.id).sort() };
}

it('sends mine and the first few, says there is more and not how many, and writes down only whom it sent', async () => {
  const { hall, me, mine } = await hallOf(601), whole = await ask(me, field(hall)), all = whole.saves!.filter((save) => !save.mine);
  await t.sql`TRUNCATE group_read_ledger`;
  const few = await ask(me, field(hall, '&first=3&seen='));
  expect(few.saves!.filter((save) => !save.mine)).toEqual(all.slice(0, 3)); expect(few.saves!.filter((save) => save.mine).map((save) => save.inspirationId).sort()).toEqual(mine);
  expect(few.more).toBe(true); expect(Object.keys(few).sort()).toEqual(['more', 'saves', 'seen']);
  expect(await readBy(me, 'field')).toEqual([...new Set(all.slice(0, 3).map((save) => save.saver.profileId))].sort());

  const talk = await ask(me, after(hall, 'first=3&seen='));
  expect(talk.others).toEqual(all.slice(0, 3)); expect(talk.placed!.map((save) => save.inspirationId).sort()).toEqual(mine); expect(talk.more).toBe(true);
  const named = [...talk.others!.map((save) => save.saver.profileId), ...talk.mine!.flatMap((mark) => mark.alsoBy.map((one) => one.profileId))];
  expect(await readBy(me, 'talk_after')).toEqual([...new Set(named)].sort());

  /* "More": the rest, and only now is it a read of them. */
  const rest = await ask(me, field(hall, '&seen='));
  expect(rest.saves).toEqual(whole.saves); expect(rest.more).toBe(false);
  expect(await readBy(me, 'field')).toEqual([...new Set(all.map((save) => save.saver.profileId))].sort());
});

it('says the same when nothing changed, whole when anything did, and nobody is written down for "the same"', async () => {
  const { hall, me } = await hallOf(602);
  for (const [path, change] of [
    [after(hall, 'first=3&seen='), () => t.sql`UPDATE inspirations SET text = 'another' WHERE id = (SELECT inspiration_id FROM group_inspirations gi JOIN inspirations i ON i.id = gi.inspiration_id WHERE gi.group_id = ${hall.groupId} AND gi.profile_id <> ${me} ORDER BY i.created_at DESC, i.id LIMIT 1)`],
    [field(hall, '&first=3&seen='), () => t.sql`UPDATE profiles SET name = 'Another' WHERE id = ANY(${hall.people}::uuid[]) AND id <> ${me}`],
    [field(hall, '&seen='), () => t.sql`DELETE FROM group_members WHERE group_id = ${hall.groupId} AND profile_id = ${hall.people[9]!}`],
    [field(hall, '&seen='), () => t.sql`INSERT INTO attachments(profile_id, inspiration_id, type, url) SELECT profile_id, id, 'link', 'https://example.com/new' FROM inspirations i WHERE profile_id <> ${me} AND profile_id = ANY(${hall.people}::uuid[]) AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id) LIMIT 1`],
  ] as const) {
    const had = await ask(me, path); expect(had.seen).toMatch(/^[\w-]{22}$/);
    await t.sql`TRUNCATE group_read_ledger`;
    expect(await ask(me, path + had.seen)).toEqual({ same: true });
    expect(await t.sql`SELECT 1 FROM group_read_ledger`).toHaveLength(0);
    await change();
    const now = await ask(me, path + had.seen);
    expect(now.same, path).toBeUndefined(); expect(now.seen).not.toBe(had.seen); expect(await ask(me, path + now.seen)).toEqual({ same: true });
  }
});

it('sends it whole on another day, so that day has its own line, and never takes one person’s for another’s', async () => {
  const { hall, me } = await hallOf(603);
  for (const path of [after(hall, 'first=3&seen='), field(hall, '&seen=')]) {
    const had = await ask(me, path), other = await ask(hall.people[5]!, path + had.seen);
    expect(other.same).toBeUndefined();
    vi.useFakeTimers({ now: Date.now() + 86_400_000, toFake: ['Date'] });
    expect((await ask(me, path + had.seen)).same).toBeUndefined();
    vi.useRealTimers();
  }
});

it('answers a page that says neither as it did before: everything, every time', async () => {
  const { hall, me } = await hallOf(604), all = await ask(me, field(hall)), talk = await ask(me, after(hall));
  expect(await ask(me, field(hall))).toEqual(all); expect(Object.keys(all)).toEqual(['saves']); expect(Object.keys(talk)).toEqual(['ended', 'mine', 'others']);
  expect(talk.others).toEqual(all.saves!.filter((save) => !save.mine));
  for (const odd of ['&first=', '&first=-1', '&first=abc', '&first=1000']) expect((await ask(me, field(hall, odd))).saves).toEqual(all.saves);
});
