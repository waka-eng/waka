/**
 * GET /api/inspirations/:id/reaction — the creature's line back to a save.
 *
 * Read only: the save itself enqueued the work (`enqueueSaveReaction`), so
 * the web never asks for a model call, it only looks for the line.
 *
 *   ready       the line, and the recent saves it connected with
 *   pending     a line may still come: its job is queued or running, or
 *               something of the save is still being read (the line is
 *               asked for when that read lands)
 *   none        no line is coming: the job ended without one, or there is
 *               nothing to ask from. The bubble stops waiting.
 *
 * A ready line may carry `ask`: one question with two or three one-press
 * options, while it is open. POST /:id/reaction/answer {pick} answers it.
 */
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";
import { backgroundJobs, inspirations, reflections, saveReactions } from "../db/index.js";
import { requestSignalDerivation } from "../lib/inspiration-derivation-requests.js";
import { saveReactionJobKey, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import type { getDb } from "../lib/db.js";
import type { AuthEnv } from "../lib/middleware.js";
import { markReactionAnswered, markReactionSaid, pickedAnswer, readSaveReaction, readUnsaidReaction } from "../lib/save-reactions.js";
import { reflectionSelection, serializeReflection } from "./inspirations-serialization.js";
import { resolveTargetProfile } from "./inspirations-tenancy.js";
import { profileQuerySchema, uuidSchema } from "./inspirations-validation.js";

export function registerReactionRoutes(routes: Hono<AuthEnv>, getDatabase: typeof getDb): void {
  /* A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28): home
     asks for the newest one not yet said, says it once, and marks it. */
  routes.get("/reactions/unsaid", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const row = await readUnsaidReaction(db, target.profileId);
    return c.json({ reaction: row ? { inspirationId: row.inspirationId, line: row.line, text: row.text, connectsTo: row.connectsTo, ask: row.ask } : null }, 200);
  });

  routes.post("/:id/reaction/said", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    return c.json({ said: await markReactionSaid(db, target.profileId, idCheck.data.toLowerCase()) }, 200);
  });

  /* ONE PRESS ANSWERS THE QUESTION (founder, 2026-12-06). The pick becomes
     the save's reflection and the reading runs again; the question closes.
     Answering twice, or a pick that was never offered, changes nothing. */
  routes.post("/:id/reaction/answer", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    let rawBody: unknown;
    try { rawBody = await c.req.json(); }
    catch { return c.json({ error: "Request body must be valid JSON" }, 400); }
    const body = z.object({ pick: z.number().int().min(0).max(2) }).strict().safeParse(rawBody);
    if (!body.success) return c.json({ error: "A pick is required" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    const answered = await db.transaction(async (tx) => {
      const [row] = await tx.select({ question: saveReactions.question, options: saveReactions.options, answeredAt: saveReactions.answeredAt })
        .from(saveReactions).where(and(eq(saveReactions.profileId, target.profileId), eq(saveReactions.inspirationId, id))).for('update').limit(1);
      const open = row?.question && !row.answeredAt ? { question: row.question, options: row.options } : null;
      const picked = pickedAnswer(open, body.data.pick);
      if (!picked) return null;
      const [reflection] = await tx.insert(reflections).values({ profileId: target.profileId, inspirationId: id,
        question: picked.question, answer: picked.answer, skipped: false }).returning(reflectionSelection);
      if (!reflection) throw new Error('Failed to keep the answer');
      await markReactionAnswered(tx, target.profileId, id);
      const processing = await requestSignalDerivation({ profileId: target.profileId, inspirationId: id, reason: "edited" }, tx);
      return { reflection: serializeReflection(reflection), processing: processing.receipt };
    });
    if (!answered) return c.json({ error: "Nothing open to answer" }, 409);
    await wakeCommittedBackgroundJobs();
    return c.json(answered, 201);
  });

  routes.get("/:id/reaction", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    const [save] = await db.select({ id: inspirations.id, source: inspirations.source, excluded: inspirations.memoryExcludedAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, target.profileId), eq(inspirations.id, id))).limit(1);
    if (!save) return c.json({ error: "Inspiration not found" }, 404);
    const reaction = await readSaveReaction(db, target.profileId, id);
    if (reaction) return c.json({ phase: "ready" as const, line: reaction.line, connectsTo: reaction.connectsTo, ask: reaction.ask }, 200);
    const [job] = await db.select({ status: backgroundJobs.status }).from(backgroundJobs)
      .where(and(eq(backgroundJobs.profileId, target.profileId), eq(backgroundJobs.idempotencyKey, saveReactionJobKey(target.profileId, id)))).limit(1);
    /* The save decided at save time whether it gets a line: no job means
       none is coming. A job waiting for its read is still pending. */
    return c.json({ phase: job && (job.status === "pending" || job.status === "running") ? "pending" as const : "none" as const }, 200);
  });
}
