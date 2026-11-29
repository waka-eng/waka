/** THE FIRST VISIT, END TO END (founder, 2026-11-29: experience first,
 * account last).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` selects a disposable schema;
 * the model provider's `reactToSave` is a recorded fake (no live model);
 * Google's token exchange is a stubbed `fetch` returning synthetic claims;
 * the passkey is a software authenticator built here on node:crypto (a real
 * P-256 key, real CBOR, real signatures), so `@simplewebauthn/server`
 * verifies it exactly as it verifies a phone. Routes, middleware, sessions,
 * the save, its job, the keep, the email link and every SQL constraint run
 * for real. All data is synthetic. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign, type KeyObject } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { getDb } from '../lib/db.js';

const state = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof getDb> }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/google-oauth.js', () => ({
  getGoogleClientId: () => 'test-google-client', getGoogleClientSecret: () => 'test-google-secret',
  getGoogleRedirectUri: () => 'http://localhost/api/auth/google/callback',
  getOAuthRedirectOrigin: () => 'http://localhost',
}));
import { app } from '../index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { clearExpiredLinkPasswords, localEmailOutbox } from '../lib/email-link.js';
import { sweepExpiredGuests } from '../lib/first-visit.js';
import { issueSignInChallenge } from '../lib/passkeys.js';
import { setDefaultModelProviderForTests, type ModelProvider } from '../lib/model-provider.js';
import { drainBackgroundJobs } from '../lib/queue.js';

const WEB = 'http://localhost:3010';
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db as ReturnType<typeof getDb>; });
beforeEach(async () => {
  await t.truncateAll();
  localEmailOutbox.length = 0;
  vi.stubEnv('WAKA_FIRST_VISIT', '1');
  vi.stubEnv('WAKA_STAGE', 'test');
  vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'off');
  vi.stubEnv('PUBLIC_WEB_URL', WEB);
  vi.stubEnv('SST_RESOURCE_App', undefined);
  vi.stubEnv('WAKA_TRUSTED_PROXY_HOPS', undefined);
  vi.stubEnv('WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2', '0');
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  for (const name of ['WAKA_GUEST_SAVES', 'WAKA_GUEST_REACTIONS', 'WAKA_GUEST_PER_STAGE_HOUR', 'WAKA_GUEST_PER_STAGE_DAY', 'WAKA_GUEST_PER_SOURCE_DAY']) vi.stubEnv(name, undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); });
afterAll(async () => { await t?.cleanup(); });

/** One browser: a cookie jar, the page's origin, JSON in and out. */
class Browser {
  cookies = new Map<string, string>();
  /** set on a deployed stage, which counts visitors by their address */
  forwarded: string | null = null;
  constructor(public origin = WEB) { if (origin !== WEB) this.forwarded = '203.0.113.7'; }
  header() { return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '); }
  take(response: Response) {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';');
      const [name, ...value] = pair!.trim().split('=');
      if (attributes.some((part) => /^\s*max-age=0\s*$/i.test(part)) || value.join('=') === '') this.cookies.delete(name!);
      else this.cookies.set(name!, value.join('='));
    }
    return response;
  }
  async send(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { Origin: this.origin, ...(this.forwarded ? { 'X-Forwarded-For': this.forwarded } : {}), ...extra };
    if (this.cookies.size) headers.Cookie = this.header();
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = this.take(await app.request(path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), redirect: 'manual' }));
    /* a link is mailed by the worker: run it, as the deployed worker would */
    if (/^\/api\/auth\/(?:email-link|keep\/password)$/.test(path)) await deliverMail();
    return response;
  }
  get(path: string) { return this.send('GET', path); }
  post(path: string, body: unknown = {}) { return this.send('POST', path, body); }
}
/** Run only the queued mail, as the worker would right after the request. */
async function deliverMail() {
  await t.sql`UPDATE background_jobs SET run_after = run_after + interval '1 day' WHERE type <> 'send_email_link' AND status = 'pending'`;
  await drainBackgroundJobs({ limit: 10, now: new Date(Date.now() + 1000) });
  await t.sql`UPDATE background_jobs SET run_after = run_after - interval '1 day' WHERE type <> 'send_email_link' AND status = 'pending'`;
}
async function guest(browser = new Browser()) {
  const response = await browser.post('/api/auth/guest', {});
  expect(response.status).toBe(201);
  const body = await response.json() as { account: { id: string; guest: boolean; email: string }; profile: { id: string } };
  return { browser, ...body };
}
async function saveWords(browser: Browser, text: string) {
  return browser.send('POST', '/api/inspirations', { text }, { 'Idempotency-Key': randomUUID() });
}
const tokenIn = (link: string) => new URL(link).searchParams.get('link')!;
/** Keep by password: the address is proven by the link it is sent, opened
    in the same browser, before the password is set. */
async function keepByPassword(browser: Browser, email: string, password = 'synthetic-password') {
  const asked = await browser.post('/api/auth/keep/password', { email, password });
  expect(await asked.json()).toEqual({ sent: true });
  const message = localEmailOutbox.at(-1)!;
  expect(message.to).toBe(email);
  return browser.post('/api/auth/email-link/complete', { token: tokenIn(message.link) });
}

