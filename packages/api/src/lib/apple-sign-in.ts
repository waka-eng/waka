/**
 * ═══ SIGN IN WITH APPLE: WHAT AN APPLE IDENTITY TOKEN PROVES ════════════
 *
 * Why it exists at all: the iOS app offers Continue with Google, and App
 * Review guideline 4.8 asks an app that does to offer an equivalent way in.
 * Sign in with Apple is that way, and it is offered everywhere Google is.
 *
 * Unlike Google's (`auth-google.ts`), Apple's identity token is never read
 * off a channel we authenticated ourselves: on the web it arrives in a form
 * the browser posts, and in the app it comes from the device. So nothing in
 * it is believed until all of this holds:
 *
 *   - the RS256 signature verifies against a key Apple publishes at
 *     https://appleid.apple.com/auth/keys (fetched, cached an hour, fetched
 *     again at most once a minute when a token names a key we do not have);
 *   - `iss` is https://appleid.apple.com;
 *   - `aud` is one of OUR client ids, and the right one for the path: the
 *     web's Services ID on the web, the installed app's bundle id in the app;
 *   - `exp` is still ahead, and `iat` is not in the future;
 *   - `nonce` is the SHA-256 of a nonce this server signed for this one
 *     round trip, still in date, never used before (`apple_used_nonces`
 *     records it once it is), so a captured token signs in nobody twice.
 *
 * WHAT APPLE DOES NOT PROMISE, and so what the account code never leans on:
 *   - a name, which Apple sends only the first time a person authorizes;
 *   - an address on every sign in, which may be missing on a later one;
 *   - a real address, since a person may choose "Hide My Email" and give us
 *     a private relay (`@privaterelay.appleid.com`).
 * So an Apple sign in is found by `accounts.apple_sub` and nothing else. An
 * address links an existing account only when Apple says `email_verified`
 * AND it is not a relay address (`appleLinkableEmail`).
 *
 * NO REFRESH TOKEN IS STORED, so nothing here holds a long-lived Apple
 * credential: the web uses the identity token the form post carries and
 * never exchanges the authorization code, and the app sends only its
 * identity token. Erasing an account therefore has no Apple token to
 * revoke (docs/operations/sign-in-with-apple.md says what that means).
 *
 * CONFIGURATION: `WAKA_APPLE_CLIENT_IDS`, a comma list. Entries that are
 * one of the installed app's ids (`MOBILE_APP_IDS`) are accepted as
 * audiences for the app; exactly one other entry is the web's Services ID.
 * Unset (or nothing usable in it), Apple is off: the button is hidden and
 * every Apple route answers 404, which is what an unconfigured stage does.
 */
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature, type JsonWebKey } from 'node:crypto';
import { lte } from 'drizzle-orm';

import { appleUsedNonces } from '../db/index.js';
import { getJwtSecret } from './auth.js';
import type { getDb } from './db.js';
import { MOBILE_APP_IDS, type MobileAppId } from './mobile-handoff.js';
import { withoutNul } from './storable-text.js';

type Db = ReturnType<typeof getDb>;

export const APPLE_ISSUER = 'https://appleid.apple.com';
export const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
export const APPLE_AUTHORIZE_URL = 'https://appleid.apple.com/auth/authorize';
const RELAY_DOMAIN = '@privaterelay.appleid.com';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface AppleConfiguration {
  /** the web's Services ID, or null when the web way is not configured */
  servicesId: string | null;
  /** the installed app ids whose identity tokens are accepted */
  nativeIds: MobileAppId[];
}
const CLIENT_ID = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?){1,8}$/;

