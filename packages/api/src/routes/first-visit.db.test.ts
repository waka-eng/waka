/** THE FIRST VISIT, END TO END (founder, 2026-11-29: experience first,
 * account last).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` selects a disposable schema;
 * the model provider's `reactToSave` is a recorded fake (no live model);
 * Google's token exchange is a stubbed `fetch` returning synthetic claims;
 * the passkey is a software authenticator built here on node:crypto (a real
 * P-256 key, real CBOR, real signatures), so `@simplewebauthn/server`
 * verifies it exactly as it verifies a phone. Routes, middleware, sessions,
 * the save, its job, the keep, Google's callback and every SQL constraint run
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
import { pruneGuestKeepAttempts, sweepExpiredGuests } from '../lib/first-visit.js';
import { issueSignInChallenge, usedChallengeExpiry } from '../lib/passkeys.js';
import { setDefaultModelProviderForTests, type ModelProvider } from '../lib/model-provider.js';
import { drainBackgroundJobs, enqueueHunchAfterEnrichment, enqueueProfileHunch } from '../lib/queue.js';
import { writeHunchForProfile } from '../lib/hunches.js';
import { lapseIntroductions } from '../lib/introductions.js';

const WEB = 'http://localhost:3010';
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db as ReturnType<typeof getDb>; });
beforeEach(async () => {
  await t.truncateAll();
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
    return this.take(await app.request(path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), redirect: 'manual' }));
  }
  get(path: string) { return this.send('GET', path); }
  post(path: string, body: unknown = {}) { return this.send('POST', path, body); }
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
/** Keep by password: on the same terms as `/signup`. */
async function keepByPassword(browser: Browser, email: string, password = 'synthetic-password') {
  return browser.post('/api/auth/keep/password', { email, password });
}
/** A Google sign in, its token exchange faked, for an identity at `email`. */
async function googleSignIn(browser: Browser, email: string, sub = `google-${email}`) {
  const start = await browser.get('/api/auth/google/login?legalAccepted=1');
  const oauthState = new URL(start.headers.get('Location')!).searchParams.get('state')!;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: `${encode({ alg: 'none' })}.${encode({ iss: 'https://accounts.google.com',
    aud: 'test-google-client', exp: Math.floor(Date.now() / 1000) + 60, sub, email, email_verified: true })}.signature` }), { status: 200 })));
  return browser.get(`/api/auth/google/callback?code=c&state=${oauthState}`);
}
/* REPLACES the bare Google sign-in where a planted password stands (2026-12-29):
   the page asks for it first (`lib/password-first`), and the real owner, who
   does not know it, comes in without. Nothing of the account may have changed
   until then; everything these tests say goes, goes in the answer. */
async function ownerIsAsked(browser: Browser, email: string) {
  const back = await googleSignIn(browser, email);
  expect([back.status, new URL(back.headers.get('Location')!).pathname]).toEqual([302, '/login/password']);
  expect(await t.sql`SELECT password_hash IS NOT NULL AS password, email_verified_at, google_sub FROM accounts WHERE email=${email}`).toEqual([{ password: true, email_verified_at: null, google_sub: null }]);
}
const comesInWithout = (browser: Browser) => browser.post('/api/auth/password-first', { without: true });
async function ownerComesIn(browser: Browser, email: string) {
  await ownerIsAsked(browser, email);
  expect((await comesInWithout(browser)).status).toBe(200);
}

