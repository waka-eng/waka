import { and, desc, eq, sql } from 'drizzle-orm';
import { conversationMessages, conversations } from '../db/index.js';
import { tooTender } from './asked-before-gates.js';
import { CONVERSATION_LIMITS } from './conversation-context.js';
import { listedConversation } from './conversation-stands.js';
import type { getDb } from './db.js';
import { HURT_HELP } from './hurt-help.js';
import { talkNotTender } from './tender.js';
import { askedWhich, FIRST_119, LINE_109, LINE_ABROAD } from './weary-words.js';

/** The numbers WAKA gives when somebody may be in danger, as its own lines have them. */
const HELP_NUMBER = new RegExp(`(?<!\\d)(?:${[...new Set([LINE_109, LINE_ABROAD, FIRST_119, HURT_HELP.ko].join(' ').match(/\d+/gu))].join('|')})(?!\\d)`, 'u');
/** WAKA asked which it is, or said who answers day and night. A reply's kind is not stored, its words are. */
export const tookCare = (reply: string): boolean => askedWhich(reply) || HELP_NUMBER.test(reply);

/**
 * THE TALK WAKA MAY ASK TO GO ON WITH (2026-12-29): the one they last said
 * something in, and when. Nothing in it is quoted: what it was about is theirs
 * to open.
 *
 * AFTER A HARD TALK, NONE. When anything they said in it was of dying, of being
 * worn out or of a loss (`tooTender`), or WAKA answered it as such where no word of
 * theirs gave it away (`tookCare`), or it was begun on something WAKA leaves alone
 * (`tender.ts`), WAKA does not bring it up, and does not
 * reach past it for an older one. It stays where every chat is. The words are the
 * second net: nothing is lifted here even when they miss.
 */
export async function lastTalk(db: Pick<ReturnType<typeof getDb>, 'select'>, profileId: string): Promise<{ id: string; at: string } | null> {
  const [chat] = await db.select({ id: conversations.id, revision: conversations.revision, liftable: talkNotTender(profileId) }).from(conversations)
    .where(and(listedConversation(profileId), sql`EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user')`))
    .orderBy(desc(conversations.updatedAt), desc(conversations.id)).limit(1);
  /* A full one cannot be gone on with. */
  if (!chat?.liftable || chat.revision >= CONVERSATION_LIMITS.messages - 1) return null;
  const said = await db.select({ role: conversationMessages.role, content: conversationMessages.content, at: conversationMessages.createdAt }).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.conversationId, chat.id))).orderBy(desc(conversationMessages.position)).limit(CONVERSATION_LIMITS.messages);
  const newest = said.find(row => row.role === 'user');
  if (!newest || said.some(row => row.role === 'user' ? tooTender(row.content) : tookCare(row.content))) return null;
  return { id: chat.id, at: new Date(newest.at).toISOString() };
}