/** Apple's configuration on this stage, or null when Apple is off. */
export function appleConfiguration(env: Record<string, string | undefined> = process.env): AppleConfiguration | null {
  const entries = (env.WAKA_APPLE_CLIENT_IDS ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  if (!entries.length || entries.some((entry) => entry.length > 255 || !CLIENT_ID.test(entry))) return null;
  const nativeIds = [...new Set(entries.filter((entry): entry is MobileAppId => (MOBILE_APP_IDS as readonly string[]).includes(entry)))];
  const web = [...new Set(entries.filter((entry) => !(MOBILE_APP_IDS as readonly string[]).includes(entry)))];
  /* Two web ids would leave the authorize request guessing which to name. */
  const servicesId = web.length === 1 ? web[0]! : null;
  if (!servicesId && !nativeIds.length) return null;
  return { servicesId, nativeIds };
}

// ---------------------------------------------------------------------------
// Apple's public keys
// ---------------------------------------------------------------------------

interface AppleJwk extends JsonWebKey { kid: string; kty: 'RSA'; alg?: string; use?: string; n: string; e: string }
const KEYS_TTL_MS = 60 * 60 * 1000;
const REFETCH_FLOOR_MS = 60 * 1000;
let cachedKeys: { keys: Map<string, AppleJwk>; fetchedAt: number } | null = null;
let lastFetchAt = 0;
/** whether the last fetch of Apple's keys failed (so an unknown kid is Apple not answering, not a bad token) */
let lastFetchFailed = false;
let inflight: Promise<Map<string, AppleJwk>> | null = null;

/** Tests start from an empty cache; nothing else calls this. */
export function resetAppleKeyCache(): void { cachedKeys = null; lastFetchAt = 0; lastFetchFailed = false; inflight = null; }

async function fetchAppleKeys(fetcher: typeof fetch): Promise<Map<string, AppleJwk>> {
  lastFetchAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetcher(APPLE_KEYS_URL, { redirect: 'error', signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new AppleTokenError('keys_unavailable');
    const text = await response.text();
    if (text.length > 64 * 1024) throw new AppleTokenError('keys_unavailable');
    const body = JSON.parse(text) as { keys?: unknown };
    const keys = new Map<string, AppleJwk>();
    for (const key of Array.isArray(body.keys) ? body.keys : []) {
      const jwk = key as Partial<AppleJwk>;
      if (jwk && jwk.kty === 'RSA' && typeof jwk.kid === 'string' && typeof jwk.n === 'string' && typeof jwk.e === 'string'
        && (jwk.alg === undefined || jwk.alg === 'RS256') && (jwk.use === undefined || jwk.use === 'sig')) keys.set(jwk.kid, jwk as AppleJwk);
    }
    if (!keys.size) throw new AppleTokenError('keys_unavailable');
    cachedKeys = { keys, fetchedAt: Date.now() };
    return keys;
  } catch (error) {
    throw error instanceof AppleTokenError ? error : new AppleTokenError('keys_unavailable');
  } finally { clearTimeout(timer); }
}

/**
 * The key Apple signed with. A fresh cache that holds it answers at once.
 * Otherwise the keys are fetched, with three rules:
 *   - at most once a minute, WHATEVER the cache holds: a stream of tokens
 *     naming invented kids must never become a stream of requests to Apple;
 *   - one fetch at a time, shared by every caller waiting on it;
 *   - when a fetch fails, a key already held (however old) still verifies
 *     what it signed, and the calls inside the next minute use it at once
 *     instead of each waiting on Apple again.
 */
async function appleKey(kid: string, fetcher: typeof fetch): Promise<AppleJwk> {
  const held = cachedKeys?.keys.get(kid);
  if (held && Date.now() - cachedKeys!.fetchedAt < KEYS_TTL_MS) return held;
  if (!inflight) {
    if (Date.now() - lastFetchAt < REFETCH_FLOOR_MS) {
      if (held) return held;
      /* inside the minute after a failed fetch, a kid we do not hold may be
         one Apple rotated in: Apple is not answering, the token is not bad */
      throw new AppleTokenError(!cachedKeys || lastFetchFailed ? 'keys_unavailable' : 'bad_signature');
    }
    inflight = fetchAppleKeys(fetcher).then((keys) => { lastFetchFailed = false; return keys; },
      (error: unknown) => { lastFetchFailed = true; throw error; }).finally(() => { inflight = null; });
  }
  let keys: Map<string, AppleJwk>;
  try { keys = await inflight; } catch (error) {
    if (held) return held;
    throw error;
  }
  const key = keys.get(kid);
  if (!key) throw new AppleTokenError('bad_signature');
  return key;
}

// ---------------------------------------------------------------------------
// The identity token
// ---------------------------------------------------------------------------

export type AppleTokenFailure = 'malformed' | 'bad_signature' | 'wrong_issuer' | 'wrong_audience' | 'expired' | 'nonce_mismatch' | 'keys_unavailable';
export class AppleTokenError extends Error {
  constructor(public reason: AppleTokenFailure) { super(`apple_token_${reason}`); }
}

/** What a verified Apple identity token says about the person. */
export interface AppleIdentity {
  sub: string;
  audience: string;
  /** as Apple sent it, lower-cased; absent when Apple sent none */
  email: string | null;
  /** Apple's `email_verified` (sent as a boolean or as "true") */
  emailVerified: boolean;
  /** a "Hide My Email" relay address */
  privateRelay: boolean;
}

function decodeSegment(segment: string): unknown {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) throw new AppleTokenError('malformed');
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}
const truthy = (value: unknown) => value === true || value === 'true';

/** SHA-256 hex: what Apple is asked to sign as the nonce, and what is stored. */
export function appleNonceClaim(rawNonce: string): string {
  return createHash('sha256').update(rawNonce).digest('hex');
}

/** What Apple signed for one of ours, whatever it says: its signature, that it is Apple's, and whom it is for. */
async function appleSigned(token: string, audiences: readonly string[], fetcher: typeof fetch): Promise<Record<string, unknown> & { aud: string }> {
  if (typeof token !== 'string' || token.length > 8192) throw new AppleTokenError('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) throw new AppleTokenError('malformed');
  let header: { alg?: unknown; kid?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = decodeSegment(parts[0]!) as typeof header;
    claims = decodeSegment(parts[1]!) as Record<string, unknown>;
  } catch { throw new AppleTokenError('malformed'); }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) throw new AppleTokenError('malformed');
  /* The algorithm is ours to decide, never the token's: anything but RS256
     (a `none`, an HS256 signed with the public key) is refused before any
     key is looked up. */
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || header.kid.length > 128) throw new AppleTokenError('bad_signature');
  const jwk = await appleKey(header.kid, fetcher);
  let valid = false;
  try {
    valid = verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }),
      Buffer.from(parts[2]!, 'base64url'));
  } catch { valid = false; }
  if (!valid) throw new AppleTokenError('bad_signature');

  if (claims.iss !== APPLE_ISSUER) throw new AppleTokenError('wrong_issuer');
  if (typeof claims.aud !== 'string' || !audiences.includes(claims.aud)) throw new AppleTokenError('wrong_audience');
  return { ...claims, aud: claims.aud };
}

