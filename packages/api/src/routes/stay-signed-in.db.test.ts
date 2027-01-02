/**
 * THIRTY DAYS FROM THE LAST USE, 180 AT THE LONGEST (2026-12-29).
 *
 * A session ended thirty days after signing in, for somebody here every day
 * too. A browser that behaves like one (it drops its cookie when the cookie
 * says) walks the days here: the row and the cookie move together, once a
 * day, and every way a session is ended still ends one that was moved.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `../lib/db.js` gives this file's
 * disposable database, over a pool so two requests can really overlap, and
 * `../lib/attachment-sweep.js` stands in for the stored objects, because
 * there is no bucket here. The day is a pretend one (`Date` alone). Sign-up,
 * tokens, the middleware, the routes and their SQL are the real ones.
 */
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';
import postgres, { type Sql } from 'postgres';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import * as schema from '../db/index.js';
import type { getDb } from '../lib/db.js';
const state = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof getDb> }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/attachment-sweep.js', () => ({ sweepAttachmentObjects: vi.fn(async () => undefined) }));
import { signSessionToken, verifySessionToken } from '../lib/auth.js';
import { requireAuth, type AuthEnv } from '../lib/middleware.js';
import { createSessionRow, lookupSession, stayLonger } from '../lib/session.js';
import { mintMobileSession } from './auth-mobile.js';
import { authRoutes } from './auth.js';
import { sessionsRoutes } from './sessions.js';

const app = new Hono().route('/api/auth', authRoutes).route('/api/sessions', sessionsRoutes)
  .route('/', new Hono<AuthEnv>().get('/api/anything', requireAuth, (c) => c.json({ ok: true })));
const DAY = 86_400_000;
const PASSWORD = '맞는 비밀번호 right-one';
let t: TestDatabase, pool: Sql;
beforeAll(async () => {
  t = await createTestDatabase();
  pool = postgres(process.env.DB_CONNECTION_URL!, { max: 6, prepare: false, connection: { search_path: `${t.schemaName},public` }, onnotice: () => {} });
  state.db = drizzle(pool, { schema }) as unknown as ReturnType<typeof getDb>;
  /* every time a session's end is written, counted by the database itself */
  await t.sql.unsafe(`
    CREATE TABLE end_moved (id uuid);
    CREATE FUNCTION note_end_moved() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO end_moved VALUES (NEW.id); RETURN NEW; END $$;
    CREATE TRIGGER end_moved AFTER UPDATE ON sessions FOR EACH ROW WHEN (OLD.expires_at IS DISTINCT FROM NEW.expires_at) EXECUTE FUNCTION note_end_moved();`);
});
let start: number;
beforeEach(async () => {
  await t.truncateAll(); await t.sql`TRUNCATE end_moved`;
  vi.useFakeTimers({ toFake: ['Date'] }); start = Date.now();
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await pool?.end({ timeout: 2 }); await t?.cleanup(); });
const onDay = (day: number) => vi.setSystemTime(start + day * DAY);
const moves = async () => (await t.sql`SELECT count(*)::int AS n FROM end_moved`)[0]!.n as number;

