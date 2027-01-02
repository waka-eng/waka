/** SIGN IN WITH APPLE, END TO END.
 *
 * WHAT THIS MOCKS, AND WHY: `getDb` selects a disposable schema; Apple's
 * key endpoint is a stubbed `fetch` serving an RSA key made here
 * (`test/helpers/apple.ts`), and every identity token is really signed with
 * it, so the verifier runs exactly as it does against Apple. Nothing calls
 * Apple: the stub refuses every other URL, which also proves erasure makes
 * no Apple call. Routes, cookies, the form post relay, the nonce table,
 * signup admission, the first visit's keep, re-proof and erasure run for
 * real. All identities are synthetic. */
import { createHmac, createPublicKey, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { appleClaims, appleNonceClaimFor, FakeApple } from '../../test/helpers/apple.js';
import type { getDb } from '../lib/db.js';

const state = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof getDb> }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/google-oauth.js', () => ({
  getGoogleClientId: () => 'test-google-client', getGoogleClientSecret: () => 'test-google-secret',
  getGoogleRedirectUri: () => 'http://localhost/api/auth/google/callback',
  getOAuthRedirectOrigin: () => 'http://localhost',
}));
import { app } from '../index.js';
import { issueAppleNonce, pruneUsedAppleNonces, resetAppleKeyCache } from '../lib/apple-sign-in.js';

