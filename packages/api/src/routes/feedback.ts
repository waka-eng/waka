/**
 * `/api/feedback` — a reader's verdict on something WAKA generated.
 *
 * Deliberately narrow: does this signal ring true, does this top-of-mind entry
 * land. That is the part that is genuinely a reaction, and it is what the next
 * regeneration reads back.
 *
 * Pin, dismiss and lock are **not** feedback. They are state on the entry, set
 * through the entry's own endpoints, because the generator has to read them on
 * every pass and "is this pinned?" must never require replaying a history of
 * reactions. A request that asks for one of them here is answered with that
 * redirection rather than a bare validation error: the caller is not
 * malformed, it is aimed at the wrong door.
 *
 * A target must belong to the acting profile. A group entry is not a valid
 * target: what a group says about itself changes through proposals, so a
 * private verdict on a shared entry would be a vote nobody else can see.
 */

import { and, desc, eq, sql } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import {
  feedback,
  principles,
  feedbackTargetTypeValues,
  feedbackValueValues,
  signals,
  topOfMindEntries,
  topOfMinds,
  type Feedback,
  type FeedbackTargetType,
  type FeedbackValue,
} from "../db/index.js";
import { forgetPrincipleOpenings } from "../lib/chat-openings.js";
import { resolveContestedPairs } from "../lib/contested-pairs.js";
import { cohortsAvailable } from "../lib/cohorts.js";
import { getDb } from "../lib/db.js";
import { settlePrinciplesAfterSignalAnswer } from "../lib/principle-generation.js";
import { contestOnConfirmation, principleProposed } from "../lib/principle-proposal.js";
import { humanSessionsOnly, requireAuth, type AuthEnv } from "../lib/middleware.js";
import { loadProfileTarget, resolveProfileScope } from "./signals.js";
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { validationDetails } from "../lib/validation.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb['transaction']>[0]>[0];

export class FeedbackTargetChangedError extends Error {
  constructor() { super('This wording changed. Read it again before responding.'); }
}

const DEFAULT_FEEDBACK_LIMIT = 50;
const MAX_FEEDBACK_LIMIT = 100;
const MAX_CORRECTION_TEXT_LENGTH = 2000;

/** Words that mean entry state. Listed so the refusal can say where they go. */
const ENTRY_STATE_VALUES = [
  "important",
  "not_important",
  "pin",
  "pinned",
  "dismiss",
  "dismissed",
] as const;

const ENTRY_STATE_MESSAGE =
  "Pinning and dismissing are entry state, not feedback. Use the top-of-mind entry's pin/dismiss endpoints; feedback records whether a claim rings true.";

const createFeedbackRequestSchema = z
  .object({
    targetType: z.enum(feedbackTargetTypeValues),
    targetId: z.string().uuid("targetId must be a uuid"),
    value: z.enum(feedbackValueValues),
    targetRevision: z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= 9223372036854775807n).optional(),
    /* Which of the account's profiles is answering. Absent means the session's
       own, which is every caller that existed before agents had claims. */
    profile: z.string().uuid("profile must be a uuid").optional(),
    correctionText: z
      .string()
      .trim()
      .min(1, "correctionText cannot be empty")
      .max(
        MAX_CORRECTION_TEXT_LENGTH,
        `correctionText must be <= ${MAX_CORRECTION_TEXT_LENGTH} characters`,
      )
      .optional(),
  })
  .strict();

const listFeedbackQuerySchema = z
  .object({
    targetType: z.enum(feedbackTargetTypeValues).optional(),
    targetId: z.string().uuid("targetId must be a uuid").optional(),
    limit: z
      .string()
      .regex(/^\d+$/, "limit must be an integer")
      .transform((value) => Number.parseInt(value, 10))
      .pipe(
        z
          .number()
          .int("limit must be an integer")
          .min(1, "limit must be at least 1")
          .max(MAX_FEEDBACK_LIMIT, `limit must be <= ${MAX_FEEDBACK_LIMIT}`),
      )
      .optional(),
  })
  .strict();

export interface FeedbackRecord {
  id: string;
  profileId: string;
  targetType: FeedbackTargetType;
  targetId: string;
  value: FeedbackValue;
  correctionText: string | null;
  createdAt: string;
  targetRevision?: string | null;
  novelty: "knew" | "new" | null;
}

export interface CreateFeedbackInput {
  profileId: string;
  targetType: FeedbackTargetType;
  targetId: string;
  value: FeedbackValue;
  correctionText?: string;
  targetRevision?: string;
}

export interface ListFeedbackInput {
  profileId: string;
  targetType?: FeedbackTargetType;
  targetId?: string;
  limit: number;
}

