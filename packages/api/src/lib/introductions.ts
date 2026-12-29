/**
 * ═══ INTRODUCTIONS, ON THE FOUNDER'S PRIVACY RULE (2026-11-29) ═══
 *
 * "I never want the raw things from my inspirations or even raw top of minds
 * and principles to be shared with that person ... make sure user privacy and
 * data is well kept and never breached but we can design the experience of
 * forming connections."
 *
 * The experience (design "Introductions: visit, preview, shared line, chat,
 * ended"), in the order the server allows it:
 *
 *   visit    the other person's creature visits; light only, no words.
 *   waiting  this side said hello; the other has not (yet).
 *   ready    BOTH said hello: only now may either side preview "This is all
 *            they'll see", the one line (or light only).
 *   sent     this side approved that exact line; the other has not (yet).
 *   shared   both approved: the line appears, then the anonymous chat.
 *   ended    "Nothing was shared."
 *
 * THE PRIVACY MODEL, every rule enforced here on the server:
 *
 *  1. OFF UNTIL THE PERSON TURNS IT ON. Consent is a row per human profile;
 *     only `enabled` rows are ever read by the matcher. Migration 0100 reset
 *     every consent, so everyone opts in again under the new copy.
 *  2. MEANING ONLY. The matcher reads Embedding2 vectors of active signals
 *     (`introduction-meaning.ts`), verified current in SQL so no statement
 *     is even selected. No save, reading, principle or signal text is sent
 *     to the other person or into anything written for them.
 *  3. THE LINE IS WAKA'S, NOT THEIRS. A fixed frame around one of WAKA's own
 *     theme phrases (`introduction-themes.ts`), named only when at least K
 *     consenting people hold the theme (k-anonymity), and only if it passes
 *     the deterministic leak check against both people's raw material
 *     (`introduction-leak-check.ts`). Otherwise there is no line.
 *  4. NOTHING ONE SIDED. The line (and anything drawn from the theme) is
 *     never returned to either side before both have said hello on the light
 *     only visit; then each previews and approves the exact text (the answer
 *     carries it; a trigger keeps it immutable); it appears to both only
 *     when both approved.
 *  5. A DECLINE LOOKS EXACTLY LIKE SILENCE. Not now before both approved
 *     closes only the decliner's side. The other side's view is computed
 *     exactly as if no answer had come, and lapses at the window's end. An
 *     erased account does the same before approval, and after it shows the
 *     same "ended" as any End (migration 0100's trigger).
 *  6. NO PROBING. One open introduction per person, `INTRODUCTIONS_PER_WEEK`
 *     at most, no search, no explanation beyond the line; every route is
 *     human sessions only (agents, MCP and keeper keys are refused), and a
 *     person reaches a row only through their own random handle.
 *  7. DATA MINIMISATION. Stored: the pair, each side's answers, the approved
 *     line and the chat. Ending or lapsing erases the line and every
 *     message; an erased account's id is nulled. Logs carry ids, counts and
 *     rule names only.
 *
 * Matching runs on the queue (`match_introductions`), only where
 * `WAKA_INTRODUCTIONS=1`. With the flag unset the routes report the feature
 * unavailable (turning it off still works), nothing is enqueued and a queued
 * job does nothing.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";

import { signalRefused } from "./signal-refusal.js";

import { introductionConsents, introductionMessages, introductions } from "../db/index.js";
import type { IntroductionSide } from "../db/index.js";
import type { getDb } from "./db.js";
import { EMBEDDING_2_SPACE } from "./embedding-2-space.js";
import { isTransportFailure, safeErrorDiagnostic } from "./error-diagnostics.js";
import { checkThemeLine, indexMaterial, namePartsOf, themeTouchesName, type LeakReason, type MaterialIndex, type RawMaterial } from "./introduction-leak-check.js";
import { closeness, MATCH_FLOOR, MIN_SIGNALS, preparePerson, prepareThemes, sayableTheme, themeHolderCounts, type Vector } from "./introduction-meaning.js";
import { INTRODUCTION_THEMES, introductionsK, themeEmbeddingInput, writeIntroductionLine, type LineLocale } from "./introduction-themes.js";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type SQL = ReturnType<typeof sql>;

/** The flag. Off unless the environment says exactly "1". */
export function introductionsAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_INTRODUCTIONS === "1";
}

/** How long a visit stays open before it lapses, unless both approved. */
export const INTRODUCTION_WINDOW_DAYS = 14;
const WINDOW_MS = INTRODUCTION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const WINDOW_SQL = sql.raw(`interval '${INTRODUCTION_WINDOW_DAYS} days'`);
/** How many introductions a person may be offered in any seven days. */
export const INTRODUCTIONS_PER_WEEK = 2;
/** The chat: the longest message, and how many one side may send a minute. */
export const MESSAGE_MAX_LENGTH = 500;
export const MESSAGES_PER_MINUTE = 12;
const MESSAGES_SHOWN = 200;

/** The matching space: Embedding2, and only for profiles enrolled in it. */
const SPACE = EMBEDDING_2_SPACE.id;

// ---------------------------------------------------------------------------
// Each side's state, from the row
// ---------------------------------------------------------------------------

type Row = typeof introductions.$inferSelect;
const sideOf = (row: Row, profileId: string): IntroductionSide => (row.profileAId === profileId ? "a" : "b");
function mine(row: Row, profileId: string) {
  const a = sideOf(row, profileId) === "a";
  return {
    side: (a ? "a" : "b") as IntroductionSide,
    handle: a ? row.handleA : row.handleB,
    hello: a ? row.helloAAt : row.helloBAt,
    approved: (a ? row.answerA : row.answerB) === "yes",
    declined: a ? row.declinedAAt : row.declinedBAt,
    otherDeclined: a ? row.declinedBAt : row.declinedAAt,
    dismissed: a ? row.dismissedAAt : row.dismissedBAt,
    otherId: a ? row.profileBId : row.profileAId,
  };
}
/* Both approved, and neither declined: a side that approved and then said
   Not now (on "sent") leaves the other side's approval waiting until the
   lapse, exactly as silence would. */
const bothApproved = (row: Row) => row.answerA === "yes" && row.answerB === "yes" && !row.declinedAAt && !row.declinedBAt;
const BOTH_APPROVED_SQL = sql.raw(`(i.answer_a = 'yes' AND i.answer_b = 'yes' AND i.declined_a_at IS NULL AND i.declined_b_at IS NULL)`);

export type IntroductionStage = "visit" | "waiting" | "ready" | "sent" | "shared" | "ended";
/**
 * One side's stage, from that side's own answers and the clock. The other
 * side's decline is NEVER read here: it changes nothing this side sees.
 */
export function sideState(row: Row, profileId: string, now: Date): IntroductionStage | null {
  const me = mine(row, profileId);
  if (me.declined) return me.dismissed ? null : "ended";
  if (row.endedAt) return me.dismissed ? null : "ended";
  if (bothApproved(row)) return "shared";
  if (row.lapsedAt || now.getTime() - row.createdAt.getTime() >= WINDOW_MS) return null;
  if (!me.hello) return "visit";
  if (!row.bothHelloAt) return "waiting";
  return me.approved ? "sent" : "ready";
}