const WEB = 'http://localhost:3010';
const API = 'http://localhost';
const SERVICES_ID = 'im.waka.signin';
const NATIVE_ID = 'im.waka.app.dev';
const apple = new FakeApple();
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db as ReturnType<typeof getDb>; });
beforeEach(async () => {
  await t.truncateAll();
  resetAppleKeyCache();
  apple.serveKeys();
  vi.stubEnv('WAKA_APPLE_CLIENT_IDS', `${SERVICES_ID},${NATIVE_ID}`);
  vi.stubEnv('WAKA_FIRST_VISIT', '1');
  vi.stubEnv('WAKA_STAGE', 'test');
  vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'off');
  vi.stubEnv('PUBLIC_WEB_URL', WEB);
  vi.stubEnv('SST_RESOURCE_App', undefined);
  vi.stubEnv('WAKA_TRUSTED_PROXY_HOPS', undefined);
  vi.stubEnv('WAKA_MOBILE_FIXTURE_RUN', undefined);
  vi.stubEnv('WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2', '0');
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

/** One browser: a cookie jar and the page's origin. */
class Browser {
  cookies = new Map<string, string>();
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
  async send(method: string, path: string, init: { json?: unknown; form?: Record<string, string>; origin?: string } = {}) {
    const headers: Record<string, string> = { Origin: init.origin ?? WEB };
    if (this.cookies.size) headers.Cookie = this.header();
    let body: string | undefined;
    if (init.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(init.json); }
    if (init.form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(init.form).toString(); }
    return this.take(await app.request(path, { method, headers, ...(body !== undefined ? { body } : {}), redirect: 'manual' }));
  }
  get(path: string) { return this.send('GET', path); }
}

/** Apple's side of the web round trip: the authorize redirect, the person
    agreeing, Apple's cross-site form post (no cookies), our relay page,
    and the browser posting it on to /finish. */
async function startApple(browser: Browser, query = '?legalAccepted=1') {
  const start = await browser.get(`/api/auth/apple/login${query}`);
  expect(start.status).toBe(302);
  const location = new URL(start.headers.get('Location')!);
  expect(location.origin + location.pathname).toBe('https://appleid.apple.com/auth/authorize');
  const rawNonce = browser.cookies.get('waka_apple_nonce')!;
  expect(location.searchParams.get('nonce')).toBe(appleNonceClaimFor(rawNonce));
  expect(Object.fromEntries(location.searchParams)).toMatchObject({ client_id: SERVICES_ID, response_mode: 'form_post', scope: 'name email',
    redirect_uri: `${API}/api/auth/apple/callback` });
  return { state: location.searchParams.get('state')!, rawNonce };
}
async function finishApple(browser: Browser, fields: Record<string, string>) {
  /* Apple's post: cross-site, so the browser sends no Lax cookie with it */
  const relay = await app.request('/api/auth/apple/callback', { method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://appleid.apple.com' }, body: new URLSearchParams({ ...fields, code: 'unused-code' }).toString() });
  expect(relay.status).toBe(200);
  expect(relay.headers.getSetCookie()).toEqual([]);
  const html = await relay.text();
  expect(html).not.toContain('unused-code');
  const relayed = Object.fromEntries([...html.matchAll(/<input type="hidden" name="([a-z_]+)" value="([^"]*)">/g)]
    .map(([, name, value]) => [name!, value!.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))]));
  expect(relayed).toEqual(fields);
  return browser.send('POST', '/api/auth/apple/finish', { form: relayed, origin: API });
}
async function webSignIn(browser: Browser, identity: { sub: string; email?: string | null; verified?: boolean | string; relay?: boolean; aud?: string },
  options: { query?: string; user?: unknown } = {}) {
  const query = options.query ? (options.query.includes('legalAccepted=') ? options.query : `${options.query}&legalAccepted=1`) : '?legalAccepted=1';
  const { state: oauthState, rawNonce } = await startApple(browser, query);
  const idToken = apple.token(appleClaims({ aud: identity.aud ?? SERVICES_ID, rawNonce, ...identity }));
  return finishApple(browser, { state: oauthState, id_token: idToken, ...(options.user ? { user: JSON.stringify(options.user) } : {}) });
}
const errorOf = (response: Response) => new URL(response.headers.get('Location')!).searchParams.get('error')?.replace(/^apple_/, '') ?? null;
async function me(browser: Browser) { return (await browser.get('/api/auth/me')).json() as Promise<any>; }
async function accountBySub(sub: string) { return (await t.sql`SELECT * FROM accounts WHERE apple_sub=${sub}`)[0]; }

async function passwordOwner() {
  const browser = new Browser();
  const email = `${randomUUID()}@example.test`;
  const signed = await browser.send('POST', '/api/auth/signup', { json: { email, password: 'synthetic-password-123', name: 'Owner', agreedToTerms: true, attestedAdult: true } });
  expect(signed.status).toBe(201);
  const { token } = await signed.json() as { token: string };
  return { email, token, browser };
}
const bearer = (token: string) => app.request('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });

describe('unconfigured', () => {
  it('answers 404 on every Apple route, which is what hides the button', async () => {
    vi.stubEnv('WAKA_APPLE_CLIENT_IDS', undefined);
    const browser = new Browser();
    for (const [method, path] of [['GET', '/api/auth/apple/config'], ['GET', '/api/auth/apple/login'], ['POST', '/api/auth/apple/callback'],
      ['POST', '/api/auth/apple/finish'], ['POST', '/api/auth/apple/nonce'], ['POST', '/api/auth/apple/native'], ['POST', '/api/auth/apple/notifications']] as const) {
      expect((await browser.send(method, path, method === 'POST' ? { json: {} } : {})).status, path).toBe(404);
    }
  });
  it('says which ways this stage offers', async () => {
    expect(await (await new Browser().get('/api/auth/apple/config')).json()).toEqual({ web: true, native: true });
    vi.stubEnv('WAKA_APPLE_CLIENT_IDS', 'im.waka.app');
    expect(await (await new Browser().get('/api/auth/apple/config')).json()).toEqual({ web: false, native: false });
  });
});

describe('on the web', () => {
  it('signs up with the name Apple sends once, then signs in by subject alone when no address comes back', async () => {
    const browser = new Browser();
    const email = `${randomUUID()}@example.test`;
    const first = await webSignIn(browser, { sub: 'apple-1', email }, { query: '?preferredLocale=ko-KR&returnTo=%2Fsaved', user: { name: { firstName: 'Ada', lastName: 'Lovelace' } } });
    expect(first.status).toBe(303);
    expect(first.headers.get('Location')).toBe(`${WEB}/saved`);
    const viewer = await me(browser);
    expect(viewer).toMatchObject({ account: { email }, profile: { name: 'Ada Lovelace', preferredLocale: 'ko-KR' } });
    const row = await accountBySub('apple-1');
    expect(row).toMatchObject({ email, password_hash: null });
    expect(row.email_verified_at).not.toBeNull();
    expect(browser.cookies.has('waka_apple_state')).toBe(false);

    const later = new Browser();
    const back = await webSignIn(later, { sub: 'apple-1', email: null });
    expect(back.status).toBe(303);
    expect((await me(later)).account.id).toBe(viewer.account.id);
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(1);
  });

  it('makes a relay address the new account address, and an unproven one a placeholder', async () => {
    const relay = new Browser();
    await webSignIn(relay, { sub: 'apple-relay', email: 'q1w2e3@privaterelay.appleid.com', relay: true });
    expect((await me(relay)).account.email).toBe('q1w2e3@privaterelay.appleid.com');
    const unproven = new Browser();
    await webSignIn(unproven, { sub: 'apple-unproven', email: `${randomUUID()}@example.test`, verified: 'false' });
    const row = await accountBySub('apple-unproven');
    expect(row.email).toMatch(/^apple-[0-9a-f-]{36}@waka\.invalid$/);
    expect(row.email_verified_at).toBeNull();
  });

  it('answers a token once: the same post replayed finds no nonce', async () => {
    const browser = new Browser();
    const { state: oauthState, rawNonce } = await startApple(browser);
    const saved = new Map(browser.cookies);
    const fields = { state: oauthState, id_token: apple.token(appleClaims({ sub: 'apple-replay', aud: SERVICES_ID, rawNonce, email: `${randomUUID()}@example.test` })) };
    expect((await finishApple(browser, fields)).headers.get('Location')).toBe(`${WEB}/`);
    const attacker = new Browser();
    attacker.cookies = saved;
    expect(errorOf(await finishApple(attacker, fields))).toBe('state_expired');
    expect(await t.sql`SELECT * FROM sessions`).toHaveLength(1);
  });

  it('refuses a post without this browser\'s state, a different state, another audience, or a foreign origin', async () => {
    const victim = new Browser();
    const { state: oauthState, rawNonce } = await startApple(victim);
    const token = apple.token(appleClaims({ sub: 'apple-csrf', aud: SERVICES_ID, rawNonce }));
    expect(errorOf(await finishApple(new Browser(), { state: oauthState, id_token: token }))).toBe('state_expired');
    expect(errorOf(await finishApple(victim, { state: 'x'.repeat(43), id_token: token }))).toBe('state_mismatch');
    const again = await startApple(victim);
    expect(errorOf(await finishApple(victim, { state: again.state, id_token: apple.token(appleClaims({ sub: 'apple-csrf', aud: NATIVE_ID, rawNonce: again.rawNonce })) }))).toBe('invalid_id_token');
    const third = await startApple(victim);
    const foreign = await victim.send('POST', '/api/auth/apple/finish', { origin: 'https://evil.example', form: { state: third.state,
      id_token: apple.token(appleClaims({ sub: 'apple-csrf', aud: SERVICES_ID, rawNonce: third.rawNonce })) } });
    expect(errorOf(foreign)).toBe('state_mismatch');
    const cancelled = await startApple(victim);
    const denied = await finishApple(victim, { state: cancelled.state, error: 'user_cancelled_authorize' });
    /* every Apple code names Apple, so the door never words it as Google */
    expect(new URL(denied.headers.get('Location')!).searchParams.get('error')).toBe('apple_oauth_denied');
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(0);
  });

  it('links an existing account by a proven address, and drops the password nobody proved when they come in without it', async () => {
    const owner = await passwordOwner();
    expect((await bearer(owner.token)).status).toBe(200);
    const browser = new Browser();
    const asked = await webSignIn(browser, { sub: 'apple-owner', email: owner.email });
    expect(asked.status).toBe(303);
    expect(asked.headers.get('Location')).toBe(`${WEB}/login/password`);
    expect((await t.sql`SELECT apple_sub FROM accounts WHERE email=${owner.email}`)[0]!.apple_sub).toBeNull();
    expect((await bearer(owner.token)).status).toBe(200);
    expect((await browser.send('POST', '/api/auth/password-first', { json: { without: true } })).status).toBe(200);
    const [row] = await t.sql`SELECT * FROM accounts WHERE email=${owner.email}`;
    expect(row).toMatchObject({ apple_sub: 'apple-owner', password_hash: null });
    expect(row.email_verified_at).not.toBeNull();
    /* the session the unproven password minted is gone with it */
    expect((await bearer(owner.token)).status).toBe(401);
    expect((await me(browser)).account.id).toBe(row.id);
  });

  it('keeps the password on an account whose address was already proven', async () => {
    const owner = await passwordOwner();
    await t.sql`UPDATE accounts SET email_verified_at=now() WHERE email=${owner.email}`;
    await webSignIn(new Browser(), { sub: 'apple-proven', email: owner.email });
    const [row] = await t.sql`SELECT password_hash, apple_sub FROM accounts WHERE email=${owner.email}`;
    expect(row.apple_sub).toBe('apple-proven');
    expect(row.password_hash).not.toBeNull();
    expect((await bearer(owner.token)).status).toBe(200);
  });

  it('never links by a relay address, an unproven address, or over another Apple identity', async () => {
    const relayAddress = `${randomUUID()}@privaterelay.appleid.com`;
    const [relayOwner] = await t.sql`INSERT INTO accounts(email,password_hash) VALUES(${relayAddress},'$2a$04$syntheticsyntheticsyntheticsynthetiOOOOOOOOOOOOOOOOOOOO') RETURNING id`;
    /* never linked, never refused: the Apple ID gets its own account, at a placeholder */
    const relayBrowser = new Browser();
    expect((await webSignIn(relayBrowser, { sub: 'apple-relay-attempt', email: relayAddress, relay: true })).status).toBe(303);
    const [untouched] = await t.sql`SELECT apple_sub, password_hash FROM accounts WHERE id=${relayOwner.id}`;
    expect(untouched).toMatchObject({ apple_sub: null });
    expect(untouched.password_hash).not.toBeNull();
    const made = await accountBySub('apple-relay-attempt');
    expect(made.id).not.toBe(relayOwner.id);
    expect(made.email).toMatch(/^apple-.*@waka\.invalid$/);
    expect((await me(relayBrowser)).account.id).toBe(made.id);

    const owner = await passwordOwner();
    await webSignIn(new Browser(), { sub: 'apple-unverified', email: owner.email, verified: false });
    const [kept] = await t.sql`SELECT apple_sub, password_hash FROM accounts WHERE email=${owner.email}`;
    expect(kept.apple_sub).toBeNull();
    expect(kept.password_hash).not.toBeNull();
    expect((await bearer(owner.token)).status).toBe(200);

    const linked = await passwordOwner();
    const first = new Browser();
    await webSignIn(first, { sub: 'apple-first', email: linked.email });
    expect((await first.send('POST', '/api/auth/password-first', { json: { password: 'synthetic-password-123' } })).status).toBe(200);
    expect(errorOf(await webSignIn(new Browser(), { sub: 'apple-second', email: linked.email }))).toBe('account_conflict');
    expect((await t.sql`SELECT apple_sub FROM accounts WHERE email=${linked.email}`)[0].apple_sub).toBe('apple-first');
  });

  /* January 23 (2026-12-30): the program's link is carried through Apple too. */
  it('opens the program\'s own places to somebody who came with its link, when the hour is full', async () => {
    for (const [key, value] of Object.entries({ WAKA_STAGE: 'production', SST_RESOURCE_App: '{"name":"waka","stage":"production"}', PUBLIC_WEB_URL: 'https://waka.im', WAKA_COHORTS: '1' })) vi.stubEnv(key, value);
    await t.sql`INSERT INTO groups(name,kind,join_code) VALUES('Synthetic program','cohort','ABCDEFGH')`;
    await t.sql`INSERT INTO signup_admissions(nonce_hash,token_hash,stage,flow,state,expires_at,creation_started_at) SELECT h,h,'production','apple','creating',now()+interval '1 minute',now() FROM (SELECT md5(i::text)||md5(i::text) AS h FROM generate_series(1,50) i) x`;
    expect(errorOf(await webSignIn(new Browser(), { sub: 'apple-no-link', email: `${randomUUID()}@example.test` }))).toBe('signup_capacity');
    const back = await webSignIn(new Browser(), { sub: 'apple-with-link', email: `${randomUUID()}@example.test` }, { query: '?returnTo=%2Fjoin%2FABCDEFGH' });
    expect(back.headers.get('Location')).toBe('https://waka.im/join/ABCDEFGH');
    expect(await accountBySub('apple-with-link')).toBeDefined();
  });

  it('asks a new account for the same human check as Google when the stage has one', async () => {
    vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'closed');
    expect(errorOf(await webSignIn(new Browser(), { sub: 'apple-new', email: `${randomUUID()}@example.test` }))).toMatch(/^signup_/);
    expect(await accountBySub('apple-new')).toBeUndefined();
  });
});

describe('keeping a first visit', () => {
  async function guest(browser = new Browser()) {
    const response = await browser.send('POST', '/api/auth/guest', { json: {} });
    expect(response.status).toBe(201);
    return { browser, ...(await response.json() as { account: { id: string }; profile: { id: string } }) };
  }

  it('keeps the same account with Apple, and refuses an Apple identity that already has one', async () => {
    const { browser, account, profile } = await guest();
    const email = `${randomUUID()}@example.test`;
    const back = await webSignIn(browser, { sub: 'apple-keeper', email }, { query: '?keep=1' });
    expect(back.status).toBe(303);
    expect(await me(browser)).toMatchObject({ account: { id: account.id, guest: false, email }, profile: { id: profile.id } });
    expect((await accountBySub('apple-keeper')).id).toBe(account.id);

    const other = await guest();
    expect(errorOf(await webSignIn(other.browser, { sub: 'apple-keeper', email: null }, { query: '?keep=1' }))).toBe('keep_account_exists');
    expect(await me(other.browser)).toMatchObject({ account: { id: other.account.id, guest: true } });
  });

  it('says when it is the address, not the Apple ID, that already has an account', async () => {
    const owner = await passwordOwner();
    const { browser, account } = await guest();
    expect(errorOf(await webSignIn(browser, { sub: 'apple-new-keeper', email: owner.email }, { query: '?keep=1' }))).toBe('keep_email_exists');
    expect(await me(browser)).toMatchObject({ account: { id: account.id, guest: true } });
  });

  it('refuses a relay address for a keep by password, pointing at Apple', async () => {
    const { browser } = await guest();
    const refused = await browser.send('POST', '/api/auth/keep/password', { json: { email: `${randomUUID()}@privaterelay.appleid.com`, password: 'synthetic-password' } });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'apple_relay_email' });
  });

  it('keeps with a placeholder address when Apple sends none', async () => {
    const { browser, account } = await guest();
    await webSignIn(browser, { sub: 'apple-quiet', email: null }, { query: '?keep=1' });
    const row = await accountBySub('apple-quiet');
    expect(row.id).toBe(account.id);
    expect(row.email).toMatch(/^apple-.*@waka\.invalid$/);
    expect(row.guest_expires_at).toBeNull();
  });
});