describe('with the flag off, no guest is made, and nobody is locked out', () => {
  it('makes no guest, and every way back in still answers', async () => {
    vi.stubEnv('WAKA_FIRST_VISIT', '0');
    const browser = new Browser();
    expect(await (await browser.get('/api/auth/first-visit')).json()).toMatchObject({ enabled: false });
    expect((await browser.post('/api/auth/guest', {})).status).toBe(404);
    expect((await browser.post('/api/auth/passkey/sign-in/options', {})).status).toBe(200);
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
    expect((await browser.post('/api/auth/signup', { email: `${randomUUID()}@example.test`, password: 'synthetic-password', agreedToTerms: true, attestedAdult: true })).status).toBe(201);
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

  it('never gets a hunch, by any path: not after a save, not after a picture is read, not from a queued job', async () => {
    const { browser, profile } = await guest();
    const [save] = await t.sql`INSERT INTO inspirations(profile_id, text) VALUES (${profile.id}, '') RETURNING id`;
    expect(await enqueueHunchAfterEnrichment(profile.id, save.id)).toBeNull();
    expect(await enqueueProfileHunch(profile.id)).toBeNull();
    expect((await saveWords(browser, 'Words that would ask for a hunch.')).status).toBe(201);
    expect(await t.sql`SELECT id FROM background_jobs WHERE type = 'generate_hunch'`).toHaveLength(0);
    const writeHunch = vi.fn();
    expect(await writeHunchForProfile(state.db, { writeHunch } as never, { profileId: profile.id })).toBe('skipped');
    expect(writeHunch).not.toHaveBeenCalled();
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
    /* The line is written and kept, and it is what the bubble says: with no
       earlier save to link, the thought stands alone (founder, 2026-12-28,
       replacing 2026-12-26's nothing past "Saved"). */
    expect(await (await browser.get(`/api/inspirations/${ids[0]}/reaction`)).json()).toEqual({ phase: 'ready', outcome: null, link: null, ask: null, thought: 'A one chair studio. Small on purpose?' });
    expect(await t.sql`SELECT line FROM save_reactions WHERE inspiration_id=${ids[0]!}`).toMatchObject([{ line: 'A one chair studio. Small on purpose?' }]);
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
    /* now a person's memory: one hunch is asked for at once */
    expect(await t.sql`SELECT count(*)::int AS n FROM background_jobs WHERE type = 'generate_hunch' AND profile_id = ${profile.id} AND run_after <= now() + interval '1 second'`).toEqual([{ n: 1 }]);
    expect(browser.cookies.get('waka_session')).not.toBe(guestToken);
    expect(await t.sql`SELECT profile_id FROM inspirations`).toEqual([{ profile_id: profile.id }]);
    const stale = await app.request('/api/auth/me', { headers: { Cookie: `waka_session=${guestToken}` } });
    expect(stale.status).toBe(401);
    expect((await browser.get('/api/signals')).status).toBe(200);
    expect((await new Browser().post('/api/auth/login', { email, password: 'synthetic-password' })).status).toBe(200);
    expect(await (await browser.post('/api/auth/keep/password', { email: `${randomUUID()}@example.test`, password: 'synthetic-password' })).json()).toMatchObject({ code: 'not_guest' });
  });

  it('never into an address that already has an account, said as /signup says it', async () => {
    const email = `${randomUUID()}@example.test`;
    expect((await new Browser().post('/api/auth/signup', { email, password: 'synthetic-password', agreedToTerms: true, attestedAdult: true })).status).toBe(201);
    const { browser } = await guest();
    const taken = await keepByPassword(browser, email);
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ code: 'email_taken' });
    expect(await (await browser.get('/api/auth/me')).json()).toMatchObject({ account: { guest: true } });
    expect((await browser.post('/api/auth/keep/password', { email: 'someone@waka.invalid', password: 'synthetic-password' })).status).toBe(400);
  });

  it('counts every ask to keep with a password (ten an hour per guest), reserved before the lookup, never from the shared login budget', async () => {
    const taken: string[] = [];
    for (let i = 0; i < 10; i += 1) { const email = `${randomUUID()}@example.test`; taken.push(email); await t.sql`INSERT INTO accounts(email) VALUES (${email})`; }
    const { browser } = await guest();
    for (const email of taken) expect((await keepByPassword(browser, email)).status).toBe(409);
    /* the hour's asks are spent: even a free address waits */
    const held = await keepByPassword(browser, `${randomUUID()}@example.test`);
    expect(held.status).toBe(429);
    expect(await held.json()).toMatchObject({ code: 'keep_wait' });
    expect(await t.sql`SELECT count(*)::int AS n FROM login_failures`).toEqual([{ n: 0 }]);
    /* its own count, nobody else's: another guest keeps, and its asks go when it does */
    const other = await guest(new Browser());
    const kept = await keepByPassword(other.browser, `${randomUUID()}@example.test`);
    expect(kept.status).toBe(200);
    expect(kept.headers.getSetCookie().some((cookie) => cookie.startsWith('waka_login_device='))).toBe(true);
    expect(await t.sql`SELECT count(*)::int AS n FROM guest_keep_attempts WHERE account_id=${other.account.id}`).toEqual([{ n: 0 }]);
  });

  it('cannot be raced past the cap: a burst in parallel gets at most ten answers', async () => {
    const taken: string[] = [];
    for (let i = 0; i < 16; i += 1) { const email = `${randomUUID()}@example.test`; taken.push(email); await t.sql`INSERT INTO accounts(email) VALUES (${email})`; }
    const { browser, account } = await guest();
    const answers = await Promise.all(taken.map((email) => keepByPassword(browser, email)));
    expect(answers.filter((answer) => answer.status === 409)).toHaveLength(10);
    expect(answers.filter((answer) => answer.status === 429)).toHaveLength(6);
    expect(await t.sql`SELECT count(*)::int AS n FROM guest_keep_attempts WHERE account_id=${account.id}`).toEqual([{ n: 10 }]);
  });

  it('keeps even when asking for the first hunch fails', async () => {
    await t.sql.unsafe(`CREATE FUNCTION refuse_hunch_jobs() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.type = 'generate_hunch' THEN RAISE EXCEPTION 'synthetic hunch enqueue failure'; END IF; RETURN NEW; END $$`);
    await t.sql.unsafe(`CREATE TRIGGER refuse_hunch_jobs BEFORE INSERT ON background_jobs FOR EACH ROW EXECUTE FUNCTION refuse_hunch_jobs()`);
    try {
      const { browser, account } = await guest();
      expect((await keepByPassword(browser, `${randomUUID()}@example.test`)).status).toBe(200);
      expect(await t.sql`SELECT guest_expires_at FROM accounts WHERE id=${account.id}`).toEqual([{ guest_expires_at: null }]);
      expect(await t.sql`SELECT id FROM background_jobs WHERE type = 'generate_hunch'`).toHaveLength(0);
      expect((await browser.get('/api/auth/me')).status).toBe(200);
    } finally {
      await t.sql.unsafe(`DROP TRIGGER refuse_hunch_jobs ON background_jobs`);
      await t.sql.unsafe(`DROP FUNCTION refuse_hunch_jobs()`);
    }
  });

  it('prunes asks past the hour, on the guest\'s next ask and in the daily sweep', async () => {
    const { browser, account } = await guest();
    await t.sql`INSERT INTO guest_keep_attempts(account_id, created_at) SELECT ${account.id}, now() - interval '2 hours' FROM generate_series(1, 10)`;
    expect((await keepByPassword(browser, `${randomUUID()}@example.test`)).status).toBe(200);
    const other = await guest(new Browser());
    await t.sql`INSERT INTO guest_keep_attempts(account_id, created_at) VALUES (${other.account.id}, now() - interval '2 hours'), (${other.account.id}, now())`;
    expect(await pruneGuestKeepAttempts(state.db)).toBe(1);
    expect(await t.sql`SELECT count(*)::int AS n FROM guest_keep_attempts`).toEqual([{ n: 1 }]);
  });

  it('when the real owner proves the address with Google, takes back every room seat and introduction the planted password set up', async () => {
    const email = `${randomUUID()}@example.test`;
    const { browser, account, profile } = await guest();
    expect((await keepByPassword(browser, email)).status).toBe(200);
    const [other] = await t.sql`INSERT INTO accounts(email) VALUES (${`${randomUUID()}@example.test`}) RETURNING id`;
    const [otherProfile] = await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${other.id}, 'human', 'Other') RETURNING id`;
    const [group] = await t.sql`INSERT INTO groups(name, join_code, created_by_profile_id) VALUES ('Synthetic room', ${randomUUID().slice(0, 8)}, ${profile.id}) RETURNING id`;
    await t.sql`INSERT INTO group_members(group_id, profile_id, role) VALUES (${group.id}, ${profile.id}, 'owner')`;
    await t.sql`INSERT INTO group_members(group_id, profile_id, role) VALUES (${group.id}, ${otherProfile.id}, 'member')`;
    await t.sql`INSERT INTO introduction_consents(profile_id, enabled) VALUES (${profile.id}, true)`;
    await ownerComesIn(new Browser(), email);
    expect(await t.sql`SELECT profile_id FROM group_members WHERE group_id=${group.id}`).toEqual([{ profile_id: otherProfile.id }]);
    expect(await t.sql`SELECT role::text FROM group_members WHERE profile_id=${otherProfile.id}`).toEqual([{ role: 'owner' }]);
    expect(await t.sql`SELECT kind::text FROM group_membership_events WHERE profile_id=${profile.id}`).toEqual([{ kind: 'left' }]);
    expect(await t.sql`SELECT profile_id FROM introduction_consents WHERE profile_id=${profile.id}`).toEqual([]);
    expect(await t.sql`SELECT password_hash FROM accounts WHERE id=${account.id}`).toEqual([{ password_hash: null }]);
  });

  /* The planted account's profile (an account holds one human profile, and
     only humans are introduced) with open introductions to two partners. */
  async function plantedIntroductions() {
    const email = `${randomUUID()}@example.test`;
    const { browser, account, profile } = await guest();
    expect((await keepByPassword(browser, email)).status).toBe(200);
    const partner = async () => {
      const [other] = await t.sql`INSERT INTO accounts(email) VALUES (${`${randomUUID()}@example.test`}) RETURNING id`;
      const [row] = await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${other.id}, 'human', 'Partner') RETURNING id`;
      return row.id as string;
    };
    const [p1, p2] = [await partner(), await partner()];
    for (const id of [profile.id, p1, p2]) await t.sql`INSERT INTO introduction_consents(profile_id, enabled) VALUES (${id}, true)`;
    const open = async (mine: string, theirs: string, approved: boolean) => {
      const [lo, hi] = [mine, theirs].sort();
      const [row] = approved
        ? await t.sql`INSERT INTO introductions(profile_a_id, profile_b_id, theme_key, answer_a, answer_b, answered_a_at, answered_b_at)
            VALUES (${lo}, ${hi}, 'music', 'yes', 'yes', now(), now()) RETURNING id`
        : await t.sql`INSERT INTO introductions(profile_a_id, profile_b_id, theme_key) VALUES (${lo}, ${hi}, 'music') RETURNING id`;
      return row.id as string;
    };
    return { email, account, owned: [profile.id as string], partners: [p1, p2], open };
  }

  it('re-proof takes every open introduction in one lock order, never deadlocking a lapse running at once', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { email, owned, partners, open } = await plantedIntroductions();
      const stale = await open(owned[0]!, partners[0]!, false);
      const fresh = await open(owned[0]!, partners[1]!, false);
      await t.sql`UPDATE introductions SET created_at = now() - interval '30 days' WHERE id = ${stale}`;
      const real = new Browser(); await ownerIsAsked(real, email);
      const [signIn, lapsed] = await Promise.allSettled([comesInWithout(real), lapseIntroductions(state.db as never)]);
      expect(signIn.status === 'fulfilled' ? signIn.value.status : String(signIn.reason)).toBe(200);
      expect(lapsed.status === 'fulfilled' ? lapsed.value : String(lapsed.reason)).toBeLessThanOrEqual(1);
      const rows = await t.sql`SELECT id, lapsed_at, declined_a_at, declined_b_at FROM introductions WHERE id IN (${stale}, ${fresh})`;
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(stale)!.lapsed_at ?? byId.get(stale)!.declined_a_at ?? byId.get(stale)!.declined_b_at).not.toBeNull();
      expect(byId.get(fresh)!.declined_a_at ?? byId.get(fresh)!.declined_b_at).not.toBeNull();
      expect(await t.sql`SELECT profile_id FROM introduction_consents WHERE profile_id IN ${t.sql(owned)}`).toEqual([]);
    }
  });

  it('re-proof ends an introduction both approved and queues the partner a match pass in the same transaction', async () => {
    vi.stubEnv('WAKA_INTRODUCTIONS', '1');
    const { email, owned, partners, open } = await plantedIntroductions();
    const shared = await open(owned[0]!, partners[0]!, true);
    await open(owned[0]!, partners[1]!, false);
    await ownerComesIn(new Browser(), email);
    expect((await t.sql`SELECT ended_at FROM introductions WHERE id = ${shared}`)[0]!.ended_at).not.toBeNull();
    const passes = await t.sql`SELECT profile_id, payload->>'reason' AS reason FROM background_jobs WHERE type = 'match_introductions' ORDER BY profile_id`;
    expect(passes).toEqual([{ profile_id: partners[0], reason: `ended:${shared}` }]);
  });

  it('marks a password keep unproven, so the address\'s real owner signing in with Google drops a planted password', async () => {
    const email = `${randomUUID()}@example.test`;
    const { browser, account } = await guest();
    expect((await keepByPassword(browser, email)).status).toBe(200);
    expect(await t.sql`SELECT email_verified_at FROM accounts WHERE id=${account.id}`).toEqual([{ email_verified_at: null }]);
    await ownerComesIn(new Browser(), email);
    expect(await t.sql`SELECT password_hash, email_verified_at IS NOT NULL AS verified FROM accounts WHERE id=${account.id}`).toEqual([{ password_hash: null, verified: true }]);
    /* the session the planter held is gone with it */
    expect((await browser.get('/api/auth/me')).status).toBe(401);
  });

  it('once, when two keeps race', async () => {
    const { browser, account } = await guest();
    const [a, b] = await Promise.all([
      keepByPassword(browser, `${randomUUID()}@example.test`),
      keepByPassword(browser, `${randomUUID()}@example.test`),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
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

  it('accepts a challenge just inside its five minutes once, and keeps it used past the last moment it could be accepted', async () => {
    const { browser } = await guest();
    const device = new SoftAuthenticator();
    const { options } = await (await browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(200);
    const issued = Date.now() - 5 * 60_000 + 2_000;
    const late = { challenge: Buffer.from(issueSignInChallenge(issued)).toString('base64url') };
    const assertion = device.assert(late);
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: assertion })).status).toBe(200);
    const [used] = await t.sql`SELECT expires_at, created_at FROM webauthn_challenges WHERE purpose = 'sign_in'`;
    /* the row outlives the acceptance window (issued + five minutes) by the skew and a margin */
    expect(new Date(used.expires_at).getTime()).toBe(usedChallengeExpiry(issued).getTime());
    expect(new Date(used.expires_at).getTime() - (issued + 5 * 60_000)).toBeGreaterThanOrEqual(90_000);
    expect(new Date(used.expires_at).getTime()).toBeGreaterThan(new Date(used.created_at).getTime());
    /* pruning (which another sign in runs) leaves it, and the replay is refused */
    const other = (await (await new Browser().post('/api/auth/passkey/sign-in/options', {})).json() as any).options;
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(other) })).status).toBe(200);
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: assertion })).status).toBe(401);
    /* and just outside the window, refused outright */
    const expired = { challenge: Buffer.from(issueSignInChallenge(Date.now() - 5 * 60_000 - 2_000)).toString('base64url') };
    expect((await new Browser().post('/api/auth/passkey/sign-in/verify', { response: device.assert(expired) })).status).toBe(401);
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
    expect((await owner.post('/api/auth/signup', { email: `${randomUUID()}@example.test`, password: 'synthetic-password', agreedToTerms: true, attestedAdult: true })).status).toBe(201);
    expect(await (await owner.post('/api/auth/passkey/register/options', {})).json()).toMatchObject({ code: 'not_guest' });
    const { browser } = await guest();
    const device = new SoftAuthenticator();
    const { options } = await (await browser.post('/api/auth/passkey/register/options', {})).json() as any;
    expect((await browser.post('/api/auth/passkey/register/verify', { response: device.register(options) })).status).toBe(200);
    const listed = await (await browser.get('/api/auth/passkeys')).json() as { passkeys: Array<{ id: string }> };
    expect(listed.passkeys).toHaveLength(1);
    expect(await (await browser.send('DELETE', `/api/auth/passkeys/${listed.passkeys[0]!.id}`, {})).json()).toMatchObject({ code: 'last_way_in' });
    /* a real address alone is not a way back in: nothing can mail it a link */
    await t.sql`UPDATE accounts SET email = ${`${randomUUID()}@example.test`} WHERE id IN (SELECT account_id FROM account_passkeys)`;
    expect(await (await browser.send('DELETE', `/api/auth/passkeys/${listed.passkeys[0]!.id}`, {})).json()).toMatchObject({ code: 'last_way_in' });
    await t.sql`UPDATE accounts SET password_hash = 'x' WHERE id IN (SELECT account_id FROM account_passkeys)`;
    expect((await browser.send('DELETE', `/api/auth/passkeys/${listed.passkeys[0]!.id}`, {})).status).toBe(200);
    expect(await (await owner.get('/api/auth/passkeys')).json()).toEqual({ passkeys: [] });
  });
});