/* The same "open for this person" in SQL, for the matcher. Keep in step with
   `sideState`: not ended, not lapsed, not declined by this side, and either
   both approved or still inside the window. */
const OPEN_FOR = (who: SQL) => sql`EXISTS (SELECT 1 FROM introductions i
  WHERE i.ended_at IS NULL AND i.lapsed_at IS NULL
    AND ((i.profile_a_id = ${who} AND i.declined_a_at IS NULL) OR (i.profile_b_id = ${who} AND i.declined_b_at IS NULL))
    AND (${BOTH_APPROVED_SQL} OR i.created_at > now() - ${WINDOW_SQL}))`;
const OFFERED_THIS_WEEK = (who: SQL) => sql`(SELECT count(*) FROM introductions i
  WHERE (i.profile_a_id = ${who} OR i.profile_b_id = ${who}) AND i.created_at > now() - interval '7 days')`;

/** A match pass to queue for a person, now or at `runAfter`. */
export interface FollowUp { profileId: string; key: string; runAfter?: Date }
const passAt = (profileId: string | null, key: string, at?: Date): FollowUp[] =>
  profileId ? [at ? { profileId, key, runAfter: at } : { profileId, key }] : [];

/* LOCKS, NARROW AND IN ONE ORDER. A person's own lock guards "one open
   introduction at a time" and their consent: the consent switch and every
   act take it first, then the rows they touch, ALL of them at once and in id
   order (FOR UPDATE ... ORDER BY id), which is the order the erase trigger
   takes them in too. The matcher's insert takes both people's locks, sorted
   by the very key that is locked, and no rows. So no two paths ever take
   two locks in opposite orders. Nothing takes a person's lock after a row. */
/* A person's lock: one 64 bit advisory key, hashtextextended(id, WAKA's
   seed). Several are taken in the order of the key itself. No trigger takes
   one: only the acts, the consent switch and the matcher's insert here. */
const LOCK_SEED = 1463897921; /* "WAKA" */
export const lockPeople = async (tx: Pick<Db, "execute">, ...ids: Array<string | null>) => {
  const wanted = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!wanted.length) return;
  const keys = (await tx.execute(sql`SELECT DISTINCT hashtextextended(x, ${LOCK_SEED}) AS k
    FROM unnest(${sql.raw("ARRAY[")}${sql.join(wanted.map((id) => sql`${id}`), sql`, `)}${sql.raw("]::text[]")}) AS x ORDER BY 1`)) as unknown as Array<{ k: string }>;
  for (const { k } of keys) await tx.execute(sql`SELECT pg_advisory_xact_lock(${k}::bigint)`);
};
/** Every row this person has open (and `also`), locked in id order. */
const lockRows = (tx: Pick<Db, "execute">, profileId: string, also?: string) => tx.execute(sql`
  SELECT id FROM introductions
   WHERE ((profile_a_id = ${profileId}::uuid OR profile_b_id = ${profileId}::uuid) AND ended_at IS NULL AND lapsed_at IS NULL)
      ${also ? sql`OR id = ${also}::uuid` : sql``}
   ORDER BY id FOR UPDATE`);

async function dbNow(db: Pick<Db, "execute">): Promise<Date> {
  const [row] = (await db.execute(sql`SELECT now() AS now`)) as unknown as Array<{ now: Date | string }>;
  return new Date(row!.now);
}

async function consentOf(db: Pick<Db, "select">, profileId: string): Promise<boolean> {
  const [row] = await db.select({ enabled: introductionConsents.enabled }).from(introductionConsents)
    .where(eq(introductionConsents.profileId, profileId)).limit(1);
  return Boolean(row?.enabled);
}

// ---------------------------------------------------------------------------
// What a person may read
// ---------------------------------------------------------------------------

export type IntroductionView =
  /** Their creature is visiting. Nothing about them, and no line. */
  | { id: string; stage: "visit" }
  /** This side said hello. Still nothing. */
  | { id: string; stage: "waiting" }
  /** Both said hello: the preview may be read. The line is not in here. */
  | { id: string; stage: "ready" }
  /** This side approved; the other has not (yet). */
  | { id: string; stage: "sent" }
  /** Both approved: the line they approved, or null for light only. */
  | { id: string; stage: "shared"; line: string | null }
  /** It ended. "you" only for this side's own act; `off` only for this side. */
  | { id: string; stage: "ended"; by: "you" | "them"; off: boolean; shared: boolean };

export interface IntroductionState {
  available: boolean;
  consent: { enabled: boolean; answered: boolean };
  /** True once: the first ask, for a person whose meaning can be matched. */
  offerConsent: boolean;
  introduction: IntroductionView | null;
}

/* A person reaches a row only through their OWN side's handle: the other
   side's handle, or the row id, finds nothing, exactly like a missing row. */
const byHandle = (profileId: string, handle: string) => or(
  and(eq(introductions.handleA, handle), eq(introductions.profileAId, profileId)),
  and(eq(introductions.handleB, handle), eq(introductions.profileBId, profileId)));
const involves = (profileId: string) => or(eq(introductions.profileAId, profileId), eq(introductions.profileBId, profileId));

/* The space, its policy, the minimum and what counts as a current vector
   live in ONE place, migration 0100's SQL functions, which the readiness sweep
   reads too; introductions.db.test.ts holds them equal to
   EMBEDDING_2_SPACE, EMBEDDING_2_CANDIDATE_POLICY and MIN_SIGNALS. */
const ENROLLED = (who: SQL) => sql`introduction_enrolled(${who})`;
/** Whether this person's meaning can be matched at all: enrolled, with enough counted vectors. */
export async function meaningReady(db: Pick<Db, "execute">, profileId: string): Promise<boolean> {
  const [row] = (await db.execute(sql`
    SELECT introduction_enrolled(${profileId}::uuid) AND introduction_meaning_count(${profileId}::uuid) >= introduction_min_signals() AS ready`)) as unknown as Array<{ ready: boolean }>;
  return Boolean(row?.ready);
}

/** A person's own language for the line: Korean only for a Korean reader. */
const localeOf = (preferred: string | null | undefined): LineLocale => (preferred === "ko-KR" ? "ko" : "en");
async function viewerLocale(db: Pick<Db, "execute">, profileId: string): Promise<LineLocale> {
  const [row] = (await db.execute(sql`SELECT preferred_locale AS locale FROM profiles WHERE id = ${profileId}::uuid`)) as unknown as Array<{ locale: string }>;
  return localeOf(row?.locale);
}
/** The line as THIS viewer reads it, from the theme alone: their own language,
    whatever the other person reads. */
const lineFor = (row: Row, locale: LineLocale) => (row.themeKey ? writeIntroductionLine(row.themeKey, locale) : null);

function viewOf(row: Row, profileId: string, stage: IntroductionStage, consentEnabled: boolean, locale: LineLocale): IntroductionView {
  const me = mine(row, profileId);
  if (stage === "shared") return { id: me.handle, stage, line: lineFor(row, locale) };
  if (stage === "ended") {
    const byYou = Boolean(me.declined) || row.endedBy === me.side;
    /* `shared`: whether a line and a chat were ever shared (an End after both
       approved), so the ended screen says only what is true. */
    return { id: me.handle, stage, by: byYou ? "you" : "them", off: byYou && !consentEnabled, shared: Boolean(row.endedAt) && !me.declined };
  }
  return { id: me.handle, stage };
}