describe('in the installed app', () => {
  const native = (body: unknown) => app.request('/api/auth/apple/native', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'capacitor://localhost' }, body: JSON.stringify(body) });
  async function nonce() {
    const response = await app.request('/api/auth/apple/nonce', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'capacitor://localhost' }, body: '{}' });
    expect(response.status).toBe(200);
    return (await response.json() as { nonce: string }).nonce;
  }

  it('signs in natively with a session token, once per nonce', async () => {
    const raw = await nonce();
    const body = { appId: NATIVE_ID, nonce: raw, givenName: 'Grace', familyName: 'Hopper', preferredLocale: 'en-US',
      agreedToTerms: true, attestedAdult: true,
      identityToken: apple.token(appleClaims({ sub: 'apple-native', aud: NATIVE_ID, rawNonce: raw, email: `${randomUUID()}@example.test` })) };
    const response = await native(body);
    expect(response.status).toBe(200);
    const signed = await response.json() as { token: string; profile: { name: string; type: string } };
    expect(signed.profile).toMatchObject({ name: 'Grace Hopper', type: 'human' });
    expect((await bearer(signed.token)).status).toBe(200);
    const replay = await native(body);
    expect(replay.status).toBe(401);
    expect(await replay.json()).toMatchObject({ code: 'state_expired' });
  });

  it('refuses another app, the web audience, and a nonce it never issued', async () => {
    const raw = await nonce();
    const token = (aud: string, rawNonce = raw) => apple.token(appleClaims({ sub: 'apple-native', aud, rawNonce }));
    expect((await native({ appId: 'im.waka.app', nonce: raw, identityToken: token('im.waka.app') })).status).toBe(400);
    expect(await (await native({ appId: NATIVE_ID, nonce: raw, identityToken: token(SERVICES_ID) })).json()).toMatchObject({ code: 'invalid_id_token' });
    /* a nonce this server never signed, and one it signed for the web */
    const forged = `${Buffer.from(JSON.stringify({ f: 'native', e: Math.floor(Date.now() / 1000) + 300, r: 'x' })).toString('base64url')}.${'i'.repeat(43)}`;
    expect(await (await native({ appId: NATIVE_ID, nonce: forged, identityToken: token(NATIVE_ID, forged) })).json()).toMatchObject({ code: 'state_expired' });
    const web = issueAppleNonce('web', 'some-state');
    expect(await (await native({ appId: NATIVE_ID, nonce: web, identityToken: token(NATIVE_ID, web) })).json()).toMatchObject({ code: 'state_expired' });
    expect(await t.sql`SELECT id FROM accounts`).toHaveLength(0);
  });

  it('signs an existing Apple account in while new accounts wait for the browser check', async () => {
    await webSignIn(new Browser(), { sub: 'apple-existing', email: `${randomUUID()}@example.test` });
    vi.stubEnv('WAKA_SIGNUP_ADMISSION', 'closed');
    const raw = await nonce();
    expect((await native({ appId: NATIVE_ID, nonce: raw, identityToken: apple.token(appleClaims({ sub: 'apple-existing', aud: NATIVE_ID, rawNonce: raw })) })).status).toBe(200);
    const fresh = await nonce();
    const refused = await native({ appId: NATIVE_ID, nonce: fresh, agreedToTerms: true, attestedAdult: true, identityToken: apple.token(appleClaims({ sub: 'apple-brand-new', aud: NATIVE_ID, rawNonce: fresh })) });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'signup_verify_required' });
    expect(await accountBySub('apple-brand-new')).toBeUndefined();
  });

  it('refuses a brand-new native Apple signup without legal consent while letting returning sign-in through', async () => {
    const fresh = await nonce();
    const refused = await native({ appId: NATIVE_ID, nonce: fresh, identityToken: apple.token(appleClaims({ sub: 'apple-no-consent', aud: NATIVE_ID, rawNonce: fresh })) });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'legal_consent_required' });
    expect(await accountBySub('apple-no-consent')).toBeUndefined();
  });
});

