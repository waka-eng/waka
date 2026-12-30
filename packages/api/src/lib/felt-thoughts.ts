/**
 * WHAT THEY FELT AT EACH THOUGHT, READ (`line-reactions.ts` writes it, and says why it is
 * by the words). A line of a reading, a pattern or a guess: whichever it was given to, it
 * is of the words, so one said again as another of the three is the same thought.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgSelect } from 'drizzle-orm/pg-core';

import { placeFor, type LineReaction } from '../../../web/src/lib/line-reactions.js';
import { hunches, lineReactions, signals, topOfMindEntries } from '../db/index.js';
import type { getDb } from './db.js';
import { triedToday } from './tried-today.js';

type Reader = Pick<ReturnType<typeof getDb>, 'select'>;

/** The newest looked at: more than a year of thoughts. */
const REACTIONS_READ = 400;

export interface GivenReaction extends LineReaction { of: 'line' | 'pattern' | 'guess'; id: string }

/** The words of what a reaction was given to. */
export const feltWords = sql<string>`coalesce(${topOfMindEntries.body}, ${signals.statement}, ${hunches.body})`;
export const withWhatWasFelt = <T extends PgSelect>(query: T) => query.leftJoin(topOfMindEntries, eq(topOfMindEntries.id, lineReactions.entryId))
  .leftJoin(signals, eq(signals.id, lineReactions.signalId)).leftJoin(hunches, eq(hunches.id, lineReactions.hunchId));

/** Each of theirs by the words it was given to, the newest first. */
export async function readLineReactions(db: Reader, profileId: string): Promise<ReadonlyMap<string, GivenReaction>> {
  const rows = await withWhatWasFelt(db.select({ body: feltWords, entryId: lineReactions.entryId, signalId: lineReactions.signalId, hunchId: lineReactions.hunchId, kind: lineReactions.kind, at: lineReactions.createdAt, days: lineReactions.days })
    .from(lineReactions).$dynamic())
    /* A yes or a no they have answered over since, by any other way, is not how they feel now. */
    .where(and(eq(lineReactions.profileId, profileId), sql`${lineReactions.bodyRevision} = coalesce(${topOfMindEntries.bodyRevision}, ${signals.statementRevision}, 1)`,
      sql`NOT EXISTS (SELECT 1 FROM feedback mine JOIN feedback since ON since.profile_id = mine.profile_id AND since.target_type = mine.target_type AND (since.created_at, since.id) > (mine.created_at, mine.id)
      JOIN top_of_mind_entries judged ON judged.id = since.target_id AND judged.body = "top_of_mind_entries"."body" WHERE mine.id = "line_reactions"."feedback_id")`,
      sql`NOT EXISTS (SELECT 1 FROM feedback mine JOIN feedback since ON since.profile_id = mine.profile_id AND since.target_type = 'signal' AND since.target_id = "line_reactions"."signal_id" AND (since.created_at, since.id) > (mine.created_at, mine.id)
      WHERE mine.id = "line_reactions"."feedback_id")`))
    .orderBy(desc(lineReactions.createdAt), desc(lineReactions.id)).limit(REACTIONS_READ);
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!latest.has(row.body)) latest.set(row.body, row);
  const tried = await triedToday(db, profileId, [...latest.values()].filter(row => row.kind === 'try'));
  return new Map([...latest].map(([body, row]) => [body, { ...(row.entryId ? { of: 'line' as const, id: row.entryId } : row.signalId ? { of: 'pattern' as const, id: row.signalId } : { of: 'guess' as const, id: row.hunchId! }),
    kind: row.kind, at: row.at.toISOString(), days: row.days, ...(tried.has(body) ? { tried: tried.get(body)! } : {}) }]));
}
/** What home and any page is told of it. */
export const asFelt = ({ kind, at, days, tried }: LineReaction): LineReaction => ({ kind, at, days, ...(tried ? { tried } : {}) });

/** The thoughts a reaction may put first on some day now beginning or ending somewhere, though the
    reading no longer holds them. Which day it is only their device knows, so home decides. */
export function keptByReaction(reactions: ReadonlyMap<string, GivenReaction>, of: GivenReaction['of'], now = new Date()): string[] {
  const days = [-1, 0, 1].map(off => new Date(now.getTime() + off * 86_400_000).toISOString().slice(0, 10));
  return [...reactions.values()].filter(row => row.of === of && days.some(day => ['stays', 'back'].includes(placeFor(row, day, now.getTime()) ?? ''))).map(row => row.id);
}
