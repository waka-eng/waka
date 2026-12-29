import { and, desc, eq, sql } from 'drizzle-orm';
import { conversationMessages, conversations } from '../db/index.js';
import { tooTender } from './asked-before-gates.js';
import { CONVERSATION_LIMITS } from './conversation-context.js';
import { listedConversation } from './conversation-stands.js';
import type { getDb } from './db.js';

/**
 * THE TALK WAKA MAY ASK TO GO ON WITH (2026-12-29): the one they last said
 * something in, and when. Nothing in it is quoted: what it was about is theirs
 * to open.
 *
 * AFTER A HARD TALK, NONE. When anything they said in it was of dying, of being
 * worn out or of a loss (`tooTender`), WAKA does not bring it up, and does not
 * reach past it for an older one. It stays where every chat is. The words are the
 * second net: nothing is lifted here even when they miss.
 */
export async function lastTalk(db: Pick<ReturnType<typeof getDb>, 'select'>, profileId: string): Promise<{ id: string; at: string } | null> {
  const theirs = and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.role, 'user'));
  const [chat] = await db.select({ id: conversations.id, revision: conversations.revision }).from(conversations)
    .where(and(listedConversation(profileId), sql`EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user')`))
    .orderBy(desc(conversations.updatedAt), desc(conversations.id)).limit(1);
  /* A full one cannot be gone on with. */
  if (!chat || chat.revision >= CONVERSATION_LIMITS.messages - 1) return null;
  const said = await db.select({ content: conversationMessages.content, at: conversationMessages.createdAt }).from(conversationMessages)
    .where(and(theirs, eq(conversationMessages.conversationId, chat.id))).orderBy(desc(conversationMessages.position)).limit(CONVERSATION_LIMITS.messages);
  if (!said[0] || said.some(row => tooTender(row.content))) return null;
  return { id: chat.id, at: new Date(said[0].at).toISOString() };
}
