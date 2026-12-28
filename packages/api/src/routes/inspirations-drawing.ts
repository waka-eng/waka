/**
 * WHAT WAKA DREW OF AN OPENED INSPIRATION (founder, 2026-12-28).
 *
 *   POST /api/inspirations/:id/drawing        it was opened. Answers with the
 *     drawing, or puts the one job that makes it on the queue (once, however
 *     often it is opened), or says there is none.
 *   GET  /api/inspirations/:id/drawing        looks again; asks for nothing.
 *   POST /api/inspirations/:id/drawing/seen   it has drawn itself once.
 *
 *   ready     the drawing: a spec in words, one sentence, one question
 *   drawing   its job is queued or running
 *   none      there is none, and none is coming
 *
 * Only the person, at the app, on their own profile: an agent's session, a
 * keeper key and a guest are told there is none, and another person's id is
 * the 404 any id not theirs is. No model is called here.
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { attachments, backgroundJobs, inspirations } from '../db/index.js';
import type { getDb } from '../lib/db.js';
import type { AuthEnv } from '../lib/middleware.js';
import { enqueueSaveDrawing, saveDrawingJobKey, wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { drawingsBegun, forgetSaveDrawing, markDrawingSeen, picturesAvailable, readSaveDrawing, SAVE_DRAWINGS_PER_DAY } from '../lib/save-drawings.js';
import { uuidSchema } from './inspirations-validation.js';

export function registerDrawingRoutes(routes: Hono<AuthEnv>, getDatabase: () => ReturnType<typeof getDb>) {
  const look = async (c: Context<AuthEnv>, opened: boolean) => {
    c.header('Cache-Control', 'private, no-store');
    const read = uuidSchema.safeParse(c.req.param('id'));
    if (!read.success) return c.json({ error: 'Invalid inspiration id' }, 400);
    const session = c.get('session'), profileId = session.profile.id, id = read.data.toLowerCase(), db = getDatabase(), none = { phase: 'none' as const };
    const [save] = await db.select({ source: inspirations.source, excluded: inspirations.memoryExcludedAt }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, id))).limit(1);
    if (!save) return c.json({ error: 'Inspiration not found' }, 404);
    if (!picturesAvailable() || session.guest || session.keyScoped || session.profile.type !== 'human' || save.source !== 'app' || save.excluded) return c.json(none, 200);
    const stored = await readSaveDrawing(db, profileId, id);
    if (stored.state === 'ready') return c.json({ phase: 'ready' as const, drawing: stored.drawing }, 200);
    if (stored.state === 'nothing') return c.json(none, 200);
    const [job] = await db.select({ status: backgroundJobs.status }).from(backgroundJobs).where(and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.idempotencyKey, saveDrawingJobKey(profileId, id)))).limit(1);
    const waiting = job?.status === 'pending' || job?.status === 'running';
    if (waiting) return c.json({ phase: 'drawing' as const }, 200);
    if (!opened) return c.json(none, 200);
    /* Something of it is still being read: it is drawn from all of it, the next time. */
    const [reading] = await db.select({ id: attachments.id }).from(attachments).where(and(eq(attachments.profileId, profileId), eq(attachments.inspirationId, id), eq(attachments.enrichmentStatus, 'pending'))).limit(1);
    if (reading || await drawingsBegun(db, profileId) >= SAVE_DRAWINGS_PER_DAY) return c.json(none, 200);
    const asked = await db.transaction(async tx => {
      /* Still theirs and in memory at the moment it is asked for. */
      const [held] = await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, id), isNull(inspirations.memoryExcludedAt))).for('share');
      if (!held) return false;
      if (stored.state === 'gone') await forgetSaveDrawing(tx, profileId, id);
      await enqueueSaveDrawing(profileId, id, tx);
      return true;
    });
    if (!asked) return c.json(none, 200);
    await wakeCommittedBackgroundJobs();
    return c.json({ phase: 'drawing' as const }, 200);
  };
  routes.post('/:id/drawing', c => look(c, true));
  routes.get('/:id/drawing', c => look(c, false));
  routes.post('/:id/drawing/seen', async c => {
    c.header('Cache-Control', 'private, no-store');
    const read = uuidSchema.safeParse(c.req.param('id')), session = c.get('session');
    if (!read.success) return c.json({ error: 'Invalid inspiration id' }, 400);
    return c.json({ seen: session.guest || session.keyScoped ? false : await markDrawingSeen(getDatabase(), session.profile.id, read.data.toLowerCase()) }, 200);
  });
}
