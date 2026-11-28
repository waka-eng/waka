/**
 * GET /api/inspirations/:id/reaction — the creature's line back to a save.
 *
 * Read only: the save itself enqueued the work (`enqueueSaveReaction`), so
 * the web never asks for a model call, it only looks for the line.
 *
 *   ready       the line, and the recent saves it connected with
 *   processing  the job is still queued or running
 *   none        there is no line and none is coming: the bubble keeps "Saved"
 */
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { backgroundJobs, inspirations } from "../db/index.js";
import type { getDb } from "../lib/db.js";
import type { AuthEnv } from "../lib/middleware.js";
import { readSaveReaction } from "../lib/save-reactions.js";
import { resolveTargetProfile } from "./inspirations-tenancy.js";
import { profileQuerySchema, uuidSchema } from "./inspirations-validation.js";

export function registerReactionRoutes(routes: Hono<AuthEnv>, getDatabase: typeof getDb): void {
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
    const [save] = await db.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, target.profileId), eq(inspirations.id, id))).limit(1);
    if (!save) return c.json({ error: "Inspiration not found" }, 404);
    const reaction = await readSaveReaction(db, target.profileId, id);
    if (reaction) return c.json({ phase: "ready" as const, line: reaction.line, connectsTo: reaction.connectsTo }, 200);
    const [job] = await db.select({ status: backgroundJobs.status }).from(backgroundJobs)
      .where(and(eq(backgroundJobs.profileId, target.profileId), eq(backgroundJobs.idempotencyKey, `react_to_save:${target.profileId}:${id}`))).limit(1);
    return c.json({ phase: job && (job.status === "pending" || job.status === "running") ? "processing" as const : "none" as const }, 200);
  });
}
