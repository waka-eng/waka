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
  feedbackTargetTypeValues,
  feedbackValueValues,
  type FeedbackTargetType,
} from "../db/index.js";
import { cohortsAvailable } from "../lib/cohorts.js";
import { getDb } from "../lib/db.js";
import { FeedbackTargetChangedError, persistFeedback, serializeFeedback, type CreateFeedbackInput, type FeedbackRecord } from "../lib/feedback-write.js";
import { humanSessionsOnly, requireAuth, type AuthEnv } from "../lib/middleware.js";
import { loadProfileTarget, resolveProfileScope } from "./signals.js";
import { wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { validationDetails } from "../lib/validation.js";

type WakaDb = ReturnType<typeof getDb>;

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

export async function createFeedbackForProfile(
  db: WakaDb,
  input: CreateFeedbackInput,
): Promise<FeedbackRecord | null> {
  const result = await db.transaction((tx) => persistFeedback(tx, input));
  if (result) await wakeCommittedBackgroundJobs();
  return result;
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