describe('with the flag off, no guest is made, and nobody is locked out', () => {
  it('makes no guest, and every way back in still answers', async () => {
    vi.stubEnv('WAKA_FIRST_VISIT', '0');
    const browser = new Browser();
    expect(await (await browser.get('/api/auth/first-visit')).json()).toMatchObject({ enabled: false });
    expect((await browser.post('/api/auth/guest', {})).status).toBe(404);
    expect((await browser.post('/api/auth/passkey/sign-in/options', {})).status).toBe(200);
    expect((await browser.post('/api/auth/email-link', { email: 'a@example.test', intent: 'sign_in' })).status).toBe(200);
    expect((await browser.get('/api/auth/signup-admission?flow=guest')).status).toBe(400);
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(0);
  });
});

describe('a first visit', () => {
  it('begins as a guest with a cookie that ends with the week, and gets its own guest back', async () => {
    const browser = new Browser();
    const response = await browser.post('/api/auth/guest', { preferredLocale: 'ko-KR' });
    expect(response.status).toBe(201);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith('waka_session='))!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(Number(/Max-Age=(\d+)/.exec(cookie)![1])).toBeLessThanOrEqual(7 * 24 * 3600);
    const body = await response.json() as any;
    expect(body.account).toMatchObject({ guest: true, email: '', isAdmin: false });
    expect(body.profile).toMatchObject({ type: 'human', name: '', preferredLocale: 'ko-KR', publicProfileEnabled: false });
    const [row] = await t.sql`SELECT a.email, a.guest_expires_at, s.expires_at FROM accounts a JOIN profiles p ON p.account_id=a.id JOIN sessions s ON s.profile_id=p.id`;
    expect(row.email).toMatch(/^guest-[0-9a-f-]{36}@waka\.invalid$/);
    expect(new Date(row.guest_expires_at).getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600e3);
    expect(new Date(row.expires_at).getTime()).toBeLessThanOrEqual(new Date(row.guest_expires_at).getTime());
    const me = await browser.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect((await me.json() as any).account.guest).toBe(true);
    const again = await browser.post('/api/auth/guest', {});
    expect(again.status).toBe(200);
    expect((await again.json() as any).profile.id).toBe(body.profile.id);
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(1);
    expect(await t.sql`SELECT id FROM guest_starts`).toHaveLength(1);
  });

  it('is refused cross site, and without JSON', async () => {
    expect((await new Browser('https://evil.example').post('/api/auth/guest', {})).status).toBe(403);
    const plain = await app.request('/api/auth/guest', { method: 'POST', headers: { Origin: WEB, 'Content-Type': 'text/plain' }, body: '{}' });
    expect(plain.status).toBe(415);
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(0);
  });

  it('is not made for a browser already signed in', async () => {
    const browser = new Browser();
    expect((await browser.post('/api/auth/signup', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).status).toBe(201);
    expect(await (await browser.post('/api/auth/guest', {})).json()).toMatchObject({ code: 'signed_in' });
  });

  it('reaches nothing but its own list: no keys, agents, sharing, export, introductions or settings', async () => {
    const { browser } = await guest();
    for (const [method, path] of [['GET', '/api/signals'], ['GET', '/api/top-of-mind'], ['POST', '/api/agent-keys'], ['GET', '/api/keeper-keys'],
      ['POST', '/api/keeper-keys'], ['GET', '/api/export'], ['GET', '/api/introductions'], ['POST', '/api/introductions/consent'],
      ['GET', '/api/profiles'], ['GET', '/api/sessions'], ['PATCH', '/api/auth/me/profile'], ['PATCH', '/api/auth/me/preferences'],
      ['DELETE', '/api/auth/me'], ['GET', '/api/auth/cli/start'], ['GET', '/api/conversations'], ['GET', '/api/principles']] as const) {
      const response = await browser.send(method, path, method === 'GET' ? undefined : {});
      expect([method, path, response.status]).toEqual([method, path, 403]);
    }
    /* A guest's token is a browser cookie, never a bearer credential. */
    const token = browser.cookies.get('waka_session')!;
    const bearer = await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    expect(bearer.status).toBe(403);
  });

  it('saves a few things, each asking for its line back once, and no more than its limits', async () => {
    vi.stubEnv('WAKA_GUEST_SAVES', '3');
    vi.stubEnv('WAKA_GUEST_REACTIONS', '2');
    const { browser, profile } = await guest();
    const ids: string[] = [];
    for (const text of ['A studio with one chair in it, rented by the hour.', 'Make room before you make more.', 'Tea, poured slowly.']) {
      const saved = await saveWords(browser, text);
      expect(saved.status).toBe(201);
      ids.push((await saved.json() as any).inspiration.id);
    }
    const refused = await saveWords(browser, 'One more.');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'guest_save_limit' });
    const jobs = await t.sql`SELECT type::text, payload->>'inspirationId' AS id FROM background_jobs WHERE profile_id=${profile.id} ORDER BY created_at`;
    expect(jobs.filter((job) => job.type === 'react_to_save').map((job) => job.id)).toEqual(ids.slice(0, 2));
    expect(jobs.some((job) => job.type === 'generate_hunch')).toBe(false);

    setDefaultModelProviderForTests({ reactToSave: async () => ({ line: 'A one chair studio. Small on purpose?', anchor: 'chair', connectsTo: [] }) } as unknown as ModelProvider);
    await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
    await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
    expect(await (await browser.get(`/api/inspirations/${ids[0]}/reaction`)).json()).toMatchObject({ phase: 'ready', line: 'A one chair studio. Small on purpose?' });
    expect(await (await browser.get(`/api/inspirations/${ids[2]}/reaction`)).json()).toEqual({ phase: 'none' });
  });

  it('is bounded per stage before anything is made', async () => {
    vi.stubEnv('WAKA_GUEST_PER_STAGE_HOUR', '1');
    await guest();
    const second = await new Browser().post('/api/auth/guest', {});
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({ code: 'guest_capacity' });
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(1);
  });

  it('ends after its week: nothing acts for it, and the sweep erases it and everything it saved', async () => {
    const { browser, account } = await guest();
    expect((await saveWords(browser, 'Something to forget.')).status).toBe(201);
    const kept = await guest(new Browser());
    await t.sql`UPDATE accounts SET guest_expires_at = now() - interval '1 minute' WHERE id=${account.id}`;
    expect((await browser.get('/api/auth/me')).status).toBe(401);
    const swept = await sweepExpiredGuests(state.db, new Date(), (id, eligible) => eraseAccount(id, { db: state.db, deleteAttachmentObjects: async () => {}, eligible }));
    expect(swept).toBe(1);
    expect(await t.sql`SELECT id FROM accounts WHERE id=${account.id}`).toHaveLength(0);
    expect(await t.sql`SELECT id FROM inspirations`).toHaveLength(0);
    expect(await t.sql`SELECT id FROM accounts WHERE id=${kept.account.id}`).toHaveLength(1);
  });

  it('enrols its new empty profile in Embedding 2 when it begins, and a keep enrols nothing again', async () => {
    vi.stubEnv('WAKA_STAGE', 'development');
    vi.stubEnv('SST_RESOURCE_App', '{"name":"waka","stage":"development"}');
    vi.stubEnv('WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2', '1');
    vi.stubEnv('PUBLIC_WEB_URL', 'https://dev.waka.im');
    vi.stubEnv('WAKA_TRUSTED_PROXY_HOPS', '1');
    const { browser, profile } = await guest(new Browser('https://dev.waka.im'));
    expect(await t.sql`SELECT profile_id FROM profile_embedding_indexes WHERE profile_id=${profile.id}`).toHaveLength(1);
    const device = new SoftAuthenticator('dev.waka.im', 'https://dev.waka.im');
    const { options } = await (await browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(200);
    expect(await t.sql`SELECT profile_id FROM profile_embedding_indexes WHERE profile_id=${profile.id}`).toHaveLength(1);
  });
});

