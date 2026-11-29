/**
 * ═══ AN EMAIL LINK: ONE TIME, FIFTEEN MINUTES, HASHED AT REST ══════════
 *
 * Two uses (founder, 2026-11-29): a returning person signs in with a link
 * instead of a password, and a first visit can be kept by an address the
 * person proves they read.
 *
 *   - The token is 32 random bytes. Only its SHA-256 is stored, so a dump
 *     holds nothing that opens anything.
 *   - It is spent by a POST from the page the link opens, never by the GET
 *     of the link itself, so a mail scanner that follows links cannot spend
 *     it, and a link cannot sign anyone in by being previewed.
 *   - It is spent once: `consumed_at` is set in the same statement that
 *     finds it. The row stays a day so it still counts toward the limits.
 *   - Limits: per address, per source and per stage, counted from these
 *     rows, checked before a row is written. A request for an address with
 *     no account answers exactly as one with an account does, so the form
 *     is no oracle; it simply sends nothing.
 *   - A link that KEEPS a first visit is bound to the guest session that
 *     asked for it and opens only in that browser. Without that, a stranger
 *     could ask for a keep link to your address, you could open it, and the
 *     stranger's browser would hold a session into an account with your
 *     address on it.
 *
 * THERE IS NO MAIL PROVIDER IN THIS REPO (the reasoning is in
 * `drizzle/migrations/0010_the_address_stays_unproven.sql`), and choosing
 * one is the owner's decision. So the only sender is the local one below,
 * which prints the link to the API's own log on a local stack and holds it
 * in memory under test. On a deployed stage there is no sender, the link is
 * not offered (`emailLinkAvailable`), and every route here answers 404.
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import { emailLinkTokens } from '../db/index.js';
import type { getDb } from './db.js';
import type { SupportedLocale } from './locales.js';

type Db = ReturnType<typeof getDb>;
export const EMAIL_LINK_MS = 15 * 60 * 1000;
export type EmailLinkIntent = 'sign_in' | 'keep';

export interface EmailLinkMessage { to: string; subject: string; text: string; link: string }
export type EmailLinkSender = (message: EmailLinkMessage) => Promise<void>;

/** What a test reads instead of a mailbox. Only the local sender fills it. */
export const localEmailOutbox: EmailLinkMessage[] = [];

function localStack(env: Record<string, string | undefined>): boolean {
  return !env.SST_RESOURCE_App && env.NODE_ENV !== 'production' && ['local', 'test', undefined].includes(env.WAKA_STAGE);
}
export function emailLinkSender(env: Record<string, string | undefined> = process.env): EmailLinkSender | null {
  if (!localStack(env)) return null;
  return async (message) => {
    if (env.NODE_ENV === 'test') { localEmailOutbox.push(message); if (localEmailOutbox.length > 50) localEmailOutbox.shift(); return; }
    console.info(`[email-link] local stack, not sent. Open this link to continue: ${message.link}`);
  };
}
export function emailLinkAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return emailLinkSender(env) !== null;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function readLimit(env: Record<string, string | undefined>, name: string, fallback: number): number {
  const raw = env[name];
  return raw && /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : fallback;
}

export class EmailLinkLimitError extends Error { constructor() { super('email_link_limit'); } }

/**
 * Write one link row (counted whether or not anything is sent), under the
 * limits. Returns the raw token, which exists only in the message.
 */