export interface FeedbackRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  createFeedback?: (db: WakaDb, input: CreateFeedbackInput) => Promise<FeedbackRecord | null>;
  listFeedback?: (db: WakaDb, input: ListFeedbackInput) => Promise<FeedbackRecord[]>;
  loadProfile?: typeof loadProfileTarget;
  /** `WAKA_COHORTS`: the novelty answer is a cohort question (ruling 5),
   * except on the person's own principle, which is asked everywhere. */
  cohortsAvailable?: () => boolean;
}

const noveltySchema = z.object({ novelty: z.enum(["knew", "new"]) }).strict();

/**
 * "I knew this" / "I hadn't seen this", on the reader's own True or Partly
 * verdict. Anything else (another person's verdict, a Not true, an unknown
 * id) is the same 404.
 */
export async function setFeedbackNovelty(db: WakaDb, input: { feedbackId: string; profileId: string; novelty: "knew" | "new";
  /** Only a verdict on a principle takes the answer (the door outside the cohort flag). */
  principleOnly?: boolean }): Promise<FeedbackRecord | null> {
  const [row] = await db.update(feedback).set({ novelty: input.novelty })
    /* Only the owner's LATEST verdict on that target takes it: feedback is
       insert-only, so an older True must not be answered after a later No. */
    .where(and(eq(feedback.id, input.feedbackId), eq(feedback.profileId, input.profileId), sql`${feedback.value} IN ('true', 'partly')`,
      input.principleOnly ? eq(feedback.targetType, "principle") : undefined,
      sql`NOT EXISTS (SELECT 1 FROM feedback later WHERE later.profile_id = ${feedback.profileId} AND later.target_type = ${feedback.targetType}
        AND later.target_id = ${feedback.targetId} AND (later.created_at, later.id) > (${feedback.createdAt}, ${feedback.id}))`))
    .returning();
  return row ? serializeFeedback(row) : null;
}

function serializeFeedback(row: Feedback): FeedbackRecord {
  return {
    id: row.id,
    profileId: row.profileId,
    targetType: row.targetType,
    targetId: row.targetId,
    value: row.value,
    correctionText: row.correctionText,
    createdAt: row.createdAt.toISOString(),
    targetRevision: row.targetRevision?.toString() ?? null,
    novelty: row.novelty ?? null,
  };
}

/**
 * Is this target the acting profile's to judge?
 *
 * `feedback.target_id` is not a foreign key — it points at two tables — so
 * this is the check that keeps it honest. Without it, feedback could be filed
 * against any id at all, and regeneration would read a stranger's verdict as
 * the owner's.
 */