describe('keeping it', () => {
  it('with a password keeps the same profile and its saves, ends the guest session, and signs in after', async () => {
    const { browser, profile } = await guest();
    expect((await saveWords(browser, 'Make room before you make more.')).status).toBe(201);
    expect((await browser.send('PATCH', '/api/auth/guest/profile', { name: '윤지', preferredLocale: 'ko-KR' })).status).toBe(200);
    const guestToken = browser.cookies.get('waka_session')!;
    const email = `${randomUUID()}@example.test`;
    const kept = await keepByPassword(browser, email);
    expect(kept.status).toBe(200);
    const body = await kept.json() as any;
    expect(body.profile).toMatchObject({ id: profile.id, name: '윤지', preferredLocale: 'ko-KR' });
    expect(body.account).toMatchObject({ guest: false, email });
    expect(body.account.onboardingCompletedAt).not.toBeNull();
    expect(browser.cookies.get('waka_session')).not.toBe(guestToken);
    expect(await t.sql`SELECT profile_id FROM inspirations`).toEqual([{ profile_id: profile.id }]);
    const stale = await app.request('/api/auth/me', { headers: { Cookie: `waka_session=${guestToken}` } });
    expect(stale.status).toBe(401);
    expect((await browser.get('/api/signals')).status).toBe(200);
    expect((await new Browser().post('/api/auth/login', { email, password: 'synthetic-password' })).status).toBe(200);
    expect(await (await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).json()).toMatchObject({ code: 'not_guest' });
  });

  it('sets no password before the address is proven: the asking alone changes nothing', async () => {
    const { browser, account } = await guest();
    expect((await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).status).toBe(200);
    expect(await t.sql`SELECT password_hash, guest_expires_at IS NOT NULL AS guest FROM accounts WHERE id=${account.id}`).toEqual([{ password_hash: null, guest: true }]);
  });

  it('never into an address that already has an account, and never says so before the mailbox does', async () => {
    const email = `${randomUUID()}@example.test`;
    expect((await new Browser().post('/api/auth/signup', { email, password: 'synthetic-password' })).status).toBe(201);
    const { browser } = await guest();
    /* the answer to the asking is the same as for a free address */
    const taken = await keepByPassword(browser, email);
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ code: 'email_taken' });
    expect(await (await browser.get('/api/auth/me')).json()).toMatchObject({ account: { guest: true } });
    expect((await browser.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox.at(-1)!.link) })).status).toBe(400);
    expect((await browser.post('/api/auth/keep/password', { email: 'someone@waka.invalid', password: 'synthetic-password' })).status).toBe(400);
  });

  it('is tried a few times per guest, not forever', async () => {
    const { browser } = await guest();
    for (let i = 0; i < 3; i += 1) expect((await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).status).toBe(200);
    expect((await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).status).toBe(429);
  });

  it('once, when two keeps race', async () => {
    const { browser, account } = await guest();
    for (let i = 0; i < 2; i += 1) await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' });
    const [first, second] = localEmailOutbox.map((message) => tokenIn(message.link));
    const [a, b] = await Promise.all([
      browser.post('/api/auth/email-link/complete', { token: first }),
      browser.post('/api/auth/email-link/complete', { token: second }),
    ]);
    /* the first keep ends the guest session, and the link bound to it with it */
    expect([a.status, b.status].filter((status) => status === 200)).toHaveLength(1);
    const [row] = await t.sql`SELECT guest_expires_at FROM accounts WHERE id=${account.id}`;
    expect(row.guest_expires_at).toBeNull();
    expect(await t.sql`SELECT s.id FROM sessions s JOIN profiles p ON p.id=s.profile_id WHERE p.account_id=${account.id}`).toHaveLength(1);
  });

  it('with Google keeps the same account, and refuses an identity that already has one', async () => {
    const { browser, profile, account } = await guest();
    const start = await browser.get('/api/auth/google/login?keep=1');
    expect(start.status).toBe(302);
    const oauthState = new URL(start.headers.get('Location')!).searchParams.get('state')!;
    expect(browser.cookies.has('waka_oauth_keep')).toBe(true);
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const claimsFor = (email: string) => ({ iss: 'https://accounts.google.com', aud: 'test-google-client', exp: Math.floor(Date.now() / 1000) + 60,
      sub: `google-${email}`, email, email_verified: true, name: 'Verified owner' });
    const email = `${randomUUID()}@example.test`;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: `${encode({ alg: 'none' })}.${encode(claimsFor(email))}.signature` }), { status: 200 })));
    const back = await browser.get(`/api/auth/google/callback?code=c&state=${oauthState}`);
    expect(back.status).toBe(302);
    expect(new URL(back.headers.get('Location')!).pathname).toBe('/');
    const me = await (await browser.get('/api/auth/me')).json() as any;
    expect(me).toMatchObject({ account: { id: account.id, guest: false, email }, profile: { id: profile.id } });

    const other = await guest(new Browser());
    const again = await other.browser.get('/api/auth/google/login?keep=1');
    const otherState = new URL(again.headers.get('Location')!).searchParams.get('state')!;
    const refused = await other.browser.get(`/api/auth/google/callback?code=c&state=${otherState}`);
    expect(new URL(refused.headers.get('Location')!).searchParams.get('error')).toBe('keep_account_exists');
    expect(await (await other.browser.get('/api/auth/me')).json()).toMatchObject({ account: { id: other.account.id, guest: true } });
  });
});

