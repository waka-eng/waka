/** GOOGLE OR APPLE AT AN ADDRESS THAT HAS A PASSWORD: NOBODY LOSES THEIR SEAT.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` selects a disposable schema;
 * Google's token exchange and Apple's key endpoint are a stubbed `fetch`
 * (no provider is called), and Google's client settings are invented. The
 * whole app is real: sign-up, both round trips with a browser's own cookie
 * jar, the cohort routes, the sign-in door's limits, sessions and keys.
 * Every person and address is invented. */
import { randomUUID } from 'node:crypto';
import { sign } from 'hono/jwt';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appleClaims, FakeApple } from '../../test/helpers/apple.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { getDb } from '../lib/db.js';

const state = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof getDb> }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/google-oauth.js', () => ({
  getGoogleClientId: () => 'test-google-client', getGoogleClientSecret: () => 'test-google-secret',
  getGoogleRedirectUri: () => 'http://localhost/api/auth/google/callback', getOAuthRedirectOrigin: () => 'http://localhost',
}));
import { app } from '../index.js';
import { getJwtSecret } from '../lib/auth.js';
import { resetAppleKeyCache } from '../lib/apple-sign-in.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { IDENTIFIER_FAILURE_BUDGET } from '../lib/login-throttle.js';
import { mobileChallenge } from '../lib/mobile-handoff.js';

const WEB = 'http://localhost:3010', DOOR = '/api/auth/password-first', PASSWORD = 'synthetic-password-123';
const ORG = 'organizer@example.test', NATIVE_ID = 'im.waka.app.dev', SERVICES_ID = 'im.waka.signin';
const apple = new FakeApple();
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db as ReturnType<typeof getDb>; });
beforeEach(async () => {
  await t.truncateAll();
  resetAppleKeyCache();
  for (const [name, value] of [['WAKA_COHORTS', '1'], ['WAKA_COHORT_ORGANIZERS', ORG], ['WAKA_STAGE', 'test'], ['WAKA_SIGNUP_ADMISSION', 'off'], ['PUBLIC_WEB_URL', WEB],
    ['SST_RESOURCE_App', undefined], ['WAKA_TRUSTED_PROXY_HOPS', undefined], ['WAKA_MOBILE_FIXTURE_RUN', undefined], ['WAKA_BACKGROUND_JOB_AUTODRAIN', '0'],
    ['WAKA_APPLE_CLIENT_IDS', `${SERVICES_ID},${NATIVE_ID}`]] as const) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

/** One browser: its own cookies, sent where their paths say. */
class Browser {
  cookies = new Map<string, { value: string; path: string }>();
  take(response: Response) {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';');
      const [name, ...value] = pair!.trim().split('=');
      const path = attributes.find((part) => /^\s*path=/i.test(part))?.split('=')[1]?.trim() ?? '/';
      if (attributes.some((part) => /^\s*max-age=0\s*$/i.test(part)) || value.join('=') === '') this.cookies.delete(name!);
      else this.cookies.set(name!, { value: value.join('='), path });
    }
    return response;
  }
  async send(method: string, path: string, json?: unknown, origin = WEB) {
    const cookie = [...this.cookies].filter(([, one]) => path.startsWith(one.path)).map(([name, one]) => `${name}=${one.value}`).join('; ');
    const headers: Record<string, string> = { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}) };
    return this.take(await app.request(path, { method, headers, redirect: 'manual', ...(json !== undefined ? { body: JSON.stringify(json) } : {}) }));
  }
  get(path: string) { return this.send('GET', path); }
  get waiting() { return this.cookies.get('waka_password_first')?.value; }
  get signedIn() { return this.cookies.has('waka_session'); }
}
const body = async (response: Response) => await response.json() as any;