describe('nonces', () => {
  it('write nothing when handed out, a row only once used, and the daily sweep clears them after expiry', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await app.request('/api/auth/apple/nonce', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'capacitor://localhost' }, body: '{}' })).status).toBe(200);
      await startApple(new Browser());
    }
    expect(await t.sql`SELECT * FROM apple_used_nonces`).toHaveLength(0);
    await webSignIn(new Browser(), { sub: 'apple-nonce', email: null });
    expect(await t.sql`SELECT * FROM apple_used_nonces`).toHaveLength(1);
    expect(await pruneUsedAppleNonces(state.db, new Date())).toBe(0);
    expect(await pruneUsedAppleNonces(state.db, new Date(Date.now() + 11 * 60_000))).toBe(1);
  });
  it('bind a web nonce to its round trip: another state cannot use it', async () => {
    /* Everything but the binding agrees: the browser's state cookie and the
       posted state are the FIRST trip's, while its nonce cookie and the
       token's nonce are the SECOND trip's, validly signed and unused. Only
       the nonce's binding to the second trip's state can refuse it. */
    const browser = new Browser();
    const first = await startApple(browser);
    const second = await startApple(browser);
    browser.cookies.set('waka_apple_state', first.state);
    const token = apple.token(appleClaims({ sub: 'apple-bind', aud: SERVICES_ID, rawNonce: second.rawNonce }));
    expect(errorOf(await finishApple(browser, { state: first.state, id_token: token }))).toBe('state_expired');
    expect(await accountBySub('apple-bind')).toBeUndefined();
  });
});

