/**
 * Cohort doors, proved on what the routes RETURN (plan rule 9): the JSON a
 * member reads holds a classmate's cohort save with their name, and holds no
 * private save of anyone's, in any response. Leaving removes the leaver's
 * saves; erasing the account removes them for good. With the flag off,
 * nothing is reachable except getting out.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, so a person at a browser, the same person's keeper key, an agent
 * and a stranger can each be asked. `humanSessionsOnly` is the real one, and
 * so is the database: an isolated schema with every migration applied, so
 * the composite foreign keys that refuse a cross-tenant row are the real
 * constraints. The flag and the organizer allow-list are injected, because
 * they are environment, not behaviour. Saves mix Korean and English and must
 * come back unchanged.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { eraseAccount } from '../lib/account-erasure.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';
const MIXED = '서울 talk에서: 작은 팀이 big company보다 빨리 배운다 🌱';
const PRIVATE = '비공개 private: 아무도 보면 안 돼요';

interface Person { profileId: string; accountId: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; type?: 'human' | 'agent'; locale?: 'en-US' | 'ko-KR'; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `cohort-${seq}@example.test`;
  const type = opts.type ?? 'human';
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`cohort-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    accountId: account!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: opts.locale ?? 'ko-KR' },
    },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/groups', createCohortRoutes(deps));
  return app;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function save(person: Person, text: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${person.profileId}, ${text}) RETURNING id`;
  return row!.id as string;
}

/** Organizer makes a cohort with one moment; returns its id, code and moment. */
async function setUp() {
  const organizer = await seedPerson('Organizer', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  ] }));
  expect(scheduled.status).toBe(200);
  const { moments } = await scheduled.json() as { moments: { id: string }[] };
  return { organizer, cohort, momentId: moments[0]!.id };
}

async function join(person: Person, code: string) {
  return appFor(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION }));
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; });