export async function verifyAppleIdentityToken(token: string, expected: { audiences: readonly string[]; rawNonce: string },
  fetcher: typeof fetch = fetch, now = Date.now()): Promise<AppleIdentity> {
  const claims = await appleSigned(token, expected.audiences, fetcher);
  const seconds = Math.floor(now / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= seconds) throw new AppleTokenError('expired');
  if (typeof claims.iat === 'number' && claims.iat > seconds + 60) throw new AppleTokenError('expired');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new AppleTokenError('malformed');
  const want = Buffer.from(appleNonceClaim(expected.rawNonce)), got = Buffer.from(typeof claims.nonce === 'string' ? claims.nonce : '');
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new AppleTokenError('nonce_mismatch');

  const email = typeof claims.email === 'string' && claims.email.length <= 254 && claims.email.includes('@') ? claims.email.trim().toLowerCase() : null;
  return {
    sub: claims.sub,
    audience: claims.aud,
    email,
    emailVerified: email !== null && truthy(claims.email_verified),
    privateRelay: email !== null && (truthy(claims.is_private_email) || isAppleRelayEmail(email)),
  };
}

export type AppleNoticeKind = 'email-disabled' | 'email-enabled' | 'consent-revoked' | 'account-deleted';
/** Something Apple tells us by itself of somebody who signs in with it. */
export interface AppleNotice { kind: AppleNoticeKind; sub: string; at: Date }
/* Apple's page writes `account-deleted`; developers have been sent `account-delete` too. */
const NOTICE_KINDS: Record<string, AppleNoticeKind> = { 'email-disabled': 'email-disabled', 'email-enabled': 'email-enabled',
  'consent-revoked': 'consent-revoked', 'account-deleted': 'account-deleted', 'account-delete': 'account-deleted' };

/**
 * A notice from Apple, signed as its identity tokens are ("Processing changes for Sign in
 * with Apple accounts"). It has no nonce and need not carry an end. Null: signed by Apple
 * and of a kind we do not know, so there is nothing to do and nothing wrong. What it says
 * is an object on Apple's page and has also been sent as text; its time is in seconds
 * there and has been milliseconds too. Both are read.
 */
export async function verifyAppleNotice(token: string, audiences: readonly string[], fetcher: typeof fetch = fetch, now = Date.now()): Promise<AppleNotice | null> {
  const claims = await appleSigned(token, audiences, fetcher), seconds = Math.floor(now / 1000);
  if (typeof claims.exp === 'number' && claims.exp <= seconds) throw new AppleTokenError('expired');
  let event: unknown = claims.events;
  if (typeof event === 'string') { try { event = JSON.parse(event); } catch { throw new AppleTokenError('malformed'); } }
  const { type, sub, event_time: time } = (event && typeof event === 'object' ? event : {}) as { type?: unknown; sub?: unknown; event_time?: unknown };
  if (typeof type !== 'string' || typeof sub !== 'string' || !sub || sub.length > 255) throw new AppleTokenError('malformed');
  const kind = Object.hasOwn(NOTICE_KINDS, type) ? NOTICE_KINDS[type]! : null;
  if (!kind) return null;
  const said = typeof time === 'number' && time > 0 ? time : claims.iat;
  /* Apple always says when. Read as "now", one without it could be sent again for ever. */
  if (typeof said !== 'number' || !(said > 0)) throw new AppleTokenError('malformed');
  /* never later than now: a time ahead of us would reach a sign in that has not happened yet */
  return { kind, sub, at: new Date(Math.min(said > 1e11 ? said : said * 1000, now)) };
}