describe('guests are never landed on', () => {
  async function guestAccount() {
    const browser = new Browser();
    const response = await browser.send('POST', '/api/auth/guest', { json: {} });
    expect(response.status).toBe(201);
    return (await response.json() as { account: { id: string } }).account.id;
  }
  it('by an Apple subject match or an Apple link', async () => {
    const id = await guestAccount();
    await t.sql`UPDATE accounts SET apple_sub='apple-on-guest' WHERE id=${id}`;
    expect(errorOf(await webSignIn(new Browser(), { sub: 'apple-on-guest', email: null }))).toBe('account_conflict');
    const other = await guestAccount();
    const email = `${randomUUID()}@example.test`;
    await t.sql`UPDATE accounts SET email=${email} WHERE id=${other}`;
    expect(errorOf(await webSignIn(new Browser(), { sub: 'apple-link-guest', email }))).toBe('account_conflict');
    expect((await t.sql`SELECT apple_sub FROM accounts WHERE id=${other}`)[0].apple_sub).toBeNull();
  });
});

describe('a relay address held by another account', () => {
  it('keeps a first visit at a placeholder, never linking and never refusing', async () => {
    const relayAddress = `${randomUUID()}@privaterelay.appleid.com`;
    const [holder] = await t.sql`INSERT INTO accounts(email) VALUES(${relayAddress}) RETURNING id`;
    const browser = new Browser();
    const response = await browser.send('POST', '/api/auth/guest', { json: {} });
    const { account } = await response.json() as { account: { id: string } };
    expect((await webSignIn(browser, { sub: 'apple-relay-keep', email: relayAddress, relay: true }, { query: '?keep=1' })).status).toBe(303);
    const kept = await accountBySub('apple-relay-keep');
    expect(kept.id).toBe(account.id);
    expect(kept.email).toMatch(/^apple-.*@waka\.invalid$/);
    expect(kept.guest_expires_at).toBeNull();
    expect((await t.sql`SELECT apple_sub FROM accounts WHERE id=${holder.id}`)[0].apple_sub).toBeNull();
  });
});

