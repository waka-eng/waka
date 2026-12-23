/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4): its people, and a
 * talk's "after": my marks, each with the classmates who kept the same
 * talk, and the classmates' saves under it. A private mark names nobody; a
 * private save never appears; before the talk ends there is nothing; a
 * stranger, an agent, and everyone with the flag off are turned away.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * route's `authMiddleware` dependency and the flag through `available`,
 * because they are environment, not behaviour. The database, the routes,
 * the who-else statements and the field read are real. Names and words mix
 * Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;

interface Person { profileId: string; session: AuthenticatedSession }

async function seedPerson(name: string, type: 'human' | 'agent' = 'human', accountId?: string): Promise<Person> {
  seq += 1;
  const account = accountId ?? (await t.sql`INSERT INTO accounts (email) VALUES (${`place-${seq}@example.test`}) RETURNING id`)[0]!.id as string;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`place-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account, email: `place-${seq}@example.test` },
      profile: { id: profile!.id as string, accountId: account, type, name, preferredLocale: 'ko-KR' },
    } as unknown as AuthenticatedSession,
  };
}

function call(person: Person, path: string) {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const app = new Hono<AuthEnv>();
  app.route('/api/groups', createCohortRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn }));
  return app.request(`/api/groups${path}`);
}

async function save(person: Person, text: string, place?: { groupId: string; momentId: string }): Promise<string> {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, kind, source) VALUES (${person.profileId}, ${text}, 'note', 'app') RETURNING id`;
  if (place) await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${place.groupId}, ${row!.id}, ${person.profileId}, ${place.momentId})`;
  return row!.id as string;
}

async function mark(person: Person, momentId: string, text: string, place?: { groupId: string; momentId: string }): Promise<string> {
  const [note] = await t.sql`INSERT INTO notes (profile_id, group_moment_id, text) VALUES (${person.profileId}, ${momentId}, ${`${text}\nunmarked 안 남긴 줄`})
    ON CONFLICT (profile_id, group_moment_id) DO UPDATE SET text = notes.text RETURNING id`;
  const id = await save(person, text, place);
  await t.sql`INSERT INTO inspiration_note_origins (profile_id, inspiration_id, note_id, line_start, line_end) VALUES (${person.profileId}, ${id}, ${note!.id}, 0, 0)`;
  return id;
}

async function seedPlace() {
  const jimin = await seedPerson('지민 Jimin');
  const b = await seedPerson('학생 B');
  const c = await seedPerson('Student C');
  const nameless = await seedPerson('  ');
  const stranger = await seedPerson('Stranger 낯선');
  const [group] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES ('SNUTI 기수', ${`PLACE${seq}${Math.random().toString(36).slice(2, 7)}`}, 'cohort') RETURNING id`;
  const groupId = group!.id as string;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${jimin.profileId}, 'owner')`;
  for (const member of [b, c, nameless]) await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${member.profileId}, 'member')`;
  const [ended] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${groupId}, '첫 talk', now() - interval '2 hours', now() - interval '1 hour') RETURNING id`;
  const [onNow] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${groupId}, 'Second talk 지금', now() - interval '10 minutes', now() + interval '50 minutes') RETURNING id`;
  return { jimin, b, c, nameless, stranger, groupId, ended: ended!.id as string, onNow: onNow!.id as string };
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });
beforeEach(() => { flagOn = true; });

it('the people: names and hues, the nameless left out, me and the organizer marked, no count', async () => {
  const w = await seedPlace();
  const res = await call(w.b, `/${w.groupId}/people`);
  expect(res.status).toBe(200);
  const body = await res.json() as { people: Array<{ name: string; hue: number; me: boolean; organizer: boolean }> };
  expect(Object.keys(body)).toEqual(['people']);
  expect(body.people.map((p) => [p.name, p.me, p.organizer])).toEqual([
    ['Student C', false, false], ['지민 Jimin', false, true], ['학생 B', true, false],
  ].sort((x, y) => new Intl.Collator('ko').compare(String(x[0]), String(y[0]))));
  expect(body.people.every((p) => Number.isInteger(p.hue))).toBe(true);
});

it('after a talk: my marks with who else kept it, the classmates\' visible saves, and nothing private', async () => {
  const w = await seedPlace();
  const at = { groupId: w.groupId, momentId: w.ended };
  const shared = await mark(w.jimin, w.ended, '작은 팀 small teams learn faster', at);
  const quiet = await mark(w.jimin, w.ended, '나만 아는 mark', undefined);
  const bSave = await save(w.b, '학생 B: small teams, 같은 생각', at);
  await save(w.c, 'C private, never shown 비공개');

  const res = await call(w.jimin, `/${w.groupId}/moments/${w.ended}/after`);
  expect(res.status).toBe(200);
  const after = await res.json() as { ended: boolean; mine: Array<{ inspirationId: string; text: string; alsoBy: Array<{ name: string }> }>; others: Array<{ inspirationId: string; text: string }> };
  expect(after.ended).toBe(true);
  expect(after.mine.map((m) => [m.inspirationId, m.alsoBy.map((p) => p.name)])).toEqual([[shared, ['학생 B']], [quiet, []]]);
  expect(after.others.map((o) => o.inspirationId)).toEqual([bSave]);
  const raw = JSON.stringify(after);
  expect(raw).not.toContain('비공개');
  expect(raw).not.toContain('안 남긴 줄');

  /* B sees only what Jimin put in, never the private mark */
  const fromB = await (await call(w.b, `/${w.groupId}/moments/${w.ended}/after`)).json() as { others: Array<{ text: string }> };
  expect(fromB.others.map((o) => o.text)).toEqual(['작은 팀 small teams learn faster']);
});

it('before the talk ends there is nothing; strangers, agents and the flag off are turned away', async () => {
  const w = await seedPlace();
  await mark(w.jimin, w.onNow, '지금 talk mark', { groupId: w.groupId, momentId: w.onNow });
  expect(await (await call(w.jimin, `/${w.groupId}/moments/${w.onNow}/after`)).json()).toEqual({ ended: false, mine: [], others: [] });
  expect((await call(w.stranger, `/${w.groupId}/people`)).status).toBe(404);
  expect((await call(w.stranger, `/${w.groupId}/moments/${w.ended}/after`)).status).toBe(404);
  const agent = await seedPerson('agent 에이전트', 'agent', w.jimin.session.account.id);
  expect((await call(agent, `/${w.groupId}/people`)).status).toBe(403);
  flagOn = false;
  expect((await call(w.jimin, `/${w.groupId}/people`)).status).toBe(404);
  expect((await call(w.jimin, `/${w.groupId}/moments/${w.ended}/after`)).status).toBe(404);
});