export async function mintEmailLink(db: Db, input: { email: string; intent: EmailLinkIntent; sessionId: string | null;
  source: { hash: string; known: boolean }; browserHash?: string | null; passwordHash?: string | null;
  /** the owner asking again (their own browser's nonce, or their session):
      the per address caps never lock an owner out of their own mail */
  trusted?: boolean },
  env: Record<string, string | undefined> = process.env): Promise<string> {
  /* PER ADDRESS FROM ONE SOURCE, and per address from everywhere at a
     higher cap: a stranger rotating sources cannot use up the owner's
     links quickly, and the owner's own browser is never counted against
     them at all (`trusted`). */
  const perAddress = readLimit(env, 'WAKA_EMAIL_LINK_PER_ADDRESS_SOURCE_HOUR', 3);
  const perAddressAll = readLimit(env, 'WAKA_EMAIL_LINK_PER_ADDRESS_HOUR', 20);
  /* every request whose source is unknown shares one bucket, with its own cap */
  const perSource = input.source.known ? readLimit(env, 'WAKA_EMAIL_LINK_PER_SOURCE_HOUR', 10) : readLimit(env, 'WAKA_EMAIL_LINK_UNKNOWN_SOURCE_HOUR', 30);
  const perStage = readLimit(env, 'WAKA_EMAIL_LINK_PER_STAGE_HOUR', 200);
  /* a first visit tries to keep a few times, not forever */
  const perGuest = readLimit(env, 'WAKA_EMAIL_LINK_PER_GUEST_HOUR', 3);
  const token = randomBytes(32).toString('base64url');
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('waka.email-link', 0))`);
    await tx.execute(sql`DELETE FROM email_link_tokens WHERE token_hash IN (SELECT token_hash FROM email_link_tokens
      WHERE created_at < now() - interval '1 day' ORDER BY created_at LIMIT 500)`);
    await clearExpiredLinkPasswords(tx);
    const [counts] = await tx.execute<{ address: number; addressAll: number; source: number; stage: number; guest: number }>(sql`SELECT
        count(*) FILTER (WHERE email = ${input.email} AND source_hash = ${input.source.hash})::int AS address,
        count(*) FILTER (WHERE email = ${input.email})::int AS "addressAll",
        count(*) FILTER (WHERE source_hash = ${input.source.hash})::int AS source,
        count(*) FILTER (WHERE ${input.sessionId}::uuid IS NOT NULL AND session_id = ${input.sessionId}::uuid)::int AS guest,
        count(*)::int AS stage
      FROM email_link_tokens WHERE created_at > now() - interval '1 hour'`);
    const addressFull = !input.trusted && (counts!.address >= perAddress || counts!.addressAll >= perAddressAll);
    if (!counts || addressFull || counts.source >= perSource || counts.stage >= perStage || counts.guest >= perGuest) throw new EmailLinkLimitError();
    await tx.insert(emailLinkTokens).values({ tokenHash: digest(token), email: input.email, intent: input.intent,
      sessionId: input.sessionId, sourceHash: input.source.hash, browserHash: input.browserHash ?? null, passwordHash: input.passwordHash ?? null,
      expiresAt: new Date(Date.now() + EMAIL_LINK_MS) });
  });
  return token;
}

/** A token's row, if it is well formed, unspent and in date. Read under a
    row lock inside `tx`, so the caller decides and spends in one step. */
export async function readEmailLink(tx: Pick<Db, 'select'>, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await tx.select({ tokenHash: emailLinkTokens.tokenHash, email: emailLinkTokens.email, intent: emailLinkTokens.intent,
    sessionId: emailLinkTokens.sessionId, browserHash: emailLinkTokens.browserHash, passwordHash: emailLinkTokens.passwordHash }).from(emailLinkTokens)
    .where(and(eq(emailLinkTokens.tokenHash, digest(token)), isNull(emailLinkTokens.consumedAt), gt(emailLinkTokens.expiresAt, new Date())))
    .for('update');
  return row ? { ...row, intent: row.intent as EmailLinkIntent } : null;
}
export async function spendEmailLink(tx: Pick<Db, 'update'>, tokenHash: string): Promise<boolean> {
  const spent = await tx.update(emailLinkTokens).set({ consumedAt: new Date(), passwordHash: null })
    .where(and(eq(emailLinkTokens.tokenHash, tokenHash), isNull(emailLinkTokens.consumedAt))).returning({ tokenHash: emailLinkTokens.tokenHash });
  return spent.length === 1;
}

/** Plain words, the person's language, no dashes. */
export function emailLinkMessage(input: { to: string; link: string; intent: EmailLinkIntent; locale: SupportedLocale }): EmailLinkMessage {
  const ko = input.locale === 'ko-KR';
  const subject = ko ? (input.intent === 'keep' ? 'WAKA 메모 기억하기' : 'WAKA 로그인 링크') : (input.intent === 'keep' ? 'Keep what you saved in WAKA' : 'Your WAKA sign in link');
  const lines = ko
    ? [input.intent === 'keep' ? '이 링크를 열면 남긴 메모를 그대로 기억해 둘게요.' : '이 링크를 열면 WAKA에 로그인돼요.',
        input.link, '15분 동안 한 번만 쓸 수 있어요. 요청한 적이 없다면 이 메일은 무시해도 돼요.']
    : [input.intent === 'keep' ? 'Open this link and WAKA will remember what you saved.' : 'Open this link to sign in to WAKA.',
        input.link, 'It works once, for 15 minutes. If you did not ask for it, you can ignore this email.'];
  return { to: input.to, subject, text: lines.join('\n\n'), link: input.link };
}

/** The nonce a sign in link is bound to: random, in an httpOnly cookie of
    the browser that asked, its SHA-256 on the link's row. */
export const EMAIL_LINK_BROWSER_COOKIE = 'waka_email_link';
export function newBrowserNonce(): { nonce: string; hash: string } {
  const nonce = randomBytes(32).toString('base64url');
  return { nonce, hash: digest(nonce) };
}
export function browserNonceHash(nonce: string | undefined): string | null {
  return nonce && /^[A-Za-z0-9_-]{43}$/.test(nonce) ? digest(nonce) : null;
}
/** An address as a confirmation may show it: enough to recognise, not to read. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(1, Math.min(6, local.length - 1)))}@${domain}`;
}

/** A pending password never outlives its link: cleared the moment the
    link is spent (`spendEmailLink`), and for an expired link on every new
    link and by the daily sweep; an expired link is never read anyway. */
export async function clearExpiredLinkPasswords(db: Pick<Db, 'execute'>): Promise<number> {
  const rows = await db.execute(sql`UPDATE email_link_tokens SET password_hash = NULL WHERE password_hash IS NOT NULL AND expires_at <= now() RETURNING token_hash`);
  return (rows as unknown as unknown[]).length;
}

/**
 * SENT BEFORE THE ANSWER, AND THE ANSWER TAKES THE SAME TIME EITHER WAY.
 * On Lambda nothing runs after the response, so the mail is handed over
 * before answering; and every answer, for an address with an account or
 * without one, waits out the same floor (`WAKA_EMAIL_LINK_MIN_MS`, 800ms),
 * so how long it took says nothing about whether an account exists. A
 * sender that fails is logged, never surfaced: the answer is the same.
 */
export async function sendUniformly(sender: EmailLinkSender, message: EmailLinkMessage | null, startedAt: number,
  env: Record<string, string | undefined> = process.env): Promise<void> {
  const raw = env.WAKA_EMAIL_LINK_MIN_MS;
  const floor = raw !== undefined && /^\d{1,5}$/.test(raw) ? Number(raw) : 800;
  if (message) {
    try { await sender(message); } catch { console.warn('[email-link] a link could not be handed to the sender'); }
  }
  const left = floor - (Date.now() - startedAt);
  if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
}