describe('when Apple is not answering', () => {
  it('says so in the app, rather than calling the token bad', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const raw = issueAppleNonce('native');
    const response = await app.request('/api/auth/apple/native', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'capacitor://localhost' },
      body: JSON.stringify({ appId: NATIVE_ID, nonce: raw, identityToken: apple.token(appleClaims({ sub: 'apple-down', aud: NATIVE_ID, rawNonce: raw })) }) });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'apple_unavailable', error: 'Apple isn’t answering right now. Try again in a minute.' });
  });
});

describe('a relay address and a password', () => {
  it('is refused at password signup, pointing at Apple', async () => {
    const refused = await new Browser().send('POST', '/api/auth/signup', { json: { email: `${randomUUID()}@privaterelay.appleid.com`, password: 'synthetic-password-123', agreedToTerms: true, attestedAdult: true } });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'apple_relay_email', error: expect.stringContaining('Continue with Apple') });
  });
});

describe('erasure', () => {
  it('erases an Apple account in the app, calls nobody, and a later Apple sign in starts a new account', async () => {
    const browser = new Browser();
    await webSignIn(browser, { sub: 'apple-leaving', email: `${randomUUID()}@example.test` });
    const before = await accountBySub('apple-leaving');
    const fetcher = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const calls = fetcher.mock.calls.length;
    const erased = await browser.send('DELETE', '/api/auth/me', { json: { confirmation: 'DELETE' } });
    expect(erased.status).toBe(200);
    /* no refresh token is ever stored, so there is nothing to revoke at Apple */
    expect(fetcher.mock.calls.length).toBe(calls);
    expect(await accountBySub('apple-leaving')).toBeUndefined();
    const returning = new Browser();
    await webSignIn(returning, { sub: 'apple-leaving', email: null });
    const after = await accountBySub('apple-leaving');
    expect(after.id).not.toBe(before.id);
    expect(after.email).toMatch(/@waka\.invalid$/);
  });

  it('counts Apple as a way back in, so the last passkey of an Apple account may go', async () => {
    const browser = new Browser();
    await webSignIn(browser, { sub: 'apple-passkey', email: `${randomUUID()}@example.test` });
    const row = await accountBySub('apple-passkey');
    const [key] = await t.sql`INSERT INTO account_passkeys(account_id,credential_id,public_key)
      VALUES(${row.id},'synthetic-credential-0001',${Buffer.from('k')}) RETURNING id`;
    expect((await browser.send('DELETE', `/api/auth/passkeys/${key.id}`, { json: {} })).status).toBe(200);
  });
});

