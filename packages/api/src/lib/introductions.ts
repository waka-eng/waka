/**
 * ═══ INTRODUCTIONS, ON THE FOUNDER'S PRIVACY RULE (2026-11-29) ═══
 *
 * "I never want the raw things from my inspirations or even raw top of minds
 * and principles to be shared with that person ... make sure user privacy and
 * data is well kept and never breached but we can design the experience of
 * forming connections."
 *
 * The experience (design "Introductions: visit, preview, shared line, chat,
 * ended"): the other person's creature visits your home and the two glow in
 * one light, with no words about what is shared. Say hello opens a preview of
 * EXACTLY what they will see ("This is all they'll see"); Send approves it.
 * Only when both have sent does the one shared line appear, then an anonymous
 * chat. Ending is one press, and afterwards "Nothing was shared."
 *
 * THE PRIVACY MODEL, every rule enforced here on the server:
 *
 *  1. OFF UNTIL THE PERSON TURNS IT ON. Consent is a row per human profile;
 *     only `enabled` rows are ever read by the matcher, and turning it off
 *     ends every open introduction at once (`setIntroductionConsent`).
 *  2. MEANING ONLY. The matcher reads Embedding2 vectors of active signals
 *     (`introduction-meaning.ts`), verified current in SQL so no statement
 *     is even selected. No save, reading, principle or signal text is sent
 *     to the other person or into anything written for them.
 *  3. THE LINE IS WAKA'S, NOT THEIRS. It is a fixed sentence around one of
 *     WAKA's own theme phrases (`introduction-themes.ts`), named only when at
 *     least K consenting people hold the theme (k-anonymity), and it must pass
 *     the deterministic leak check against both people's raw material
 *     (`introduction-leak-check.ts`). Otherwise there is no line: light only.
 *  4. PREVIEW AND DOUBLE OPT IN. Each side approves the exact line (the
 *     answer carries it and must equal the stored one, which a trigger keeps
 *     immutable). Nothing past the visit is shown on one side's yes alone.
 *  5. NO PROBING. One open introduction per person, `INTRODUCTIONS_PER_WEEK`
 *     at most, no search, no explanation beyond the line; every route is
 *     human sessions only (agents, MCP and keeper keys are refused), and a
 *     person reaches a row only through their own random handle.
 *  6. DATA MINIMISATION. Stored: the pair, each side's answer, the approved
 *     line and the chat. Ending erases the line and every message; deleting
 *     a profile cascades. Logs carry ids, counts and rule names only.
 *
 * Matching runs on the queue (`match_introductions`), only where
 * `WAKA_INTRODUCTIONS=1`. With the flag unset the routes report the feature
 * unavailable (turning it off still works), nothing is enqueued and a queued
 * job does nothing.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";

import { introductionConsents, introductionMessages, introductions } from "../db/index.js";
import type { IntroductionAnswer, IntroductionSide } from "../db/index.js";
import type { getDb } from "./db.js";
import { EMBEDDING_2_SPACE } from "./embedding-2-space.js";
import { EMBEDDING_2_CANDIDATE_POLICY } from "./embedding-policy.js";
import { checkIntroductionLine, type LeakReason, type RawMaterial } from "./introduction-leak-check.js";
import { centroid, cosine, MATCH_FLOOR, MIN_SIGNALS, sayableTheme, themeHolderCounts, type PoolMember, type Vector } from "./introduction-meaning.js";
import { INTRODUCTION_THEMES, introductionsK, themeEmbeddingInput, writeIntroductionLine, type LineLocale } from "./introduction-themes.js";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The flag. Off unless the environment says exactly "1". */
export function introductionsAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_INTRODUCTIONS === "1";
}

