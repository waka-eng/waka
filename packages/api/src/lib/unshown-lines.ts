/** WHAT HOME DOES NOT SAY, NOBODY ELSE SAYS (founder, 2026-12-30; `old-form.ts`).
 *
 * Whoever says a line of the live reading asks `unshownLiveLines`: the public page, the
 * questions written ahead, what a chat is given to go by, a line held out for others. */
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { hiddenLineIds, type LineForHiding } from './hidden-lines.js';
import { notBehind } from './old-form.js';
import { personalEntryReadable } from './personal-output.js';
import { together } from './together.js';
import { lineIsTheirs } from './untrue-lines.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'execute'>;

/** The ids, of these lines of a reading, that are not shown behind another. One question, asked only when a wording could be one of these. */
export async function notBehindIds(db: Db, profileId: string, rows: readonly LineForHiding[]): Promise<ReadonlySet<string>> {
  const may = rows.filter(row => row.lockedAt === null && row.pinnedAt === null && row.dismissedAt === null && notBehind(row.body));
  if (!may.length) return new Set();
  return new Set((await db.select({ id: topOfMindEntries.id }).from(topOfMindEntries)
    .where(and(inArray(topOfMindEntries.id, may.map(row => row.id)), sql`NOT ${lineIsTheirs(profileId)}`))).map(row => row.id));
}

/** `ids` without the reading's own first line, which keeps its place. `rows`: those that are said, in their order. */
export function butTheFirst(rows: ReadonlyArray<{ id: string; body: string; pinnedAt: Date | null }>, ids: ReadonlySet<string>): ReadonlySet<string> {
  const states = rows.filter(row => !asksOrOffers(row.body)), first = states.find(row => row.pinnedAt) ?? states[0];
  return new Set([...ids].filter(id => id !== first?.id));
}

/** The lines of the live reading that home does not say: hidden everywhere, or said the old way behind the first. */
export async function unshownLiveLines(db: Db, profileId: string, now = new Date()): Promise<Array<{ id: string; body: string; /** Hidden everywhere (`hidden-lines.ts`), not only behind. */ hidden: boolean }>> {
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt,
    readable: sql<boolean>`${personalEntryReadable(profileId)}` }).from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt))).orderBy(asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id));
  const [hidden, old] = await together(() => hiddenLineIds(db, profileId, rows, now), () => notBehindIds(db, profileId, rows));
  const behind = butTheFirst(rows.filter(row => row.readable && !hidden.has(row.id)), old);
  return rows.filter(row => hidden.has(row.id) || behind.has(row.id)).map(({ id, body }) => ({ id, body, hidden: hidden.has(id) }));
}