export async function readIntroductionState(db: Pick<Db, "select" | "execute">, profileId: string,
  available = introductionsAvailable()): Promise<IntroductionState> {
  const [consent] = await db.select().from(introductionConsents).where(eq(introductionConsents.profileId, profileId)).limit(1);
  const enabled = Boolean(consent?.enabled);
  const state: IntroductionState = { available, consent: { enabled, answered: Boolean(consent) }, offerConsent: false, introduction: null };
  if (!available) return state;
  if (!consent) {
    state.offerConsent = await meaningReady(db, profileId);
    return state;
  }
  const now = await dbNow(db);
  const locale = await viewerLocale(db, profileId);
  const rows = await db.select().from(introductions).where(involves(profileId))
    .orderBy(desc(introductions.createdAt), asc(introductions.id)).limit(20);
  /* An open introduction first (only while on); then the most recent ended
     one this side has not dismissed. */
  for (const row of rows) {
    const stage = sideState(row, profileId, now);
    if (stage && stage !== "ended" && enabled) { state.introduction = viewOf(row, profileId, stage, enabled, locale); return state; }
  }
  for (const row of rows) {
    if (sideState(row, profileId, now) === "ended") { state.introduction = viewOf(row, profileId, "ended", enabled, locale); return state; }
  }
  return state;
}

/**
 * The preview: exactly what the other person will see of this one, which is
 * the shared line (or nothing, for light only) and this person's creature.
 * ONLY once both have said hello, and only until this side has approved.
 */
export async function previewIntroduction(db: Pick<Db, "select" | "execute">, profileId: string, handle: string):
  Promise<{ ok: true; line: string | null } | { ok: false; status: 404 | 409 }> {
  const [row] = await db.select().from(introductions).where(byHandle(profileId, handle)).limit(1);
  if (!row) return { ok: false, status: 404 };
  if (!(await consentOf(db, profileId)) || sideState(row, profileId, await dbNow(db)) !== "ready") return { ok: false, status: 409 };
  return { ok: true, line: lineFor(row, await viewerLocale(db, profileId)) };
}

// ---------------------------------------------------------------------------
// What a person may do
// ---------------------------------------------------------------------------

/* After both approved: ends the row for everyone, erasing the line and every
   message. Before: declines this side only, which the other side never sees. */
async function closeSide(tx: Tx, row: Row, profileId: string): Promise<FollowUp[]> {
  const me = mine(row, profileId);
  if (bothApproved(row)) {
    if (row.endedAt) return [];
    /* Ending erases the theme too (migration 0100's trigger). */
    await tx.execute(sql`UPDATE introductions SET ended_at = now(), ended_by = ${me.side},
        updated_at = now() WHERE id = ${row.id}::uuid AND ended_at IS NULL`);
    await tx.delete(introductionMessages).where(eq(introductionMessages.introductionId, row.id));
    return [...passAt(profileId, `ended:${row.id}`), ...passAt(me.otherId, `ended:${row.id}`)];
  }
  if (me.declined) return [];
  /* Once both sides are closed, the theme is erased at once (migration 0100's trigger). */
  await tx.execute(sql`UPDATE introductions SET ${sql.raw(`declined_${me.side}_at`)} = now(), updated_at = now() WHERE id = ${row.id}::uuid`);
  /* This side is free now. The other side is told nothing; their pass comes
     at the ordinary lapse, queued when the match was made. */
  return passAt(profileId, `declined:${row.id}`);
}

/**
 * Turn introductions on or off. Off closes EVERY introduction this person
 * has open, from their side (silently before approval, as an ordinary end
 * after), and the person is no longer read by the matcher.
 */
export async function setIntroductionConsent(db: Db, profileId: string, enabled: boolean): Promise<FollowUp[]> {
  return db.transaction(async (tx) => {
    await lockPeople(tx, profileId);
    await tx.insert(introductionConsents).values({ profileId, enabled })
      .onConflictDoUpdate({ target: introductionConsents.profileId, set: { enabled, updatedAt: sql`now()` } });
    if (enabled) return passAt(profileId, "now");
    return (await closeEverythingOpen(tx, profileId)).filter((f) => f.profileId !== profileId);
  });
}

async function closeEverythingOpen(tx: Tx, profileId: string): Promise<FollowUp[]> {
  /* One ordered SELECT ... FOR UPDATE: every open row, in id order. */
  const rows = await tx.select().from(introductions)
    .where(and(involves(profileId), sql`${introductions.endedAt} IS NULL AND ${introductions.lapsedAt} IS NULL`))
    .orderBy(asc(introductions.id)).for("update");
  const followUps: FollowUp[] = [];
  for (const row of rows) followUps.push(...await closeSide(tx, row, profileId));
  return followUps;
}

/**
 * A CREDENTIAL NOBODY PROVED HAS ITS CONSENT TAKEN BACK (`account-reproof.ts`):
 * everything its profiles have open is closed from their side, exactly as
 * turning introductions off does, and the consent rows are deleted, so the
 * address's real owner is asked afresh rather than inheriting a yes they
 * never gave. Inside the caller's transaction, in the one lock order every
 * path here keeps: all the people's locks at once (sorted by key), then ONE
 * ordered SELECT ... FOR UPDATE over every open row involving any of them.
 * So the caller takes it before any other row work. Returns the follow ups
 * for the partners it freed (never for the revoked profiles themselves),
 * for the caller to queue in the same transaction.
 */
export async function revokeIntroductionConsent(tx: Tx, profileIds: string[]): Promise<FollowUp[]> {
  const revoked = [...new Set(profileIds)];
  if (!revoked.length) return [];
  await lockPeople(tx, ...revoked);
  const rows = await tx.select().from(introductions)
    .where(and(or(inArray(introductions.profileAId, revoked), inArray(introductions.profileBId, revoked)),
      sql`${introductions.endedAt} IS NULL AND ${introductions.lapsedAt} IS NULL`))
    .orderBy(asc(introductions.id)).for("update");
  const followUps: FollowUp[] = [];
  for (const row of rows) {
    const sides = [row.profileAId, row.profileBId].filter((id): id is string => Boolean(id) && revoked.includes(id!));
    /* A row whose both sides are revoked and that both approved ends once. */
    for (const profileId of bothApproved(row) ? sides.slice(0, 1) : sides) followUps.push(...await closeSide(tx, row, profileId));
  }
  await tx.delete(introductionConsents).where(inArray(introductionConsents.profileId, revoked));
  return followUps.filter((f) => !revoked.includes(f.profileId));
}

export type ActOutcome =
  | { ok: true; result: IntroductionView; followUps: FollowUp[] }
  | { ok: false; status: 404 | 409 };

