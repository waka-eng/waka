/**
 * Server-side session rows and the profile binding they carry.
 *
 * The token in a cookie or bearer header is the credential; the row here is
 * what makes it revocable. Only the SHA-256 hash of the token is stored, so
 * a database dump cannot be replayed as live sessions.
 *
 * **Every session acts as exactly one profile.** The browser acts as the
 * account's human profile; a CLI/MCP session acts as whichever profile was
 * chosen at the loopback consent step. Authorization is derived from that
 * binding — see `resolveProfileAccess` in ./middleware.ts.
 */

import { and, eq, gt, lt, sql, type SQLWrapper } from "drizzle-orm";

import { accountActivityDays, accounts, profiles, sessions, type ProfileType } from "../db/index.js";
import { SESSION_LONGEST_SECONDS, SESSION_TTL_SECONDS, type SessionPayload } from "./auth.js";
import { getDb } from "./db.js";
import { normalizeSupportedLocale, type SupportedLocale } from "./locales.js";

const SESSION_ACTIVITY_INTERVAL_MS = 60_000;
/** One fixed calendar day zone shared by daily activity writes and retention reads. */
export const ACTIVITY_DAY_TIMEZONE = "Asia/Seoul";

const activityDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACTIVITY_DAY_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function activityDayFor(at: Date): string {
  return activityDayFormatter.format(at);
}

const recordedActivityDay = new Map<string, string>();
const MAX_RECORDED_ACTIVITY_CACHE = 4_096;

function markActivityCached(accountId: string, day: string): boolean {
  if (recordedActivityDay.get(accountId) === day) return false;
  if (recordedActivityDay.size >= MAX_RECORDED_ACTIVITY_CACHE) recordedActivityDay.clear();
  recordedActivityDay.set(accountId, day);
  return true;
}

