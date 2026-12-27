/**
 * "I KNEW THIS" / "I HADN'T SEEN THIS" (goal `the-week-comes-home`, D1,
 * ruling 5).
 *
 * Asked only after True or Partly, so it can say whether a reading that was
 * right was also new. The answer belongs to the reader's own verdict and to
 * nothing else; the database refuses it on a Not true; with `WAKA_COHORTS`
 * unset the door is not there, except for a verdict on the person's own
 * principle (lead's ruling, 2026-12-27, goal `principles-find-people` phase
 * 3: it is the owner's answer about their own sentence and reaches nobody
 * else, so it is asked everywhere; every other target stays as ruling 5
 * left it).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * route's `authMiddleware` dependency and the flag through
 * `cohortsAvailable`, because they are environment, not behaviour. The
 * database, the route and the update are real. The verdict's correction text
 * mixes Korean and English and must come back unchanged.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createFeedbackRoutes } from './feedback.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const MIXED = '맞아요, mostly — 다만 Seoul 얘기는 빼고';

interface Person { profileId: string; session: AuthenticatedSession }

async function seedPerson(): Promise<Person> {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`novelty-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`novelty-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email: `novelty-${seq}@example.test` },
      profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name: `학생 ${seq}`, preferredLocale: 'ko-KR' },
    } as unknown as AuthenticatedSession,
  };
}

async function verdict(person: Person, value: 'true' | 'partly' | 'not_true', about: 'top_of_mind_entry' | 'principle' | 'signal' = 'top_of_mind_entry'): Promise<string> {
  const [row] = await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, correction_text)
    VALUES (${person.profileId}, ${about}, gen_random_uuid(), ${value}, ${MIXED}) RETURNING id`;
  return row!.id as string;
}

function appFor(person: Person): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const app = new Hono<AuthEnv>();
  app.route('/api/feedback', createFeedbackRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, cohortsAvailable: () => flagOn }));
  return app;
}
const answer = (person: Person, id: string, novelty: unknown) =>
  appFor(person).request(`/api/feedback/${id}/novelty`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ novelty }) });

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(() => { flagOn = true; });

it('records "new" or "knew" on the reader\'s own True or Partly, and nothing else changes', async () => {
  const a = await seedPerson();
  const agreed = await verdict(a, 'true');
  const partly = await verdict(a, 'partly');
  const res = await answer(a, agreed, 'new');
  expect(res.status).toBe(200);
  expect(((await res.json()) as { feedback: { novelty: string; correctionText: string } }).feedback).toMatchObject({ novelty: 'new', correctionText: MIXED });
  expect((await answer(a, partly, 'knew')).status).toBe(200);
  const rows = await t.sql`SELECT value, novelty, correction_text FROM feedback WHERE profile_id = ${a.profileId} ORDER BY value::text DESC`;
  expect(rows).toEqual([
    { value: 'true', novelty: 'new', correction_text: MIXED },
    { value: 'partly', novelty: 'knew', correction_text: MIXED },
  ]);
});

it('refuses a Not true, another person\'s verdict, an unknown id and a made-up answer', async () => {
  const a = await seedPerson();
  const b = await seedPerson();
  const disagreed = await verdict(a, 'not_true');
  const agreed = await verdict(a, 'true');
  expect((await answer(a, disagreed, 'new')).status).toBe(404);
  expect((await answer(b, agreed, 'new')).status).toBe(404);
  expect((await answer(a, '00000000-0000-4000-8000-000000000000', 'new')).status).toBe(404);
  expect((await answer(a, agreed, 'maybe')).status).toBe(400);
  expect((await t.sql`SELECT novelty FROM feedback WHERE id IN (${disagreed}, ${agreed})`).every((r) => r.novelty === null)).toBe(true);
  /* the database holds the rule too, whatever writes to it */
  await expect(t.sql`UPDATE feedback SET novelty = 'new' WHERE id = ${disagreed}`).rejects.toThrow(/feedback_novelty_after_agreement/);
});

it('with WAKA_COHORTS unset the door is not there for a reading or a signal', async () => {
  const a = await seedPerson();
  flagOn = false;
  for (const about of ['top_of_mind_entry', 'signal'] as const) {
    const agreed = await verdict(a, 'true', about);
    expect((await answer(a, agreed, 'new')).status).toBe(404);
    expect((await t.sql`SELECT novelty FROM feedback WHERE id = ${agreed}`)[0]!.novelty).toBeNull();
  }
});

it('with WAKA_COHORTS unset a Yes on their own principle still takes the answer, and only theirs, only on a yes', async () => {
  const a = await seedPerson();
  const b = await seedPerson();
  flagOn = false;
  const yes = await verdict(a, 'true', 'principle');
  expect((await answer(b, yes, 'new')).status, 'another person answered it').toBe(404);
  const res = await answer(a, yes, 'new');
  expect(res.status).toBe(200);
  expect(((await res.json()) as { feedback: { novelty: string; targetType: string } }).feedback).toMatchObject({ novelty: 'new', targetType: 'principle' });
  expect((await answer(a, yes, 'knew')).status).toBe(200);
  expect((await t.sql`SELECT novelty FROM feedback WHERE id = ${yes}`)[0]!.novelty).toBe('knew');
  const no = await verdict(a, 'not_true', 'principle');
  expect((await answer(a, no, 'new')).status).toBe(404);
});

it('answers only the latest verdict on a thing: a True since followed by Not true takes nothing', async () => {
  const a = await seedPerson();
  const [first] = await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, correction_text, created_at)
    VALUES (${a.profileId}, 'top_of_mind_entry', gen_random_uuid(), 'true', ${MIXED}, now() - interval '1 hour') RETURNING id, target_id`;
  await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, correction_text)
    VALUES (${a.profileId}, 'top_of_mind_entry', ${first!.target_id}, 'not_true', ${MIXED})`;
  expect((await answer(a, first!.id as string, 'new')).status).toBe(404);
  const [row] = await t.sql`SELECT novelty FROM feedback WHERE id = ${first!.id}`;
  expect(row!.novelty).toBeNull();
});

it('an agent profile is refused: the question is for a person', async () => {
  const a = await seedPerson();
  const id = await verdict(a, 'true');
  const asAgent = { ...a, session: { ...a.session, profile: { ...a.session.profile, type: 'agent' } } } as Person;
  expect((await answer(asAgent, id, 'knew')).status).toBe(403);
});