/** A browser: it keeps the cookie it is given for as long as it was told, and no longer. */
class Browser {
  jar: { value: string; until: number } | null = null;
  async ask(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.jar && this.jar.until > Date.now()) headers.set('Cookie', `waka_session=${this.jar.value}`);
    if (init.body) headers.set('Content-Type', 'application/json');
    const answer = await app.request(path, { ...init, headers });
    for (const line of answer.headers.getSetCookie()) {
      const [, value, age] = /^waka_session=([^;]*);.*Max-Age=(\d+)/.exec(line) ?? [];
      if (age !== undefined) this.jar = Number(age) > 0 ? { value: value!, until: Date.now() + Number(age) * 1000 } : null;
    }
    return answer;
  }
  me = () => this.ask('/api/auth/me');
}
const gave = (answer: Response) => answer.headers.getSetCookie().filter((line) => line.startsWith('waka_session='));
async function join(email = `${randomUUID()}@example.test`) {
  const browser = new Browser();
  const made = await browser.ask('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email, password: PASSWORD, name: '지민 Jimin', agreedToTerms: true, attestedAdult: true }) });
  expect(made.status).toBe(201);
  const { token, account, profile } = await made.json() as { token: string; account: { id: string }; profile: { id: string } };
  return { browser, email, token, accountId: account.id, profileId: profile.id };
}
const rowOf = async (profileId: string) => {
  const [row] = await t.sql`SELECT id, created_at, expires_at FROM sessions WHERE profile_id = ${profileId} ORDER BY created_at LIMIT 1`;
  return row ? { id: row.id as string, began: new Date(row.created_at).getTime(), ends: new Date(row.expires_at).getTime() } : null;
};
const bearer = (token: string, path = '/api/anything') => app.request(path, { headers: { Authorization: `Bearer ${token}` } });
/** Joined, and moved once on day 20: the session every ending below has to end. */
async function movedOnce() {
  const kim = await join(); onDay(20);
  expect((await kim.browser.me()).status).toBe(200);
  expect((await rowOf(kim.profileId))!.ends).toBeGreaterThan(start + 49.9 * DAY);
  return kim;
}

it('here every few days: signed in past day 30, moved at most once a day, over on day 180', async () => {
  const kim = await join();
  let last = 0;
  for (let day = 1; day <= 179; day += 7) {
    onDay(day);
    for (let i = 0; i < 3; i += 1) expect((await kim.browser.me()).status, `day ${day}`).toBe(200);
    last += 1;
    expect(await moves(), `day ${day}: one move, however many opens`).toBe(Math.min(last, 23));
    const row = (await rowOf(kim.profileId))!;
    /* the cookie, the row and the token: none is left behind by another */
    expect(Math.abs(kim.browser.jar!.until - row.ends), 'cookie and row end together').toBeLessThanOrEqual(1500);
    expect(row.ends).toBeLessThanOrEqual((await verifySessionToken(kim.token))!.exp * 1000);
    expect(row.ends).toBe(Math.min(start + (day + 30) * DAY, row.ends));
  }
  onDay(179.9); expect((await kim.browser.me()).status).toBe(200);
  onDay(180.01); expect((await kim.browser.me()).status, 'the hard end').toBe(401);
  expect((await bearer(kim.token)).status, 'nor for the token by itself').toBe(401);
});

it('here on two days running: moved on both; again within the day: not', async () => {
  const kim = await join();
  onDay(0.9); await kim.browser.me(); expect(await moves()).toBe(0);
  onDay(1.1); expect(gave(await kim.browser.me())).toHaveLength(1); expect(await moves()).toBe(1);
  onDay(2.0); expect(gave(await kim.browser.me())).toHaveLength(0); expect(await moves()).toBe(1);
  onDay(2.2); expect(gave(await kim.browser.me())).toHaveLength(1); expect(await moves()).toBe(2);
});

it('away for thirty days: over, and coming back does not wake it', async () => {
  const kim = await movedOnce(); const ends = (await rowOf(kim.profileId))!.ends;
  onDay(50.01);
  expect((await kim.browser.me()).status).toBe(401);
  expect((await bearer(kim.token)).status, 'the token is still in date; the row is what ends it').toBe(401);
  expect((await rowOf(kim.profileId))!.ends).toBe(ends);
});

it('only opening WAKA moves a browser: no other answer carries its cookie', async () => {
  const kim = await join(); onDay(10);
  const other = await kim.browser.ask('/api/anything');
  expect([other.status, gave(other).length, await moves()]).toEqual([200, 0, 0]);
});

it('two tabs at once are one move', async () => {
  const kim = await join(); onDay(10);
  const answers = await Promise.all(Array.from({ length: 6 }, () => kim.browser.me()));
  expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 200, 200]);
  expect(await moves()).toBe(1);
  expect(answers.filter((a) => gave(a).length)).toHaveLength(1);
  expect(answers.flatMap(gave)[0]).toContain(`waka_session=${kim.token};`);
});

it('the app, which holds its token and has no cookie, is moved by any request', async () => {
  const kim = await join();
  await t.sql`DELETE FROM sessions`;
  const { token } = await state.db.transaction((tx) => mintMobileSession(tx, kim.profileId, kim.email, 'im.waka.app'));
  onDay(29); const answer = await bearer(token);
  expect([answer.status, gave(answer).length, await moves()]).toEqual([200, 0, 1]);
  onDay(58); expect((await bearer(token)).status).toBe(200);
});

it('what was given an end of its own keeps it: a connected tool, an agent, a first visit, one signed in before this', async () => {
  const kim = await join();
  await t.sql`DELETE FROM sessions`;
  const [agent] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${kim.accountId}, 'agent', 'Noah') RETURNING id`;
  const [guest] = await t.sql`INSERT INTO accounts (email, guest_expires_at) VALUES ('guest-one@example.test', now() + interval '400 days') RETURNING id`;
  const [visitor] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${guest!.id}, 'human', 'Visitor') RETURNING id`;
  const plain = await signSessionToken({ profileId: kim.profileId, email: kim.email });
  await createSessionRow({ profileId: kim.profileId, token: plain, deviceLabel: 'a tool, or a browser from before' });
  /* the last two are signed as if they stayed: the row's own profile and account still refuse */
  const asAgent = await signSessionToken({ profileId: agent!.id, email: kim.email, stays: true });
  await createSessionRow({ profileId: agent!.id, token: asAgent });
  const asGuest = await signSessionToken({ profileId: visitor!.id, email: 'guest-one@example.test', stays: true });
  await createSessionRow({ profileId: visitor!.id, token: asGuest, expiresAt: new Date(start + 7 * DAY) });
  onDay(6);
  for (const token of [plain, asAgent, asGuest]) {
    const cookie = await app.request('/api/auth/me', { headers: { Cookie: `waka_session=${token}` } });
    expect([cookie.status, gave(cookie).length]).toEqual([200, 0]);
    await bearer(token);
  }
  expect(await moves()).toBe(0);
  onDay(30.01);
  for (const token of [plain, asAgent, asGuest]) expect((await bearer(token)).status).toBe(401);
});

