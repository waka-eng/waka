/**
 * The four routes that act on the identity you are already signed in as:
 * reading it, changing what it prefers, changing what it shows the open
 * internet, and destroying it.
 *
 * They are together because they share one rule that is easy to lose sight of
 * one handler at a time: **nothing here takes its target from the request
 * body.** Every read and every write is scoped by `session.profile.id` or
 * `session.account.id`. A body that names a profile is not a way to edit one,
 * and the handlers below never look for such a field — which is why a strict
 * schema is used throughout, so an unexpected key is a 400 rather than
 * something silently ignored that a later change might start honouring.
 *
 * The guards themselves are declared where the routes are mounted, in
 * `auth.ts`, so that the whole namespace's authentication can be read on one
 * page. Two of these four carry `humanSessionsOnly` on top of `requireAuth`,
 * and the reason is written at the mount.
 *
 * Locale sits on the profile rather than the account because generation is
 * locale-aware and generation is per-profile. Onboarding sits on the account
 * because it happens once per login. `PATCH /me/profile` is the one handler
 * that writes both, which is why it is the one that opens a transaction.
 */

import { and, eq, gt, sql } from "drizzle-orm";
import type { Context } from "hono";
import { z } from "zod";

import { accounts, profiles, sessions } from "../db/index.js";
import { aiSwitch, answerAboutAi, readAiStanding } from "../lib/ai-answer.js";
import { eraseAccount } from "../lib/account-erasure.js";
import { buildSessionClearCookie } from "../lib/auth.js";
import { profileHasStandingChat } from "../lib/conversation-stands.js";
import { getDb } from "../lib/db.js";
import { together } from "../lib/together.js";
import { databaseSqlState } from "../lib/error-diagnostics.js";
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { supportedLocaleSchema } from "../lib/locales.js";
import { SEASON_ZONES, type SeasonZone } from "../lib/seasons.js";
import type { AuthEnv } from "../lib/middleware.js";
import {
  isPublicHandleTaken,
  normalizePublicHandle,
  validatePublicHandle,
} from "../lib/public-handles.js";
import { validationDetails } from "../lib/validation.js";
import { currentPasswordSchema, refusalWithoutCurrentPassword } from "./auth-password.js";
import {
  accountColumns,
  loadIdentity,
  profileColumns,
  serializeAccount,
  serializeProfile,
  sessionProfileRow,
} from "./auth-identity.js";

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const preferencesSchema = z
  .object({
    preferredLocale: supportedLocaleSchema,
  })
  .strict();

export type PreferencesInput = z.infer<typeof preferencesSchema>;

const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required")
  .max(120, "Display name is too long");

const profileSchema = z
  .object({
    name: displayNameSchema,
    preferredLocale: supportedLocaleSchema,
    completeOnboarding: z.boolean().optional(),
    publicHandle: z.string().trim().max(24, "Handle is too long").nullable().optional(),
    publicProfileEnabled: z.boolean().optional(),
    publicTopOfMindEnabled: z.boolean().optional(),
  })
  .strict();

export type ProfileInput = z.infer<typeof profileSchema>;

const deleteAccountSchema = z
  .object({
    confirmation: z.literal("DELETE"),
    /* Asked of an account that has a password (`refusalWithoutCurrentPassword`). */
    currentPassword: currentPasswordSchema.optional(),
  })
  .strict();

/** Serialize locale changes with the profile write. A durable refresh request
 * commits with the setting, and the worker is woken only after commit. Read the
 * locked row instead of the session snapshot, which may already be stale. */
type WakaTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
async function saveProfileWithLocaleRefresh(tx: WakaTx, profileId: string,
  changes: Partial<typeof profiles.$inferInsert> & { preferredLocale: string }) {
  const [before] = await tx.select({ preferredLocale: profiles.preferredLocale, accountId: profiles.accountId, type: profiles.type }).from(profiles)
    .where(eq(profiles.id, profileId)).for('update');
  const [profile] = await tx.update(profiles).set(changes).where(eq(profiles.id, profileId)).returning(profileColumns);
  // The app's Language setting applies to the person's agents too. Agent
  // credentials may still change only their own profile, never their owner.
  const owned = before?.type === 'human' && before.accountId
    ? await tx.select({ id: profiles.id, preferredLocale: profiles.preferredLocale }).from(profiles)
      .where(and(eq(profiles.accountId, before.accountId), eq(profiles.type, 'agent'))).orderBy(profiles.id).for('update')
    : [];
  const changed = [...(profile && before && before.preferredLocale !== changes.preferredLocale ? [profileId] : []),
    ...owned.filter(row => row.preferredLocale !== changes.preferredLocale).map(row => row.id)];
  const wakes = [];
  for (const id of changed) {
    if (id !== profileId) await tx.update(profiles).set({ preferredLocale: changes.preferredLocale, updatedAt: new Date() }).where(eq(profiles.id, id));
    const refresh = await enqueueTopOfMindRefresh(id, 'manual', tx);
    wakes.push({ id: refresh.jobId, profileId: id, requestVersion: String(refresh.requestVersion) });
  }
  return { profile, wakes };
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/auth/me
 *
 * The account that signed in plus the profile this session acts as. Used by
 * the SPA on boot to decide whether to render the home view or bounce to
 * /login, which is why it answers 401 rather than 200-with-null when
 * unauthenticated: one status check settles it.
 */
export async function meHandler(c: Context<AuthEnv>): Promise<Response> {
  const session = c.get("session");
  /* Three facts about the person the session already names, in one trip. */
  const [identity, [ways], hasChat] = await together(() => loadIdentity(getDb(), session.profile.id),
    /* Whether there is a password to ask for again before the account is
       deleted (`refusalWithoutCurrentPassword`). Said here only; the hash
       itself is never read into a session or sent. And whether Apple is a
       way in: Apple keeps its own list of the apps somebody signs in to,
       which deleting the account here does not change. */
    () => getDb().select({ hasPassword: sql<boolean>`${accounts.passwordHash} IS NOT NULL`, withApple: sql<boolean>`${accounts.appleSub} IS NOT NULL` }).from(accounts)
      .where(eq(accounts.id, session.account.id)).limit(1),
    () => profileHasStandingChat(getDb(), session.profile.id));
  /* Their answer about AI (`lib/ai-answer.ts`); nothing is read or said while the switch is off. `asks=ai`: this is an app that asks. */
  const ai = await readAiStanding(getDb(), session.account.id, c.req.query("asks") === "ai" && theirOwn(session));
  if (!identity) {
    // The profile was erased between the session lookup and this read.
    return c.json({ error: "Authentication required" }, 401);
  }

  return c.json({
    account: { ...serializeAccount(identity.account), hasPassword: ways?.hasPassword === true, withApple: ways?.withApple === true },
    profile: serializeProfile(identity.profile),
    /* WHETHER THIS PROFILE HAS A CHAT THAT STILL STANDS. Home reads this at
       rest already and makes no read that knows about chats; with nothing
       saved it draws the round Chat only when this is true (2026-12-26). */
    hasChat,
    ...(ai ? { ai } : {}),
    mcp: { version: 2, memoryAccess: c.get("session").keeperAccess ?? (c.get("session").keyScoped ? "read_capture" : "session") },
  });
}

/** The person, not an agent and not a key: an answer about their words is theirs to give. A first visit is a person too. */
const theirOwn = (session: AuthEnv["Variables"]["session"]) => session.profile.type === "human" && !session.keyScoped;

/**
 * PUT /api/auth/me/ai-answer — whether what is theirs may go to an AI company.
 *
 * The person's own answer, kept on the account with its time (`lib/ai-answer.ts`). It
 * stops or starts what the server sends at once. 404 while the switch is off.
 */
const aiAnswerSchema = z.object({ answer: z.enum(["yes", "no"]) }).strict();
export async function aiAnswerHandler(c: Context<AuthEnv>): Promise<Response> {
  const session = c.get("session");
  if (aiSwitch() === "off") return c.json({ error: "Not found" }, 404);
  if (!theirOwn(session)) return c.json({ error: "This is the account holder's decision and cannot be made by an agent session" }, 403);
  const parsed = aiAnswerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid answer", details: validationDetails(parsed.error) }, 400);
  const { standing, letGo } = await answerAboutAi(getDb(), session.account.id, parsed.data.answer);
  if (letGo) await wakeCommittedBackgroundJobs();
  return c.json({ ai: standing });
}

/**
 * PATCH /api/auth/me/preferences
 *
 * Locale is a property of the memory, not of the login: generation is
 * locale-aware and generation is per-profile, so agent sessions write only their own profile. The human Language setting
 * also synchronizes owned agent profiles and requests a read for each changed one.
 */
export async function preferencesHandler(c: Context<AuthEnv>): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON" }, 400);
  }

  const parsed = preferencesSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid preferences payload",
        details: validationDetails(parsed.error),
      },
      400,
    );
  }

  const session = c.get("session");
  const db = getDb();

  const written = await db.transaction(tx => saveProfileWithLocaleRefresh(tx, session.profile.id, {
    preferredLocale: parsed.data.preferredLocale, updatedAt: new Date(),
  }));
  if (written.wakes.length) await wakeCommittedBackgroundJobs(written.wakes);

  // RETURNING cannot reach across the join, so the answer is read back
  // through the one query that assembles the whole identity.
  const identity = written.profile ? await loadIdentity(db, session.profile.id) : null;
  if (!identity) {
    return c.json({ error: "Authentication required" }, 401);
  }

  return c.json({
    account: serializeAccount(identity.account),
    profile: serializeProfile(identity.profile),
    /* WHETHER THIS PROFILE HAS A CHAT THAT STILL STANDS. Home reads this at
       rest already and makes no read that knows about chats; with nothing
       saved it draws the round Chat only when this is true (2026-12-26). */
    hasChat: await profileHasStandingChat(getDb(), identity.profile.id),
  });
}

