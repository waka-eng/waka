/**
 * The deleted shelf — GET /deleted, POST /deleted/:id/restore,
 * DELETE /deleted/:id.
 *
 * What a person deleted stays here for thirty days (`DELETED_KEEP_DAYS`).
 * The copy is written by DELETE /:id in the same transaction as the delete;
 * see db/schema-deleted.ts for why it is a shelf beside the archive rather
 * than a flag inside it.
 *
 * Browser sessions only. The shelf is the person looking at what they threw
 * away, and an agent or a keeper key on disk has no business reading it or
 * bringing things back.
 */
import { and, asc, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";

import { attachments, deletedInspirations, harvestCandidates, inspirationRevisions, inspirations, reflections } from "../db/index.js";
import { onceMore } from "../lib/while-busy.js";
import { getDb } from "../lib/db.js";
import { carriedBack, deletedShelfCutoff, deletedShelfGoneAt, originsBack, sweepDeletedShelf } from "../lib/deleted-shelf.js";
import { humanSessionsOnly, type AuthEnv } from "../lib/middleware.js";
import { requestSignalDerivation } from "../lib/inspiration-derivation-requests.js";
import { enqueueEnrichAttachment, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { resolveTargetProfile } from "./inspirations-tenancy.js";
import { sweepAttachmentObjects } from "../lib/attachment-sweep.js";
import { unreferencedAttachmentKeys } from "../lib/conversation-attachments.js";
import { profileQuerySchema, uuidSchema } from "./inspirations-validation.js";

// Old copies predate attachment retention; their restore still reports the loss.
const ATTACHMENT_KINDS = new Set(["image", "audio", "link", "mixed"]);

/** Trash is read a page at a time, as the archive is, on from the last row's own time and id (2026-12-29): past two
 * hundred the rest could not be seen, and nothing said there was more. */
const SHELF_PAGE = 200;
function heardShelfPlace(raw: string): { at: string; id: string } | null {
  const [, at, id] = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z)\|([0-9a-f-]{36})$/.exec(Buffer.from(raw.slice(0, 200), "base64url").toString("utf8")) ?? [];
  return at && id && uuidSchema.safeParse(id).success && !Number.isNaN(Date.parse(at)) ? { at, id } : null;
}

export function registerDeletedRoutes(routes: Hono<AuthEnv>, getDatabase: typeof getDb, now: () => Date = () => new Date()): void {
  routes.get("/deleted", humanSessionsOnly, async (c) => {
    c.header("Cache-Control", "private, no-store");
    const db = getDatabase();
    const { cursor, ...asked } = c.req.query();
    const query = profileQuerySchema.safeParse(asked);
    if (!query.success) return c.json({ error: "Invalid profile" }, 400);
    const after = cursor === undefined ? null : heardShelfPlace(cursor);
    if (cursor !== undefined && !after) return c.json({ error: "Invalid cursor" }, 400);
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const profileId = target.profileId;
    await sweepDeletedShelf(db, now(), profileId);
    const rows = await db.select({ id: deletedInspirations.id, text: deletedInspirations.text, kind: deletedInspirations.kind,
      hadPhoto: deletedInspirations.hadPhoto, attachmentCount: sql<number>`jsonb_array_length(${deletedInspirations.attachments})`,
      attachmentName: sql<string | null>`${deletedInspirations.attachments}->0->>'name'`, keptAt: deletedInspirations.keptAt, deletedAt: deletedInspirations.deletedAt,
      place: sql<string>`to_char(${deletedInspirations.deletedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` })
      .from(deletedInspirations).where(and(eq(deletedInspirations.profileId, profileId), after ? sql`(${deletedInspirations.deletedAt} < ${after.at}::timestamptz OR (${deletedInspirations.deletedAt} = ${after.at}::timestamptz AND ${deletedInspirations.id} > ${after.id}::uuid))` : undefined))
      .orderBy(desc(deletedInspirations.deletedAt), asc(deletedInspirations.id)).limit(SHELF_PAGE + 1);
    /* One more than a page is asked for, so "there is more" is said only when there is. */
    const last = rows.length > SHELF_PAGE ? rows[SHELF_PAGE - 1]! : null;
    return c.json({
      deleted: rows.slice(0, SHELF_PAGE).map((row) => ({
        id: row.id,
        text: row.text,
        kind: row.kind,
        hadPhoto: row.hadPhoto,
        attachmentCount: row.attachmentCount,
        attachmentName: row.attachmentName,
        keptAt: row.keptAt.toISOString(),
        deletedAt: row.deletedAt.toISOString(),
        goneAt: deletedShelfGoneAt(row.deletedAt).toISOString(),
      })),
      ...(last ? { nextCursor: Buffer.from(`${last.place}|${last.id}`, "utf8").toString("base64url") } : {}),
    });
  });

  /* BACK. An ordinary save under the same id and the original date, then
     the reading runs again, unless it was left out of memory. Its place in a
     cohort does not come back: that is theirs to choose again. Pressing it twice finds it already back. */
  routes.post("/deleted/:id/restore", humanSessionsOnly, async (c) => {
    c.header("Cache-Control", "private, no-store");
    const id = uuidSchema.safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const db = getDatabase();
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid profile" }, 400);
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const profileId = target.profileId;
    const at = now();
    const restored = await onceMore(() => db.transaction(async (tx) => {
      /* Past its month a copy is gone, whether or not the list was read. */
      const [copy] = await tx.select().from(deletedInspirations)
        .where(and(eq(deletedInspirations.id, id.data), eq(deletedInspirations.profileId, profileId),
          gte(deletedInspirations.deletedAt, deletedShelfCutoff(at)))).for("update");
      if (!copy) {
        const [already] = await tx.select({ id: inspirations.id }).from(inspirations)
          .where(and(eq(inspirations.id, id.data), eq(inspirations.profileId, profileId)));
        return already ? { state: "already" as const, notRestored: [] } : null;
      }
      const missingAttachments = copy.hadPhoto && copy.attachments.length === 0;
      const kind = missingAttachments && copy.kind && ATTACHMENT_KINDS.has(copy.kind) ? "note" as const : copy.kind;
      await tx.insert(inspirations).values({ id: copy.id, profileId, text: copy.text, kind, category: copy.category,
        source: copy.source, visibility: copy.visibility, createdAt: copy.keptAt, updatedAt: at,
        /* What they left out of WAKA's memory comes back left out, and an answer with the question it answered. */
        prompt: copy.prompt, memoryExcludedAt: copy.memoryExcludedAt, ...await carriedBack(tx, copy) });
      if (copy.attachments.length) await tx.insert(attachments).values(copy.attachments.map(item => ({
        ...item, profileId, inspirationId: copy.id, conversationId: null, messageId: null, stagedMessageId: null,
        createdAt: new Date(item.createdAt), updatedAt: new Date(item.updatedAt),
        enrichmentUpdatedAt: item.enrichmentUpdatedAt ? new Date(item.enrichmentUpdatedAt) : null,
        transcriptCorrectedAt: item.transcriptCorrectedAt ? new Date(item.transcriptCorrectedAt) : null,
        enrichmentRetryWindowAt: item.enrichmentRetryWindowAt ? new Date(item.enrichmentRetryWindowAt) : null,
      })));
      /* Left out of memory: nothing of it is read, now or because it came back. */
      if (!copy.memoryExcludedAt) for (const item of copy.attachments) {
        if (item.enrichmentStatus === 'pending' || item.enrichmentStatus === null && item.type !== 'file') {
          await enqueueEnrichAttachment(profileId, item.id, copy.id, tx);
        }
      }
      /* THE REVISION FENCE DOES NOT RESTART. The insert trigger starts a
         fresh revision row at 1, and anything still holding (id, revision)
         from before the delete — a queued job, a snapshot — would match it
         again. Advance beyond the saved floors, independently of clocks.
         Epoch milliseconds remain a fallback for legacy copies whose old
         revisions were not retained; they cannot establish an exact floor. */
      await tx.update(inspirationRevisions).set({
        personalRevision: sql`GREATEST(${inspirationRevisions.personalRevision}, ${at.getTime()}::bigint, ${copy.personalRevision + 1n}::bigint)`,
        publicRevision: sql`GREATEST(${inspirationRevisions.publicRevision}, ${at.getTime()}::bigint, ${copy.publicRevision + 1n}::bigint)`,
      }).where(and(eq(inspirationRevisions.profileId, profileId), eq(inspirationRevisions.inspirationId, copy.id)));
      if (copy.reflections.length) {
        await tx.insert(reflections).values(copy.reflections.map((reflection, index) => ({ profileId, inspirationId: copy.id,
          question: reflection.question, answer: reflection.answer, skipped: reflection.skipped,
          createdAt: reflection.answeredAt ? new Date(reflection.answeredAt) : new Date(at.getTime() + index) })));
      }
      await originsBack(tx, copy);
      /* A save that a harvest candidate became is that candidate's again:
         its link emptied when the save was deleted, and its hash was held
         while the copy waited here (`lapseHarvest`), so the same sentence
         is not proposed beside the save it already is. */
      await tx.update(harvestCandidates).set({ inspirationId: copy.id })
        .where(and(eq(harvestCandidates.profileId, profileId), eq(harvestCandidates.status, "kept"), isNull(harvestCandidates.inspirationId),
          sql`${harvestCandidates.context}->>'keptAs' = ${copy.id}::text`));
      await tx.delete(deletedInspirations).where(eq(deletedInspirations.id, copy.id));
      if (!copy.memoryExcludedAt) await requestSignalDerivation({ profileId, inspirationId: copy.id, reason: "created" }, tx);
      return { state: "restored" as const, notRestored: missingAttachments ? ["attachments"] : [] };
    }));
    if (!restored) return c.json({ error: "Nothing to bring back" }, 404);
    if (restored.state === "restored") await wakeCommittedBackgroundJobs();
    return c.json({ id: id.data, notRestored: restored.notRestored }, 200);
  });

  /* GONE FOR GOOD, before the thirty days are up. */
  routes.delete("/deleted/:id", humanSessionsOnly, async (c) => {
    const id = uuidSchema.safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const db = getDatabase();
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid profile" }, 400);
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const profileId = target.profileId;
    const removed = await db.delete(deletedInspirations)
      .where(and(eq(deletedInspirations.id, id.data), eq(deletedInspirations.profileId, profileId)))
      .returning({ id: deletedInspirations.id, attachments: deletedInspirations.attachments });
    await sweepAttachmentObjects(await unreferencedAttachmentKeys(db, removed.flatMap(row => row.attachments.flatMap(item => item.s3Key ? [item.s3Key] : []))));
    return removed.length ? c.json({ id: id.data }, 200) : c.json({ error: "Not on the deleted shelf" }, 404);
  });
}