describe('an email link', () => {
  async function account() {
    const email = `${randomUUID()}@example.test`;
    expect((await new Browser().post('/api/auth/signup', { email, password: 'synthetic-password' })).status).toBe(201);
    return email;
  }

  it('signs a returning person in once, from a POST, and answers the same for an unknown address', async () => {
    const email = await account();
    const browser = new Browser();
    expect(await (await browser.post('/api/auth/email-link', { email, intent: 'sign_in' })).json()).toEqual({ sent: true });
    expect(await (await browser.post('/api/auth/email-link', { email: `${randomUUID()}@example.test`, intent: 'sign_in' })).json()).toEqual({ sent: true });
    expect(localEmailOutbox).toHaveLength(1);
    const message = localEmailOutbox[0]!;
    expect(message.to).toBe(email);
    expect(new URL(message.link).origin).toBe(WEB);
    const token = tokenIn(message.link);
    expect(await t.sql`SELECT token_hash FROM email_link_tokens WHERE token_hash=${token}`).toHaveLength(0);
    expect(await t.sql`SELECT token_hash FROM email_link_tokens WHERE token_hash=${createHash('sha256').update(token).digest('hex')}`).toHaveLength(1);
    const done = await browser.post('/api/auth/email-link/complete', { token });
    expect(done.status).toBe(200);
    expect(await (await browser.get('/api/auth/me')).json()).toMatchObject({ account: { email } });
    expect((await new Browser().post('/api/auth/email-link/complete', { token })).status).toBe(400);
  });

  it('opened in another browser, names the account and waits to be asked (no login CSRF)', async () => {
    const email = await account();
    await new Browser().post('/api/auth/email-link', { email, intent: 'sign_in' });
    const token = tokenIn(localEmailOutbox[0]!.link);
    const elsewhere = new Browser();
    const asked = await elsewhere.post('/api/auth/email-link/complete', { token });
    expect(asked.status).toBe(409);
    const body = await asked.json() as any;
    expect(body.code).toBe('link_confirm');
    expect(body.email).toMatch(/^.•+@example\.test$/);
    expect(body.email).not.toBe(email);
    expect(elsewhere.cookies.has('waka_session')).toBe(false);
    const confirmed = await elsewhere.post('/api/auth/email-link/complete', { token, confirm: true });
    expect(confirmed.status).toBe(200);
    expect(await (await elsewhere.get('/api/auth/me')).json()).toMatchObject({ account: { email } });
  });

  it('asked again, resends the same link at most once a minute; a stranger asking can never lock the owner out', async () => {
    const email = await account();
    for (let i = 0; i < 25; i += 1) expect((await new Browser().post('/api/auth/email-link', { email, intent: 'sign_in' })).status).toBe(200);
    expect(await t.sql`SELECT count(*)::int AS n FROM email_link_tokens WHERE email=${email}`).toEqual([{ n: 1 }]);
    expect(localEmailOutbox).toHaveLength(1);
    /* a minute later the owner asks: the same link, mailed again */
    await t.sql`UPDATE email_link_tokens SET sent_at = now() - interval '2 minutes'`;
    const owner = new Browser();
    expect((await owner.post('/api/auth/email-link', { email, intent: 'sign_in' })).status).toBe(200);
    expect(localEmailOutbox).toHaveLength(2);
    expect(localEmailOutbox[1]!.link).toBe(localEmailOutbox[0]!.link);
    expect((await owner.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox[1]!.link), confirm: true })).status).toBe(200);
  });

  it('answers at once and alike, and enqueues mail only for an address with an account', async () => {
    const email = await account();
    const unknown = `${randomUUID()}@example.test`;
    const answers = [];
    for (const address of [email, unknown]) answers.push(await (await new Browser().post('/api/auth/email-link', { email: address, intent: 'sign_in' })).json());
    expect(answers).toEqual([{ sent: true }, { sent: true }]);
    expect(await t.sql`SELECT payload->>'linkId' AS link FROM background_jobs WHERE type = 'send_email_link'`).toHaveLength(1);
    expect(localEmailOutbox.map((message) => message.to)).toEqual([email]);
  });

  it('expires', async () => {
    const email = await account();
    await new Browser().post('/api/auth/email-link', { email, intent: 'sign_in' });
    await t.sql`UPDATE email_link_tokens SET created_at = now() - interval '1 hour', expires_at = now() - interval '1 second'`;
    expect((await new Browser().post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox[0]!.link), confirm: true })).status).toBe(400);
  });

  it('keeps a first visit only in the browser that asked, once', async () => {
    const { browser, profile } = await guest();
    const email = `${randomUUID()}@example.test`;
    expect((await browser.post('/api/auth/email-link', { email, intent: 'keep' })).status).toBe(200);
    const token = tokenIn(localEmailOutbox[0]!.link);
    /* Someone else's browser, a stranger's guest, or nobody: refused, unspent. */
    expect((await new Browser().post('/api/auth/email-link/complete', { token })).status).toBe(403);
    const stranger = await guest(new Browser());
    expect((await stranger.browser.post('/api/auth/email-link/complete', { token })).status).toBe(403);
    expect(await (await stranger.browser.get('/api/auth/me')).json()).toMatchObject({ account: { guest: true } });
    const done = await browser.post('/api/auth/email-link/complete', { token });
    expect(done.status).toBe(200);
    expect(await done.json()).toMatchObject({ account: { guest: false, email }, profile: { id: profile.id } });
    expect((await browser.post('/api/auth/email-link/complete', { token })).status).toBe(400);
  });

  it('will not keep into an address that has an account, and tells only the mailbox', async () => {
    const email = await account();
    const { browser } = await guest();
    expect(await (await browser.post('/api/auth/email-link', { email, intent: 'keep' })).json()).toEqual({ sent: true });
    expect((await new Browser().post('/api/auth/email-link', { email, intent: 'keep' })).status).toBe(409);
    const done = await browser.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox[0]!.link) });
    expect(await done.json()).toMatchObject({ code: 'email_taken' });
    expect(await (await browser.get('/api/auth/me')).json()).toMatchObject({ account: { guest: true } });
  });
});