/**
 * PATCH /api/auth/me/season — which way the seasons run where this person is.
 *
 * The device works out north, south or none (the tropics) from its own time
 * zone and sends only that (founder, 2026-12-06: the time zone is never
 * stored). Echoes then name the season an earlier save was made in
 * (`lib/seasons.ts`). The account holder's own profile only: an agent
 * credential has no calendar of its own to report.
 */
const seasonSchema = z.object({ seasonZone: z.enum(SEASON_ZONES as [SeasonZone, ...SeasonZone[]]) }).strict();
export async function seasonHandler(c: Context<AuthEnv>): Promise<Response> {
  let rawBody: unknown;
  try { rawBody = await c.req.json(); } catch { return c.json({ error: "Request body must be valid JSON" }, 400); }
  const parsed = seasonSchema.safeParse(rawBody);
  if (!parsed.success) return c.json({ error: "Invalid season zone", details: validationDetails(parsed.error) }, 400);
  await getDb().update(profiles).set({ seasonZone: parsed.data.seasonZone })
    .where(eq(profiles.id, c.get("session").profile.id));
  return c.body(null, 204);
}

/**
 * PATCH /api/auth/me/profile
 *
 * Display identity and the public surface, both of which belong to the
 * acting profile. `completeOnboarding` is the one field that reaches the
 * account row — onboarding happens once per login, not once per profile — so
 * the two writes share a transaction.
 */