/** The person agrees at Google, whose account is at `email`. */
async function google(browser: Browser, email: string, { sub = `google-${email}`, returnTo = '/', start = `/api/auth/google/login?returnTo=${encodeURIComponent(returnTo)}` } = {}) {
  const begun = await browser.get(start);
  const oauth = new URL(begun.headers.get('Location')!).searchParams.get('state')!;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { iss: 'https://accounts.google.com', aud: 'test-google-client', exp: Math.floor(Date.now() / 1000) + 60, sub, email, email_verified: true, name: 'From Google' };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: `${encode({ alg: 'none' })}.${encode(claims)}.signature` }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  return browser.get(`/api/auth/google/callback?${new URLSearchParams({ code: 'test-code', state: oauth })}`);
}
async function signUp(email = `${randomUUID()}@example.test`, password = PASSWORD) {
  const browser = new Browser();
  const made = await browser.send('POST', '/api/auth/signup', { email, password, name: 'Jiwon', agreedToTerms: true, attestedAdult: true });
  expect(made.status).toBe(201);
  const signed = await body(made);
  return { email, browser, account: signed.account.id as string, profile: signed.profile.id as string };
}
/** A student in a cohort with one public save, a key, and an open session. */
async function student() {
  const org = await signUp(ORG);
  await t.sql`UPDATE accounts SET email_verified_at=now() WHERE email=${ORG}`;
  const made = await org.browser.send('POST', '/api/groups', { name: 'Week', timezone: 'Asia/Seoul' });
  expect(made.status).toBe(201);
  const { cohort } = await body(made);
  const who = await signUp();
  const join = () => who.browser.send('POST', '/api/groups/join', { code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION });
  expect((await join()).status).toBe(200);
  const save = await body(await who.browser.send('POST', '/api/inspirations', { text: 'smallest test first' }));
  const id = (save.inspiration ?? save).id as string;
  expect((await who.browser.send('PUT', `/api/inspirations/${id}/groups/${cohort.id}`, {})).status).toBe(200);
  const key = (await body(await who.browser.send('POST', '/api/keeper-keys', { label: 'Laptop' }))).key.secret as string;
  await t.sql`UPDATE profiles SET public_handle='jiwon-handle', public_profile_enabled=true WHERE id=${who.profile}`;
  return { ...who, cohort: cohort.id as string, joinCode: cohort.joinCode as string, key };
}
/** Everything the person would notice losing. */
async function holds(who: { account: string; profile: string }) {
  const [row] = await t.sql`SELECT password_hash IS NOT NULL AS password, email_verified_at IS NOT NULL AS proven, google_sub, apple_sub FROM accounts WHERE id=${who.account}`;
  const [n] = await t.sql`SELECT (SELECT count(*) FROM group_members WHERE profile_id=${who.profile})::int AS seats, (SELECT count(*) FROM group_inspirations WHERE profile_id=${who.profile})::int AS public,
    (SELECT count(*) FROM inspirations WHERE profile_id=${who.profile})::int AS saves, (SELECT count(*) FROM sessions WHERE profile_id=${who.profile})::int AS sessions,
    (SELECT count(*) FROM keeper_keys WHERE profile_id=${who.profile} AND revoked_at IS NULL)::int AS keys, (SELECT public_profile_enabled FROM profiles WHERE id=${who.profile}) AS page`;
  return { ...row, ...n };
}
const answers = (browser: Browser, json: unknown) => browser.send('POST', DOOR, json);
const BEGIN_AGAIN = { status: 410, code: 'begin_again' };
const refusal = async (response: Response) => ({ status: response.status, code: (await body(response)).code });