/* ═══ A SOFTWARE AUTHENTICATOR ═══════════════════════════════════════════
   What a phone's platform authenticator does, with a real P-256 key: the
   attestation ('none'), the authenticator data, and an ES256 signature over
   authData ‖ SHA-256(clientDataJSON). */
const b64 = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString('base64url');
const sha = (value: Uint8Array | string) => createHash('sha256').update(value).digest();
class SoftAuthenticator {
  key: KeyObject;
  id = randomBytes(32);
  counter = 0;
  constructor(public rpId = 'localhost', public origin = WEB) { this.key = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey; }
  cose() {
    const jwk = this.key.export({ format: 'jwk' }) as { x: string; y: string };
    return isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
  }
  authData(attested: boolean) {
    const count = Buffer.alloc(4); count.writeUInt32BE(this.counter);
    const head = Buffer.concat([sha(this.rpId), Buffer.from([attested ? 0x45 : 0x05]), count]);
    if (!attested) return head;
    const length = Buffer.alloc(2); length.writeUInt16BE(this.id.length);
    return Buffer.concat([head, Buffer.alloc(16), length, this.id, Buffer.from(this.cose())]);
  }
  client(type: string, challenge: string, origin = this.origin) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }
  register(options: { challenge: string }) {
    const attestationObject = isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', this.authData(true)]]) as never);
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
      response: { clientDataJSON: b64(this.client('webauthn.create', options.challenge)), attestationObject: b64(attestationObject), transports: ['internal'] } };
  }
  assert(options: { challenge: string }, origin = this.origin) {
    this.counter += 1;
    const authData = this.authData(false);
    const clientData = this.client('webauthn.get', options.challenge, origin);
    const signature = sign('sha256', Buffer.concat([authData, sha(clientData)]), createPrivateKey(this.key.export({ format: 'pem', type: 'pkcs8' })));
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
      response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(signature) } };
  }
}

