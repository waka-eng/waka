/**
 * WHETHER A PROFILE HAS A CHAT THAT STILL STANDS (2026-12-26).
 *
 * Home stopped drawing the round Chat with nothing saved, and it makes no
 * read at rest that knows about chats: a person with nothing saved and an
 * earlier chat could reach it only by typing a question first. So the reads
 * home already makes carry this one fact (`GET /api/auth/me`), and the
 * delete of a chat answers with it, so the web never asks for it on its own.
 *
 * "STANDS" IS WHAT "PAST CHATS" LISTS, and the list reads the same
 * predicate (`listedConversation`), so the door is never drawn onto an
 * empty list: not deleted, and not a chat that holds only an opening
 * question nobody has answered.
 *
 * ONE ROW AT MOST, by the owner index (`conversations_owner_updated_idx`
 * leads with `profile_id`); every inner probe is scoped to the same profile.
 */
import {and,eq,isNull,sql,type SQL} from 'drizzle-orm';
import {conversations} from '../db/index.js';
import type {getDb} from './db.js';
type WakaDb=ReturnType<typeof getDb>;

/** A chat the list offers. Scoped to `profileId` on every table it reads. */
export function listedConversation(profileId:string):SQL{
  return and(eq(conversations.profileId,profileId),isNull(conversations.deletedAt),
    /* A chat that holds only WAKA's opening question, which nobody has
       answered yet, is not a past chat (2026-12-26). */
    sql`(NOT EXISTS(SELECT 1 FROM conversation_reply_requests r WHERE r.profile_id=${profileId}::uuid AND r.conversation_id=${conversations.id} AND r.user_message_id IS NULL)
      OR EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user'))`)!;
}

export async function profileHasStandingChat(db:Pick<WakaDb,'select'>,profileId:string):Promise<boolean>{
  const rows=await db.select({id:conversations.id}).from(conversations).where(listedConversation(profileId)).limit(1);
  return rows.length>0;
}