describe('the same person, who made the account with a password', () => {
  it('changes nothing and gives no session until the page is answered', async () => {
    const who = await student(), before = await holds(who), browser = new Browser();
    const back = await google(browser, who.email, { returnTo: '/home-screen' });
    expect(back.headers.get('Location')).toBe(`${WEB}/login/password`);
    expect(browser.signedIn).toBe(false);
    expect(await holds(who)).toEqual(before);
    const asked = await browser.get(DOOR);
    expect(await body(asked)).toEqual({ provider: 'google', email: who.email, inProgram: true });
    /* in no program, there is no seat to warn about */
    await t.sql`DELETE FROM group_inspirations WHERE profile_id=${who.profile}`; await t.sql`DELETE FROM group_members WHERE profile_id=${who.profile}`;
    expect((await body(await browser.get(DOOR))).inProgram).toBe(false);
    expect(asked.headers.get('Cache-Control')).toContain('no-store');
  });
  it('types the password once and keeps the seat, the public saves, the password, the sessions and the keys', async () => {
    const who = await student(), before = await holds(who), browser = new Browser();
    await google(browser, who.email, { returnTo: '/home-screen?x=1' });
    const done = await answers(browser, { password: PASSWORD });
    expect([done.status, await body(done)]).toEqual([200, { next: `${WEB}/home-screen?x=1` }]);
    expect(await holds(who)).toEqual({ ...before, google_sub: `google-${who.email}`, proven: true, sessions: before.sessions + 1 });
    expect((await body(await browser.get('/api/auth/me'))).profile.id).toBe(who.profile);
    expect((await who.browser.get('/api/auth/me')).status).toBe(200);
    expect((await app.request('/api/inspirations', { headers: { Authorization: `Bearer ${who.key}` } })).status).toBe(200);
    expect(browser.waiting).toBeUndefined();
    /* and from then on either way in works, unasked */
    const next = new Browser();
    expect((await google(next, who.email)).headers.get('Location')).toBe(`${WEB}/`);
    expect((await new Browser().send('POST', '/api/auth/login', { email: who.email, password: PASSWORD })).status).toBe(200);
  });
  it('comes in without the password: private saves stay, the seat and what was public go, and the code joins again', async () => {
    const who = await student(), browser = new Browser();
    await google(browser, who.email);
    const done = await answers(browser, { without: true });
    expect([done.status, await body(done)]).toEqual([200, { next: `${WEB}/` }]);
    expect(await holds(who)).toEqual({ password: false, proven: true, google_sub: `google-${who.email}`, apple_sub: null, seats: 0, public: 0, saves: 1, sessions: 1, keys: 0, page: false });
    expect((await who.browser.get('/api/auth/me')).status).toBe(401);
    expect((await browser.send('POST', '/api/groups/join', { code: who.joinCode, noticeVersion: COHORT_NOTICE_VERSION })).status).toBe(200);
  });
  it('is asked by Apple too, on the web', async () => {
    const who = await student(), before = await holds(who), browser = new Browser();
    const begun = await browser.get('/api/auth/apple/login?returnTo=%2Fsaves');
    const oauth = new URL(begun.headers.get('Location')!).searchParams.get('state')!;
    apple.serveKeys();
    const idToken = apple.token(appleClaims({ aud: SERVICES_ID, rawNonce: browser.cookies.get('waka_apple_nonce')!.value, sub: 'apple-jiwon', email: who.email }));
    const cookie = [...browser.cookies].map(([name, one]) => `${name}=${one.value}`).join('; ');
    const back = browser.take(await app.request('/api/auth/apple/finish', { method: 'POST', redirect: 'manual', headers: { Origin: 'http://localhost', Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ state: oauth, id_token: idToken }).toString() }));
    expect([back.status, back.headers.get('Location')]).toEqual([303, `${WEB}/login/password`]);
    expect(await body(await browser.get(DOOR))).toEqual({ provider: 'apple', email: who.email, inProgram: true });
    expect(await body(await answers(browser, { password: PASSWORD }))).toEqual({ next: `${WEB}/saves` });
    expect(await holds(who)).toEqual({ ...before, apple_sub: 'apple-jiwon', proven: true, sessions: before.sessions + 1 });
  });
  it('goes back to the installed app from its browser, with a code only that app can use', async () => {
    const who = await student(), before = await holds(who), browser = new Browser(), verifier = 'v'.repeat(64), appState = 's'.repeat(43);
    const params = new URLSearchParams({ appId: NATIVE_ID, state: appState, challenge: mobileChallenge(verifier), preferredLocale: 'ko-KR' });
    const native = await browser.get(`/api/auth/mobile/google?${params}`);
    expect((await google(browser, who.email, { start: native.headers.get('Location')! })).headers.get('Location')).toBe(`${WEB}/login/password?preferredLocale=ko-KR`);
    const { next } = await body(await answers(browser, { password: PASSWORD }));
    expect(next).toMatch(/^im\.waka\.app\.dev:\/\/auth\/callback\?code=/);
    /* the browser is not signed in: only the app is */
    expect(browser.signedIn).toBe(false);
    const exchanged = await app.request('/api/auth/mobile/exchange', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appId: NATIVE_ID, state: appState, verifier, code: new URL(next).searchParams.get('code') }) });
    expect((await body(exchanged)).profile.id).toBe(who.profile);
    expect(await holds(who)).toMatchObject({ seats: before.seats, public: before.public, password: true, sessions: before.sessions + 1 });
  });
  it("is asked by Apple's own sheet in the app, which holds the state itself", async () => {
    const who = await student(), before = await holds(who);
    apple.serveKeys();
    const post = (path: string, json: unknown) => app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'capacitor://localhost' }, body: JSON.stringify(json) });
    const { nonce } = await body(await post('/api/auth/apple/nonce', {}));
    const asked = await post('/api/auth/apple/native', { appId: NATIVE_ID, nonce, identityToken: apple.token(appleClaims({ aud: NATIVE_ID, rawNonce: nonce, sub: 'apple-app', email: who.email })) });
    expect(asked.status).toBe(409);
    const held = await body(asked);
    expect(held).toMatchObject({ code: 'password_first', email: who.email });
    expect(held).not.toHaveProperty('token');
    expect(await holds(who)).toEqual(before);
    /* the app's state is not a browser's, whoever plants it there */
    const planted = new Browser();
    planted.cookies.set('waka_password_first', { value: held.waiting, path: '/api/auth' });
    expect(await refusal(await answers(planted, { without: true }))).toEqual(BEGIN_AGAIN);
    expect((await refusal(await post(DOOR, { password: 'not-the-password', waiting: held.waiting }))).code).toBe('incorrect_password');
    const done = await post(DOOR, { password: PASSWORD, waiting: held.waiting });
    const session = await body(done);
    expect(session.profile.id).toBe(who.profile);
    expect((await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${session.token}` } })).status).toBe(200);
    expect(await holds(who)).toEqual({ ...before, apple_sub: 'apple-app', proven: true, sessions: before.sessions + 1 });
    expect(await refusal(await post(DOOR, { password: PASSWORD, waiting: held.waiting }))).toEqual(BEGIN_AGAIN);
  });
});

describe('the stranger who registered the address first', () => {
  it('is out, with everything it set up, once the owner comes in without its password', async () => {
    const stranger = await student(), owner = new Browser();
    // Seed an OAuth 2.1 grant, active token, and pending auth code planted by the stranger.
    const clientId = `oauth-${randomUUID()}`;
    await t.sql`INSERT INTO oauth_clients (client_id, client_name, redirect_uris, client_host) VALUES (${clientId}, 'StrangerApp', ${JSON.stringify(['https://stranger.example/cb'])}::jsonb, 'stranger.example')`;
    const [grant] = await t.sql`INSERT INTO oauth_grants (client_id, profile_id, client_name, client_host, access, scope, resource) VALUES (${clientId}, ${stranger.profile}, 'StrangerApp', 'stranger.example', 'read_capture', 'memory:read memory:capture', 'https://waka.im/mcp') RETURNING id`;
    await t.sql`INSERT INTO oauth_tokens (grant_id, kind, token_hash, expires_at) VALUES (${grant!.id}, 'access', ${`tok-${randomUUID()}`}, now() + interval '1 hour')`;
    await t.sql`INSERT INTO oauth_codes (code_hash, client_id, profile_id, redirect_uri, code_challenge, access, scope, resource, expires_at) VALUES (${`code-${randomUUID()}`}, ${clientId}, ${stranger.profile}, 'https://stranger.example/cb', 'challenge', 'read_capture', 'memory:read memory:capture', 'https://waka.im/mcp', now() + interval '5 minutes')`;

    await google(owner, stranger.email);
    expect((await answers(owner, { without: true })).status).toBe(200);
    expect((await stranger.browser.get('/api/auth/me')).status).toBe(401);
    expect((await new Browser().send('POST', '/api/auth/login', { email: stranger.email, password: PASSWORD })).status).toBe(401);
    expect((await app.request('/api/inspirations', { headers: { Authorization: `Bearer ${stranger.key}` } })).status).toBe(401);
    expect(await holds(stranger)).toMatchObject({ seats: 0, public: 0, sessions: 1, keys: 0, page: false });
    const [oauthAfter] = await t.sql`SELECT
      (SELECT count(*) FROM oauth_grants WHERE profile_id=${stranger.profile} AND revoked_at IS NULL)::int AS active_grants,
      (SELECT count(*) FROM oauth_tokens WHERE grant_id=${grant!.id} AND revoked_at IS NULL)::int AS active_tokens,
      (SELECT count(*) FROM oauth_codes WHERE profile_id=${stranger.profile})::int AS pending_codes`;
    expect(oauthAfter).toEqual({ active_grants: 0, active_tokens: 0, pending_codes: 0 });
  });
  it('cannot keep the owner waiting by changing the password: the way without it asks nothing about it', async () => {
    const stranger = await signUp(), owner = new Browser();
    await google(owner, stranger.email);
    expect((await stranger.browser.send('POST', '/api/auth/me/password', { currentPassword: PASSWORD, newPassword: 'another-password-456' })).status).toBe(200);
    expect((await answers(owner, { without: true })).status).toBe(200);
    expect((await stranger.browser.get('/api/auth/me')).status).toBe(401);
    expect(await holds(stranger)).toMatchObject({ password: false, proven: true });
  });
  it('gets nothing from its own open session, and no state from knowing the password', async () => {
    const stranger = await signUp();
    /* signed in, with the right password in hand, and nothing waiting */
    expect(await refusal(await stranger.browser.get(DOOR))).toEqual(BEGIN_AGAIN);
    expect(await refusal(await answers(stranger.browser, { password: PASSWORD }))).toEqual(BEGIN_AGAIN);
    expect(await holds(stranger)).toMatchObject({ proven: false, google_sub: null });
  });
  it("cannot finish the owner's state, whose identity it is tied to, from another browser", async () => {
    const stranger = await signUp(), owner = new Browser();
    await google(owner, stranger.email);
    expect(await refusal(await answers(new Browser(), { password: PASSWORD }))).toEqual(BEGIN_AGAIN);
    /* its own round trip, for its own Google address, opens nothing here */
    const other = new Browser();
    await google(other, `${randomUUID()}@example.test`);
    expect(await refusal(await answers(other, { without: true }))).toEqual(BEGIN_AGAIN);
    expect(await holds(stranger)).toMatchObject({ proven: false, google_sub: null });
  });
});

describe('the waiting state', () => {
  it('is used once: a copy of it does nothing after either way in, not even take the seat', async () => {
    const who = await student(), browser = new Browser();
    await google(browser, who.email);
    const copy = browser.cookies.get('waka_password_first')!;
    expect((await answers(browser, { password: PASSWORD })).status).toBe(200);
    const kept = await holds(who);
    for (const json of [{ password: PASSWORD }, { without: true }]) {
      const thief = new Browser(); thief.cookies.set('waka_password_first', copy);
      expect(await refusal(await answers(thief, json))).toEqual(BEGIN_AGAIN);
      expect(thief.signedIn).toBe(false);
    }
    expect(await holds(who)).toEqual(kept);
  });
  it('is used once by two presses at the same moment', async () => {
    const who = await signUp(), browser = new Browser();
    await google(browser, who.email);
    const held = browser.cookies.get('waka_password_first')!;
    const twin = new Browser(); twin.cookies.set('waka_password_first', held);
    const statuses = (await Promise.all([answers(browser, { password: PASSWORD }), answers(twin, { without: true })])).map((one) => one.status);
    expect(statuses.sort()).toEqual([200, 410]);
    expect(await holds(who)).toMatchObject({ proven: true });
  });
  it('is over in ten minutes, and cannot be made or altered without the key', async () => {
    const who = await signUp(), browser = new Browser();
    await google(browser, who.email);
    const token = browser.waiting!;
    const [head, claims, mac] = token.split('.');
    const read = JSON.parse(Buffer.from(claims!, 'base64url').toString());
    /* it carries no password, and nothing one could be tried against offline */
    expect(Object.keys(read.waiting).sort()).toEqual(['accountId', 'email', 'links', 'name', 'password', 'provider', 'returnTo', 'sub']);
    expect(read.exp - Date.now() / 1000).toBeLessThanOrEqual(600);
    expect(read.waiting.password).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const planted = async (value: string) => { const b = new Browser(); b.cookies.set('waka_password_first', { value, path: '/api/auth' }); return refusal(await answers(b, { without: true })); };
    const altered = Buffer.from(JSON.stringify({ ...read, waiting: { ...read.waiting, sub: 'google-stranger' } })).toString('base64url');
    expect(await planted(`${head}.${altered}.${mac}`)).toEqual(BEGIN_AGAIN);
    expect(await planted(await sign(read, 'another-secret-0123456789abcdef0123456789', 'HS256'))).toEqual(BEGIN_AGAIN);
    expect(await planted(await sign({ ...read, purpose: 'mobile-google-handoff' }, getJwtSecret(), 'HS256'))).toEqual(BEGIN_AGAIN);
    expect(await planted(await sign({ ...read, exp: Math.floor(Date.now() / 1000) - 1 }, getJwtSecret(), 'HS256'))).toEqual(BEGIN_AGAIN);
    /* and it is no session */
    expect((await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);
    expect(await holds(who)).toMatchObject({ proven: false, google_sub: null });
  });
  it('begins again when the account changed: the password, a link elsewhere, the address proven, or the account gone', async () => {
    const waits = async () => { const who = await signUp(), browser = new Browser(); await google(browser, who.email); return { who, browser }; };
    const password = await waits();
    await password.who.browser.send('POST', '/api/auth/me/password', { currentPassword: PASSWORD, newPassword: 'another-password-456' });
    expect(await refusal(await password.browser.get(DOOR))).toEqual(BEGIN_AGAIN);
    expect(password.browser.waiting).toBeUndefined();
    await google(password.browser, password.who.email);
    expect((await answers(password.browser, { password: 'another-password-456' })).status).toBe(200);
    for (const change of [
      (id: string) => t.sql`UPDATE accounts SET google_sub='somebody-else' WHERE id=${id}`,
      (id: string) => t.sql`UPDATE accounts SET apple_sub='somebody-else' WHERE id=${id}`,
      (id: string) => t.sql`UPDATE accounts SET email_verified_at=now() WHERE id=${id}`,
      (id: string) => t.sql`UPDATE accounts SET email='moved@example.test' WHERE id=${id}`,
      (id: string) => t.sql`DELETE FROM accounts WHERE id=${id}`,
    ]) for (const json of [{ password: PASSWORD }, { without: true }]) {
      const one = await waits();
      await change(one.who.account);
      expect(await refusal(await answers(one.browser, json))).toEqual(BEGIN_AGAIN);
      expect(one.browser.signedIn).toBe(false);
      await t.sql`DELETE FROM accounts WHERE email<>${password.who.email}`;
    }
    /* the Google identity went to another account while it waited */
    const taken = await waits();
    await t.sql`INSERT INTO accounts(email, google_sub) VALUES(${`${randomUUID()}@example.test`}, ${`google-${taken.who.email}`})`;
    expect(await refusal(await answers(taken.browser, { password: PASSWORD }))).toEqual(BEGIN_AGAIN);
    expect(await holds(taken.who)).toMatchObject({ google_sub: null, proven: false, password: true });
  });
  it('ends with a sign-in by another way, a sign-out, and a new round trip', async () => {
    const who = await signUp(), browser = new Browser();
    await google(browser, who.email);
    expect(browser.waiting).toBeTruthy();
    await browser.send('POST', '/api/auth/login', { email: who.email, password: PASSWORD });
    expect(browser.waiting).toBeUndefined();
    await google(browser, who.email); expect(browser.waiting).toBeTruthy();
    await browser.send('POST', '/api/auth/logout'); expect(browser.waiting).toBeUndefined();
    await google(browser, who.email); expect(browser.waiting).toBeTruthy();
    await browser.get('/api/auth/google/login'); expect(browser.waiting).toBeUndefined();
  });
  it('is answered from our own page only', async () => {
    const who = await signUp(), browser = new Browser();
    await google(browser, who.email);
    expect((await browser.send('POST', DOOR, { without: true }, 'https://evil.example')).status).toBe(403);
    expect((await answers(browser, { without: true, password: PASSWORD })).status).toBe(400);
    expect((await answers(browser, {})).status).toBe(400);
    expect(await holds(who)).toMatchObject({ proven: false });
  });
  it('still fits a cookie when where they were going and the name are long', async () => {
    const who = await signUp(), browser = new Browser();
    await google(browser, who.email, { returnTo: `/saves?q=${'k'.repeat(2_000)}`, sub: 'g'.repeat(200) });
    expect(browser.waiting!.length).toBeLessThan(3_700);
    expect((await answers(browser, { password: PASSWORD })).status).toBe(200);
  });
});

describe('guessing the password through it', () => {
  it("spends the sign-in door's own tries, and a new round trip buys no more", async () => {
    const who = await signUp(), browser = new Browser();
    let wrong = 0;
    for (; wrong < IDENTIFIER_FAILURE_BUDGET; wrong += 1) {
      if (wrong % 3 === 0) await google(browser, who.email);
      expect(await refusal(await answers(browser, { password: `guess-number-${wrong}` }))).toEqual({ status: 401, code: 'incorrect_password' });
    }
    await google(browser, who.email);
    const refused = await answers(browser, { password: PASSWORD });
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await new Browser().send('POST', '/api/auth/login', { email: who.email, password: PASSWORD })).status).toBe(429);
    expect(await holds(who)).toMatchObject({ google_sub: null, proven: false });
    /* the owner is not shut out by somebody else's guesses */
    expect((await answers(browser, { without: true })).status).toBe(200);
  });
  it('and tries used up at the sign-in door are used up here', async () => {
    const who = await signUp(), browser = new Browser();
    for (let i = 0; i < IDENTIFIER_FAILURE_BUDGET; i += 1) await new Browser().send('POST', '/api/auth/login', { email: who.email, password: 'guess-again' });
    await google(browser, who.email);
    expect((await answers(browser, { password: PASSWORD })).status).toBe(429);
  });
});

describe('who is never asked', () => {
  it('an account whose address was proven, one with no password, and one of another Google identity', async () => {
    const proven = await signUp();
    await t.sql`UPDATE accounts SET email_verified_at=now() WHERE id=${proven.account}`;
    expect((await google(new Browser(), proven.email)).headers.get('Location')).toBe(`${WEB}/`);
    expect(await holds(proven)).toMatchObject({ password: true, sessions: 2 });
    const fresh = new Browser();
    expect((await google(fresh, `${randomUUID()}@example.test`, { start: '/api/auth/google/login?returnTo=%2F&legalAccepted=1' })).headers.get('Location')).toBe(`${WEB}/`);
    expect(fresh.waiting).toBeUndefined();
    const linked = await signUp();
    await t.sql`UPDATE accounts SET google_sub='somebody-else' WHERE id=${linked.account}`;
    const refused = new Browser();
    expect((await google(refused, linked.email)).headers.get('Location')).toContain('error=account_conflict');
    expect(refused.waiting).toBeUndefined();
  });
});