/** SHA-256 hex digest via WebCrypto — available in Node 20 and on Lambda. */
export async function hashSessionToken(token: string): Promise<string> {
  const encoded = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Persist the session row for a just-minted token. Call immediately after
 * `signSessionToken` so the credential is backed by a row before the next
 * request lands.
 */
/**
 * A short, honest name for the machine behind a browser login.
 *
 * The CLI flow names itself (a hostname, or `--device`); a browser cannot, so
 * this reads the coarsest facts out of the User-Agent — the browser family
 * and the platform — and stops there. It is a label for a person recognising
 * their own laptop in a list, not fingerprinting: no version, no build, and
 * anything unrecognised is simply "Browser" rather than a guess.
 */
export function describeUserAgent(userAgent: string | null | undefined): string {
  const ua = (userAgent ?? "").trim();
  if (!ua) return "Browser";

  // Order matters: Edge and Chrome both claim Safari, Chrome claims Safari.
  // No word boundary before Chrome: "HeadlessChrome/" and iOS's "CriOS/"
  // are Chrome too, and were read as Safari (audit, 2026-11-26: thirty
  // "Safari on macOS" rows that were all Chromium).
  const browser =
    /\bEdg(?:e|A|iOS)?\//.test(ua) ? "Edge"
    : /\bOPR\/|\bOpera\b/.test(ua) ? "Opera"
    : /\bFirefox\/|\bFxiOS\//.test(ua) ? "Firefox"
    : /Chrome\/|\bCriOS\//.test(ua) ? "Chrome"
    : /\bSafari\//.test(ua) ? "Safari"
    : null;

  const platform =
    /\biPhone\b|\biPad\b|\biPod\b/.test(ua) ? "iOS"
    : /\bAndroid\b/.test(ua) ? "Android"
    : /\bMac OS X\b|\bMacintosh\b/.test(ua) ? "macOS"
    : /\bWindows\b/.test(ua) ? "Windows"
    : /\bLinux\b/.test(ua) ? "Linux"
    : null;

  if (browser && platform) return `${browser} on ${platform}`;
  return browser ?? platform ?? "Browser";
}

export async function createSessionRow(input: {
  profileId: string;
  token: string;
  /** Human-readable device label for a connected-devices view. */
  deviceLabel?: string | null;
  /** Earlier than the usual thirty days: a first visit's session ends with
      the first visit (`lib/first-visit.ts`). Never later. */
  expiresAt?: Date;
}, db: Pick<ReturnType<typeof getDb>, 'insert'> = getDb()): Promise<{ id: string }> {
  const tokenHash = await hashSessionToken(input.token);
  const longest = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const expiresAt = input.expiresAt && input.expiresAt < longest ? input.expiresAt : longest;

  const [row] = await db.insert(sessions).values({
    profileId: input.profileId,
    tokenHash,
    expiresAt,
    deviceLabel: input.deviceLabel ?? null,
  }).returning({ id: sessions.id });
  return { id: row!.id };
}

/**
 * The authenticated caller: which profile this session acts as, and which
 * account that profile belongs to. Handlers read `session.profile.id` as the
 * owner of anything they create.
 */
export interface AuthenticatedSession {
  sessionId: string;
  /** When it ends as things stand. Set by `lookupSession` only: a key has no such day. */
  expiresAt?: Date;
  account: {
    id: string;
    email: string;
    /**
     * Whether the address is proven (`accounts.email_verified_at`). Every
     * lookup that builds a session sets it; anything that reads an
     * allow-list of addresses treats absent as unproven.
     */
    emailVerified?: boolean;
  };
  profile: {
    id: string;
    accountId: string;
    type: ProfileType;
    name: string;
    preferredLocale: SupportedLocale;
  };
  /**
   * Set only by a KEEPER KEY lookup (`waka_keeper_`, 2026-08-29): a standing
   * credential the person holds so their own MCP/CLI can keep and recall.
   * A scoped session reads and captures its OWN profile and does nothing
   * else — not the account's other profiles, not curation, not account
   * decisions. The browser session and the loopback login never set this,
   * so their powers are exactly what they were. Absent means unscoped.
   */
  keyScoped?: true;
  /** Only keeper-key lookup supplies this database-backed capability. */
  keeperAccess?: "read_capture" | "read_only" | "share";
  /** Set when the session JWT carries `cli: true` (minted via `/api/auth/cli/exchange`). */
  cliScoped?: true;
  /**
   * A FIRST VISIT NOT YET KEPT (`accounts.guest_expires_at`). Such a session
   * may save, hear the reaction, and keep, and nothing else: the positive
   * list is `guestMayPass` in ./middleware.ts, and `humanSessionsOnly`
   * refuses it too. Absent on every other session.
   */
  guest?: true;
}

/**
 * Resolve a token to its session, or null for any failure (missing row,
 * expired row, deleted profile). Callers must treat null as
 * "unauthenticated" without surfacing which — distinguishing "expired" from
 * "revoked" is rarely useful and slightly fingerprintable.
 */
export async function lookupSession(token: string): Promise<AuthenticatedSession | null> {
  if (!token) return null;
  const tokenHash = await hashSessionToken(token);
  const db = getDb();

  const rows = await db
    .select({
      sessionId: sessions.id,
      tokenHash: sessions.tokenHash,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      profileId: profiles.id,
      profileType: profiles.type,
      profileName: profiles.name,
      preferredLocale: profiles.preferredLocale,
      accountId: accounts.id,
      accountEmail: accounts.email,
      emailVerifiedAt: accounts.emailVerifiedAt,
      guestExpiresAt: accounts.guestExpiresAt,
    })
    .from(sessions)
    .innerJoin(profiles, eq(profiles.id, sessions.profileId))
    .innerJoin(accounts, eq(accounts.id, profiles.accountId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0]!;
  /* THE NET UNDER `postgres-answers.ts`: everything a page reads is read as
     whoever this row says. It has to say the token it was asked about, or it is
     somebody else's answer. */
  if (row.tokenHash !== tokenHash) throw new Error('A session was answered with another one');
  /* A first visit past its week is over, whatever the session row says:
     the sweep erases it, and nothing acts for it in between. */
  if (row.guestExpiresAt !== null && row.guestExpiresAt <= new Date()) return null;

  // Activity is informational: one touch per minute avoids a row write on
  // every poll or parallel page read. Authorization above is always fresh.
  const now = new Date();
  const staleBefore = new Date(now.getTime() - SESSION_ACTIVITY_INTERVAL_MS);
  const shouldTouchSession = row.lastSeenAt < staleBefore;
  let touch: Promise<unknown> | undefined;
  if (shouldTouchSession) {
    touch = db
      .update(sessions)
      .set({ lastSeenAt: now })
      // Recheck in SQL so simultaneous stale reads only update the row once.
      .where(and(eq(sessions.id, row.sessionId), lt(sessions.lastSeenAt, staleBefore)))
      .catch(() => {
        // A best-effort activity write must not turn authentication into a 500.
      });
  }
  if (row.profileType === "human" && row.guestExpiresAt === null) {
    const day = activityDayFor(now);
    if (shouldTouchSession || markActivityCached(row.accountId, day)) {
      void db
        .insert(accountActivityDays)
        .values({ accountId: row.accountId, day })
        .onConflictDoNothing()
        .catch(() => {
          // A best-effort daily activity write must not turn authentication into a 500.
        });
    }
  }

  const session: AuthenticatedSession = {
    sessionId: row.sessionId,
    expiresAt: row.expiresAt,
    account: { id: row.accountId, email: row.accountEmail, emailVerified: row.emailVerifiedAt !== null },
    profile: {
      id: row.profileId,
      accountId: row.accountId,
      type: row.profileType,
      name: row.profileName,
      preferredLocale: normalizeSupportedLocale(row.preferredLocale),
    },
    ...(row.guestExpiresAt !== null ? { guest: true as const } : {}),
  };
  if (touch) touching.set(session, touch);
  return session;
}

const EXTEND_AT_MOST_EVERY_MS = 24 * 60 * 60 * 1000;
/** This request's own "last used" write, still holding the row it would pass over. */
const touching = new WeakMap<AuthenticatedSession, Promise<unknown>>();
const OWN_WRITE_MS = 250;

/**
 * THIRTY DAYS FROM THE LAST USE (2026-12-29). A session ended thirty days
 * after it began, for somebody here every day too.
 *
 * Moves the row's end to thirty days from now, never past 180 days after the
 * session began, and answers the new end (the cookie is then given the same
 * one), or null where nothing moved. Asked on every request, answered from
 * what the request already read: the database is written at most once a day.
 *
 * Only a session signed as a person's own (`stays`) moves. A row that is gone
 * (signed out here or elsewhere, a changed password, an erased account) is not
 * there to be moved, and nothing here can make one. IT WAITS FOR NOBODY: a row
 * another tab is moving, or an account a password change or an erasure holds,
 * is passed over, and the next request asks again.
 */
export async function stayLonger(session: AuthenticatedSession, token: Pick<SessionPayload, "stays" | "exp">): Promise<Date | null> {
  if (token.stays !== true || !session.expiresAt || session.guest || session.keyScoped || session.profile.type !== "human") return null;
  const now = Date.now();
  const dueBefore = new Date(now + SESSION_TTL_SECONDS * 1000 - EXTEND_AT_MOST_EVERY_MS);
  const lastDay = new Date(token.exp * 1000);
  if (session.expiresAt > dueBefore || session.expiresAt >= lastDay) return null;
  const wanted = new Date(Math.min(now + SESSION_TTL_SECONDS * 1000, lastDay.getTime()));
  const ends = (began: SQLWrapper) => sql`least(${wanted.toISOString()}::timestamptz, ${began} + make_interval(secs => ${SESSION_LONGEST_SECONDS}))`;
  const touch = touching.get(session);
  if (touch) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([touch, new Promise((late) => { timer = setTimeout(late, OWN_WRITE_MS); })]);
    clearTimeout(timer);
  }
  try {
    /* Written out: the query builder keeps one row lock per select, and this
       takes two, each passed over when somebody else holds it. */
    const free = sql`(SELECT s.id FROM ${sessions} s
      JOIN ${profiles} p ON p.id = s.profile_id AND p.type = 'human'
      JOIN ${accounts} a ON a.id = p.account_id AND a.guest_expires_at IS NULL
      WHERE s.id = ${session.sessionId} AND s.expires_at > ${new Date(now).toISOString()}::timestamptz
        AND s.expires_at <= ${dueBefore.toISOString()}::timestamptz AND s.expires_at < ${ends(sql`s.created_at`)}
      FOR NO KEY UPDATE OF s SKIP LOCKED FOR KEY SHARE OF a SKIP LOCKED)`;
    const [moved] = await getDb().update(sessions).set({ expiresAt: ends(sessions.createdAt) }).where(eq(sessions.id, free))
      .returning({ expiresAt: sessions.expiresAt });
    return moved?.expiresAt ?? null;
  } catch {
    // Whoever is here stays signed in until the old end; asked again next time.
    return null;
  }
}

/**
 * Delete the session row backing a token. Idempotent — returns false when
 * there was nothing to remove (already logged out, stale cookie).
 */
export async function revokeSessionByToken(token: string): Promise<boolean> {
  if (!token) return false;
  const tokenHash = await hashSessionToken(token);
  const db = getDb();
  const deleted = await db
    .delete(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .returning({ id: sessions.id });
  return deleted.length > 0;
}