describe('two students, one cohort', () => {
  it('each sees the other\'s cohort save under the right moment, by name; no private save in any response', async () => {
    const { cohort, momentId } = await setUp();
    const a = await seedPerson('지원 Jiwon');
    const b = await seedPerson('Sam 샘');
    expect((await join(a, cohort.joinCode)).status).toBe(200);
    expect((await join(b, cohort.joinCode.toLowerCase())).status).toBe(200);

    const aShared = await save(a, MIXED);
    const aPrivate = await save(a, PRIVATE);
    const bShared = await save(b, 'Sam: 오늘 들은 것 the smallest test first');
    expect((await appFor(a).request(`/api/inspirations/${aShared}/groups/${cohort.id}`, put({ momentId }))).status).toBe(200);
    expect((await appFor(b).request(`/api/inspirations/${bShared}/groups/${cohort.id}`, put({}))).status).toBe(200);

    const bReads = await appFor(b).request(`/api/groups/${cohort.id}/field?moment=${momentId}`);
    const field = await bReads.json() as { saves: { inspirationId: string; text: string; saver: { name: string }; momentId: string | null }[] };
    expect(field.saves).toEqual([expect.objectContaining({ inspirationId: aShared, text: MIXED, saver: expect.objectContaining({ name: '지원 Jiwon' }), momentId })]);

    const aReads = await (await appFor(a).request(`/api/groups/${cohort.id}/field`)).json() as { saves: { inspirationId: string }[] };
    expect(aReads.saves.map((s) => s.inspirationId).sort()).toEqual([aShared, bShared].sort());

    /* Every response either member can get, read as text: the private save's id and words appear in none. */
    const everything = await Promise.all([
      appFor(b).request(`/api/groups/${cohort.id}/field`),
      appFor(b).request(`/api/groups/${cohort.id}/field?moment=${momentId}`),
      appFor(b).request(`/api/groups/${cohort.id}/moments`),
      appFor(b).request('/api/groups'),
      appFor(a).request(`/api/groups/${cohort.id}/field`),
      appFor(null).request(`/api/groups/join/${cohort.joinCode}`),
    ]);
    for (const response of everything) {
      const body = await response.text();
      expect(body).not.toContain(aPrivate);
      expect(body).not.toContain('비공개');
    }
  });

  it('a save made without the choice is nobody else\'s until its owner places it later, and nobody else\'s again once it is taken out', async () => {
    const { organizer, cohort, momentId } = await setUp();
    const a = await seedPerson('지원 Jiwon'), b = await seedPerson('Sam 샘'), stranger = await seedPerson('밖 Outside');
    for (const one of [a, b]) expect((await join(one, cohort.joinCode)).status).toBe(200);
    const mine = await save(a, MIXED), bens = await save(b, 'Sam: 오늘 들은 것');
    const at = `/api/inspirations/${mine}/groups/${cohort.id}`, g = `/api/groups/${cohort.id}`;
    const placement = async (who: Person, path = at) => { const res = await appFor(who).request(path); return [res.status, res.status === 200 ? await res.json() : null]; };
    /** Everything the server will hand anyone else in the cohort, as text. */
    const othersRead = async () => {
      const said: string[] = [];
      for (const who of [b, organizer]) for (const path of [`${g}/field`, `${g}/field?moment=${momentId}`, `${g}/moments`, `${g}/moments/${momentId}/after`, `${g}/people`, `${g}/pod`, `${g}/meetings`,
        `/api/inspirations/${bens}/who-else`, `/api/inspirations/${mine}/who-else`, at, '/api/groups', `${g}/roster`, `${g}/reading-totals`, `${g}/outcomes`]) said.push(await (await appFor(who).request(path)).text());
      return said.join('\n');
    };

    /* saved without the choice: off, and asking changes nothing */
    expect(await placement(a)).toEqual([200, { inCohort: false, momentId: null }]);
    expect(await othersRead()).not.toContain(mine);
    expect(await othersRead()).not.toContain('big company');
    /* whether it is placed is its owner's to know, and nobody can place or ask for another's */
    for (const who of [b, organizer, stranger]) expect((await placement(who))[0]).toBe(404);
    expect((await appFor(b).request(at, put({ momentId }))).status).toBe(404);
    /* the database refuses it too, whatever the code says */
    await expect(t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${cohort.id}, ${mine}, ${b.profileId})`).rejects.toThrow(/foreign key/);
    expect(await othersRead()).not.toContain('big company');

    /* later, from the opened inspiration */
    expect((await appFor(a).request(at, put({ momentId }))).status).toBe(200);
    expect(await placement(a)).toEqual([200, { inCohort: true, momentId }]);
    expect(await othersRead()).toContain(MIXED);
    expect((await placement(b))[0], 'a classmate reads it in the field, never through the owner\'s door').toBe(404);

    /* and out again. A press the phone kept says whose it is: sent while
       somebody else is signed in, it is not answered "done" (it takes nothing
       out), so it goes on waiting for the one who pressed it (2026-12-29). */
    const kept = `${at}?as=${a.profileId}`, elsewhere = await appFor(b).request(kept, { method: 'DELETE' });
    expect([elsewhere.status, ((await elsewhere.json()) as { code?: string }).code]).toEqual([409, 'another_account']);
    expect((await appFor(b).request(`/api/groups/${cohort.id}/pod-yes?as=${a.profileId}`, put({ city: null }))).status, 'a yes to a pod under another person').toBe(409);
    expect((await placement(a))[1]).toEqual({ inCohort: true, momentId });
    expect((await appFor(a).request(kept, { method: 'DELETE' })).status).toBe(200);
    expect(await placement(a)).toEqual([200, { inCohort: false, momentId: null }]);
    expect(await othersRead()).not.toContain(mine);
    expect(await othersRead()).not.toContain('big company');
    expect((await t.sql`SELECT count(*)::int AS n FROM inspirations WHERE id = ${mine}`)[0]!.n, 'still theirs').toBe(1);

    flagOn = false;
    expect((await placement(a))[0]).toBe(404);
  });

  it('a room-era public save does not appear in a cohort its owner joins', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('A');
    const b = await seedPerson('B');
    await join(a, cohort.joinCode); await join(b, cohort.joinCode);
    const [old] = await t.sql`INSERT INTO inspirations (profile_id, text, visibility) VALUES (${a.profileId}, ${PRIVATE}, 'public') RETURNING id`;
    const body = await (await appFor(b).request(`/api/groups/${cohort.id}/field`)).text();
    expect(body).not.toContain(old!.id as string);
    expect(JSON.parse(body)).toEqual({ saves: [] });
  });

  it('refuses another person\'s save, a stranger, a key, and an agent', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('A');
    const b = await seedPerson('B');
    const stranger = await seedPerson('Stranger');
    const agent = await seedPerson('Agent', { type: 'agent' });
    await join(a, cohort.joinCode); await join(b, cohort.joinCode);
    const bSave = await save(b, MIXED);
    /* a names b's save */
    expect((await appFor(a).request(`/api/inspirations/${bSave}/groups/${cohort.id}`, put({}))).status).toBe(404);
    /* a stranger reads the field, the schedule, places a save */
    expect((await appFor(stranger).request(`/api/groups/${cohort.id}/field`)).status).toBe(404);
    expect((await appFor(stranger).request(`/api/groups/${cohort.id}/moments`)).status).toBe(404);
    expect((await appFor(stranger).request(`/api/inspirations/${await save(stranger, 'x')}/groups/${cohort.id}`, put({}))).status).toBe(404);
    /* the member's own keeper key (an MCP client), and an agent */
    const key = { ...a, session: { ...a.session, keyScoped: true as const } };
    expect((await appFor(key).request(`/api/groups/${cohort.id}/field`)).status).toBe(403);
    expect((await appFor(key).request(`/api/inspirations/${await save(a, 'k')}/groups/${cohort.id}`, put({}))).status).toBe(403);
    expect((await appFor(agent).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION }))).status).toBe(403);
    /* a non-organizer creates; a member changes the schedule */
    expect((await appFor(a).request('/api/groups', json({ name: 'x', timezone: 'Asia/Seoul' }))).status).toBe(403);
    expect((await appFor(a).request(`/api/groups/${cohort.id}/moments`, put({ moments: [] }))).status).toBe(403);
    /* an organizer's address, signed up with a password and never proven */
    await t.sql`UPDATE accounts SET email = 'claimed-' || email WHERE email = ${ORGANIZER}`;
    const squatter = await seedPerson('Squatter', { email: ORGANIZER });
    expect((await appFor(squatter).request('/api/groups', json({ name: 'x', timezone: 'Asia/Seoul' }))).status).toBe(403);
  });

  it('the organizer cannot leave: nobody else can hold the schedule', async () => {
    const { cohort, organizer } = await setUp();
    expect((await appFor(organizer).request(`/api/groups/${cohort.id}/leave`, { method: 'POST' })).status).toBe(409);
    expect(await t.sql`SELECT 1 FROM group_members WHERE group_id = ${cohort.id} AND profile_id = ${organizer.profileId} AND role = 'owner'`).toHaveLength(1);
  });

  it('joining needs the current notice and stores the yes with its version and language', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('A', { locale: 'ko-KR' });
    expect((await appFor(a).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: 'old' }))).status).toBe(409);
    expect((await join(a, cohort.joinCode)).status).toBe(200);
    const consents = await t.sql`SELECT notice_version, locale, withdrawn_at FROM group_consents WHERE profile_id = ${a.profileId}`;
    expect(consents).toEqual([{ notice_version: COHORT_NOTICE_VERSION, locale: 'ko-KR', withdrawn_at: null }]);
    const preview = await (await appFor(null).request(`/api/groups/join/${cohort.joinCode}?locale=ko-KR`)).json() as { name: string; notice: { version: string; paragraphs: string[] } };
    expect(preview.name).toBe('SNUTI 2027 서울');
    expect(preview.notice.version).toBe(COHORT_NOTICE_VERSION);
    expect(preview.notice.paragraphs.join(' ')).toContain('공개');
    expect(preview.notice.paragraphs.join(' ')).toContain('공유 모음');
    expect(Object.keys(preview).sort()).toEqual(['name', 'notice']);
    /* the language recorded is the one the notice was shown in, not the profile's */
    const b = await seedPerson('B', { locale: 'ko-KR' });
    expect((await appFor(b).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    expect((await t.sql`SELECT locale FROM group_consents WHERE profile_id = ${b.profileId}`)[0]!.locale).toBe('en-US');
  });

  it('leaving removes the leaver\'s saves and withdraws consent; erasing removes them for good', async () => {
    const { cohort, organizer } = await setUp();
    const a = await seedPerson('A');
    const b = await seedPerson('B');
    await join(a, cohort.joinCode); await join(b, cohort.joinCode);
    const aSave = await save(a, MIXED);
    const bSave = await save(b, MIXED);
    await appFor(a).request(`/api/inspirations/${aSave}/groups/${cohort.id}`, put({}));
    await appFor(b).request(`/api/inspirations/${bSave}/groups/${cohort.id}`, put({}));

    expect((await appFor(a).request(`/api/groups/${cohort.id}/leave`, { method: 'POST' })).status).toBe(200);
    const afterLeave = await (await appFor(b).request(`/api/groups/${cohort.id}/field`)).json() as { saves: { inspirationId: string }[] };
    expect(afterLeave.saves.map((s) => s.inspirationId)).toEqual([bSave]);
    expect((await t.sql`SELECT withdrawn_at FROM group_consents WHERE profile_id = ${a.profileId}`)[0]!.withdrawn_at).not.toBeNull();

    await eraseAccount(b.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    const afterErase = await (await appFor(organizer).request(`/api/groups/${cohort.id}/field`)).json();
    expect(afterErase).toEqual({ saves: [] });
    expect(await t.sql`SELECT 1 FROM group_inspirations WHERE profile_id = ${b.profileId}`).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM group_consents WHERE profile_id = ${b.profileId}`).toHaveLength(0);
  });

  it('an organizer erasing their account does not hand a student the organizer seat', async () => {
    const { cohort, organizer } = await setUp();
    const a = await seedPerson('A');
    await join(a, cohort.joinCode);
    await eraseAccount(organizer.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    const [seat] = await t.sql`SELECT role FROM group_members WHERE profile_id = ${a.profileId}`;
    expect(seat!.role).toBe('member');
  });

  it('a moment holding saves is not dropped from the schedule', async () => {
    const { cohort, organizer, momentId } = await setUp();
    const a = await seedPerson('A');
    await join(a, cohort.joinCode);
    await appFor(a).request(`/api/inspirations/${await save(a, MIXED)}/groups/${cohort.id}`, put({ momentId }));
    const replaced = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [] }));
    expect(replaced.status).toBe(409);
    expect(await replaced.json()).toMatchObject({ ids: [momentId] });
  });
});