/** The address an Apple sign in may LINK an existing account by: proven by
    Apple, and a person's own address rather than a relay. */
export function appleLinkableEmail(identity: AppleIdentity): string | null {
  return identity.email && identity.emailVerified && !identity.privateRelay ? identity.email : null;
}
/** The address a NEW account from Apple may carry: anything Apple proved,
    a relay included (it reaches the person, and nobody else can prove it). */
export function appleAccountEmail(identity: AppleIdentity): string | null {
  return identity.email && identity.emailVerified ? identity.email : null;
}

/** The name Apple sends once, on the first authorization only. */
export function appleDisplayName(given: unknown, family: unknown): string {
  const part = (value: unknown) => typeof value === 'string' ? withoutNul(value).replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return [part(given), part(family)].filter(Boolean).join(' ').slice(0, 120);
}

// ---------------------------------------------------------------------------
// Nonces: made here, answered once
// ---------------------------------------------------------------------------

export type AppleNonceFlow = 'web' | 'native';
const NONCE_TTL_SECONDS = 10 * 60;
const nonceMac = (body: string) => createHmac('sha256', getJwtSecret()).update(`waka.apple-nonce.v1\0${body}`).digest('base64url');
const bindingOf = (bind: string) => createHash('sha256').update(bind).digest('base64url');
export const APPLE_NONCE_SHAPE = /^[A-Za-z0-9_-]{1,400}\.[A-Za-z0-9_-]{43}$/;

/**
 * A nonce for one sign in: signed by this server, naming its flow, its
 * expiry and (on the web) the round trip's state. Stateless: nothing is
 * written, so asking for one costs nothing to hold.
 */
export function issueAppleNonce(flow: AppleNonceFlow, bind?: string): string {
  const body = Buffer.from(JSON.stringify({ f: flow, e: Math.floor(Date.now() / 1000) + NONCE_TTL_SECONDS,
    r: randomBytes(18).toString('base64url'), ...(bind ? { b: bindingOf(bind) } : {}) })).toString('base64url');
  return `${body}.${nonceMac(body)}`;
}

/** This server's own nonce, for this flow (and state), still in date: its
    expiry, or null. Says nothing yet about whether it was used. */
export function readAppleNonce(raw: string, flow: AppleNonceFlow, bind?: string): Date | null {
  if (typeof raw !== 'string' || !APPLE_NONCE_SHAPE.test(raw)) return null;
  const [body, mac] = raw.split('.') as [string, string];
  const expected = Buffer.from(nonceMac(body)), given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { f?: unknown; e?: unknown; b?: unknown };
    if (claims.f !== flow || typeof claims.e !== 'number' || claims.e <= Date.now() / 1000 || claims.e > Date.now() / 1000 + NONCE_TTL_SECONDS + 30) return null;
    if ((bind === undefined) !== (claims.b === undefined) || (bind !== undefined && claims.b !== bindingOf(bind))) return null;
    return new Date(claims.e * 1000);
  } catch { return null; }
}

/** Marks a nonce used, AFTER Apple signed it into a valid token: true the
    first time, false for every use after (a replay). */
export async function useAppleNonce(db: Pick<Db, 'insert'>, raw: string, expiresAt: Date): Promise<boolean> {
  const rows = await db.insert(appleUsedNonces).values({ nonceHash: appleNonceClaim(raw), expiresAt })
    .onConflictDoNothing().returning({ nonceHash: appleUsedNonces.nonceHash });
  return rows.length === 1;
}

/** The daily sweep: used nonces past their expiry could not verify again. */
export async function pruneUsedAppleNonces(db: Pick<Db, 'delete'>, now = new Date()): Promise<number> {
  /* counted from the command's own row count; nothing is read back */
  const result = await db.delete(appleUsedNonces).where(lte(appleUsedNonces.expiresAt, now)) as unknown as { count?: number; rowCount?: number };
  return result.rowCount ?? result.count ?? 0;
}

/** What a password signup or keep on a relay address is told: plainly, the way that works. */
export const APPLE_RELAY_REFUSAL = { error: 'This address comes from Sign in with Apple. Use Continue with Apple for it.', code: 'apple_relay_email' } as const;

/** A private relay address Apple makes for "Hide My Email". */
export function isAppleRelayEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(RELAY_DOMAIN);
}
