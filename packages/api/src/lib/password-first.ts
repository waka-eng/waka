/**
 * ═══ THE SAME ADDRESS, PROVEN BY GOOGLE OR APPLE, WITH A PASSWORD ON IT ═══
 *
 * Nobody proves an address when they sign up with a password, so an account
 * at a proven address may be a stranger's who typed it first
 * (`account-reproof.ts`). It is far more often the same student, who signed
 * up with a password inside KakaoTalk and pressed Google the next day: they
 * lost their seat, what they had made public, their password and every
 * session, without a word (2026-12-29). So nothing is decided for them:
 *
 *   1. the provider's sign in changes NOTHING and gives no session. It hands
 *      the browser that came back a waiting state, and one page asks.
 *   2. THE PASSWORD, typed once, says it is the same person: they know the
 *      password AND the provider proved the address. The provider is linked,
 *      the address is proven, and everything stays as it was.
 *   3. WITHOUT IT they still get in, because the address is theirs, and the
 *      unproven password goes with everything it set up: `applyReproof`,
 *      unchanged.
 *
 * WHAT HOLDS THE WAITING STATE. A signed token in an httpOnly cookie of the
 * browser that made the round trip (the installed app, whose Apple sheet has
 * no browser, keeps it in memory and sends it back), ten minutes long. It
 * names one provider identity and one account, and it carries a mark of what
 * the account was. Nothing is stored for it: either way out proves the
 * address, and a proven address ends every waiting state on that account
 * (`stillWaiting`), so it is used once by what it does. A session that is
 * already open is never read here.
 *
 * WHAT IT CANNOT BE USED FOR. A wrong password is a failed sign in at that
 * address, counted in the sign-in door's own limits (`login-throttle.ts`),
 * so a new round trip buys no more tries. A stranger who holds the account
 * and changes its password to keep the owner waiting stops only the way that
 * asks for a password: the way without one asks nothing about it.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import { z } from 'zod';

import { accounts, groupMembers, profiles } from '../db/index.js';
import { applyReproof } from './account-reproof.js';
import { getJwtSecret, wantsSecureCookie } from './auth.js';
import type { getDb } from './db.js';
import { databaseSqlState } from './error-diagnostics.js';
import { clearLoginFailures, type LoginThrottleReading } from './login-throttle.js';
import { MOBILE_APP_IDS, mobileBindingSchema } from './mobile-handoff.js';
import { resolveHumanProfile, type HeldForPassword } from './provider-account.js';
import { safeReturnTo } from './return-to.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const COOKIE = 'waka_password_first';
/* sent to the auth routes only: no other request carries it */
const COOKIE_PATH = '/api/auth';
const PURPOSE = 'password-first';
const TTL_SECONDS = 10 * 60;
/** The page that asks (`pages/PasswordFirst.tsx`). */
export const PASSWORD_FIRST_PATH = '/login/password';

const waitingSchema = z.object({
  provider: z.enum(['google', 'apple']),
  sub: z.string().min(1),
  accountId: z.string().uuid(),
  email: z.string().min(1),
  /** marks of what the account was: who else is linked, and which password */
  links: z.string(),
  password: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullish(),
  returnTo: z.string(),
  /** the installed app's browser handoff (Google) */
  binding: mobileBindingSchema.optional(),
  /** the installed app itself (Apple's own sheet): never read from a cookie */
  app: z.enum(MOBILE_APP_IDS as [typeof MOBILE_APP_IDS[number], ...typeof MOBILE_APP_IDS[number][]]).optional(),
});
export type Waiting = z.infer<typeof waitingSchema>;

interface Standing { email: string; passwordHash: string | null; googleSub: string | null; appleSub: string | null; emailVerifiedAt: Date | null; guestExpiresAt: Date | null }
const standingColumns = { email: accounts.email, passwordHash: accounts.passwordHash, googleSub: accounts.googleSub, appleSub: accounts.appleSub,
  emailVerifiedAt: accounts.emailVerifiedAt, guestExpiresAt: accounts.guestExpiresAt } as const;

const mark = (...parts: Array<string | null>) => createHmac('sha256', getJwtSecret()).update(JSON.stringify([PURPOSE, ...parts])).digest('base64url');
const linksOf = (accountId: string, row: Standing) => mark('links', accountId, row.email, row.googleSub, row.appleSub);
const passwordOf = (accountId: string, row: Standing) => mark('password', accountId, row.passwordHash);
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Whether the account is still the one this state was made for: unproven,
    with a password on it, linked to nobody new. */
function stillWaiting(waiting: Waiting, row: Standing | undefined): row is Standing & { passwordHash: string } {
  return !!row && row.passwordHash !== null && row.emailVerifiedAt === null && row.guestExpiresAt === null
    && row.email === waiting.email && same(waiting.links, linksOf(waiting.accountId, row));
}

/* A cookie holds 4096 bytes with its name and attributes. What is left out
   when it would not fit is where they were going, then the picture: neither
   is worth the way in. */