async function act(db: Db, profileId: string, handle: string,
  work: (tx: Tx, row: Row, stage: IntroductionStage | null, enabled: boolean) => Promise<{ followUps: FollowUp[] } | { status: 409 }>): Promise<ActOutcome> {
  return db.transaction(async (tx): Promise<ActOutcome> => {
    await lockPeople(tx, profileId);
    const [target] = await tx.select({ id: introductions.id }).from(introductions).where(byHandle(profileId, handle)).limit(1);
    if (!target) return { ok: false, status: 404 };
    /* This row and every other open one of this person's, in id order: an
       act that turns introductions off closes them all. */
    await lockRows(tx, profileId, target.id);
    const [row] = await tx.select().from(introductions).where(eq(introductions.id, target.id)).limit(1);
    /* Somebody else's introduction answers exactly like one that does not exist. */
    if (!row) return { ok: false, status: 404 };
    const enabled = await consentOf(tx, profileId);
    const outcome = await work(tx, row, sideState(row, profileId, await dbNow(tx)), enabled);
    if ("status" in outcome) return { ok: false, status: outcome.status };
    const [after] = await tx.select().from(introductions).where(eq(introductions.id, row.id));
    const stage = sideState(after!, profileId, await dbNow(tx));
    if (!stage) return { ok: false, status: 409 };
    return { ok: true, result: viewOf(after!, profileId, stage, await consentOf(tx, profileId), await viewerLocale(tx, profileId)), followUps: outcome.followUps };
  });
}

/** Say hello on the light only visit. Nothing is revealed by it. */
export async function sayHello(db: Db, profileId: string, handle: string): Promise<ActOutcome> {
  return act(db, profileId, handle, async (tx, row, stage, enabled) => {
    if (stage !== "visit" || !enabled) return { status: 409 };
    const me = mine(row, profileId);
    const otherHello = me.side === "a" ? row.helloBAt : row.helloAAt;
    /* Both hellos, and neither side has declined: the preview opens for both.
       A decliner's earlier hello does not count, so the other side stays
       exactly where silence would leave them. */
    const both = Boolean(otherHello) && !me.otherDeclined;
    await tx.execute(sql`UPDATE introductions SET ${sql.raw(`hello_${me.side}_at`)} = now(),
        both_hello_at = CASE WHEN ${both} THEN now() ELSE both_hello_at END, updated_at = now() WHERE id = ${row.id}::uuid`);
    return { followUps: [] };
  });
}

/**
 * Send (`yes`, carrying the exact line previewed) or Not now (`no`). Not now
 * before both approved closes only this side, silently.
 */
export async function answerIntroduction(db: Db, profileId: string, handle: string, answer: "yes" | "no",
  approvedLine: string | null = null): Promise<ActOutcome> {
  return act(db, profileId, handle, async (tx, row, stage, enabled) => {
    if (answer === "no") {
      if (stage !== "visit" && stage !== "waiting" && stage !== "ready" && stage !== "sent") return { status: 409 };
      return { followUps: await closeSide(tx, row, profileId) };
    }
    if (stage !== "ready" || !enabled) return { status: 409 };
    /* THE APPROVAL IS OF THE EXACT TEXT. */
    if ((approvedLine ?? null) !== lineFor(row, await viewerLocale(tx, profileId))) return { status: 409 };
    const side = mine(row, profileId).side;
    await tx.execute(sql`UPDATE introductions SET ${sql.raw(`answer_${side}`)} = 'yes', ${sql.raw(`answered_${side}_at`)} = now(),
        updated_at = now() WHERE id = ${row.id}::uuid`);
    return { followUps: [] };
  });
}

/**
 * End from this side (Not now on the line, End in the chat). `off` also
 * turns introductions off, which closes anything else open too. Before both
 * approved this is the same silent decline as Not now.
 */
export async function endIntroduction(db: Db, profileId: string, handle: string, off: boolean): Promise<ActOutcome> {
  return act(db, profileId, handle, async (tx, row) => {
    const followUps = await closeSide(tx, row, profileId);
    if (off) {
      await tx.insert(introductionConsents).values({ profileId, enabled: false })
        .onConflictDoUpdate({ target: introductionConsents.profileId, set: { enabled: false, updatedAt: sql`now()` } });
      followUps.push(...await closeEverythingOpen(tx, profileId));
    }
    return { followUps: off ? followUps.filter((f) => f.profileId !== profileId) : followUps };
  });
}

/** The ended state was read: it is not shown to this side again. */
export async function dismissIntroduction(db: Db, profileId: string, handle: string): Promise<"changed" | "missing"> {
  const rows = await db.execute(sql`UPDATE introductions SET
      dismissed_a_at = CASE WHEN profile_a_id = ${profileId}::uuid THEN coalesce(dismissed_a_at, now()) ELSE dismissed_a_at END,
      dismissed_b_at = CASE WHEN profile_b_id = ${profileId}::uuid THEN coalesce(dismissed_b_at, now()) ELSE dismissed_b_at END,
      updated_at = now()
    WHERE ((handle_a = ${handle}::uuid AND profile_a_id = ${profileId}::uuid AND (ended_at IS NOT NULL OR declined_a_at IS NOT NULL))
        OR (handle_b = ${handle}::uuid AND profile_b_id = ${profileId}::uuid AND (ended_at IS NOT NULL OR declined_b_at IS NOT NULL)))
    RETURNING id`);
  return rows.length ? "changed" : "missing";
}

/**
 * THE LAPSE. A visit not approved by both inside the window ends for both,
 * and its line (and any message) is erased. Run at the start of every match
 * pass, and a pass is queued for both sides at the window's end.
 */
export async function lapseIntroductions(db: Db): Promise<number> {
  return db.transaction(async (tx) => {
    /* The eligible rows locked first, in id order, as every path locks them. */
    const due = (await tx.execute(sql`SELECT i.id FROM introductions i
       WHERE i.lapsed_at IS NULL AND i.ended_at IS NULL AND NOT coalesce(${BOTH_APPROVED_SQL}, false)
         AND i.created_at <= now() - ${WINDOW_SQL}
       ORDER BY i.id FOR UPDATE`)) as unknown as Array<{ id: string }>;
    if (!due.length) return 0;
    const ids = sql.join(due.map((row) => sql`${row.id}::uuid`), sql`, `);
    await tx.execute(sql`UPDATE introductions SET lapsed_at = now(), updated_at = now() WHERE id IN (${ids})`);
    await tx.execute(sql`DELETE FROM introduction_messages WHERE introduction_id IN (${ids})`);
    return due.length;
  });
}

// ---------------------------------------------------------------------------
// The anonymous chat
// ---------------------------------------------------------------------------

export interface IntroductionMessageView { id: string; mine: boolean; body: string; at: string }

async function sharedRowFor(db: Pick<Db, "select" | "execute">, profileId: string, handle: string): Promise<Row | null> {
  const [row] = await db.select().from(introductions).where(byHandle(profileId, handle)).limit(1);
  if (!row) return null;
  return (await consentOf(db, profileId)) && sideState(row, profileId, await dbNow(db)) === "shared" ? row : null;
}