it('Sign out ends one that was moved, and its answer gives no cookie back', async () => {
  const kim = await movedOnce(); onDay(25);
  const out = await kim.browser.ask('/api/auth/logout', { method: 'POST' });
  expect(gave(out)).toEqual([expect.stringContaining('Max-Age=0')]);
  expect(kim.browser.jar).toBeNull(); expect(await rowOf(kim.profileId)).toBeNull();
  expect((await bearer(kim.token)).status).toBe(401);
});

it('signed out from another device, one or all of them: over at the next request', async () => {
  const kim = await movedOnce(); const lee = await movedOnce2();
  const desk = new Browser(), laptop = new Browser();
  for (const other of [desk, laptop]) await other.ask('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: kim.email, password: PASSWORD }) });
  onDay(28); await desk.me(); await laptop.me();
  const { sessions } = await (await desk.ask('/api/sessions')).json() as { sessions: Array<{ id: string; current: boolean }> };
  expect(sessions).toHaveLength(3);
  for (const other of sessions.filter((one) => !one.current)) expect((await desk.ask(`/api/sessions/${other.id}`, { method: 'DELETE' })).status).toBe(200);
  expect((await kim.browser.me()).status).toBe(401); expect((await laptop.me()).status).toBe(401);
  expect((await desk.me()).status, 'the one that asked').toBe(200);
  expect((await lee.browser.me()).status, 'nobody else').toBe(200);
  async function movedOnce2() { onDay(0); return movedOnce(); }
});

it('a new password ends every other one that was moved', async () => {
  const kim = await movedOnce(); const desk = new Browser();
  await desk.ask('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: kim.email, password: PASSWORD }) });
  onDay(28);
  const changed = await desk.ask('/api/auth/me/password', { method: 'POST', body: JSON.stringify({ currentPassword: PASSWORD, newPassword: '새로운 비밀번호 new-one' }) });
  expect([changed.status, gave(changed).length]).toEqual([200, 0]);
  expect((await kim.browser.me()).status).toBe(401); expect((await desk.me()).status).toBe(200);
});

it('deleting the account ends it, and its answer gives no cookie back', async () => {
  const kim = await movedOnce(); onDay(25);
  const gone = await kim.browser.ask('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ confirmation: 'DELETE', currentPassword: PASSWORD }) });
  expect([gone.status, gave(gone)]).toEqual([200, [expect.stringContaining('Max-Age=0')]]);
  expect(await rowOf(kim.profileId)).toBeNull(); expect((await bearer(kim.token)).status).toBe(401);
});

/* The gap between "who is this" and "give them thirty more days": what was
   true at the first may be over by the second. */
it('ended in between: nothing is moved and nothing is made', async () => {
  const kim = await join(); onDay(10);
  const session = (await lookupSession(kim.token))!; const signed = (await verifySessionToken(kim.token))!;
  await t.sql`UPDATE sessions SET expires_at = ${new Date(Date.now() - 1000).toISOString()}`;
  expect(await stayLonger(session, signed)).toBeNull();
  await t.sql`DELETE FROM sessions`;
  expect(await stayLonger(session, signed)).toBeNull();
  expect(await t.sql`SELECT 1 FROM sessions`).toHaveLength(0);
});

/* `FOR UPDATE` on the account is what an erasure and a password change hold;
   on the session, what a revocation does. */
it.each(['accounts', 'sessions'] as const)('while %s is held by somebody ending it: the page is answered at once, unmoved', async (table) => {
  const kim = await join(); onDay(10);
  let release!: () => void; let held!: () => void;
  const holding = new Promise<void>((yes) => { held = yes; });
  const until = new Promise<void>((yes) => { release = yes; });
  const other = pool.begin(async (tx) => { await tx.unsafe(`SELECT 1 FROM ${table} FOR UPDATE`); held(); await until; });
  await holding;
  try {
    const answer = await Promise.race([kim.browser.me(), new Promise<null>((none) => { setTimeout(() => none(null), 3000); })]);
    expect(answer, 'it did not wait').not.toBeNull();
    expect([answer!.status, gave(answer!).length]).toEqual([200, 0]);
  } finally { release(); await other; }
  expect(await moves()).toBe(0);
  expect(gave(await kim.browser.me()), 'and it is asked again next time').toHaveLength(1);
});

it('a read that is not due writes no end and asks the database nothing more', async () => {
  const kim = await join(); onDay(0.5);
  const session = (await lookupSession(kim.token))!; const signed = (await verifySessionToken(kim.token))!;
  const asked = vi.spyOn(state.db, 'update');
  for (let i = 0; i < 100; i += 1) expect(await stayLonger(session, signed)).toBeNull();
  expect(asked).not.toHaveBeenCalled(); asked.mockRestore();
});
