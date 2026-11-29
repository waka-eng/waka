/**
 * ═══ PASSKEYS: FACE ID, TOUCH ID, A SECURITY KEY ═══════════════════════
 *
 * Founder, 2026-11-29: a returning person meets a passkey first. The
 * ceremony is the platform's own (the OS prompt), verified here with
 * `@simplewebauthn/server`, which checks the signature, the origin, the RP
 * ID hash, user presence and verification, and a counter that went
 * backwards (a cloned key).
 *
 * THE RELYING PARTY IS THE WEB ORIGIN OF THE STAGE: `PUBLIC_WEB_URL`'s host
 * (waka.im, dev.waka.im), or `localhost` on a local stack with no deployment
 * metadata. Anything else has no passkeys at all (`passkeyRelyingParty`
 * returns null and every passkey route answers 404). The installed iOS app
 * serves its pages from `capacitor://localhost`, which is no RP ID, so it
 * offers Google and the email link instead (`web/src/lib/first-visit.ts`).
 *
 * A CHALLENGE IS SPENT ONCE. It is stored hashed beside its raw value with
 * a five-minute life, found by the challenge the browser signed, and
 * DELETED as it is read: a replayed response, or a second response to the
 * same challenge, finds nothing. A registration challenge is bound to the
 * session that asked for it and is refused to any other session.
 */
import { createHash } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Context } from 'hono';

import { accountPasskeys, webauthnChallenges } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
const CHALLENGE_MS = 5 * 60 * 1000;
/** Live sign-in challenges the whole stage may hold at once, and one
    source may: the unknown bucket (no declared proxy chain) is shared. */
const OPEN_SIGN_IN_CEILING = 5000;
const OPEN_PER_SOURCE = 20;
const OPEN_PER_UNKNOWN_SOURCE = 200;

export interface RelyingParty { id: string; origin: string; name: string }