async function targetBelongsToProfile(
  db: WakaDb | WakaTx,
  input: { profileId: string; targetType: FeedbackTargetType; targetId: string },
): Promise<boolean> {
  if (input.targetType === "signal") {
    const [own] = await db
      .select({ id: signals.id })
      .from(signals)
      .where(and(eq(signals.id, input.targetId), eq(signals.profileId, input.profileId)))
      .limit(1);
    /* Your own signals only. Answering a statement shared into a room you
       sat in, or one a room's mind grew, was room standing; it retired with
       the room engine (2026-10-17), and the shares and seats it read are
       kept as data only. */
    return Boolean(own);
  }

  if (input.targetType === "principle") {
    const [row] = await db
      .select({ id: principles.id })
      .from(principles)
      .where(and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId)))
      .limit(1);
    return Boolean(row);
  }

  const [row] = await db
    .select({ id: topOfMindEntries.id })
    .from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(
      and(
        eq(topOfMindEntries.id, input.targetId),
        eq(topOfMinds.profileId, input.profileId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function createFeedbackForProfile(
  db: WakaDb,
  input: CreateFeedbackInput,
): Promise<FeedbackRecord | null> {
  const result = await db.transaction((tx) => persistFeedback(tx, input));
  if (result) await wakeCommittedBackgroundJobs();
  return result;
}

export async function persistFeedback(tx: WakaTx, input: CreateFeedbackInput): Promise<FeedbackRecord | null> {
  // No model call spans this lock. A busy writer fails promptly instead of
  // allowing a verdict to settle on different words while waiting.
  await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
  if (!await targetBelongsToProfile(tx, input)) return null;
  const [target] = input.targetType === 'signal'
    ? await tx.select({ revision: signals.statementRevision, profileId: signals.profileId }).from(signals)
      .where(eq(signals.id, input.targetId)).for('no key update', { noWait: true }).limit(1)
    : input.targetType === 'principle'
      ? await tx.select({ revision: principles.statementRevision, profileId: principles.profileId }).from(principles)
        .where(eq(principles.id, input.targetId)).for('no key update', { noWait: true }).limit(1)
      : await tx.select({ revision: topOfMindEntries.bodyRevision, profileId: topOfMinds.profileId }).from(topOfMindEntries)
        .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
        .where(eq(topOfMindEntries.id, input.targetId)).for('no key update', { of: topOfMindEntries, noWait: true }).limit(1);
  if (!target?.profileId) return null;
  if (!await targetBelongsToProfile(tx, input)) return null;
  if (input.targetRevision && input.targetRevision !== target.revision.toString()) throw new FeedbackTargetChangedError();

  const [row] = await tx
    .insert(feedback)
    .values({
      profileId: input.profileId,
      targetType: input.targetType,
      targetId: input.targetId,
      targetRevision: target.revision,
      value: input.value,
      correctionText: input.correctionText ?? null,
    })
    .returning();

  // A verdict on the owner's OWN signal arbitrates any contested pair it
  // stands in: true → the other side yields, not_true → this side yields,
  // partly → nothing (an invitation to sharpen, not an arbitration). Only
  // the owner can file a signal verdict at all now; the check stays explicit.
  if (
    row &&
    input.targetType === "signal" &&
    (input.value === "true" || input.value === "not_true")
  ) {
    const [ownSignal] = await tx
      .select({ id: signals.id })
      .from(signals)
      .where(and(eq(signals.id, input.targetId), eq(signals.profileId, input.profileId)))
      .limit(1);
    if (ownSignal) {
      await resolveContestedPairs(tx, {
        profileId: input.profileId,
        signalId: input.targetId,
        act: input.value === "true" ? "affirm" : "deny",
      });
    }
  }
  // What already stands on the pattern follows the answer (signal-refusal.ts).
  if (row && input.targetType === "signal") await settlePrinciplesAfterSignalAnswer(tx, input);

  // The owner's dispute marks the principle contested at feedback time —
  // immediate state maintenance, deliberately outside the nightly cadence:
  // waiting a day to stop asserting something already refuted would be
  // dishonesty, not thrift.
  if (row && input.targetType === "principle" && input.value === "not_true") {
    await tx
      .update(principles)
      .set({ state: "contested", updatedAt: new Date() })
      .where(
        and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId)),
      );
    await forgetPrincipleOpenings(tx, input.profileId, input.targetId);
  }
  /* YES TO "IS THIS YOU?" (founder, 2026-12-26; principle-proposal.ts). A
     sentence the system wrote counts as a principle from the moment the
     person says it is theirs, and not before: "held since" starts here.
     Only a proposed row is touched, so a yes to a principle they already
     hold changes nothing about when they came to hold it. */
  if (row && input.targetType === "principle" && input.value === "true") {
    const now = new Date();
    const confirmed = await tx
      .update(principles)
      .set({ heldSince: now, updatedAt: now })
      .where(
        and(eq(principles.id, input.targetId), eq(principles.profileId, input.profileId), principleProposed()),
      ).returning({ id: principles.id });
    if (confirmed.length) await contestOnConfirmation(tx, input.profileId, input.targetId, now);
  }
  /* A verdict on a statement used to also wake every room it stood in
     (`refresh_group_top_of_mind`). The room engine retired on 2026-10-17;
     the personal refresh below is the whole of what feedback asks for.

     WHICH VERDICTS ASK FOR A READING (the whole journey's walk, 2026-12-26;
     "the world never moves unless the user moved it"). Every verdict used
     to ask for a manual refresh, and a manual refresh always rewrites: a
     yes or a no to a PRINCIPLE replaced the line on the home screen, though
     the reading reads no verdict on a principle. Now:
       a principle         asks for nothing here. What the verdict needs is
                           done above, in this transaction (contested at a
                           no; held-since and the contest check at a yes).
       a signal            asks for a reading now: the reading is written
                           from signals, and the person just judged one.
       a line, no or       asks for a reading now: they moved it, so it is
       "not quite"         rewritten (with their words, when they gave any).
       a line, yes         joins the day's refresh (`signals_changed`): the
                           line HOLDS (`acceptedLeadHold`), so nothing has
                           to be written now, and the job is still queued in
                           this transaction so the next reading reads the yes. */
  if (row && target.profileId === input.profileId && input.targetType !== 'principle') {
    const holds = input.targetType === 'top_of_mind_entry' && input.value === 'true' && !input.correctionText?.trim();
    await enqueueTopOfMindRefresh(input.profileId, holds ? 'signals_changed' : 'manual', tx);
  }
  return row ? serializeFeedback(row) : null;
}

export async function listFeedbackForProfile(
  db: WakaDb,
  input: ListFeedbackInput,
): Promise<FeedbackRecord[]> {
  const filters = [eq(feedback.profileId, input.profileId)];
  if (input.targetType) filters.push(eq(feedback.targetType, input.targetType));
  if (input.targetId) filters.push(eq(feedback.targetId, input.targetId));

  const rows = await db
    .select()
    .from(feedback)
    .where(and(...filters))
    .orderBy(desc(feedback.createdAt))
    .limit(input.limit);

  return rows.map(serializeFeedback);
}

/** Is the caller asking for entry state rather than filing a verdict? */
function asksForEntryState(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const value = (body as { value?: unknown }).value;
  return (
    typeof value === "string" && (ENTRY_STATE_VALUES as readonly string[]).includes(value)
  );
}

export function createFeedbackRoutes(
  deps: FeedbackRouteDependencies = {},
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const createFeedback = deps.createFeedback ?? createFeedbackForProfile;
  const listFeedback = deps.listFeedback ?? listFeedbackForProfile;

  routes.use("*", deps.authMiddleware ?? requireAuth);

  routes.post("/", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Request body must be valid JSON" }, 400);
    }

    if (asksForEntryState(rawBody)) {
      return c.json({ error: ENTRY_STATE_MESSAGE }, 400);
    }

    const parsed = createFeedbackRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          error: "Invalid feedback payload",
          details: validationDetails(parsed.error),
        },
        400,
      );
    }

    const session = c.get("session");
    /**
     * WHOSE VERDICT THIS IS.
     *
     * An account's agent keeps its own things and is read for its own
     * claims, so a person standing on their agent's wall is answering a
     * sentence about the AGENT. Filed under the session's own profile that
     * verdict is about a signal the session does not own, and
     * `targetBelongsToProfile` rejects it — correctly, and with an error
     * that makes it look like the claim was broken rather than the stance.
     *
     * So the same scope resolution every read route uses, asked for WRITE.
     * It is not a widening: `profileAccessError` already decides who may act
     * as whom, a profile in another account answers exactly like one that
     * does not exist, and an agent session reaching for its human is still
     * refused. This route simply stops being the one place that could not
     * ask the question.
     */
    const scope = await resolveProfileScope(
      getDatabase(),
      session,
      parsed.data.profile,
      "write",
      deps.loadProfile ?? loadProfileTarget,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    let row: FeedbackRecord | null;
    try { row = await createFeedback(getDatabase(), {
      profileId: scope.profileId,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      value: parsed.data.value,
      ...(parsed.data.targetRevision ? { targetRevision: parsed.data.targetRevision } : {}),
      ...(parsed.data.correctionText
        ? { correctionText: parsed.data.correctionText }
        : {}),
    }); } catch (error) {
      const code = (error as { code?: string; cause?: { code?: string } }).code
        ?? (error as { cause?: { code?: string } }).cause?.code;
      if (error instanceof FeedbackTargetChangedError || code === '55P03' || code === '40P01') {
        return c.json({ error: 'This wording changed or is being updated. Read it again before responding.', code: 'feedback_target_changed' }, 409);
      }
      throw error;
    }

    if (!row) {
      return c.json({ error: "Feedback target not found" }, 404);
    }

    return c.json({ feedback: row }, 201);
  });

  routes.use("/:id/novelty", humanSessionsOnly);
  routes.put("/:id/novelty", async (c) => {
    /* ON THEIR OWN PRINCIPLE, ASKED EVERYWHERE (lead's ruling, 2026-12-27,
       goal principles-find-people phase 3). "I knew this / I hadn't seen
       this" after a Yes on a principle is the owner's answer about their own
       sentence and reaches no other person, so it does not wait for the
       cohort flag. Every other target stays a cohort question (ruling 5):
       with the flag off, any verdict that is not on a principle is the same
       404 as an unknown id. */
    const principleOnly = !(deps.cohortsAvailable ?? cohortsAvailable)();
    const id = c.req.param("id");
    if (!z.string().uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: "Request body must be valid JSON" }, 400); }
    const body = noveltySchema.safeParse(raw);
    if (!body.success) return c.json({ error: "Invalid novelty", details: validationDetails(body.error) }, 400);
    const row = await setFeedbackNovelty(getDatabase(), { feedbackId: id, profileId: c.get("session").profile.id, novelty: body.data.novelty, principleOnly });
    return row ? c.json({ feedback: row }) : c.json({ error: "Not found" }, 404);
  });

  routes.get("/", async (c) => {
    const parsedQuery = listFeedbackQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        {
          error: "Invalid feedback query",
          details: validationDetails(parsedQuery.error),
        },
        400,
      );
    }

    const session = c.get("session");
    const rows = await listFeedback(getDatabase(), {
      profileId: session.profile.id,
      ...(parsedQuery.data.targetType ? { targetType: parsedQuery.data.targetType } : {}),
      ...(parsedQuery.data.targetId ? { targetId: parsedQuery.data.targetId } : {}),
      limit: parsedQuery.data.limit ?? DEFAULT_FEEDBACK_LIMIT,
    });

    return c.json({ feedback: rows });
  });

  return routes;
}

export const feedbackRoutes = createFeedbackRoutes();