/** How long a visit stays open before it lapses quietly, unless both said yes. */
export const INTRODUCTION_WINDOW_DAYS = 14;
const WINDOW_MS = INTRODUCTION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
/** How many introductions a person may be offered in any seven days. */
export const INTRODUCTIONS_PER_WEEK = 2;
/** The chat: the longest message, and how many one side may send a minute. */
export const MESSAGE_MAX_LENGTH = 500;
export const MESSAGES_PER_MINUTE = 12;
const MESSAGES_SHOWN = 200;

/** The matching space: Embedding2, and only for profiles enrolled in it. */
const SPACE = EMBEDDING_2_SPACE.id;
const DOCUMENT_PREFIX = EMBEDDING_2_SPACE.documentPrefix;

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
    answer: a ? row.answerA : row.answerB,
    otherAnswer: a ? row.answerB : row.answerA,
    dismissed: a ? row.dismissedAAt : row.dismissedBAt,
    otherId: a ? row.profileBId : row.profileAId,
  };
}

export type IntroductionStage = "visit" | "sent" | "shared" | "ended";
export function sideState(row: Row, profileId: string, now: Date): IntroductionStage | null {
  const me = mine(row, profileId);
  if (row.endedAt) return me.dismissed ? null : "ended";
  if (row.answerA === "yes" && row.answerB === "yes") return "shared";
  /* An open visit lapses quietly for both sides at the same moment. */
  if (now.getTime() - row.createdAt.getTime() >= WINDOW_MS) return null;
  if (me.answer === null) return "visit";
  if (me.answer === "yes") return "sent";
  return null;
}

/* The same "open" in SQL, for the matcher. Keep in step with `sideState`. */
const OPEN_FOR = (who: SQL) => sql`EXISTS (SELECT 1 FROM introductions i
  WHERE (i.profile_a_id = ${who} OR i.profile_b_id = ${who}) AND i.ended_at IS NULL
    AND ((i.answer_a = 'yes' AND i.answer_b = 'yes') OR i.created_at > now() - ${sql.raw(`interval '${INTRODUCTION_WINDOW_DAYS} days'`)}))`;
const OFFERED_THIS_WEEK = (who: SQL) => sql`(SELECT count(*) FROM introductions i
  WHERE (i.profile_a_id = ${who} OR i.profile_b_id = ${who}) AND i.created_at > now() - interval '7 days')`;
type SQL = ReturnType<typeof sql>;

/** A match pass to queue for a person, now or at `runAfter`. */
export interface FollowUp { profileId: string; key: string; runAfter?: Date }
const passAt = (profileId: string, key: string, at?: Date): FollowUp => (at ? { profileId, key, runAfter: at } : { profileId, key });

/* ONE LOCK FOR EVERY WRITE THAT DECIDES WHO IS PAIRED OR WHAT IS SHOWN: the
   matcher's insert, the consent switch, an answer and an end. So turning off
   and the other side's yes, or turning off and a match, never interleave. */