describe('a passkey', () => {
  it('keeps a first visit, then signs the person back in, once per challenge', async () => {
    const { browser, profile, account } = await guest();
    const device = new SoftAuthenticator();
    const asked = await browser.post('/api/auth/passkey/register/options', { name: 'Yunji', preferredLocale: 'en-US' });
    expect(asked.status).toBe(200);
    const { options } = await asked.json() as any;
    expect(options).toMatchObject({ rp: { id: 'localhost' }, authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, attestation: 'none' });
    const created = device.register(options);
    const kept = await browser.post('/api/auth/passkey/register/verify', { response: created });
    expect(kept.status).toBe(200);
    expect(await kept.json()).toMatchObject({ account: { id: account.id, guest: false, email: '' }, profile: { id: profile.id, name: 'Yunji' } });
    expect(await t.sql`SELECT credential_id FROM account_passkeys`).toEqual([{ credential_id: b64(device.id) }]);
    /* The same registration again: this browser is no guest now, and the challenge is spent. */
    expect((await browser.post('/api/auth/passkey/register/verify', { response: created })).status).toBe(409);
    expect(await t.sql`SELECT id FROM webauthn_challenges WHERE purpose = 'register'`).toHaveLength(0);

    const returning = new Browser();
    const signIn = (await (await returning.post('/api/auth/passkey/sign-in/options', {})).json() as any).options;
    expect(signIn.allowCredentials ?? []).toEqual([]);
    /* asking stored nothing: there is nothing a caller can fill */
    for (let i = 0; i < 20; i += 1) await new Browser().post('/api/auth/passkey/sign-in/options', {});
    expect(await t.sql`SELECT id FROM webauthn_challenges`).toHaveLength(0);
    const assertion = device.assert(signIn);
    const signedIn = await returning.post('/api/auth/passkey/sign-in/verify', { response: assertion });
    expect(signedIn.status).toBe(200);
    expect(await (await returning.get('/api/auth/me')).json()).toMatchObject({ profile: { id: profile.id } });
    /* Replayed: refused. */
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: assertion })).status).toBe(401);
    /* Signed for another site: refused. */
    const next = (await (await returning.post('/api/auth/passkey/sign-in/options', {})).json() as any).options;
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(next, 'https://evil.example') })).status).toBe(401);
    /* A challenge that is not ours, or out of date: refused before any key is read. */
    const forged = { challenge: Buffer.alloc(40, 7).toString('base64url') };
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(forged) })).status).toBe(401);
    const stale = { challenge: Buffer.from(issueSignInChallenge(Date.now() - 6 * 60_000)).toString('base64url') };
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(stale) })).status).toBe(401);
  });

  it('answers a registration only for the session that asked', async () => {
    const one = await guest();
    const two = await guest(new Browser());
    const device = new SoftAuthenticator();
    const { options } = await (await one.browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await two.browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(400);
    expect(await t.sql`SELECT id FROM account_passkeys`).toHaveLength(0);
    expect(await (await one.browser.get('/api/auth/me')).json()).toMatchObject({ account: { guest: true } });
  });

  it('refuses a counter that went backwards (a cloned key)', async () => {
    const { browser } = await guest();
    const device = new SoftAuthenticator();
    const { options } = await (await browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(200);
    const first = (await (await new Browser().post('/api/auth/passkey/sign-in/options', {})).json() as any).options;
    device.counter = 9;
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(first) })).status).toBe(200);
    const second = (await (await new Browser().post('/api/auth/passkey/sign-in/options', {})).json() as any).options;
    device.counter = 3;
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(second) })).status).toBe(401);
  });
});

describe('the review fixes', () => {
  it('consumes a real Turnstile admission for a guest (flow guest, verifier faked)', async () => {
    vi.stubEnv('WAKA_STAGE', 'development');
    vi.stubEnv('SST_RESOURCE_App', '{"name":"waka","stage":"development"}');
    vi.stubEnv('PUBLIC_WEB_URL', 'https://dev.waka.im');
    vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'turnstile');
    vi.stubEnv('WAKA_TURNSTILE_SITE_KEY', 'synthetic-site-key-0001');
    vi.stubEnv('WAKA_TURNSTILE_SECRET', 'synthetic-secret-key-0001');
    vi.stubEnv('WAKA_TRUSTED_PROXY_HOPS', '1');
    const browser = new Browser('https://dev.waka.im');
    expect((await browser.post('/api/auth/guest', {})).status).toBe(403);
    const { nonce } = await (await browser.post('/api/auth/signup-admission/nonce', { flow: 'guest' })).json() as { nonce: string };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, hostname: 'dev.waka.im', action: 'signup', cdata: nonce,
      challenge_ts: new Date().toISOString() }), { status: 200 })));
    expect(await (await browser.post('/api/auth/signup-admission', { flow: 'guest', nonce, token: 'synthetic-turnstile-token' })).json()).toEqual({ verified: true });
    const made = await browser.post('/api/auth/guest', {});
    expect(made.status).toBe(201);
    expect(await t.sql`SELECT flow, state FROM signup_admissions`).toEqual([{ flow: 'guest', state: 'consumed' }]);
    /* the grant is spent: a second guest from a fresh browser needs its own */
    expect((await new Browser('https://dev.waka.im').post('/api/auth/guest', {})).status).toBe(403);
  });

  it('counts every unknown source as one bucket, with its own cap', async () => {
    vi.stubEnv('WAKA_GUEST_UNKNOWN_SOURCE_DAY', '2');
    await guest(); await guest(new Browser());
    expect(await (await new Browser().post('/api/auth/guest', {})).json()).toMatchObject({ code: 'guest_capacity' });
  });

  it('with the flag turned off, a guest can still keep, but not save', async () => {
    const { browser } = await guest();
    expect((await saveWords(browser, 'Saved while it was on.')).status).toBe(201);
    vi.stubEnv('WAKA_FIRST_VISIT', '0');
    expect((await saveWords(browser, 'After.')).status).toBe(403);
    expect(await (await browser.get('/api/auth/first-visit')).json()).toMatchObject({ enabled: true, saving: false });
    expect((await browser.get('/api/inspirations')).status).toBe(200);
    expect(await (await new Browser().get('/api/auth/first-visit')).json()).toMatchObject({ enabled: false });
    const kept = await keepByPassword(browser, `${randomUUID()}@example.test`);
    expect(kept.status).toBe(200);
    expect(await t.sql`SELECT text FROM inspirations`).toEqual([{ text: 'Saved while it was on.' }]);
  });

  it('erases nothing of a guest that stopped qualifying', async () => {
    const { browser, account } = await guest();
    expect((await keepByPassword(browser, `${randomUUID()}@example.test`)).status).toBe(200);
    const erased = await eraseAccount(account.id, { db: state.db, deleteAttachmentObjects: async () => { throw new Error('no object may be touched'); },
      eligible: async () => false });
    expect(erased).toBe(false);
    expect(await t.sql`SELECT id FROM accounts WHERE id=${account.id}`).toHaveLength(1);
  });

  it('makes passkeys only to keep, lists them, and never removes the last way in', async () => {
    const owner = new Browser();
    expect((await owner.post('/api/auth/signup', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).status).toBe(201);
    expect(await (await owner.post('/api/auth/passkey/register/options', {})).json()).toMatchObject({ code: 'not_guest' });
    const { browser } = await guest();
    const device = new SoftAuthenticator();
    const { options } = await (await browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(200);
    const listed = await (await browser.get('/api/auth/passkeys')).json() as { passkeys: Array<{ id: string }> };
    expect(listed.passkeys).toHaveLength(1);
    expect(await (await browser.send('DELETE', `/api/auth/passkeys/${listed.passkeys[0]!.id}`, {})).json()).toMatchObject({ code: 'last_way_in' });
    expect(await (await owner.get('/api/auth/passkeys')).json()).toEqual({ passkeys: [] });
  });
});

