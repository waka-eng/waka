/**
 * DELETING THE ACCOUNT ASKS FOR THE PASSWORD AGAIN (compliance gap G17).
 *
 * A session lasts thirty days. With the session alone the door refuses and
 * nothing is deleted; with a wrong password the same, and the wrong answers
 * are counted by the sign-in door's limiter until it says wait; with the
 * right password the account and everything under it go, as before. An
 * account that has no password is not asked for one.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` selects this file's disposable
 * database, and `sweepAttachmentObjects` records the stored objects it was
 * asked to remove, because there is no bucket here. Sign-up, bcrypt,
 * sessions, the limiter, the erasure and its SQL are the real ones.
 */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { getDb } from '../lib/db.js';
const state = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof getDb>, sweep: vi.fn() }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/attachment-sweep.js', () => ({ sweepAttachmentObjects: state.sweep }));
import { signSessionToken } from '../lib/auth.js';
import { IDENTIFIER_FAILURE_BUDGET } from '../lib/login-throttle.js';
import { createSessionRow } from '../lib/session.js';
import { authRoutes } from './auth.js';

const app = new Hono().route('/', authRoutes);
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db as unknown as ReturnType<typeof getDb>; });
beforeEach(async () => { await t.truncateAll(); state.sweep.mockReset().mockResolvedValue(undefined); });
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await t?.cleanup(); });

const PASSWORD = '맞는 비밀번호 right-one';
async function person() {
  const email = `${randomUUID()}@example.test`;
  const made = await app.request('/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, name: '지민 Jimin', agreedToTerms: true, attestedAdult: true }) });
  expect(made.status).toBe(201);
  const { token, account, profile } = await made.json() as { token: string; account: { id: string }; profile: { id: string } };
  await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profile.id}, '오늘 본 것 something seen today')`;
  return { email, token, accountId: account.id, profileId: profile.id };
}
const erase = (token: string, body: Record<string, unknown>) => app.request('/me', {
  method: 'DELETE', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmation: 'DELETE', ...body }),
});
const left = async (accountId: string, profileId: string) => ({
  accounts: (await t.sql`SELECT 1 FROM accounts WHERE id = ${accountId}`).length,
  saves: (await t.sql`SELECT 1 FROM inspirations WHERE profile_id = ${profileId}`).length,
});
const me = (token: string) => app.request('/me', { headers: { Authorization: `Bearer ${token}` } });

it('a session alone does not delete: the password is asked for, and nothing is gone', async () => {
  const kim = await person();
  const answer = await erase(kim.token, {});
  expect([answer.status, await answer.json()]).toEqual([403, expect.objectContaining({ code: 'password_required' })]);
  expect(await left(kim.accountId, kim.profileId)).toEqual({ accounts: 1, saves: 1 });
  expect((await me(kim.token)).status, 'the session still stands').toBe(200);
  expect(answer.headers.get('Set-Cookie')).toBeNull();
  /* Not being asked yet is not a wrong answer: it spends nothing. */
  expect(await t.sql`SELECT 1 FROM login_failures`).toHaveLength(0);
});

it('a wrong password refuses and deletes nothing', async () => {
  const kim = await person();
  const answer = await erase(kim.token, { currentPassword: '틀린 비밀번호 wrong-one' });
  expect([answer.status, await answer.json()]).toEqual([403, expect.objectContaining({ code: 'incorrect_current_password' })]);
  expect(await left(kim.accountId, kim.profileId)).toEqual({ accounts: 1, saves: 1 });
  expect((await me(kim.token)).status).toBe(200);
  expect(state.sweep).not.toHaveBeenCalled();
});

it('the right password deletes the account and everything under it, as before', async () => {
  const kim = await person(), other = await person();
  const answer = await erase(kim.token, { currentPassword: PASSWORD });
  expect([answer.status, await answer.json()]).toEqual([200, { ok: true }]);
  expect(answer.headers.get('Set-Cookie')).toContain('Max-Age=0');
  expect(await left(kim.accountId, kim.profileId)).toEqual({ accounts: 0, saves: 0 });
  expect((await me(kim.token)).status).toBe(401);
  /* And nobody else's. */
  expect(await left(other.accountId, other.profileId)).toEqual({ accounts: 1, saves: 1 });
});

it('wrong answers are counted by the sign-in limiter: after the budget even the right password waits', async () => {
  const kim = await person();
  for (let i = 0; i < IDENTIFIER_FAILURE_BUDGET; i += 1) expect((await erase(kim.token, { currentPassword: `guess-${i}` })).status).toBe(403);
  const held = await erase(kim.token, { currentPassword: PASSWORD });
  expect(held.status).toBe(429);
  expect(Number(held.headers.get('Retry-After'))).toBeGreaterThan(0);
  expect(await left(kim.accountId, kim.profileId)).toEqual({ accounts: 1, saves: 1 });
  /* One budget with Change password: guesses at one door are not fresh at the other. */
  const change = await app.request('/me/password', { method: 'POST', headers: { Authorization: `Bearer ${kim.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: PASSWORD, newPassword: 'a-new-password-1234' }) });
  expect(change.status).toBe(429);
});

it('an account with no password (Google, Apple) is not asked for one', async () => {
  const email = `${randomUUID()}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Ben 벤') RETURNING id`;
  const token = await signSessionToken({ profileId: profile!.id as string, email });
  await createSessionRow({ profileId: profile!.id as string, token });
  expect((await (await me(token)).json() as { account: { hasPassword: boolean } }).account.hasPassword).toBe(false);
  expect((await erase(token, {})).status).toBe(200);
  expect(await left(account!.id as string, profile!.id as string)).toEqual({ accounts: 0, saves: 0 });
});

it('who am I says whether there is a password to ask for, and never the password', async () => {
  const kim = await person();
  const body = await (await me(kim.token)).json() as { account: Record<string, unknown> };
  expect(body.account.hasPassword).toBe(true);
  expect(JSON.stringify(body)).not.toMatch(/passwordHash|\$2[aby]\$/);
});

it('the word DELETE is still required, password or not', async () => {
  const kim = await person();
  const answer = await app.request('/me', { method: 'DELETE', headers: { Authorization: `Bearer ${kim.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmation: 'delete', currentPassword: PASSWORD }) });
  expect(answer.status).toBe(400);
  expect(await left(kim.accountId, kim.profileId)).toEqual({ accounts: 1, saves: 1 });
});