const lockIntroductions = (tx: Pick<Db, "execute">) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('waka:introductions'))`);

async function dbNow(db: Pick<Db, "execute">): Promise<Date> {
  const [row] = (await db.execute(sql`SELECT now() AS now`)) as unknown as Array<{ now: Date | string }>;
  return new Date(row!.now);
}

// ---------------------------------------------------------------------------
// What a person may read
// ---------------------------------------------------------------------------

export type IntroductionView =
  /** Their creature is visiting. Nothing about them, and no line yet. */
  | { id: string; stage: "visit" }
  /** This person approved the preview; the other has not (yet). */
  | { id: string; stage: "sent" }
  /** Both approved: the line they approved, or null for light only. */
  | { id: string; stage: "shared"; line: string | null }
  /** It ended. Who ended it is said only as "you" or "them". */
  | { id: string; stage: "ended"; by: "you" | "them"; off: boolean };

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

const ENROLLED = (who: SQL) => sql`EXISTS (SELECT 1 FROM profile_embedding_indexes e WHERE e.profile_id = ${who}
  AND e.active_space = ${SPACE} AND e.active_threshold_policy = ${EMBEDDING_2_CANDIDATE_POLICY})`;
/* A current vector: the stored hash is the hash of the statement as it now
   stands, computed IN SQL so the statement is never selected. */
const CURRENT_VECTOR = sql`se.input_hash = encode(sha256(convert_to(${DOCUMENT_PREFIX} || s.statement, 'UTF8')), 'hex')`;

/** Whether this person's meaning can be matched at all: enrolled, with enough active signals. */
export async function meaningReady(db: Pick<Db, "execute">, profileId: string): Promise<boolean> {
  const [row] = (await db.execute(sql`
    SELECT ${ENROLLED(sql`${profileId}::uuid`)} AND (SELECT count(*) FROM signal_embeddings se
      JOIN signals s ON s.id = se.signal_id AND s.profile_id = se.profile_id
     WHERE se.profile_id = ${profileId}::uuid AND se.model = ${SPACE} AND s.status = 'active' AND ${CURRENT_VECTOR}) >= ${MIN_SIGNALS} AS ready`)) as unknown as Array<{ ready: boolean }>;
  return Boolean(row?.ready);
}

function viewOf(row: Row, profileId: string, stage: IntroductionStage): IntroductionView {
  const me = mine(row, profileId);
  if (stage === "shared") return { id: me.handle, stage, line: row.line };
  if (stage === "ended") return { id: me.handle, stage, by: row.endedBy === me.side ? "you" : "them", off: row.endedBy === me.side && row.endedOff };
  return { id: me.handle, stage };
}

export async function readIntroductionState(db: Pick<Db, "select" | "execute">, profileId: string,
  available = introductionsAvailable()): Promise<IntroductionState> {
  const [consent] = await db.select().from(introductionConsents).where(eq(introductionConsents.profileId, profileId)).limit(1);
  const state: IntroductionState = {
    available,
    consent: { enabled: Boolean(consent?.enabled), answered: Boolean(consent) },
    offerConsent: false,
    introduction: null,
  };
  if (!available) return state;
  if (!consent) {
    state.offerConsent = await meaningReady(db, profileId);
    return state;
  }
  const now = await dbNow(db);
  const rows = await db.select().from(introductions).where(involves(profileId))
    .orderBy(desc(introductions.createdAt), asc(introductions.id)).limit(20);
  /* An open introduction first; then the most recent ended one not yet
     dismissed (which is how the ender reads "Introductions are off" after
     turning them off from the chat). While off, nothing open is shown. */
  for (const row of rows) {
    const stage = sideState(row, profileId, now);
    if (stage && stage !== "ended" && consent.enabled) { state.introduction = viewOf(row, profileId, stage); return state; }
  }
  for (const row of rows) {
    if (sideState(row, profileId, now) === "ended") { state.introduction = viewOf(row, profileId, "ended"); return state; }
  }
  return state;
}

/**
 * The preview: exactly what the other person will see of this one, which is
 * the shared line (or nothing, for light only) and this person's creature.
 * Only while the visit is open and this person has not answered.
 */
export async function previewIntroduction(db: Pick<Db, "select" | "execute">, profileId: string, handle: string):
  Promise<{ ok: true; line: string | null } | { ok: false; status: 404 | 409 }> {
  const [row] = await db.select().from(introductions).where(byHandle(profileId, handle)).limit(1);
  if (!row) return { ok: false, status: 404 };
  const [consent] = await db.select({ enabled: introductionConsents.enabled }).from(introductionConsents)
    .where(eq(introductionConsents.profileId, profileId)).limit(1);
  if (!consent?.enabled || sideState(row, profileId, await dbNow(db)) !== "visit") return { ok: false, status: 409 };
  return { ok: true, line: row.line };
}

// ---------------------------------------------------------------------------
// What a person may do
// ---------------------------------------------------------------------------

/* Ends one row for `side`: the line is erased and every message deleted, so
   afterwards nothing of the introduction is kept but the pair. */
async function endRow(tx: Tx, rowId: string, side: IntroductionSide, off: boolean): Promise<void> {
  await tx.execute(sql`UPDATE introductions SET ended_at = now(), ended_by = ${side}, ended_off = ${off}, line = NULL, line_locale = NULL,
      updated_at = now() WHERE id = ${rowId}::uuid AND ended_at IS NULL`);
  await tx.delete(introductionMessages).where(eq(introductionMessages.introductionId, rowId));
}

/**
 * Turn introductions on or off. Off ends EVERY introduction this person has
 * open, from their side, erasing each line and chat; the person is no
 * longer read by the matcher. Returns passes to queue (on: this person now;
 * off: each other side, who is free again).
 */
export async function setIntroductionConsent(db: Db, profileId: string, enabled: boolean): Promise<FollowUp[]> {
  return db.transaction(async (tx) => {
    await lockIntroductions(tx);
    await tx.insert(introductionConsents).values({ profileId, enabled })
      .onConflictDoUpdate({ target: introductionConsents.profileId, set: { enabled, updatedAt: sql`now()` } });
    if (enabled) return [passAt(profileId, "now")];
    return endEverythingOpen(tx, profileId);
  });
}

async function endEverythingOpen(tx: Tx, profileId: string): Promise<FollowUp[]> {
  const rows = await tx.select().from(introductions).where(and(involves(profileId), sql`${introductions.endedAt} IS NULL`)).for("update");
  const freed: FollowUp[] = [];
  for (const row of rows) {
    await endRow(tx, row.id, sideOf(row, profileId), true);
    const other = mine(row, profileId).otherId;
    freed.push(passAt(other, `ended:${row.id}`));
  }
  return freed;
}

export type AnswerOutcome =
  | { ok: true; result: IntroductionView; followUps: FollowUp[] }
  | { ok: false; status: 404 | 409 };

/**
 * Say hello (after the preview: `yes`, carrying the exact line approved) or
 * Not now (`no`, which ends it). A yes completes only when the other side
 * has also sent and still has introductions on.
 */
export async function answerIntroduction(db: Db, profileId: string, handle: string, answer: IntroductionAnswer,
  approvedLine: string | null = null): Promise<AnswerOutcome> {
  return db.transaction(async (tx): Promise<AnswerOutcome> => {
    await lockIntroductions(tx);
    const [row] = await tx.select().from(introductions).where(byHandle(profileId, handle)).for("update").limit(1);
    /* Somebody else's introduction answers exactly like one that does not exist. */
    if (!row) return { ok: false, status: 404 };
    if (sideState(row, profileId, await dbNow(tx)) !== "visit") return { ok: false, status: 409 };
    const me = mine(row, profileId);
    if (answer === "no") {
      await tx.update(introductions).set(me.side === "a" ? { answerA: "no", answeredAAt: sql`now()` } : { answerB: "no", answeredBAt: sql`now()` })
        .where(eq(introductions.id, row.id));
      await endRow(tx, row.id, me.side, false);
      const [ended] = await tx.select().from(introductions).where(eq(introductions.id, row.id));
      return { ok: true, result: viewOf(ended!, profileId, "ended"), followUps: [passAt(me.otherId, `ended:${row.id}`)] };
    }
    const [consent] = await tx.select({ enabled: introductionConsents.enabled }).from(introductionConsents)
      .where(eq(introductionConsents.profileId, profileId)).limit(1);
    if (!consent?.enabled) return { ok: false, status: 409 };
    /* THE APPROVAL IS OF THE EXACT TEXT. A preview older than the line (there
       is none: the line never changes) or a forged one is refused. */
    if ((approvedLine ?? null) !== (row.line ?? null)) return { ok: false, status: 409 };
    await tx.update(introductions).set({
      ...(me.side === "a" ? { answerA: "yes", answeredAAt: sql`now()` } : { answerB: "yes", answeredBAt: sql`now()` }),
      updatedAt: sql`now()`,
    }).where(eq(introductions.id, row.id));
    const [after] = await tx.select().from(introductions).where(eq(introductions.id, row.id));
    return { ok: true, result: viewOf(after!, profileId, after!.answerA === "yes" && after!.answerB === "yes" ? "shared" : "sent"), followUps: [] };
  });
}

/**
 * End an introduction from this side at any stage (Not now after sending,
 * Not now on the line, End in the chat). `off` also turns introductions off,
 * which ends anything else open too. The line and every message are erased.
 */
export async function endIntroduction(db: Db, profileId: string, handle: string, off: boolean):
  Promise<{ ok: true; result: IntroductionView; followUps: FollowUp[] } | { ok: false; status: 404 }> {
  return db.transaction(async (tx) => {
    await lockIntroductions(tx);
    const [row] = await tx.select().from(introductions).where(byHandle(profileId, handle)).for("update").limit(1);
    if (!row) return { ok: false as const, status: 404 as const };
    const me = mine(row, profileId);
    const followUps: FollowUp[] = [];
    if (!row.endedAt) {
      await endRow(tx, row.id, me.side, off);
      followUps.push(passAt(me.otherId, `ended:${row.id}`));
    }
    if (off) {
      await tx.insert(introductionConsents).values({ profileId, enabled: false })
        .onConflictDoUpdate({ target: introductionConsents.profileId, set: { enabled: false, updatedAt: sql`now()` } });
      followUps.push(...await endEverythingOpen(tx, profileId));
    }
    const [after] = await tx.select().from(introductions).where(eq(introductions.id, row.id));
    return { ok: true as const, result: viewOf(after!, profileId, "ended"), followUps };
  });
}

/** The ended state was read: it is not shown to this side again. */
export async function dismissIntroduction(db: Db, profileId: string, handle: string): Promise<"changed" | "missing"> {
  const rows = await db.execute(sql`UPDATE introductions SET
      dismissed_a_at = CASE WHEN profile_a_id = ${profileId}::uuid THEN coalesce(dismissed_a_at, now()) ELSE dismissed_a_at END,
      dismissed_b_at = CASE WHEN profile_b_id = ${profileId}::uuid THEN coalesce(dismissed_b_at, now()) ELSE dismissed_b_at END,
      updated_at = now()
    WHERE ended_at IS NOT NULL AND ((handle_a = ${handle}::uuid AND profile_a_id = ${profileId}::uuid) OR (handle_b = ${handle}::uuid AND profile_b_id = ${profileId}::uuid))
    RETURNING id`);
  return rows.length ? "changed" : "missing";
}

// ---------------------------------------------------------------------------
// The anonymous chat
// ---------------------------------------------------------------------------

export interface IntroductionMessageView { id: string; mine: boolean; body: string; at: string }

async function sharedRowFor(db: Pick<Db, "select" | "execute">, profileId: string, handle: string): Promise<Row | null> {
  const [row] = await db.select().from(introductions).where(byHandle(profileId, handle)).limit(1);
  if (!row) return null;
  const [consent] = await db.select({ enabled: introductionConsents.enabled }).from(introductionConsents)
    .where(eq(introductionConsents.profileId, profileId)).limit(1);
  return consent?.enabled && sideState(row, profileId, await dbNow(db)) === "shared" ? row : null;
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
    /* The row lock, not the global one: ending takes FOR UPDATE on the same
       row, so a message never lands after an end. The trigger in migration
       0100 refuses it beneath this either way. */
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
// The matcher (the `match_introductions` job)
// ---------------------------------------------------------------------------

/** How many consenting, enrolled people one pass reads, most recently active first. */
const POOL_LIMIT = 1000;
/** How many signal vectors are read per person. */
const VECTORS_PER_PERSON = 200;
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
  /** Writes the line from a theme key alone. Tests pass a writer that leaks. */
  writeLine?: (themeKey: string, locale: LineLocale) => string | null;
  /** Runs inside the pass's transaction before it commits (the job's ownership check). */
  beforeCommit?: (tx: Tx) => Promise<void>;
  /** Runs inside the transaction once a match is written: queue each side's lapse pass. */
  onMatched?: (tx: Tx, followUps: FollowUp[]) => Promise<void>;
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

  /* The pool: consenting, enrolled humans, with whether each is free and how
     many introductions each was offered this week. Read once, outside the
     lock; the insert re-checks under it. */
  const pool = (await db.execute(sql`
    SELECT p.id, p.account_id AS "accountId", p.preferred_locale AS locale,
           NOT ${OPEN_FOR(sql`p.id`)} AS free, ${OFFERED_THIS_WEEK(sql`p.id`)}::int AS offered
      FROM profiles p JOIN introduction_consents c ON c.profile_id = p.id AND c.enabled
     WHERE p.type = 'human' AND p.account_id IS NOT NULL AND ${ENROLLED(sql`p.id`)}
     ORDER BY (p.id = ${profileId}::uuid) DESC, c.updated_at DESC, p.id
     LIMIT ${POOL_LIMIT}`)) as unknown as PoolRow[];
  const me = pool.find((row) => row.id === profileId);
  if (!me) {
    const [consenting] = (await db.execute(sql`SELECT EXISTS (SELECT 1 FROM introduction_consents WHERE profile_id = ${profileId}::uuid AND enabled) AS yes`)) as unknown as Array<{ yes: boolean }>;
    return done(consenting?.yes ? "not_ready" : "not_consenting");
  }
  if (!me.free) return done("busy");
  if (me.offered >= perWeek) return done("limited");

  const vectors = await readVectors(db, pool.map((row) => row.id));
  const members: PoolMember[] = pool.map((row) => ({ profileId: row.id, vectors: vectors.get(row.id) ?? [] }))
    .filter((member) => member.vectors.length >= MIN_SIGNALS);
  const mineVectors = vectors.get(profileId) ?? [];
  if (mineVectors.length < MIN_SIGNALS) return done("not_ready");
  const myCentre = centroid(mineVectors);
  if (!myCentre) return done("not_ready");

  const paired = new Set(((await db.execute(sql`
    SELECT CASE WHEN profile_a_id = ${profileId}::uuid THEN profile_b_id ELSE profile_a_id END AS other
      FROM introductions WHERE profile_a_id = ${profileId}::uuid OR profile_b_id = ${profileId}::uuid`)) as unknown as Array<{ other: string }>)
    .map((row) => row.other));
  const byId = new Map(pool.map((row) => [row.id, row]));
  const ranked = members
    .filter((member) => {
      const row = byId.get(member.profileId)!;
      return member.profileId !== profileId && row.accountId !== me.accountId && row.free && row.offered < perWeek && !paired.has(member.profileId);
    })
    .map((member) => ({ member, score: cosine(myCentre, centroid(member.vectors) ?? []) }))
    .filter((pick) => pick.score >= MATCH_FLOOR)
    .sort((x, y) => y.score - x.score || x.member.profileId.localeCompare(y.member.profileId))
    .slice(0, TRIES);
  if (!ranked.length) return done("none", { candidates: members.length - 1 });

  const themes = await readThemeVectors(db, options.themeEmbedder ?? null);
  const counts = themeHolderCounts(members, themes);
  const writeLine = options.writeLine ?? writeIntroductionLine;

  for (const pick of ranked) {
    const theirs = byId.get(pick.member.profileId)!;
    const theme = sayableTheme(mineVectors, pick.member.vectors, themes, counts, k);
    const locale: LineLocale = me.locale === "ko-KR" && theirs.locale === "ko-KR" ? "ko" : "en";
    let line = theme ? writeLine(theme, locale) : null;
    let refused: LeakReason | "unreadable" | null = null;
    if (line) {
      const material = await readRawMaterial(db, [profileId, theirs.id]);
      const verdict = material ? checkIntroductionLine(line, material) : { ok: false as const, reason: "unreadable" as const };
      if (!verdict.ok) { refused = verdict.reason; line = null; }
    }
    const result = await insertPair(db, profileId, theirs.id, line, line ? locale : null, perWeek, options);
    if (result === "matched") {
      return done("matched", { candidates: members.length - 1, theme: Boolean(theme), line: Boolean(line), refused, k });
    }
  }
  return done("none", { candidates: members.length - 1 });
}

/** Each person's current active-signal vectors in the space. Vectors only. */
async function readVectors(db: Pick<Db, "execute">, ids: string[]): Promise<Map<string, Vector[]>> {
  const out = new Map<string, Vector[]>();
  if (!ids.length) return out;
  const rows = (await db.execute(sql`
    SELECT profile_id AS "profileId", embedding FROM (
      SELECT se.profile_id, se.embedding, row_number() OVER (PARTITION BY se.profile_id ORDER BY s.updated_at DESC, s.id) AS n
        FROM signal_embeddings se JOIN signals s ON s.id = se.signal_id AND s.profile_id = se.profile_id
       WHERE se.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
         AND se.model = ${SPACE} AND se.dimensions = ${EMBEDDING_2_SPACE.dimensions} AND s.status = 'active' AND ${CURRENT_VECTOR}) v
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

