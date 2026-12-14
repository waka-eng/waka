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
 * offers Google and a password instead (`web/src/lib/first-visit.ts`).
 *
 * A CHALLENGE ANSWERS ONCE. A registration challenge is stored hashed with
 * a five-minute life, bound to the session that asked for it, and DELETED
 * as it is read. A sign in challenge is stored nowhere when issued (signed
 * and dated, `issueSignInChallenge`), so nobody can fill a table by asking;
 * only one that verified is written, uniquely, and a replay finds it there.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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
import { getJwtSecret } from './auth.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
const CHALLENGE_MS = 5 * 60 * 1000;
/* A sign in challenge is good for five minutes after it is issued, and a
   little clock skew. Its used-row lives past the very last moment it could
   be accepted (issued + five minutes, by this process's clock) by the skew
   and a minute more, so neither the row's CHECK (expires after created)
   nor pruning (expired rows) can ever drop a row a replay could still use,
   whatever the gap between the API's clock and the database's. */
const SKEW_MS = 30_000;
const USED_MARGIN_MS = 60_000;
export function usedChallengeExpiry(issued: number): Date {
  return new Date(issued + CHALLENGE_MS + SKEW_MS + USED_MARGIN_MS);
}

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

async function storeChallenge(db: Db, input: { challenge: string; purpose: 'register'; sessionId: string }) {
  /* Bounded pruning of what can no longer be answered. */
  await db.execute(sql`DELETE FROM webauthn_challenges WHERE id IN (SELECT id FROM webauthn_challenges
    WHERE expires_at < now() ORDER BY expires_at LIMIT 500)`);
  await db.insert(webauthnChallenges).values({
    challengeHash: digest(input.challenge), challenge: input.challenge, purpose: input.purpose,
    sessionId: input.sessionId, expiresAt: new Date(Date.now() + CHALLENGE_MS),
  });
}

/** Spend a challenge: it is deleted as it is found, so it answers once. */
async function spendChallenge(db: Pick<Db, 'delete'>, challenge: string, sessionId: string): Promise<string | null> {
  const [row] = await db.delete(webauthnChallenges).where(and(
    eq(webauthnChallenges.challengeHash, digest(challenge)),
    eq(webauthnChallenges.purpose, 'register'),
    eq(webauthnChallenges.sessionId, sessionId),
    gt(webauthnChallenges.expiresAt, new Date()),
  )).returning({ challenge: webauthnChallenges.challenge });
  return row?.challenge ?? null;
}

/* ═══ A SIGN IN CHALLENGE NOBODY STORES ════════════════════════════════
   Coordinator, 2026-11-29: nothing a caller can fill. Issuing a sign in
   challenge writes nothing: it is 16 random bytes, the moment it was
   issued, and an HMAC of both under the app secret. Verifying checks the
   HMAC and the age (five minutes), and only a response that VERIFIED is
   then written down, uniquely, so the same challenge answers once. A
   caller without a passkey can ask for a million challenges and leave no
   row behind. */
function challengeKey(): Buffer {
  return createHmac('sha256', getJwtSecret()).update('waka.passkey-sign-in-challenge').digest();
}
export function issueSignInChallenge(now = Date.now()): Uint8Array<ArrayBuffer> {
  const nonce = randomBytes(16), issued = Buffer.alloc(8);
  issued.writeBigUInt64BE(BigInt(now));
  const mac = createHmac('sha256', challengeKey()).update(Buffer.concat([nonce, issued])).digest().subarray(0, 16);
  return new Uint8Array(Buffer.concat([nonce, issued, mac]));
}
/** When a signed challenge was issued, or null if it is not ours or out of date. */
export function signInChallengeIssuedAt(challenge: string, now = Date.now()): number | null {
  const bytes = Buffer.from(challenge, 'base64url');
  if (bytes.length !== 40) return null;
  const expected = createHmac('sha256', challengeKey()).update(bytes.subarray(0, 24)).digest().subarray(0, 16);
  if (!timingSafeEqual(expected, bytes.subarray(24))) return null;
  const issued = Number(bytes.readBigUInt64BE(16));
  return issued <= now + SKEW_MS && now - issued <= CHALLENGE_MS ? issued : null;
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
  const expected = await spendChallenge(db, challenge, input.sessionId);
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

export async function passkeySignInOptions(rp: RelyingParty) {
  /* Discoverable credentials: the browser offers the person's own passkey
     for this site, so no address is asked for and none is revealed. */
  return generateAuthenticationOptions({ rpID: rp.id, userVerification: 'required', allowCredentials: [], challenge: issueSignInChallenge() });
}

/** The account a sign-in response proves, or null. The credential's counter
    and last use are written only when it verifies. */
export async function verifyPasskeySignIn(db: Db, rp: RelyingParty, input: { response: unknown }): Promise<{ accountId: string } | null> {
  const response = input.response as AuthenticationResponseJSON;
  if (typeof response?.id !== 'string' || !/^[A-Za-z0-9_-]{16,1366}$/.test(response.id)) return null;
  const challenge = signedChallenge(response);
  if (!challenge) return null;
  const issued = signInChallengeIssuedAt(challenge);
  if (issued === null) return null;
  const [stored] = await db.select().from(accountPasskeys).where(eq(accountPasskeys.credentialId, response.id)).limit(1);
  if (!stored) return null;
  try {
    const verified = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
      credential: { id: stored.credentialId, publicKey: new Uint8Array(stored.publicKey), counter: stored.signCount, transports: stored.transports },
    });
    if (!verified.verified) return null;
    /* Written only now that it verified, and uniquely: the same challenge
       answers once. Pruned after its five minutes. */
    await db.execute(sql`DELETE FROM webauthn_challenges WHERE id IN (SELECT id FROM webauthn_challenges
      WHERE purpose = 'sign_in' AND expires_at < now() ORDER BY expires_at LIMIT 500)`);
    const used = await db.insert(webauthnChallenges).values({ challengeHash: digest(challenge), challenge, purpose: 'sign_in', sessionId: null,
      expiresAt: usedChallengeExpiry(issued) }).onConflictDoNothing().returning({ id: webauthnChallenges.id });
    if (!used.length) return null;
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
