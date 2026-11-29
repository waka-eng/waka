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
 */
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { attachments, backgroundJobs, inspirations } from "../db/index.js";
import { saveReactionJobKey } from "../lib/queue.js";
import type { getDb } from "../lib/db.js";
import type { AuthEnv } from "../lib/middleware.js";
import { markReactionSaid, readSaveReaction, readUnsaidReaction } from "../lib/save-reactions.js";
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
    return c.json({ reaction: row ? { inspirationId: row.inspirationId, line: row.line, text: row.text } : null }, 200);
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
    if (reaction) return c.json({ phase: "ready" as const, line: reaction.line, connectsTo: reaction.connectsTo }, 200);
    const [job] = await db.select({ status: backgroundJobs.status }).from(backgroundJobs)
      .where(and(eq(backgroundJobs.profileId, target.profileId), eq(backgroundJobs.idempotencyKey, saveReactionJobKey(target.profileId, id)))).limit(1);
    if (job) return c.json({ phase: job.status === "pending" || job.status === "running" ? "pending" as const : "none" as const }, 200);
    /* No job yet: one is still coming only while something of the save is
       being read (its line is asked for when that read lands). */
    const [reading] = save.source === "app" && !save.excluded ? await db.select({ id: attachments.id }).from(attachments)
      .where(and(eq(attachments.profileId, target.profileId), eq(attachments.inspirationId, id), eq(attachments.enrichmentStatus, "pending"))).limit(1) : [];
    return c.json({ phase: reading ? "pending" as const : "none" as const }, 200);
  });
}