const FITS = 3_600;
async function seal(waiting: Waiting): Promise<string> {
  const token = (input: Waiting) => sign({ purpose: PURPOSE, waiting: input, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }, getJwtSecret(), 'HS256');
  const whole = await token(waiting);
  if (whole.length <= FITS) return whole;
  const shorter = await token({ ...waiting, returnTo: '/' });
  return shorter.length <= FITS ? shorter : token({ ...waiting, returnTo: '/', avatarUrl: undefined, name: waiting.name.slice(0, 100) });
}
export async function readWaiting(token: string | undefined): Promise<Waiting | null> {
  if (!token) return null;
  try {
    const payload = await verify(token, getJwtSecret(), 'HS256');
    return payload.purpose === PURPOSE ? waitingSchema.parse(payload.waiting) : null;
  } catch { return null; }
}

type Going = Pick<Waiting, 'returnTo' | 'binding' | 'app'>;
function waitingFor(held: HeldForPassword, going: Going): Waiting {
  const { accountId, row, identity } = held;
  return { provider: identity.provider, sub: identity.sub, accountId, email: row.email, links: linksOf(accountId, row), password: passwordOf(accountId, row),
    name: identity.name.slice(0, 200), ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}), ...going, returnTo: safeReturnTo(going.returnTo) };
}
/** The browser that came back from the provider now waits. */
export async function waitInBrowser(c: Context, held: HeldForPassword, going: Omit<Going, 'app'>): Promise<void> {
  setCookie(c, COOKIE, await seal(waitingFor(held, going)), { httpOnly: true, sameSite: 'Lax', secure: wantsSecureCookie(), path: COOKIE_PATH, maxAge: TTL_SECONDS });
}
/** The installed app waits, holding this itself. */
export const waitInApp = (held: HeldForPassword, app: NonNullable<Waiting['app']>): Promise<string> => seal(waitingFor(held, { returnTo: '/', app }));
/** Another way in, or out, ends it. */
export function dropWaiting(c: Context): void { deleteCookie(c, COOKIE, { path: COOKIE_PATH }); }

/** This browser's own state. One made for the installed app is not a browser's. */
export async function browserWaiting(c: Context): Promise<Waiting | null> {
  const waiting = await readWaiting(getCookie(c, COOKIE));
  return waiting && !waiting.app ? waiting : null;
}
/** The installed app's, and only that app's. */
export async function appWaiting(token: string, app: string | null): Promise<Waiting | null> {
  const waiting = await readWaiting(token);
  return waiting?.app !== undefined && waiting.app === app ? waiting : null;
}

/** The password to check against, or null when the state is over. */
export async function passwordToCheck(db: Pick<Db, 'select'>, waiting: Waiting): Promise<string | null> {
  const [row] = await db.select(standingColumns).from(accounts).where(eq(accounts.id, waiting.accountId)).limit(1);
  return stillWaiting(waiting, row) && same(waiting.password, passwordOf(waiting.accountId, row)) ? row.passwordHash : null;
}

/** Whether going on without the password costs a seat, so nobody is told of a program they are in none of. */
export async function hasASeat(db: Pick<Db, 'select'>, waiting: Waiting): Promise<boolean> {
  const [seat] = await db.select({ groupId: groupMembers.groupId }).from(groupMembers)
    .innerJoin(profiles, eq(profiles.id, groupMembers.profileId)).where(eq(profiles.accountId, waiting.accountId)).limit(1);
  return Boolean(seat);
}

/** `checked`: the hash the typed password matched, and what to forget of the
    wrong ones before it. Null: they came in without it. */
export interface Checked { passwordHash: string; reading: LoginThrottleReading }

/**
 * Finish, under the account's lock: the provider is linked and the address
 * proven, once. `then` mints the session in the same transaction, so a state
 * is never used up by a sign in that did not happen. Null when the account
 * is no longer the one that was waiting: it begins again.
 */
export async function finishWaiting<T>(db: Db, waiting: Waiting, checked: Checked | null, then: (tx: Tx, profileId: string) => Promise<T>): Promise<T | null> {
  const subject = waiting.provider === 'google' ? 'googleSub' as const : 'appleSub' as const;
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.select(standingColumns).from(accounts).where(eq(accounts.id, waiting.accountId)).limit(1).for('update');
      if (!stillWaiting(waiting, row)) return null;
      const now = new Date();
      if (checked) {
        if (row.passwordHash !== checked.passwordHash) return null;
        await tx.update(accounts).set({ [subject]: waiting.sub, emailVerifiedAt: now, updatedAt: now }).where(eq(accounts.id, waiting.accountId));
        await clearLoginFailures(tx, checked.reading);
      } else await applyReproof(tx, waiting.accountId, row, now, { [subject]: waiting.sub });
      /* as every sign in by this provider reads the name and picture */
      const profileId = await resolveHumanProfile(tx, waiting.accountId, { name: waiting.name, ...(waiting.avatarUrl ? { avatarUrl: waiting.avatarUrl } : {}) });
      return then(tx, profileId);
    });
  } catch (error) {
    /* the provider identity was linked to another account meanwhile */
    if (databaseSqlState(error) === '23505') return null;
    throw error;
  }
}
