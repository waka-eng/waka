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
 *   - `nonce` is the SHA-256 of a nonce this server made for this one round
 *     trip (`apple_sign_in_nonces`), which is then deleted, so a captured
 *     token signs in nobody a second time.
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
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature, type JsonWebKey } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';

import { appleSignInNonces } from '../db/index.js';
import type { getDb } from './db.js';
import { MOBILE_APP_IDS, type MobileAppId } from './mobile-handoff.js';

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
let inflight: Promise<Map<string, AppleJwk>> | null = null;

/** Tests start from an empty cache; nothing else calls this. */
export function resetAppleKeyCache(): void { cachedKeys = null; lastFetchAt = 0; inflight = null; }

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

/** The key Apple signed with, from the cache when it is fresh and has it. */
async function appleKey(kid: string, fetcher: typeof fetch): Promise<AppleJwk> {
  const fresh = cachedKeys && Date.now() - cachedKeys.fetchedAt < KEYS_TTL_MS;
  const known = fresh ? cachedKeys!.keys.get(kid) : undefined;
  if (known) return known;
  /* An unknown kid may be a key Apple just rotated in, so the keys are
     fetched again, but no more than once a minute: a stream of tokens with
     invented kids must not become a stream of requests to Apple. */
  if (fresh && Date.now() - lastFetchAt < REFETCH_FLOOR_MS) throw new AppleTokenError('bad_signature');
  inflight ??= fetchAppleKeys(fetcher).finally(() => { inflight = null; });
  let keys: Map<string, AppleJwk>;
  try { keys = await inflight; } catch (error) {
    /* Apple unreachable: a key we already hold still verifies what it signed. */
    const stale = cachedKeys?.keys.get(kid);
    if (stale) return stale;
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

export async function verifyAppleIdentityToken(token: string, expected: { audiences: readonly string[]; rawNonce: string },
  fetcher: typeof fetch = fetch, now = Date.now()): Promise<AppleIdentity> {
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
  if (typeof claims.aud !== 'string' || !expected.audiences.includes(claims.aud)) throw new AppleTokenError('wrong_audience');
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
    privateRelay: email !== null && (truthy(claims.is_private_email) || email.endsWith(RELAY_DOMAIN)),
  };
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
  const part = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return [part(given), part(family)].filter(Boolean).join(' ').slice(0, 120);
}

// ---------------------------------------------------------------------------
// Nonces: made here, answered once
// ---------------------------------------------------------------------------

export type AppleNonceFlow = 'web' | 'native';
const NONCE_TTL_MS = 10 * 60 * 1000;
/** Live nonces a stage holds before it stops making more (each is a row an
    unauthenticated caller could ask for). */
const LIVE_NONCE_CEILING = 20_000;
export class AppleNonceBusy extends Error { constructor() { super('apple_nonce_busy'); } }

export async function issueAppleNonce(db: Db, flow: AppleNonceFlow): Promise<string> {
  /* bounded pruning of what has lapsed, on the same path that adds */
  await db.execute(sql`DELETE FROM apple_sign_in_nonces WHERE nonce_hash IN (SELECT nonce_hash FROM apple_sign_in_nonces
    WHERE expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 500)`);
  const [live] = await db.select({ n: sql<number>`count(*)::int` }).from(appleSignInNonces).where(gt(appleSignInNonces.expiresAt, new Date()));
  if ((live?.n ?? 0) >= LIVE_NONCE_CEILING) throw new AppleNonceBusy();
  const raw = randomBytes(32).toString('base64url');
  await db.insert(appleSignInNonces).values({ nonceHash: appleNonceClaim(raw), flow, expiresAt: new Date(Date.now() + NONCE_TTL_MS) });
  return raw;
}

/** Deletes the nonce as it is read: true exactly once, while it is in date. */
export async function consumeAppleNonce(db: Pick<Db, 'delete'>, rawNonce: string, flow: AppleNonceFlow): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(rawNonce)) return false;
  const rows = await db.delete(appleSignInNonces).where(and(eq(appleSignInNonces.nonceHash, appleNonceClaim(rawNonce)),
    eq(appleSignInNonces.flow, flow), gt(appleSignInNonces.expiresAt, new Date()))).returning({ nonceHash: appleSignInNonces.nonceHash });
  return rows.length === 1;
}
