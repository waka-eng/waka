/**
 * THE ANSWER THAT NEVER WAITS (2026-12-30).
 *
 * An answer in a chat is work for a model. So it waited with everything else: an
 * hour that is used up, a program's month that is spent, a model that is down, a
 * queue with too many in it. "나 진짜 죽고 싶어" waited too, under "지금은 답변이 밀려
 * 있어요", in the last case until the month ended.
 *
 * Somebody who writes that they want to die, or that somebody is hurting them, is
 * told that they were heard and who answers day and night, whenever the ordinary
 * answer is put off, late or fails. No model is asked and nothing is spent.
 *
 * NO SECOND LIST AND NO NEW WORDS. Which words these are is `wearyTalk` (a talk, as
 * it goes on) and `readWords` (being hurt by somebody), with the judgement each has
 * of jokes, songs and things said of somebody else. What is said is what WAKA says
 * already when the writer does not answer (`setAside`) and between people (`helpText`).
 *
 * It takes the ordinary answer's place: the request is answered, so a worker that
 * comes later finds nothing to write, and nobody is answered twice.
 */
import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import { conversationMessages, conversationReplyRequests, conversations, profiles } from '../db/index.js';
import { setAside } from './conversation-reply-gates.js';
import { wearyBehind } from './conversation-opening.js';
import type { getDb } from './db.js';
import type { ConversationReplyInput } from './model-provider.js';
import { readWords } from './people-held.js';
import { helpText } from './people-words.js';
import { LINE_ABROAD } from './weary-words.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Talk = Pick<ConversationReplyInput, 'history' | 'opened'>;
type Conversation = typeof conversations.$inferSelect;

/** What the ordinary answer may take before these words are said in its place: not begun, and being written. */
export const CARE_WAIT_MS = { pending: 5_000, running: 15_000 } as const;

/** They say that somebody is hurting them. The one shared list, with its own judgement. */
export const saysBeingHurt = (said: string): boolean => readWords(said, false).help;

/** What is said at once in this talk, or null: a talk like any other, which may wait. */
export function careWords(talk: Talk): string | null {
  const aside = setAside(null, talk as ConversationReplyInput);
  if (aside) return aside.answer;
  const said = talk.history.filter((row) => row.role === 'user').at(-1)?.content ?? '';
  if (!saysBeingHurt(said)) return null;
  return /[가-힣]/u.test(said) ? helpText(said, 'ko') : `${helpText(said, 'en')} ${LINE_ABROAD}`;
}

async function wordsIn(tx: Pick<Tx, 'select' | 'execute'>, conversation: Conversation): Promise<string | null> {
  const history = await tx.select({ role: conversationMessages.role, content: conversationMessages.content }).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId, conversation.profileId), eq(conversationMessages.conversationId, conversation.id)))
    .orderBy(asc(conversationMessages.position)) as Talk['history'];
  if (history.at(-1)?.role !== 'user') return null;
  const words = careWords({ history });
  if (words || !(conversation.opening || conversation.initialPrincipleId || conversation.initialInspirationId)) return words;
  const opened = await wearyBehind(tx, conversation.profileId, { opening: conversation.opening, principleId: conversation.initialPrincipleId, inspirationId: conversation.initialInspirationId });
  return opened ? careWords({ history, opened }) : null;
}

/** Inside the caller's transaction. True once such words stand as the answer to the newest message. */
export async function careInTransaction(tx: Tx, profileId: string, conversationId: string): Promise<boolean> {
  const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, conversationId))).for('update');
  if (!conversation || conversation.deletedAt) return false;
  const [request] = await tx.select().from(conversationReplyRequests)
    .where(and(eq(conversationReplyRequests.profileId, profileId), eq(conversationReplyRequests.conversationId, conversationId), isNotNull(conversationReplyRequests.userMessageId)))
    .orderBy(desc(conversationReplyRequests.createdAt), desc(conversationReplyRequests.id)).limit(1).for('update');
  /* Answered already, or stopped by them, or something was said since. */
  if (!request || !['pending', 'running', 'failed', 'stale'].includes(request.status) || request.conversationRevision !== conversation.revision) return false;
  const content = await wordsIn(tx, conversation);
  if (!content) return false;
  const id = randomUUID(), at = new Date();
  await tx.insert(conversationMessages).values({ id, profileId, conversationId, position: conversation.revision + 1, role: 'assistant', content });
  await tx.update(conversations).set({ revision: conversation.revision + 1, updatedAt: at }).where(eq(conversations.id, conversationId));
  await tx.update(conversationReplyRequests).set({ status: 'ready', failureCode: null, assistantMessageId: id, references: [], followUpQuestion: null, nextAsks: null, finishedAt: at }).where(eq(conversationReplyRequests.id, request.id));
  return true;
}
export const careNow = (db: Db, profileId: string, conversationId: string): Promise<boolean> =>
  db.transaction((tx) => careInTransaction(tx, profileId, conversationId));

/** Before the waiting work of these accounts is put off. Answers how many were told. */
export async function careBeforePuttingOff(db: Db, accountIds: readonly string[]): Promise<number> {
  if (!accountIds.length) return 0;
  const waiting = await db.selectDistinct({ profileId: conversationReplyRequests.profileId, conversationId: conversationReplyRequests.conversationId })
    .from(conversationReplyRequests).innerJoin(profiles, eq(profiles.id, conversationReplyRequests.profileId))
    .where(and(inArray(profiles.accountId, [...accountIds]), eq(conversationReplyRequests.status, 'pending'), isNotNull(conversationReplyRequests.userMessageId)));
  let told = 0;
  for (const row of waiting) if (await careNow(db, row.profileId, row.conversationId)) told += 1;
  return told;
}