/** WAKA's theme vectors in the space, embedding any that are missing or reworded. */
async function readThemeVectors(db: Db, embedder: ThemeEmbedder | null): Promise<Map<string, Vector>> {
  const stored = (await db.execute(sql`SELECT theme_key AS key, input_hash AS hash, embedding FROM introduction_theme_vectors
    WHERE space = ${SPACE}`)) as unknown as Array<{ key: string; hash: string; embedding: unknown }>;
  const byKey = new Map(stored.map((row) => [row.key, row]));
  const out = new Map<string, Vector>();
  for (const theme of INTRODUCTION_THEMES) {
    const input = themeEmbeddingInput(theme);
    const hash = themeHash(input);
    const row = byKey.get(theme.key);
    if (row && row.hash === hash && Array.isArray(row.embedding) && row.embedding.length === EMBEDDING_2_SPACE.dimensions) {
      out.set(theme.key, row.embedding as number[]);
      continue;
    }
    if (!embedder || embedder.model !== SPACE) continue;
    const vector = await embedder.embed(input);
    if (!Array.isArray(vector) || vector.length !== EMBEDDING_2_SPACE.dimensions || !vector.every(Number.isFinite)) continue;
    await db.execute(sql`INSERT INTO introduction_theme_vectors (theme_key, space, input_hash, embedding)
      VALUES (${theme.key}, ${SPACE}, ${hash}, ${JSON.stringify(vector)}::jsonb)
      ON CONFLICT (theme_key, space) DO UPDATE SET input_hash = excluded.input_hash, embedding = excluded.embedding, updated_at = now()`);
    out.set(theme.key, vector);
  }
  return out;
}