export async function profileHandler(c: Context<AuthEnv>): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON" }, 400);
  }

  const parsed = profileSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid profile payload",
        details: validationDetails(parsed.error),
      },
      400,
    );
  }

  const session = c.get("session");
  const db = getDb();

  const current = await loadIdentity(db, session.profile.id);
  if (!current) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const normalizedHandle =
    parsed.data.publicHandle === undefined
      ? current.profile.publicHandle
      : parsed.data.publicHandle
        ? normalizePublicHandle(parsed.data.publicHandle)
        : null;
  if (normalizedHandle) {
    const handleError = validatePublicHandle(normalizedHandle, { keeping: current.profile.publicHandle });
    if (handleError) {
      return c.json(
        {
          error: "Invalid public handle",
          details: { publicHandle: [handleError] },
        },
        400,
      );
    }
  }

  const publicProfileEnabled =
    parsed.data.publicProfileEnabled ?? current.profile.publicProfileEnabled;
  const publicTopOfMindEnabled =
    parsed.data.publicTopOfMindEnabled ?? current.profile.publicTopOfMindEnabled;
  if ((publicProfileEnabled || publicTopOfMindEnabled) && !normalizedHandle) {
    return c.json(
      {
        error: "Public handle is required before enabling a public profile",
        details: { publicHandle: ["Choose a public handle first"] },
      },
      400,
    );
  }

  // A field-level error reads better than a bare constraint violation. The
  // unique index still guards the race between this read and the write, and
  // its 23505 lands on the same response below.
  if (normalizedHandle && normalizedHandle !== current.profile.publicHandle) {
    const taken = await isPublicHandleTaken({
      handle: normalizedHandle,
      claimingProfileId: current.profile.id,
      db,
    });
    if (taken) {
      return c.json(
        {
          error: "That public handle is already taken",
          details: { publicHandle: ["That public handle is already taken"] },
        },
        409,
      );
    }
  }

  const now = new Date();
  const completeOnboarding =
    parsed.data.completeOnboarding === true &&
    current.account.onboardingCompletedAt === null;

  let account = current.account;
  let profile = current.profile;
  try {
    const written = await db.transaction(async (tx) => {
      // Serialize publication changes with credential recovery. A request
      // admitted before recovery cannot republish after its session is gone.
      const [owner] = await tx.select({ lockedAccountId: accounts.id }).from(accounts)
        .where(eq(accounts.id, session.account.id)).for('update');
      if (!owner) return null;
      const [active] = await tx.select({ currentSessionId: sessions.id }).from(sessions)
        .where(and(eq(sessions.id, session.sessionId), eq(sessions.profileId, current.profile.id),
          gt(sessions.expiresAt, new Date()))).limit(1);
      if (!active) return null;
      const saved = await saveProfileWithLocaleRefresh(tx, current.profile.id, {
        name: parsed.data.name,
        preferredLocale: parsed.data.preferredLocale,
        publicHandle: normalizedHandle,
        publicProfileEnabled,
        publicTopOfMindEnabled,
        updatedAt: now,
      });

      if (!completeOnboarding) {
        return { account: null, ...saved };
      }

      const [updatedAccount] = await tx
        .update(accounts)
        .set({ onboardingCompletedAt: now, updatedAt: now })
        .where(eq(accounts.id, current.account.id))
        .returning(accountColumns);

      return { account: updatedAccount, ...saved };
    });

    if (!written) return c.json({ error: "Authentication required" }, 401);
    if (written.wakes.length) await wakeCommittedBackgroundJobs(written.wakes);
    account = written.account ?? account;
    /* the update wrote this session's own profile, which has an account by
       the CHECK constraint; the narrow restates that for the types */
    profile = written.profile ? sessionProfileRow(written.profile) : profile;
  } catch (err) {
    const code = databaseSqlState(err);
    if (code === "23505") {
      return c.json(
        {
          error: "That public handle is already taken",
          details: { publicHandle: ["That public handle is already taken"] },
        },
        409,
      );
    }
    throw err;
  }

  return c.json({
    account: serializeAccount(account),
    profile: serializeProfile(profile),
  });
}

/**
 * DELETE /api/auth/me
 *
 * Erases the whole account: every profile it owns and every layer of memory
 * under them. The confirmation literal is required because this has no undo,
 * and so is the current password where the account has one (G17): a session
 * alone, thirty days old on an open laptop, is not enough for this.
 */
export async function eraseAccountHandler(c: Context<AuthEnv>): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON" }, 400);
  }

  const parsed = deleteAccountSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid delete confirmation",
        details: validationDetails(parsed.error),
      },
      400,
    );
  }

  const session = c.get("session");
  const refused = await refusalWithoutCurrentPassword(c, session.account.id, parsed.data.currentPassword);
  if (refused) return refused;
  await eraseAccount(session.account.id, { db: getDb() });
  c.header("Set-Cookie", buildSessionClearCookie());
  return c.json({ ok: true });
}