describe('with WAKA_COHORTS unset', () => {
  it('nothing is reachable but leaving and taking a save out', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('A');
    await join(a, cohort.joinCode);
    const aSave = await save(a, MIXED);
    await appFor(a).request(`/api/inspirations/${aSave}/groups/${cohort.id}`, put({}));
    flagOn = false;
    for (const [path, init] of [
      [`/api/groups/join/${cohort.joinCode}`, undefined],
      ['/api/groups', undefined],
      ['/api/groups', json({ name: 'x', timezone: 'Asia/Seoul' })],
      ['/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION })],
      [`/api/groups/${cohort.id}/moments`, undefined],
      [`/api/groups/${cohort.id}/field`, undefined],
      [`/api/inspirations/${aSave}/groups/${cohort.id}`, put({})],
    ] as const) {
      const response = await appFor(a).request(path, init);
      expect(response.status, path).toBe(404);
      expect(await response.json()).toEqual({ error: 'Cohorts are not available' });
    }
    expect((await appFor(a).request(`/api/inspirations/${aSave}/groups/${cohort.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await appFor(a).request(`/api/groups/${cohort.id}/leave`, { method: 'POST' })).status).toBe(200);
  });
});

describe('nobody joins nameless', () => {
  it('a profile with no name gives one at the door; a chosen name is never replaced', async () => {
    const { cohort } = await setUp();
    const nameless = await seedPerson('');
    const refused = await join(nameless, cohort.joinCode);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'name_required' });
    const named = await appFor(nameless).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, name: '  하린 Harin ' }));
    expect(named.status).toBe(200);
    const [row] = await t.sql`SELECT name FROM profiles WHERE id = ${nameless.profileId}`;
    expect(row!.name).toBe('하린 Harin');
    const chosen = await seedPerson('Sam 샘');
    expect((await appFor(chosen).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, name: 'Other' }))).status).toBe(200);
    const [kept] = await t.sql`SELECT name FROM profiles WHERE id = ${chosen.profileId}`;
    expect(kept!.name).toBe('Sam 샘');
  });
});

it('tells a person which list their own address is not on, and nothing of an address that is not proven', async () => {
  vi.stubEnv('WAKA_ADMIN_EMAILS', `${ORGANIZER}, only-admin@example.test`);
  try {
    const ask = async (person: Person | null) => { const answer = await appFor(person).request('/api/groups/console'); return answer.status === 200 ? answer.json() : answer.status; };
    const runner = await seedPerson('Runner', { email: ORGANIZER, verified: true });
    expect(await ask(runner)).toEqual({ proven: true, admin: true, organizer: true });
    expect(await ask(await seedPerson('Admin', { email: 'only-admin@example.test', verified: true }))).toEqual({ proven: true, admin: true, organizer: false });
    expect(await ask(await seedPerson('Student', { email: 'student@example.test', verified: true }))).toEqual({ proven: true, admin: false, organizer: false });
    await t.sql`UPDATE accounts SET email_verified_at = NULL WHERE email = ${ORGANIZER}`;
    expect(await ask(runner)).toEqual({ proven: false, admin: false, organizer: false });
    expect(await ask(null)).toBe(401); flagOn = false; expect(await ask(runner)).toBe(404);
  } finally { vi.unstubAllEnvs(); }
});