/** The most raw material the leak check reads; past it the check fails closed. */
const MATERIAL_LIMIT = 50_000;

/**
 * Everything both people wrote or were told about themselves, for the leak
 * check alone: read here, compared, and dropped. Null when there is more
 * than the check will read, which refuses the line (fails closed).
 */
export async function readRawMaterial(db: Pick<Db, "execute">, profileIds: string[]): Promise<RawMaterial | null> {
  const ids = sql.join(profileIds.map((id) => sql`${id}::uuid`), sql`, `);
  const rows = (await db.execute(sql`
    SELECT t FROM (
      SELECT i.text AS t FROM inspirations i WHERE i.profile_id IN (${ids})
      UNION ALL SELECT i.prompt FROM inspirations i WHERE i.profile_id IN (${ids})
      UNION ALL SELECT concat_ws(' ', a.name, a.enrichment_text, a.transcript_correction, a.title, a.description, a.site_name)
        FROM attachments a WHERE a.profile_id IN (${ids})
      UNION ALL SELECT concat_ws(' ', r.question, r.answer) FROM reflections r WHERE r.profile_id IN (${ids})
      UNION ALL SELECT s.statement FROM signals s WHERE s.profile_id IN (${ids})
      UNION ALL SELECT e.quote FROM signal_evidence e WHERE e.profile_id IN (${ids})
      UNION ALL SELECT p.statement FROM principles p WHERE p.profile_id IN (${ids})
      UNION ALL SELECT concat_ws(' ', en.body, en.belief, en.prompt) FROM top_of_mind_entries en
        JOIN top_of_minds tm ON tm.id = en.top_of_mind_id WHERE tm.profile_id IN (${ids})
      UNION ALL SELECT concat_ws(' ', h.body, h.correction) FROM hunches h WHERE h.profile_id IN (${ids})
      UNION ALL SELECT sr.line FROM save_reactions sr WHERE sr.profile_id IN (${ids})
      UNION ALL SELECT concat_ws(' ', ra.question, ra.connection, ra.answer) FROM review_answers ra WHERE ra.profile_id IN (${ids})
      UNION ALL SELECT m.content FROM conversation_messages m WHERE m.profile_id IN (${ids})
      UNION ALL SELECT x.name FROM experiences x WHERE x.profile_id IN (${ids})
    ) material WHERE t IS NOT NULL AND t <> '' LIMIT ${MATERIAL_LIMIT + 1}`)) as unknown as Array<{ t: string }>;
  if (rows.length > MATERIAL_LIMIT) return null;
  const names = (await db.execute(sql`
    SELECT p.name AS n FROM profiles p WHERE p.id IN (${ids})
    UNION ALL SELECT split_part(a.email, '@', 1) FROM profiles p JOIN accounts a ON a.id = p.account_id WHERE p.id IN (${ids})`)) as unknown as Array<{ n: string | null }>;
  return { texts: rows.map((row) => row.t), names: names.map((row) => row.n ?? "").filter(Boolean) };
}