describe('what Apple tells us by itself', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const told = (events: unknown, more: Record<string, unknown> = {}, how: Parameters<typeof apple.token>[1] = {}) => app.request('/api/auth/apple/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: apple.token({ iss: 'https://appleid.apple.com', aud: NATIVE_ID, iat: now(), jti: randomUUID(), events, ...more }, how) }) });
  async function person(sub: string) {
    const browser = new Browser(); await webSignIn(browser, { sub, email: `${randomUUID()}@example.test` });
    const { profile } = await me(browser);
    await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profile.id}, 'rain on the tin roof')`;
    return { browser, sub, in: async () => (await browser.get('/api/auth/me')).status, saves: async () => (await t.sql`SELECT 1 FROM inspirations WHERE profile_id = ${profile.id}`).length };
  }
  it.each(['consent-revoked', 'account-deleted', 'account-delete'])('%s signs every device of theirs out, erases nothing, and leaves everybody else', async (type) => {
    const her = await person('apple-told'), other = await person('apple-other');
    const again = new Browser(); await webSignIn(again, { sub: 'apple-told' });
    expect((await told({ type, sub: her.sub, event_time: now() + 1 })).status).toBe(200);
    expect([await her.in(), (await again.get('/api/auth/me')).status, await other.in()]).toEqual([401, 401, 200]);
    expect(await her.saves()).toBe(1); expect(await accountBySub(her.sub)).toBeTruthy();
    /* and Apple's way back in finds the same account */
    const back = new Browser(); await webSignIn(back, { sub: her.sub }); expect((await me(back)).account.id).toBe((await accountBySub(her.sub)).id);
  });
  it('one that comes late, or twice, leaves whoever has come back since', async () => {
    const her = await person('apple-late');
    for (const time of [now() - 60, (now() - 60) * 1000]) expect((await told({ type: 'consent-revoked', sub: her.sub, event_time: time })).status).toBe(200);
    expect(await her.in()).toBe(200);
  });
  it('what it says may come as text, for the web or for the app', async () => {
    const her = await person('apple-text');
    expect((await told(JSON.stringify({ type: 'consent-revoked', sub: her.sub, event_time: (now() + 1) * 1000 }), { aud: SERVICES_ID })).status).toBe(200);
    expect(await her.in()).toBe(401);
  });
  it('mail switched on or off, a kind nobody knows and somebody nobody knows are heard, and change nothing', async () => {
    const her = await person('apple-mail');
    for (const events of [{ type: 'email-disabled', sub: her.sub, email: 'a@privaterelay.appleid.com', event_time: now() }, { type: 'toString', sub: her.sub }, { type: 'consent-revoked', sub: 'nobody', event_time: now() }]) {
      const answer = await told(events); expect([answer.status, await answer.json()]).toEqual([200, { ok: true }]);
    }
    expect(await her.in()).toBe(200);
  });
  it('is refused unless Apple signed it, for us, and still answers for it', async () => {
    const her = await person('apple-forged'), event = { type: 'consent-revoked', sub: her.sub, event_time: now() + 1 }, stranger = new FakeApple();
    for (const [events, more, how] of [[event, {}, { signWith: stranger.key }], [event, {}, { alg: 'none' }], [event, { iss: 'https://apple.example' }, {}], [event, { aud: 'com.other.app' }, {}], [event, { exp: now() - 1 }, {}], ['not json', {}, {}], [undefined, {}, {}], [{ type: 'consent-revoked' }, {}, {}]] as const)
      expect((await told(events, more, how)).status).toBe(400);
    for (const body of ['', 'null', '{}', '{"payload":4}', '{"payload":"a.b.c"}']) expect((await app.request('/api/auth/apple/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })).status).toBe(400);
    expect(await her.in()).toBe(200);
  });
  it('is refused as an HS256 made with the public key, as an ordinary sign in, for another app of ours that is not set here, and without any time', async () => {
    const her = await person('apple-tricks'), event = { type: 'consent-revoked', sub: her.sub, event_time: now() + 1 };
    const send = (payload: string) => app.request('/api/auth/apple/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payload }) });
    const claims = { iss: 'https://appleid.apple.com', aud: NATIVE_ID, iat: now(), events: event };
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url'), head = `${part({ alg: 'HS256', kid: apple.kid })}.${part(claims)}`;
    for (const secret of [createPublicKey(apple.key).export({ type: 'spki', format: 'pem' }), JSON.stringify(apple.publicJwk)])
      expect((await send(`${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`)).status).toBe(400);
    expect((await send(apple.token(appleClaims({ sub: her.sub, aud: NATIVE_ID, rawNonce: 'r' })))).status).toBe(400);
    expect((await told({ ...event, event_time: undefined }, { iat: undefined })).status).toBe(400);
    vi.stubEnv('WAKA_APPLE_CLIENT_IDS', 'im.waka.web,im.waka.app');
    expect((await told(event)).status).toBe(400);
    expect((await send('a'.repeat(13_000))).status).toBe(413);
    expect(await her.in()).toBe(200);
  });
  it('a crowd of invented keys is one question to Apple', async () => {
    resetAppleKeyCache(); const before = apple.keyFetches;
    const answers = await Promise.all(Array.from({ length: 60 }, (_, at) => told({ type: 'consent-revoked', sub: 'anybody', event_time: now() }, {}, { kid: `made-up-${at}` })));
    expect(new Set(answers.map((one) => one.status))).toEqual(new Set([400])); expect(apple.keyFetches - before).toBe(1);
  });
  it('asks Apple to come back when its keys cannot be had', async () => {
    resetAppleKeyCache(); vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    expect((await told({ type: 'consent-revoked', sub: 'anybody', event_time: now() })).status).toBe(503);
  });
});

describe('where a sign in lands (security review of e647fd8a: open redirect)', () => {
  const hostile = ['/.//evil.com', '//evil.com', '/\\evil.com', '/%2F%2Fevil.com', '/%2e%2e//evil.com', '/%2F%2Fevil.com%', '/%252e%252e//evil.com', '/%09/evil.com', '\t//evil.com', 'https://evil.com'];
  it.each(hostile)('Apple lands %j on the web origin home', async (returnTo) => {
    const back = await webSignIn(new Browser(), { sub: `apple-${randomUUID()}`, email: null }, { query: `?returnTo=${encodeURIComponent(returnTo)}` });
    expect(back.status).toBe(303);
    expect(back.headers.get('Location')).toBe(`${WEB}/`);
  });
  it.each(['/saves?x=1#y', '/tags/50%25off', '/s/100%'])('Apple lands the in-app path %j unchanged', async (returnTo) => {
    const back = await webSignIn(new Browser(), { sub: `apple-${randomUUID()}`, email: null }, { query: `?returnTo=${encodeURIComponent(returnTo)}` });
    expect(back.headers.get('Location')).toBe(`${WEB}${returnTo}`);
  });
});
