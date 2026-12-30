/**
 * THE TALK 🔥 BEGAN ON A THOUGHT, AND WHAT THEY CHOSE IN IT (`web/src/lib/tried-today.ts`),
 * read from the chats there are: nothing is stored for it. The same words, begun after the
 * press, and not one they deleted. Only a press of today or yesterday is looked for: whose
 * today it is, is decided on their own phone.
 */
import { and, desc, gte, inArray, sql } from 'drizzle-orm';

import { whatTheyChose, type TriedToday } from '../../../web/src/lib/tried-today.js';
import { conversations } from '../db/index.js';
import { openingSubjectHash } from './chat-openings.js';
import { listedConversation } from './conversation-stands.js';
import type { getDb } from './db.js';
import { talkNotTender } from './tender.js';

const RECENT_MS = 48 * 3_600_000;
/** The press and the talk can reach the server the other way round. */
const TOGETHER_MS = 10_000;
/** Of a talk's own words, how many are looked through for what they chose. */
const LOOKED_THROUGH = 12;

export async function triedToday(db: Pick<ReturnType<typeof getDb>, 'select'>, profileId: string, tried: ReadonlyArray<{ body: string; at: Date; /** What else a chat on it is filed under: the memo or the principle it is about. */ on?: string | null }>, now = new Date()): Promise<ReadonlyMap<string, TriedToday>> {
  const found = new Map<string, TriedToday>(), recent = tried.filter(row => now.getTime() - row.at.getTime() < RECENT_MS);
  if (!recent.length) return found;
  /* A guess and a pattern are filed as a guess, a line as a line. */
  const hashes = ({ body, on }: { body: string; on?: string | null }) => [openingSubjectHash('top_of_mind_entry', '', body), openingSubjectHash('hunch', '', body), ...(on ? [openingSubjectHash('inspiration', on, ''), openingSubjectHash('principle', on, body)] : [])];
  const since = new Date(Math.min(...recent.map(row => row.at.getTime())) - TOGETHER_MS);
  const rows = await db.select({ id: conversations.id, hash: conversations.subjectHash, at: conversations.createdAt, sayable: talkNotTender(profileId),
    said: sql<string[]>`ARRAY(SELECT left(m.content, 400) FROM conversation_messages m WHERE m.profile_id = ${profileId}::uuid AND m.conversation_id = "conversations"."id" AND m.role = 'user' ORDER BY m.position LIMIT ${LOOKED_THROUGH})` })
    .from(conversations).where(and(listedConversation(profileId), gte(conversations.createdAt, since), inArray(conversations.subjectHash, recent.flatMap(hashes))))
    .orderBy(desc(conversations.createdAt), desc(conversations.id)).limit(40);
  for (const { body, at, on } of recent) for (const row of rows) {
    if (found.has(body) || !hashes({ body, on }).includes(row.hash ?? '') || row.at.getTime() < at.getTime() - TOGETHER_MS) continue;
    const chose = whatTheyChose(row.said);
    /* Begun on something WAKA leaves alone (`tender.ts`), it leads to the talk and says none of it, as one that turned hard. */
    if (chose) found.set(body, { id: row.id, said: row.sayable ? chose.said : null });
  }
  return found;
}