async function insertPair(db: Db, profileId: string, otherId: string, line: string | null, lineLocale: LineLocale | null,
  perWeek: number, options: MatchOptions): Promise<"matched" | "none"> {
  const [a, b] = profileId < otherId ? [profileId, otherId] : [otherId, profileId];
  return db.transaction(async (tx) => {
    await lockIntroductions(tx);
    /* Re-checked under the lock, in the insert itself: both still consenting
       and enrolled, neither handed another open introduction meanwhile, and
       neither past this week's limit. */
    const inserted = (await tx.execute(sql`
      INSERT INTO introductions (profile_a_id, profile_b_id, line, line_locale)
      SELECT ${a}::uuid, ${b}::uuid, ${line}, ${lineLocale}
       WHERE (SELECT count(*) FROM introduction_consents c WHERE c.enabled AND c.profile_id IN (${a}::uuid, ${b}::uuid)) = 2
         AND ${ENROLLED(sql`${a}::uuid`)} AND ${ENROLLED(sql`${b}::uuid`)}
         AND NOT ${OPEN_FOR(sql`${a}::uuid`)} AND NOT ${OPEN_FOR(sql`${b}::uuid`)}
         AND ${OFFERED_THIS_WEEK(sql`${a}::uuid`)} < ${perWeek} AND ${OFFERED_THIS_WEEK(sql`${b}::uuid`)} < ${perWeek}
      ON CONFLICT DO NOTHING
      RETURNING id, created_at AS "createdAt"`)) as unknown as Array<{ id: string; createdAt: Date | string }>;
    if (!inserted.length) { await options.beforeCommit?.(tx); return "none" as const; }
    const row = inserted[0]!;
    const lapse = new Date(new Date(row.createdAt).getTime() + WINDOW_MS + 60_000);
    await options.onMatched?.(tx, [a, b].map((id) => passAt(id, `lapse:${row.id}`, lapse)));
    await options.beforeCommit?.(tx);
    return "matched" as const;
  });
}