describe('round two', () => {
  it('a Google-proven account from before the migration is backfilled and keeps everything', async () => {
    const email = `${randomUUID()}@example.test`;
    const [old] = await t.sql`INSERT INTO accounts(email, password_hash, google_sub, email_verified_at, created_at)
      VALUES (${email}, '$2a$04$syntheticsyntheticsyntheticsynthetiOOOOOOOOOOOOOOOOOOOO', ${'google-' + email}, NULL, now() - interval '1 year') RETURNING id`;
    await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${old.id}, 'human', 'Old')`;
    /* the migration's own backfill, read from the file and run as written */
    const sqlText = readFileSync(resolve(__dirname, '../../../../drizzle/migrations/0101_first_visit.sql'), 'utf8');
    const backfill = /UPDATE "accounts" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL AND "google_sub" IS NOT NULL;/.exec(sqlText)![0];
    await t.sql.unsafe(backfill);
    expect(await t.sql`SELECT email_verified_at IS NOT NULL AS verified FROM accounts WHERE id=${old.id}`).toEqual([{ verified: true }]);
    expect((await googleSignIn(new Browser(), email)).status).toBe(302);
    const [row] = await t.sql`SELECT password_hash, google_sub FROM accounts WHERE id=${old.id}`;
    expect(row.password_hash).not.toBeNull();
    expect(row.google_sub).toBe(`google-${email}`);
  });

  it('a legacy password-only account is not backfilled, and loses its unproven password when Google proves the address', async () => {
    const email = `${randomUUID()}@example.test`;
    const [old] = await t.sql`INSERT INTO accounts(email, password_hash, email_verified_at, created_at)
      VALUES (${email}, '$2a$04$syntheticsyntheticsyntheticsynthetiOOOOOOOOOOOOOOOOOOOO', NULL, now() - interval '1 year') RETURNING id`;
    await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${old.id}, 'human', 'Old')`;
    const sqlText = readFileSync(resolve(__dirname, '../../../../drizzle/migrations/0101_first_visit.sql'), 'utf8');
    await t.sql.unsafe(/UPDATE "accounts" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL AND "google_sub" IS NOT NULL;/.exec(sqlText)![0]);
    expect(await t.sql`SELECT email_verified_at FROM accounts WHERE id=${old.id}`).toEqual([{ email_verified_at: null }]);
    await ownerComesIn(new Browser(), email);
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

  it('a deployed stage that cannot tell visitors apart makes no guest, and still signs people in', async () => {
    vi.stubEnv('WAKA_STAGE', 'development');
    vi.stubEnv('SST_RESOURCE_App', '{"name":"waka","stage":"development"}');
    vi.stubEnv('PUBLIC_WEB_URL', 'https://dev.waka.im');
    const browser = new Browser('https://dev.waka.im');
    expect(await (await browser.get('/api/auth/first-visit')).json()).toMatchObject({ enabled: false });
    expect((await browser.post('/api/auth/guest', {})).status).toBe(404);
    expect((await browser.get('/api/auth/signup-admission?flow=guest')).status).toBe(400);
    /* a way back in is never refused for it: passkey challenges are stateless */
    expect((await browser.post('/api/auth/passkey/sign-in/options', {})).status).toBe(200);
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