/** The chat, oldest first, as "mine" or not: never a profile, never a name. */
export async function listIntroductionMessages(db: Pick<Db, "select" | "execute">, profileId: string, handle: string):
  Promise<IntroductionMessageView[] | null> {
  const row = await sharedRowFor(db, profileId, handle);
  if (!row) return null;
  const side = sideOf(row, profileId);
  const recent = await db.select().from(introductionMessages).where(eq(introductionMessages.introductionId, row.id))
    .orderBy(desc(introductionMessages.createdAt), desc(introductionMessages.id)).limit(MESSAGES_SHOWN);
  return recent.reverse().map((m) => ({ id: m.id, mine: m.side === side, body: m.body, at: m.createdAt.toISOString() }));
}

export type SendOutcome = { ok: true; message: IntroductionMessageView } | { ok: false; status: 400 | 404 | 429 };

export async function sendIntroductionMessage(db: Db, profileId: string, handle: string, text: string): Promise<SendOutcome> {
  const body = text.trim();
  if (!body || body.length > MESSAGE_MAX_LENGTH) return { ok: false, status: 400 };
  return db.transaction(async (tx): Promise<SendOutcome> => {
    /* The row lock: ending takes FOR UPDATE on the same row, so a message
       never lands after an end. The trigger in migration 0100 refuses it
       beneath this either way. */
    await lockPeople(tx, profileId);
    const [locked] = await tx.select().from(introductions).where(byHandle(profileId, handle)).for("update").limit(1);
    if (!locked) return { ok: false, status: 404 };
    const row = await sharedRowFor(tx, profileId, handle);
    if (!row) return { ok: false, status: 404 };
    const side = sideOf(row, profileId);
    const [recent] = (await tx.execute(sql`SELECT count(*)::int AS n FROM introduction_messages
      WHERE introduction_id = ${row.id}::uuid AND side = ${side} AND created_at > now() - interval '1 minute'`)) as unknown as Array<{ n: number }>;
    if ((recent?.n ?? 0) >= MESSAGES_PER_MINUTE) return { ok: false, status: 429 };
    const [message] = await tx.insert(introductionMessages).values({ introductionId: row.id, side, body }).returning();
    return { ok: true, message: { id: message!.id, mine: true, body: message!.body, at: message!.createdAt.toISOString() } };
  });
}

// ---------------------------------------------------------------------------
// The readiness sweep (on the scheduled run): people ready to match get a pass
// ---------------------------------------------------------------------------

/**
 * A person is tried again by the sweep no sooner than this after their last
 * pass. THE SWEEP RUNS ON THE DAILY SCHEDULED RUN (`BackgroundJobDrain`,
 * rate(1 day), daily on purpose: no idle polling of the database); twenty
 * hours leaves slack, so a person claimed on one run is due on the next
 * even when the runs drift. Every eligible person is queued on each run.
 */
export const SWEEP_RETRY_HOURS = 20;
/** How many people one sweep query reads at a time; it loops until done. */
export const SWEEP_BATCH = 500;
/** The most time one sweep spends before leaving the rest for the next run. */
const SWEEP_BUDGET_MS = 60_000;
const RETRY_SQL = sql.raw(`interval '${SWEEP_RETRY_HOURS} hours'`);

export interface SweepResult { queued: number; skipped: number; failed: number }


/**
 * Queue match passes for consenting, enrolled people with enough counted
 * vectors, nothing open, under this week's limit, and not tried within
 * `SWEEP_RETRY_HOURS`, oldest tried first, in batches until none are left
 * or the time budget runs out (checked for every person).
 *
 * ONE SHORT TRANSACTION PER PERSON: the claim (`last_pass_at`, only if still
 * unclaimed) and the job's write commit together, so a failed write rolls
 * the claim back and the person stays due. Candidates are read without
 * locking, and no lock outlives one person's transaction. A person erased
 * meanwhile (a foreign key failure) is skipped. A database that cannot be
 * reached stops the sweep and propagates (one fault for the run). Any other
 * failure is logged by id with a safe diagnostic, counted, and the sweep
 * goes on: every page reads past the people whose attempt failed this run, so a
 * person who keeps failing never holds the others back. The caller records
 * a maintenance fault when anything failed.
 */