describe('round two', () => {
  async function account(password = 'synthetic-password') {
    const email = `${randomUUID()}@example.test`;
    const owner = new Browser();
    expect((await owner.post('/api/auth/signup', { email, password })).status).toBe(201);
    return { email, owner };
  }

  it('an email link proving an address drops a password nobody proved, and every session it minted', async () => {
    const { email, owner } = await account();
    const reader = new Browser();
    await reader.post('/api/auth/email-link', { email, intent: 'sign_in' });
    expect((await reader.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox.at(-1)!.link) })).status).toBe(200);
    expect(await t.sql`SELECT password_hash, email_verified_at IS NOT NULL AS verified FROM accounts WHERE email=${email}`).toEqual([{ password_hash: null, verified: true }]);
    expect((await owner.get('/api/auth/me')).status).toBe(401);
    expect((await reader.get('/api/auth/me')).status).toBe(200);
  });

  it('a proven address keeps its password: kept by a link, then Google signs in', async () => {
    const { browser, account: kept } = await guest();
    const email = `${randomUUID()}@example.test`;
    expect((await keepByPassword(browser, email)).status).toBe(200);
    expect(await t.sql`SELECT email_verified_at IS NOT NULL AS verified FROM accounts WHERE id=${kept.id}`).toEqual([{ verified: true }]);
    const google = new Browser();
    const start = await google.get('/api/auth/google/login');
    const oauthState = new URL(start.headers.get('Location')!).searchParams.get('state')!;
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: `${encode({ alg: 'none' })}.${encode({ iss: 'https://accounts.google.com',
      aud: 'test-google-client', exp: Math.floor(Date.now() / 1000) + 60, sub: `google-${email}`, email, email_verified: true })}.signature` }), { status: 200 })));
    expect((await google.get(`/api/auth/google/callback?code=c&state=${oauthState}`)).status).toBe(302);
    const [row] = await t.sql`SELECT password_hash, google_sub FROM accounts WHERE id=${kept.id}`;
    expect(row.password_hash).not.toBeNull();
    expect(row.google_sub).toBe(`google-${email}`);
    expect((await browser.get('/api/auth/me')).status).toBe(200);
  });

  it('caps new links per source and stage, never per address', async () => {
    vi.stubEnv('WAKA_EMAIL_LINK_UNKNOWN_SOURCE_HOUR', '2');
    for (let i = 0; i < 2; i += 1) expect((await new Browser().post('/api/auth/email-link', { email: `${randomUUID()}@example.test`, intent: 'sign_in' })).status).toBe(200);
    expect((await new Browser().post('/api/auth/email-link', { email: `${randomUUID()}@example.test`, intent: 'sign_in' })).status).toBe(429);
  });

  it('a Google-proven account from before the migration keeps everything when an email link first proves it', async () => {
    const email = `${randomUUID()}@example.test`;
    const [old] = await t.sql`INSERT INTO accounts(email, password_hash, google_sub, email_verified_at, created_at)
      VALUES (${email}, '$2a$04$syntheticsyntheticsyntheticsynthetiOOOOOOOOOOOOOOOOOOOO', ${'google-' + email}, NULL, now() - interval '1 year') RETURNING id`;
    await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${old.id}, 'human', 'Old')`;
    /* the migration's own backfill, read from the file and run as written */
    const sqlText = readFileSync(resolve(__dirname, '../../../../drizzle/migrations/0100_first_visit.sql'), 'utf8');
    const backfill = /UPDATE "accounts" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL AND "google_sub" IS NOT NULL;/.exec(sqlText)![0];
    await t.sql.unsafe(backfill);
    const reader = new Browser();
    await reader.post('/api/auth/email-link', { email, intent: 'sign_in' });
    expect((await reader.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox.at(-1)!.link) })).status).toBe(200);
    const [row] = await t.sql`SELECT password_hash, google_sub FROM accounts WHERE id=${old.id}`;
    expect(row.password_hash).not.toBeNull();
    expect(row.google_sub).toBe(`google-${email}`);
  });

  it('a legacy password-only account is not backfilled, and loses its unproven password when a link proves the address', async () => {
    const email = `${randomUUID()}@example.test`;
    const [old] = await t.sql`INSERT INTO accounts(email, password_hash, email_verified_at, created_at)
      VALUES (${email}, '$2a$04$syntheticsyntheticsyntheticsynthetiOOOOOOOOOOOOOOOOOOOO', NULL, now() - interval '1 year') RETURNING id`;
    await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${old.id}, 'human', 'Old')`;
    const sqlText = readFileSync(resolve(__dirname, '../../../../drizzle/migrations/0100_first_visit.sql'), 'utf8');
    await t.sql.unsafe(/UPDATE "accounts" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL AND "google_sub" IS NOT NULL;/.exec(sqlText)![0]);
    expect(await t.sql`SELECT email_verified_at FROM accounts WHERE id=${old.id}`).toEqual([{ email_verified_at: null }]);
    const reader = new Browser();
    await reader.post('/api/auth/email-link', { email, intent: 'sign_in' });
    expect((await reader.post('/api/auth/email-link/complete', { token: tokenIn(localEmailOutbox.at(-1)!.link) })).status).toBe(200);
    expect(await t.sql`SELECT password_hash FROM accounts WHERE id=${old.id}`).toEqual([{ password_hash: null }]);
  });

  it('a full stage refuses before the human check is spent, so the same check works on a retry', async () => {
    vi.stubEnv('WAKA_STAGE', 'development');
    vi.stubEnv('SST_RESOURCE_App', '{"name":"waka","stage":"development"}');
    vi.stubEnv('WAKA_TRUSTED_PROXY_HOPS', '1');
    vi.stubEnv('PUBLIC_WEB_URL', 'https://dev.waka.im');
    vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'turnstile');
    vi.stubEnv('WAKA_TURNSTILE_SITE_KEY', 'synthetic-site-key-0001');
    vi.stubEnv('WAKA_TURNSTILE_SECRET', 'synthetic-secret-key-0001');
    vi.stubEnv('WAKA_GUEST_PER_STAGE_HOUR', '1');
    await t.sql`INSERT INTO guest_starts(stage, source_hash) VALUES ('development', NULL)`;
    const browser = new Browser('https://dev.waka.im');
    const { nonce } = await (await browser.post('/api/auth/signup-admission/nonce', { flow: 'guest' })).json() as { nonce: string };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, hostname: 'dev.waka.im', action: 'signup', cdata: nonce,
      challenge_ts: new Date().toISOString() }), { status: 200 })));
    await browser.post('/api/auth/signup-admission', { flow: 'guest', nonce, token: 'synthetic-turnstile-token' });
    expect(await (await browser.post('/api/auth/guest', {})).json()).toMatchObject({ code: 'guest_capacity' });
    expect(await t.sql`SELECT state FROM signup_admissions`).toEqual([{ state: 'verified' }]);
    vi.stubEnv('WAKA_GUEST_PER_STAGE_HOUR', '5');
    expect((await browser.post('/api/auth/guest', {})).status).toBe(201);
  });

  it('a deployed stage that cannot tell visitors apart makes no guest and sends no link', async () => {
    vi.stubEnv('WAKA_STAGE', 'development');
    vi.stubEnv('SST_RESOURCE_App', '{"name":"waka","stage":"development"}');
    vi.stubEnv('PUBLIC_WEB_URL', 'https://dev.waka.im');
    const browser = new Browser('https://dev.waka.im');
    expect(await (await browser.get('/api/auth/first-visit')).json()).toMatchObject({ enabled: false });
    expect((await browser.post('/api/auth/guest', {})).status).toBe(404);
    expect((await browser.get('/api/auth/signup-admission?flow=guest')).status).toBe(400);
    /* (no mail sender on a deployed stage yet, so no link either way) */
    expect((await browser.post('/api/auth/email-link', { email: 'a@example.test', intent: 'sign_in' })).status).not.toBe(200);
    /* a way back in is never refused for it: one shared, capped bucket */
    expect((await browser.post('/api/auth/passkey/sign-in/options', {})).status).toBe(200);
  });

  it('never keeps a pending password past its link', async () => {
    const { browser } = await guest();
    await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' });
    expect(await t.sql`SELECT count(*)::int AS n FROM email_link_tokens WHERE password_hash IS NOT NULL`).toEqual([{ n: 1 }]);
    await t.sql`UPDATE email_link_tokens SET created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'`;
    expect(await clearExpiredLinkPasswords(state.db)).toBe(1);
    expect(await t.sql`SELECT count(*)::int AS n FROM email_link_tokens WHERE password_hash IS NOT NULL`).toEqual([{ n: 0 }]);
  });

  it('with the flag off, a guest still hears its lines and sees its pictures', async () => {
    const { browser } = await guest();
    const saved = await saveWords(browser, 'Kept before the switch.');
    const id = (await saved.json() as any).inspiration.id;
    vi.stubEnv('WAKA_FIRST_VISIT', '0');
    expect((await browser.get(`/api/inspirations/${id}/reaction`)).status).toBe(200);
    expect((await browser.get('/api/inspirations/reactions/unsaid')).status).toBe(200);
  });
});