const isLoopback = (hostname: string) => hostname === 'localhost';
export function passkeyRelyingParty(c: Context, env: Record<string, string | undefined> = process.env): RelyingParty | null {
  try {
    const configured = env.PUBLIC_WEB_URL;
    if (configured) {
      const url = new URL(configured);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url.hostname))) return null;
      return { id: url.hostname, origin: url.origin, name: 'WAKA' };
    }
    if (env.SST_RESOURCE_App || env.NODE_ENV === 'production' || !['local', 'test', undefined].includes(env.WAKA_STAGE)) return null;
    /* A local stack: the page's own origin, when it is loopback. */
    const origin = c.req.header('Origin');
    if (!origin) return null;
    const url = new URL(origin);
    if (url.protocol !== 'http:' || !isLoopback(url.hostname)) return null;
    return { id: 'localhost', origin: url.origin, name: 'WAKA' };
  } catch {
    return null;
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/** The challenge a response signed, read off its client data, or null. */
export function signedChallenge(response: { response?: { clientDataJSON?: unknown } }): string | null {
  try {
    const raw = response.response?.clientDataJSON;
    if (typeof raw !== 'string' || raw.length > 4096) return null;
    const data = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { challenge?: unknown };
    return typeof data.challenge === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(data.challenge) ? data.challenge : null;
  } catch {
    return null;
  }
}

async function storeChallenge(db: Db, input: { challenge: string; purpose: 'register' | 'sign_in'; sessionId: string | null; sourceHash?: string }) {
  /* Bounded pruning of what can no longer be answered. */
  await db.execute(sql`DELETE FROM webauthn_challenges WHERE id IN (SELECT id FROM webauthn_challenges
    WHERE expires_at < now() ORDER BY expires_at LIMIT 500)`);
  await db.insert(webauthnChallenges).values({
    challengeHash: digest(input.challenge), challenge: input.challenge, purpose: input.purpose,
    sessionId: input.sessionId, sourceHash: input.sourceHash ?? null, expiresAt: new Date(Date.now() + CHALLENGE_MS),
  });
}

/** Spend a challenge: it is deleted as it is found, so it answers once. */
async function spendChallenge(db: Pick<Db, 'delete'>, challenge: string, purpose: 'register' | 'sign_in', sessionId: string | null): Promise<string | null> {
  const [row] = await db.delete(webauthnChallenges).where(and(
    eq(webauthnChallenges.challengeHash, digest(challenge)),
    eq(webauthnChallenges.purpose, purpose),
    sessionId ? eq(webauthnChallenges.sessionId, sessionId) : sql`${webauthnChallenges.sessionId} IS NULL`,
    gt(webauthnChallenges.expiresAt, new Date()),
  )).returning({ challenge: webauthnChallenges.challenge });
  return row?.challenge ?? null;
}

const uuidBytes = (id: string) => Uint8Array.from(Buffer.from(id.replace(/-/g, ''), 'hex'));

export async function passkeyRegistrationOptions(db: Db, rp: RelyingParty, input: { accountId: string; sessionId: string; name: string }) {
  const existing = await db.select({ id: accountPasskeys.credentialId, transports: accountPasskeys.transports })
    .from(accountPasskeys).where(eq(accountPasskeys.accountId, input.accountId));
  const options = await generateRegistrationOptions({
    rpName: rp.name, rpID: rp.id,
    /* No address, no PII: the account's id is the user handle, and the
       name the person chose (or WAKA) is what their keychain shows. */
    userID: uuidBytes(input.accountId), userName: input.name || 'WAKA', userDisplayName: input.name || 'WAKA',
    attestationType: 'none',
    excludeCredentials: existing.map((row) => ({ id: row.id, transports: row.transports })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  await storeChallenge(db, { challenge: options.challenge, purpose: 'register', sessionId: input.sessionId });
  return options;
}

export type VerifiedPasskey = { credentialId: string; publicKey: Uint8Array; counter: number; transports: string[]; backedUp: boolean };

export async function verifyPasskeyRegistration(db: Db, rp: RelyingParty, input: { sessionId: string; response: unknown }): Promise<VerifiedPasskey | null> {
  const response = input.response as RegistrationResponseJSON;
  const challenge = signedChallenge(response);
  if (!challenge) return null;
  const expected = await spendChallenge(db, challenge, 'register', input.sessionId);
  if (!expected) return null;
  try {
    const verified = await verifyRegistrationResponse({
      response, expectedChallenge: expected, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
    });
    if (!verified.verified) return null;
    const { credential, credentialBackedUp } = verified.registrationInfo;
    return { credentialId: credential.id, publicKey: credential.publicKey, counter: credential.counter,
      transports: (credential.transports ?? []).slice(0, 8), backedUp: credentialBackedUp };
  } catch {
    return null;
  }
}

export async function passkeySignInOptions(db: Db, rp: RelyingParty, source: { hash: string; known: boolean }) {
  const [open] = await db.execute<{ n: number; mine: number }>(sql`SELECT count(*)::int AS n,
    count(*) FILTER (WHERE source_hash = ${source.hash})::int AS mine FROM webauthn_challenges WHERE purpose = 'sign_in' AND expires_at > now()`);
  if ((open?.n ?? 0) >= OPEN_SIGN_IN_CEILING || (open?.mine ?? 0) >= (source.known ? OPEN_PER_SOURCE : OPEN_PER_UNKNOWN_SOURCE)) return null;
  /* Discoverable credentials: the browser offers the person's own passkey
     for this site, so no address is asked for and none is revealed. */
  const options = await generateAuthenticationOptions({ rpID: rp.id, userVerification: 'required', allowCredentials: [] });
  await storeChallenge(db, { challenge: options.challenge, purpose: 'sign_in', sessionId: null, sourceHash: source.hash });
  return options;
}

/** The account a sign-in response proves, or null. The credential's counter
    and last use are written only when it verifies. */
export async function verifyPasskeySignIn(db: Db, rp: RelyingParty, input: { response: unknown }): Promise<{ accountId: string } | null> {
  const response = input.response as AuthenticationResponseJSON;
  if (typeof response?.id !== 'string' || !/^[A-Za-z0-9_-]{16,1366}$/.test(response.id)) return null;
  const challenge = signedChallenge(response);
  if (!challenge) return null;
  const expected = await spendChallenge(db, challenge, 'sign_in', null);
  if (!expected) return null;
  const [stored] = await db.select().from(accountPasskeys).where(eq(accountPasskeys.credentialId, response.id)).limit(1);
  if (!stored) return null;
  try {
    const verified = await verifyAuthenticationResponse({
      response, expectedChallenge: expected, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
      credential: { id: stored.credentialId, publicKey: new Uint8Array(stored.publicKey), counter: stored.signCount, transports: stored.transports },
    });
    if (!verified.verified) return null;
    /* Compare-and-set on the counter, so two responses racing on one
       credential cannot both move it. */
    const moved = await db.update(accountPasskeys).set({ signCount: verified.authenticationInfo.newCounter, lastUsedAt: new Date(),
      backedUp: verified.authenticationInfo.credentialBackedUp })
      .where(and(eq(accountPasskeys.id, stored.id), eq(accountPasskeys.signCount, stored.signCount))).returning({ id: accountPasskeys.id });
    if (!moved.length) return null;
    return { accountId: stored.accountId };
  } catch {
    return null;
  }
}