export async function sweepIntroductionPasses(db: Db, enqueue: (followUp: FollowUp, tx: Pick<Db, "execute">) => Promise<unknown>,
  options: { batch?: number; perWeek?: number; budgetMs?: number } = {}): Promise<SweepResult> {
  const perWeek = options.perWeek ?? INTRODUCTIONS_PER_WEEK;
  const until = Date.now() + (options.budgetMs ?? SWEEP_BUDGET_MS);
  const result: SweepResult = { queued: 0, skipped: 0, failed: 0 };
  /* People whose attempt errored this run: passed back as one uuid[] so the
     next page reads past them (claimed people leave the due set anyway). */
  const errored: string[] = [];
  for (;;) {
    const due = (await db.execute(sql`
      SELECT c.profile_id AS "profileId" FROM introduction_consents c JOIN profiles p ON p.id = c.profile_id
       WHERE c.enabled AND p.type = 'human' AND p.account_id IS NOT NULL
         AND (c.last_pass_at IS NULL OR c.last_pass_at < now() - ${RETRY_SQL})
         AND ${ENROLLED(sql`c.profile_id`)}
         AND NOT ${OPEN_FOR(sql`c.profile_id`)}
         AND ${OFFERED_THIS_WEEK(sql`c.profile_id`)} < ${perWeek}
         AND introduction_meaning_count(c.profile_id) >= introduction_min_signals()
         AND NOT (c.profile_id = ANY(${`{${errored.join(",")}}`}::uuid[]))
       ORDER BY c.last_pass_at NULLS FIRST, c.profile_id
       LIMIT ${options.batch ?? SWEEP_BATCH}`)) as unknown as Array<{ profileId: string }>;
    if (!due.length) return result;
    for (const { profileId } of due) {
      if (Date.now() >= until) return result;
      try {
        const queued = await db.transaction(async (tx) => {
          const claimed = await tx.execute(sql`UPDATE introduction_consents SET last_pass_at = now()
            WHERE profile_id = ${profileId}::uuid AND enabled AND (last_pass_at IS NULL OR last_pass_at < now() - ${RETRY_SQL})
            RETURNING profile_id`);
          if (!claimed.length) return false;
          await enqueue({ profileId, key: "sweep" }, tx);
          return true;
        });
        if (queued) result.queued += 1; else result.skipped += 1;
      } catch (error) {
        /* Diagnosed once. The database itself lost (isTransportFailure: a
           connection error, class 08, a server shutdown) is no person's
           fault: the sweep stops and the run records one fault. Anything
           else, a statement timeout or an error with no code included, is
           this person's. */
        const failure = safeErrorDiagnostic(error);
        if (isTransportFailure(failure)) throw error;
        errored.push(profileId);
        if (failure.category === "database" && failure.code === "23503") { result.skipped += 1; continue; }
        result.failed += 1;
        console.error("[introductions] sweep could not queue a pass", JSON.stringify({ profileId, error: failure }));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The matcher (the `match_introductions` job)
// ---------------------------------------------------------------------------

/** Which of these WAKA has ever introduced to this person by the older door: they are not brought up again by the newer one. */
export async function everIntroduced(db: Pick<Db, "execute">, profileId: string): Promise<Set<string>> {
  const rows = (await db.execute(sql`SELECT CASE WHEN profile_a_id = ${profileId}::uuid THEN profile_b_id ELSE profile_a_id END AS other
    FROM introductions WHERE profile_a_id = ${profileId}::uuid OR profile_b_id = ${profileId}::uuid`)) as unknown as Array<{ other: string | null }>;
  return new Set(rows.flatMap((row) => (row.other ? [row.other] : [])));
}

/** How many consenting, enrolled people one pass reads, most recently active first. */
export const POOL_LIMIT = 1000;
/** How many signal vectors are read per person (the most recent). */
export const VECTORS_PER_PERSON = 16;
/** How many best pairs one pass tries before giving up. */
const TRIES = 5;

export type MatchResult = "off" | "not_consenting" | "not_ready" | "busy" | "limited" | "none" | "matched";

/** Whatever embeds WAKA's own theme phrases in the matching space. Tests pass a fake. */
export interface ThemeEmbedder { readonly model: string; embed(input: string): Promise<number[]> }

export interface MatchOptions {
  available?: boolean;
  /** K for k-anonymity (default `introductionsK()`). */
  k?: number;
  perWeek?: number;
  /** Embeds a missing theme phrase. Absent: only stored theme vectors are used. */
  themeEmbedder?: ThemeEmbedder | null;
  /** Writes the line from a theme key alone, as the leak check sees it.
      Tests pass a writer that leaks; what is stored is only the theme key,
      which every viewer reads rendered by the catalog. */
  writeLine?: (themeKey: string, locale: LineLocale) => string | null;
  /** Runs inside the pass's transaction before it commits (the job's ownership check). */
  beforeCommit?: (tx: Tx) => Promise<void>;
  /** Runs inside the transaction once a match is written: queue each side's lapse pass. */
  onMatched?: (tx: Tx, followUps: FollowUp[]) => Promise<void>;
  /** A pass to queue later: when this person's weekly limit frees up. */
  onLater?: (followUp: FollowUp) => Promise<void>;
  /** Where the pass reports, ids and counts only. */
  log?: (entry: Record<string, string | number | boolean | null>) => void;
}

const defaultLog = (entry: Record<string, string | number | boolean | null>) => console.info("[introductions]", JSON.stringify(entry));

interface PoolRow { id: string; accountId: string; locale: string; free: boolean; offered: number }

export async function matchIntroductionsForProfile(db: Db, profileId: string, options: MatchOptions = {}): Promise<MatchResult> {
  const log = options.log ?? defaultLog;
  const done = (result: MatchResult, extra: Record<string, string | number | boolean | null> = {}) => {
    log({ event: "match", profileId, result, ...extra });
    return result;
  };
  if (!(options.available ?? introductionsAvailable())) return done("off");
  const k = options.k ?? introductionsK();
  const perWeek = options.perWeek ?? INTRODUCTIONS_PER_WEEK;
  const lapsed = await lapseIntroductions(db);

  /* This person first, cheaply: most passes stop here. */
  const [me] = (await db.execute(sql`
    SELECT p.account_id AS "accountId", p.preferred_locale AS locale, c.enabled AS consenting, ${ENROLLED(sql`p.id`)} AS enrolled,
           NOT ${OPEN_FOR(sql`p.id`)} AS free, ${OFFERED_THIS_WEEK(sql`p.id`)}::int AS offered,
           (SELECT min(i.created_at) FROM introductions i WHERE (i.profile_a_id = p.id OR i.profile_b_id = p.id)
              AND i.created_at > now() - interval '7 days') AS "oldestThisWeek"
      FROM profiles p LEFT JOIN introduction_consents c ON c.profile_id = p.id
     WHERE p.id = ${profileId}::uuid AND p.type = 'human' AND p.account_id IS NOT NULL`)) as unknown as Array<{
      accountId: string; locale: string; consenting: boolean | null; enrolled: boolean; free: boolean; offered: number; oldestThisWeek: Date | string | null }>;
  if (!me?.consenting) return done("not_consenting", { lapsed });
  if (!me.enrolled) return done("not_ready", { lapsed });
  if (!me.free) return done("busy", { lapsed });
  if (me.offered >= perWeek) {
    /* Ask again the moment the oldest of this week's introductions turns a week old. */
    if (me.oldestThisWeek && options.onLater) {
      await options.onLater({ profileId, key: "week", runAfter: new Date(new Date(me.oldestThisWeek).getTime() + 7 * 86_400_000 + 60_000) });
    }
    return done("limited", { lapsed });
  }

  /* The pool: consenting, enrolled humans, bounded, read once. */
  const pool = (await db.execute(sql`
    SELECT p.id, p.account_id AS "accountId", p.preferred_locale AS locale,
           NOT ${OPEN_FOR(sql`p.id`)} AS free, ${OFFERED_THIS_WEEK(sql`p.id`)}::int AS offered
      FROM profiles p JOIN introduction_consents c ON c.profile_id = p.id AND c.enabled
     WHERE p.type = 'human' AND p.account_id IS NOT NULL AND ${ENROLLED(sql`p.id`)}
     ORDER BY (p.id = ${profileId}::uuid) DESC, c.updated_at DESC, p.id
     LIMIT ${POOL_LIMIT}`)) as unknown as PoolRow[];

  const vectors = await readVectors(db, pool.map((row) => row.id));
  const themes = prepareThemes(await readThemeVectors(db, options.themeEmbedder ?? null, log));
  /* Each person prepared once: unit vectors, centroid, themes held. */
  const people = pool.map((row) => preparePerson(row.id, vectors.get(row.id) ?? [], themes)).filter((person) => person.count >= MIN_SIGNALS);
  const mePrepared = people.find((person) => person.profileId === profileId);
  if (!mePrepared) return done("not_ready", { lapsed });
  const counts = themeHolderCounts(people);

  const paired = new Set(((await db.execute(sql`
    SELECT CASE WHEN profile_a_id = ${profileId}::uuid THEN profile_b_id ELSE profile_a_id END AS other
      FROM introductions WHERE profile_a_id = ${profileId}::uuid OR profile_b_id = ${profileId}::uuid`)) as unknown as Array<{ other: string | null }>)
    .map((row) => row.other));
  const byId = new Map(pool.map((row) => [row.id, row]));
  const ranked = people
    .filter((person) => {
      const row = byId.get(person.profileId)!;
      return person.profileId !== profileId && row.accountId !== me.accountId && row.free && row.offered < perWeek && !paired.has(person.profileId);
    })
    .map((person) => ({ person, score: closeness(mePrepared, person) }))
    .filter((pick) => pick.score >= MATCH_FLOOR)
    .sort((x, y) => y.score - x.score || x.person.profileId.localeCompare(y.person.profileId))
    .slice(0, TRIES);
  /* From here the pass evaluated matching: `last_pass_at` is recorded, inside
     the job's ownership check, so a stale or superseded job records nothing. */
  const evaluated = () => db.transaction(async (tx) => {
    await markPassed(tx, profileId);
    await options.beforeCommit?.(tx);
  });
  if (!ranked.length) { await evaluated(); return done("none", { candidates: people.length - 1, lapsed }); }

  const writeLine = options.writeLine ?? writeIntroductionLine;
  const order = INTRODUCTION_THEMES.map((theme) => theme.key);
  /* This person's material, read and indexed once for the whole pass. */
  let myMaterial: MaterialIndex | null | undefined;
  /* THE STRUCTURAL NAME GUARD, on the production path: a theme any word of
     which equals or contains a part of either person's name is never
     named for them, whatever the line checks below would find. */
  /* Every name this pass may need, read once. */
  const names = await readNames(db, [profileId, ...ranked.map((pick) => pick.person.profileId)]);
  const myNames = names.get(profileId) ?? [];
  let guarded = 0;
  for (const pick of ranked) {
    const theirs = byId.get(pick.person.profileId)!;
    const theirNames = names.get(theirs.id) ?? [];
    const parts = namePartsOf([...myNames, ...theirNames]);
    const theme = sayableTheme(mePrepared, pick.person, order, counts, k, (key) => {
      if (!themeTouchesName(key, parts)) return true;
      guarded += 1;
      return false;
    });
    /* Each side reads the line in their own language, so BOTH renderings
       must pass the check against both people's material. */
    let kept: string | null = theme;
    let refused: LeakReason | "unreadable" | null = null;
    if (theme) {
      if (myMaterial === undefined) myMaterial = await readMaterialIndex(db, profileId, myNames);
      const theirMaterial = await readMaterialIndex(db, theirs.id, theirNames);
      for (const locale of ["en", "ko"] as const) {
        const line = writeLine(theme, locale);
        const verdict = !line ? { ok: false as const, reason: "unreadable" as const }
          : myMaterial && theirMaterial ? checkThemeLine(theme, line, myMaterial, theirMaterial) : { ok: false as const, reason: "unreadable" as const };
        if (!verdict.ok) { refused = verdict.reason; kept = null; break; }
      }
    }
    const result = await insertPair(db, profileId, theirs.id, kept, perWeek, options);
    if (result === "matched") {
      return done("matched", { candidates: people.length - 1, theme: Boolean(theme), line: Boolean(kept), refused, guarded, k, lapsed });
    }
  }
  await evaluated();
  return done("none", { candidates: people.length - 1, lapsed });
}

/* The latest evaluation is recorded; a stamp later than it (a claim made
   after this pass began) is never moved earlier. */
const markPassed = (tx: Pick<Db, "execute">, profileId: string) =>
  tx.execute(sql`UPDATE introduction_consents SET last_pass_at = GREATEST(last_pass_at, now())
    WHERE profile_id = ${profileId}::uuid`);

/** Each person's current active-signal vectors in the space, the most recent first. Vectors only. */
async function readVectors(db: Pick<Db, "execute">, ids: string[]): Promise<Map<string, Vector[]>> {
  const out = new Map<string, Vector[]>();
  if (!ids.length) return out;
  const rows = (await db.execute(sql`
    SELECT profile_id AS "profileId", embedding FROM (
      SELECT se.profile_id, se.embedding, row_number() OVER (PARTITION BY se.profile_id ORDER BY s.updated_at DESC, s.id) AS n
        FROM signal_embeddings se JOIN signals s ON s.id = se.signal_id AND s.profile_id = se.profile_id
       WHERE se.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
         AND se.model = ${SPACE} AND introduction_vector_counts(se.model, se.dimensions, se.input_hash, s.statement, s.status::text)
         AND NOT ${signalRefused('s')}) v
     WHERE n <= ${VECTORS_PER_PERSON}`)) as unknown as Array<{ profileId: string; embedding: unknown }>;
  for (const row of rows) {
    if (!Array.isArray(row.embedding) || !row.embedding.every((x) => typeof x === "number" && Number.isFinite(x))) continue;
    const list = out.get(row.profileId) ?? [];
    list.push(row.embedding as number[]);
    out.set(row.profileId, list);
  }
  return out;
}

const themeHash = (input: string) => createHash("sha256").update(input, "utf8").digest("hex");

/**
 * WAKA's theme vectors in the space. Each is embedded once and stored with
 * the model that embedded it; a stored vector is reused while its phrase and
 * model are unchanged. One theme failing to embed skips that theme; it never
 * fails the pass.
 */
export async function readThemeVectors(db: Db, embedder: ThemeEmbedder | null,
  log: (entry: Record<string, string | number | boolean | null>) => void): Promise<Map<string, Vector>> {
  const stored = (await db.execute(sql`SELECT theme_key AS key, model, input_hash AS hash, embedding FROM introduction_theme_vectors
    WHERE space = ${SPACE}`)) as unknown as Array<{ key: string; model: string; hash: string; embedding: unknown }>;
  const byKey = new Map(stored.map((row) => [row.key, row]));
  const out = new Map<string, Vector>();
  let failed = 0;
  for (const theme of INTRODUCTION_THEMES) {
    const input = themeEmbeddingInput(theme);
    const hash = themeHash(input);
    const row = byKey.get(theme.key);
    const usable = row && row.hash === hash && Array.isArray(row.embedding) && row.embedding.length === EMBEDDING_2_SPACE.dimensions
      && (!embedder || row.model === embedder.model);
    if (usable) { out.set(theme.key, row.embedding as number[]); continue; }
    if (!embedder || embedder.model !== SPACE) continue;
    try {
      const vector = await embedder.embed(input);
      if (!Array.isArray(vector) || vector.length !== EMBEDDING_2_SPACE.dimensions || !vector.every(Number.isFinite)) { failed += 1; continue; }
      await db.execute(sql`INSERT INTO introduction_theme_vectors (theme_key, space, model, input_hash, embedding)
        VALUES (${theme.key}, ${SPACE}, ${embedder.model}, ${hash}, ${JSON.stringify(vector)}::jsonb)
        ON CONFLICT (theme_key, space) DO UPDATE SET model = excluded.model, input_hash = excluded.input_hash,
          embedding = excluded.embedding, updated_at = now()`);
      out.set(theme.key, vector);
    } catch {
      failed += 1;
    }
  }
  if (failed) log({ event: "themes", failed });
  return out;
}

/** The most raw material the leak check reads per person; past it the check fails closed. */
const MATERIAL_LIMIT = 50_000;

/**
 * Everything one person wrote or was told about themselves, for the leak
 * check alone: read here, indexed, compared, and dropped. Null when there
 * is more than the check will read, which refuses the line (fails closed).
 *
 * READ: saves (text, prompt, category), their attachments (name, words read
 * from them, corrected transcripts, link title, description, site name,
 * url, final url, hostname), saves deleted to the shelf, reflections and
 * review answers, signals and every past statement of them, evidence quotes
 * and reasons and material, suppressed statements, principles and every past
 * statement of them, readings (top of mind entries), hunches and their
 * corrections, save reactions, chats with WAKA (every message, each opening,
 * follow up questions), feedback corrections, harvested candidates, place
 * names (experiences), what processing read from each save, principle
 * generation steps, support reviews, room proposals, and the person's
 * name, public handle and email name.
 *
 * NOT READ, and why: credentials and hashes (keys, sessions, login codes),
 * vectors (embeddings), operational records (queue payloads, MCP read logs,
 * embedding index work), each of which holds ids, hashes or copies of the
 * text already read above.
 */
export async function readRawMaterial(db: Pick<Db, "execute">, profileId: string, names: readonly string[]): Promise<RawMaterial | null> {
  const id = sql`${profileId}::uuid`;
  /* `s`: stored structure (JSON, link titles and addresses), compared like
     everything else but never read for names (its capitals are a title's). */
  const rows = (await db.execute(sql`
    SELECT t, s FROM (
      SELECT concat_ws(' ', i.text, i.prompt, i.category) AS t, false AS s FROM inspirations i WHERE i.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', a.name, a.enrichment_text, a.transcript_correction), false FROM attachments a WHERE a.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', a.title, a.description, a.site_name, a.url, a.final_url, a.hostname), true FROM attachments a WHERE a.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', d.text, d.prompt, d.category), false FROM deleted_inspirations d WHERE d.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', d.reflections::text, d.attachments::text, d.carried::text), true FROM deleted_inspirations d WHERE d.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', r.question, r.answer), false FROM reflections r WHERE r.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', ra.question, ra.connection, ra.answer), false FROM review_answers ra WHERE ra.profile_id = ${id}
      UNION ALL SELECT s.statement, false FROM signals s WHERE s.profile_id = ${id}
      UNION ALL SELECT ss.statement, false FROM signal_statements ss WHERE ss.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', e.quote, e.reason), false FROM signal_evidence e WHERE e.profile_id = ${id} OR e.owner_profile_id = ${id}
      UNION ALL SELECT e.material::text, true FROM signal_evidence e WHERE e.profile_id = ${id} OR e.owner_profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', x.anchor_statement, x.candidate_statement), false FROM suppressions x WHERE x.profile_id = ${id}
      UNION ALL SELECT p.statement, false FROM principles p WHERE p.profile_id = ${id}
      UNION ALL SELECT ps.statement, false FROM principle_statements ps WHERE ps.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', en.body, en.belief, en.prompt), false FROM top_of_mind_entries en
        JOIN top_of_minds tm ON tm.id = en.top_of_mind_id WHERE tm.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', h.body, h.correction), false FROM hunches h WHERE h.profile_id = ${id}
      UNION ALL SELECT sr.line, false FROM save_reactions sr WHERE sr.profile_id = ${id}
      UNION ALL SELECT m.content, false FROM conversation_messages m WHERE m.profile_id = ${id}
      UNION ALL SELECT c.opening::text, true FROM conversations c WHERE c.profile_id = ${id}
      UNION ALL SELECT q.follow_up_question, false FROM conversation_reply_requests q WHERE q.profile_id = ${id}
      UNION ALL SELECT q.next_asks::text, true FROM conversation_reply_requests q WHERE q.profile_id = ${id}
      UNION ALL SELECT f.correction_text, false FROM feedback f WHERE f.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', hc.text, hc.reason_note), false FROM harvest_candidates hc WHERE hc.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', hc.title, hc.context::text), true FROM harvest_candidates hc WHERE hc.profile_id = ${id}
      UNION ALL SELECT x.name, false FROM experiences x WHERE x.profile_id = ${id}
      UNION ALL SELECT ip.result::text, true FROM inspiration_processing ip WHERE ip.profile_id = ${id} OR ip.owner_profile_id = ${id}
      UNION ALL SELECT g.response::text, true FROM principle_generation_steps g WHERE g.profile_id = ${id}
      UNION ALL SELECT sv.material::text, true FROM signal_support_reviews sv WHERE sv.profile_id = ${id}
      UNION ALL SELECT concat_ws(' ', gp.body, gp.rationale), false FROM group_top_of_mind_proposals gp WHERE gp.proposed_by_profile_id = ${id}
    ) material WHERE t IS NOT NULL AND t <> '' LIMIT ${MATERIAL_LIMIT + 1}`)) as unknown as Array<{ t: string; s: boolean }>;
  if (rows.length > MATERIAL_LIMIT) return null;
  return { texts: rows.filter((row) => !row.s).map((row) => row.t), structured: rows.filter((row) => row.s).map((row) => row.t),
    names };
}

/** Each person's names, in one query: profile name, public handle, and the email's local part. */
export async function readNames(db: Pick<Db, "execute">, profileIds: readonly string[]): Promise<Map<string, string[]>> {
  const ids = sql.join(profileIds.map((id) => sql`${id}::uuid`), sql`, `);
  const rows = (await db.execute(sql`
    SELECT p.id, unnest(ARRAY[p.name, p.public_handle, split_part(a.email, '@', 1)]) AS n
      FROM profiles p LEFT JOIN accounts a ON a.id = p.account_id WHERE p.id IN (${ids})`)) as unknown as Array<{ id: string; n: string | null }>;
  const out = new Map<string, string[]>();
  for (const row of rows) if (row.n) out.set(row.id, [...(out.get(row.id) ?? []), row.n]);
  return out;
}

export async function readMaterialIndex(db: Pick<Db, "execute">, profileId: string, names: readonly string[]): Promise<MaterialIndex | null> {
  const material = await readRawMaterial(db, profileId, names);
  return material ? indexMaterial(material) : null;
}

async function insertPair(db: Db, profileId: string, otherId: string, themeKey: string | null,
  perWeek: number, options: MatchOptions): Promise<"matched" | "none"> {
  const [a, b] = profileId < otherId ? [profileId, otherId] : [otherId, profileId];
  return db.transaction(async (tx) => {
    await lockPeople(tx, a, b);
    /* Re-checked under the lock, in the insert itself: both still consenting
       and enrolled, neither handed another open introduction meanwhile, and
       neither past this week's limit. */
    const inserted = (await tx.execute(sql`
      INSERT INTO introductions (profile_a_id, profile_b_id, theme_key)
      SELECT ${a}::uuid, ${b}::uuid, ${themeKey}
       WHERE (SELECT count(*) FROM introduction_consents c WHERE c.enabled AND c.profile_id IN (${a}::uuid, ${b}::uuid)) = 2
         AND ${ENROLLED(sql`${a}::uuid`)} AND ${ENROLLED(sql`${b}::uuid`)}
         AND NOT ${OPEN_FOR(sql`${a}::uuid`)} AND NOT ${OPEN_FOR(sql`${b}::uuid`)}
         AND NOT people_apart(${a}::uuid, ${b}::uuid)
         AND ${OFFERED_THIS_WEEK(sql`${a}::uuid`)} < ${perWeek} AND ${OFFERED_THIS_WEEK(sql`${b}::uuid`)} < ${perWeek}
      ON CONFLICT DO NOTHING
      RETURNING id, created_at AS "createdAt"`)) as unknown as Array<{ id: string; createdAt: Date | string }>;
    if (!inserted.length) { await options.beforeCommit?.(tx); return "none" as const; }
    const row = inserted[0]!;
    await markPassed(tx, profileId);
    const lapse = new Date(new Date(row.createdAt).getTime() + WINDOW_MS + 60_000);
    await options.onMatched?.(tx, [a, b].flatMap((id) => passAt(id, `lapse:${row.id}`, lapse)));
    await options.beforeCommit?.(tx);
    return "matched" as const;
  });
}
