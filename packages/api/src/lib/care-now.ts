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

import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';

import { conversationMessages, conversationReplyRequests, conversations } from '../db/index.js';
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

async function wordsIn(tx: Pick<Db, 'select' | 'execute'>, conversation: Conversation): Promise<string | null> {
  const history = await tx.select({ role: conversationMessages.role, content: conversationMessages.content }).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId, conversation.profileId), eq(conversationMessages.conversationId, conversation.id)))
    .orderBy(asc(conversationMessages.position)) as Talk['history'];
  if (history.at(-1)?.role !== 'user') return null;
  const words = careWords({ history });
  if (words || !(conversation.opening || conversation.initialPrincipleId || conversation.initialInspirationId)) return words;
  const opened = await wearyBehind(tx, conversation.profileId, { opening: conversation.opening, principleId: conversation.initialPrincipleId, inspirationId: conversation.initialInspirationId });
  return opened ? careWords({ history, opened }) : null;
}

/** Inside the caller's transaction. `stopped`: they just pressed Stop, which means "do not go on answering" and
    not "do not tell me where help is" (2026-12-30). True once such words stand as the answer to the newest message. */
export async function careInTransaction(tx: Tx, profileId: string, conversationId: string, stopped = false): Promise<boolean> {
  const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, conversationId))).for('update');
  if (!conversation || conversation.deletedAt) return false;
  const [request] = await tx.select().from(conversationReplyRequests)
    .where(and(eq(conversationReplyRequests.profileId, profileId), eq(conversationReplyRequests.conversationId, conversationId), isNotNull(conversationReplyRequests.userMessageId)))
    .orderBy(desc(conversationReplyRequests.createdAt), desc(conversationReplyRequests.id)).limit(1).for('update');
  /* Answered already, or something was said since. Stopped before: only in the press itself (`stopped`). */
  if (!request || !['pending', 'running', 'failed', 'stale', ...(stopped ? ['stopped'] : [])].includes(request.status) || request.conversationRevision !== conversation.revision) return false;
  const content = await wordsIn(tx, conversation);
  if (!content) return false;
  const id = randomUUID(), at = new Date();
  await tx.insert(conversationMessages).values({ id, profileId, conversationId, position: conversation.revision + 1, role: 'assistant', content });
  await tx.update(conversations).set({ revision: conversation.revision + 1, updatedAt: at }).where(eq(conversations.id, conversationId));
  await tx.update(conversationReplyRequests).set({ status: 'ready', failureCode: null, assistantMessageId: id, references: [], followUpQuestion: null, nextAsks: null, finishedAt: at }).where(eq(conversationReplyRequests.id, request.id));
  return true;
}
/** Heard first, by a read that holds nobody up: a page asks this every second of a waiting chat. */
export async function careNow(db: Db, profileId: string, conversationId: string): Promise<boolean> {
  const [conversation] = await db.select().from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, conversationId)));
  if (!conversation || conversation.deletedAt || !await wordsIn(db, conversation)) return false;
  return db.transaction((tx) => careInTransaction(tx, profileId, conversationId));
}

/** What a talk is told apart by: the last of it, longer than such words are minded for (`MINDED`, `weary-words.ts`). */
const LAST_OF_A_TALK = 24;
/**
 * Before the waiting work of these accounts is put off. Answers how many were told.
 *
 * ONE READ FOR EVERYBODY (review, 2026-12-30). At a whole program's ceiling this comes by at
 * every put-off, and a transaction for each waiting chat made 450 of them for each save of a
 * classmate, while the queue stood still. The last of every chat is read at once and heard here,
 * and only one that is owed these words is written to. Only what is due now is about to be put off:
 * a chat put off before was read then. A chat opened on such a save, with nothing of it in what they
 * wrote since, is met when its page asks (`readConversationReplyState`).
 */
export async function careBeforePuttingOff(db: Db, accountIds: readonly string[], now: Date): Promise<number> {
  if (!accountIds.length) return 0;
  const waiting = await db.execute<{ profile_id: string; conversation_id: string; history: Talk['history'] }>(sql`
    SELECT request.profile_id, request.conversation_id, talk.history
      FROM conversation_reply_requests request
      JOIN profiles owner ON owner.id = request.profile_id
      JOIN background_jobs job ON job.id = request.job_id AND job.profile_id = request.profile_id
      CROSS JOIN LATERAL (
        SELECT json_agg(json_build_object('role', last.role, 'content', last.content) ORDER BY last.position) AS history
          FROM (SELECT role, content, position FROM conversation_messages
                 WHERE profile_id = request.profile_id AND conversation_id = request.conversation_id
                 ORDER BY position DESC LIMIT ${LAST_OF_A_TALK}) last
      ) talk
     WHERE owner.account_id IN (${sql.join(accountIds.map((id) => sql`${id}::uuid`), sql`, `)})
       AND request.status = 'pending' AND request.user_message_id IS NOT NULL
       AND job.status = 'pending' AND job.run_after <= ${now.toISOString()}::timestamptz`);
  let told = 0;
  for (const row of waiting) if (row.history && careWords({ history: row.history }) && await careNow(db, row.profile_id, row.conversation_id)) told += 1;
  return told;
}
