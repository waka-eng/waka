/**
 * A WAKA REPLY, SEEN AS A PICTURE (founder, 2026-12-28).
 *
 *   POST /api/conversations/:id/messages/:messageId/drawing        they asked
 *     to see it. Answers with the picture, or puts the one job that makes it
 *     on the queue (once, however often it is pressed), or says there is none.
 *   GET  .../drawing        looks again; asks for nothing.
 *   POST .../drawing/seen   it has drawn itself once.
 *
 *   ready     the picture: a spec in words, one sentence, one question
 *   drawing   its job is queued or running
 *   none      there is none, and none is coming
 *   failed    the writer did not answer: it may be asked for again
 *
 * Registered under `conversations.ts`, whose middleware has already turned
 * away agents, keeper keys and guests. These answer only the person, about
 * their own chat: with an agent's profile chosen there is none. Another
 * person's id is the 404 any id not theirs is. No model is called here.
 */
import { and, eq, isNull } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { backgroundJobs, conversationMessages, conversations } from '../db/index.js';
import { forgetTalkDrawing, markTalkDrawingSeen, mayDrawReply, readTalkDrawing } from '../lib/conversation-drawings.js';
import type { getDb } from '../lib/db.js';
import type { AuthEnv } from '../lib/middleware.js';
import { enqueueTalkDrawing, talkDrawingJobKey, wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { drawingsBegun, picturesAvailable, SAVE_DRAWINGS_PER_DAY } from '../lib/save-drawings.js';

type Env = AuthEnv & { Variables: { conversationProfileId: string } };
const uuid = z.string().uuid().transform(value => value.toLowerCase());

export function registerConversationDrawingRoutes(routes: Hono<Env>, getDatabase: () => ReturnType<typeof getDb>) {
  /** The chat and the reply these ids name, when both are this person's own. */
  const named = async (c: Context<Env>) => {
    const id = uuid.safeParse(c.req.param('id')), messageId = uuid.safeParse(c.req.param('messageId')), session = c.get('session'), profileId = c.get('conversationProfileId');
    if (!id.success || !messageId.success) return { answer: c.json({ error: 'Invalid message id' }, 400) };
    const [reply] = await getDatabase().select({ id: conversationMessages.id }).from(conversationMessages).innerJoin(conversations, and(eq(conversations.profileId, conversationMessages.profileId), eq(conversations.id, conversationMessages.conversationId)))
      .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.conversationId, id.data), eq(conversationMessages.id, messageId.data), eq(conversationMessages.role, 'assistant'), isNull(conversations.deletedAt))).limit(1);
    if (!reply) return { answer: c.json({ error: 'Message not found' }, 404) };
    if (!picturesAvailable() || session.guest || session.keyScoped || session.profile.type !== 'human' || profileId !== session.profile.id) return { answer: c.json({ phase: 'none' as const }, 200) };
    return { id: id.data, messageId: messageId.data, profileId };
  };
  const look = async (c: Context<Env>, pressed: boolean) => {
    const of = await named(c);
    if ('answer' in of) return of.answer;
    const { id, messageId, profileId } = of, db = getDatabase(), none = { phase: 'none' as const };
    const stored = await readTalkDrawing(db, profileId, id, messageId);
    if (stored.state === 'ready') return c.json({ phase: 'ready' as const, drawing: stored.drawing }, 200);
    if (stored.state === 'nothing') return c.json(none, 200);
    const [job] = await db.select({ status: backgroundJobs.status }).from(backgroundJobs).where(and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.idempotencyKey, talkDrawingJobKey(profileId, messageId)))).limit(1);
    if (job?.status === 'pending' || job?.status === 'running') return c.json({ phase: 'drawing' as const }, 200);
    /* Its job ran and left no row: the writer did not answer. */
    if (!pressed) return c.json({ phase: job ? 'failed' as const : 'none' as const }, 200);
    if (await drawingsBegun(db, profileId) >= SAVE_DRAWINGS_PER_DAY || !await mayDrawReply(db, profileId, id, messageId)) return c.json(none, 200);
    const asked = await db.transaction(async tx => {
      /* The chat still stands at the moment it is asked for. */
      const [held] = await tx.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, id), isNull(conversations.deletedAt))).for('share');
      if (!held) return false;
      if (stored.state === 'gone') await forgetTalkDrawing(tx, profileId, id, messageId);
      await enqueueTalkDrawing(profileId, id, messageId, tx);
      return true;
    });
    if (!asked) return c.json(none, 200);
    await wakeCommittedBackgroundJobs();
    return c.json({ phase: 'drawing' as const }, 200);
  };
  routes.post('/:id/messages/:messageId/drawing', c => look(c, true));
  routes.get('/:id/messages/:messageId/drawing', c => look(c, false));
  routes.post('/:id/messages/:messageId/drawing/seen', async c => {
    const of = await named(c);
    return 'answer' in of ? of.answer : c.json({ seen: await markTalkDrawingSeen(getDatabase(), of.profileId, of.id, of.messageId) }, 200);
  });
}
