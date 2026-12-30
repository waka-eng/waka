/**
 * WHAT THEY FELT AT EACH THOUGHT, READ (`line-reactions.ts` writes it, and says why it is
 * by the words). Whatever kind of line it was given to, it is of the words, so one said
 * again as another kind is the same thought. A memo of theirs is itself (`feltSave`).
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgSelect } from 'drizzle-orm/pg-core';

import { placeFor, type LineReaction } from '../../../web/src/lib/line-reactions.js';
import { askedBeforeAvailable } from './asked-before-flag.js';
import { hunches, lineReactions, principles, saveReactions, signals, tonightLines, topOfMindEntries } from '../db/index.js';
import type { getDb } from './db.js';
import { triedToday } from './tried-today.js';

type Reader = Pick<ReturnType<typeof getDb>, 'select'>;

/** The newest looked at: more than a year of thoughts. */
const REACTIONS_READ = 400;

export type FeltKind = 'line' | 'pattern' | 'guess' | 'thought' | 'save' | 'principle' | 'asked' | 'night';
export interface GivenReaction extends LineReaction { of: FeltKind; id: string }

/** Of an old question that was answered. Behind its flag (`asked-before-flag.ts`): off, its table is not looked at, and a face at one is of nothing. */
const answeredBy = (what: 'sentence' | 'inspiration_id') => askedBeforeAvailable() ? sql`(SELECT told.${sql.identifier(what)}::text FROM asked_before told WHERE told.profile_id = ${lineReactions.profileId} AND told.entry_id = ${lineReactions.askedEntryId})` : sql`NULL::text`;
/** The words of what a reaction was given to. */
export const feltWords = () => sql<string>`coalesce(${topOfMindEntries.body}, ${signals.statement}, ${hunches.body}, ${saveReactions.line}, 'save:' || ${lineReactions.saveId}::text, ${principles.statement}, ${answeredBy('sentence')}, ${tonightLines.body})`;
export const withWhatWasFelt = <T extends PgSelect>(query: T) => query.leftJoin(topOfMindEntries, eq(topOfMindEntries.id, lineReactions.entryId))
  .leftJoin(signals, eq(signals.id, lineReactions.signalId)).leftJoin(hunches, eq(hunches.id, lineReactions.hunchId))
  .leftJoin(saveReactions, and(eq(saveReactions.profileId, lineReactions.profileId), eq(saveReactions.inspirationId, lineReactions.thoughtId)))
  .leftJoin(principles, eq(principles.id, lineReactions.principleId))
  .leftJoin(tonightLines, eq(tonightLines.id, lineReactions.nightId));

/** Each of theirs by the words it was given to, the newest first. */
export async function readLineReactions(db: Reader, profileId: string): Promise<ReadonlyMap<string, GivenReaction>> {
  const rows = await withWhatWasFelt(db.select({ body: feltWords(), saidTo: lineReactions.saidTo, thoughtId: lineReactions.thoughtId, saveId: lineReactions.saveId, principleId: lineReactions.principleId, askedEntryId: lineReactions.askedEntryId, nightId: lineReactions.nightId, entryId: lineReactions.entryId, signalId: lineReactions.signalId, hunchId: lineReactions.hunchId, kind: lineReactions.kind, at: lineReactions.createdAt, days: lineReactions.days,
    on: sql<string | null>`coalesce(${lineReactions.thoughtId}::text, ${lineReactions.saveId}::text, ${lineReactions.principleId}::text, ${answeredBy('inspiration_id')}, ${tonightLines.inspirationIds}[1]::text)` })
    .from(lineReactions).$dynamic())
    /* A yes or a no they have answered over since, by any other way, is not how they feel now. */
    .where(and(eq(lineReactions.profileId, profileId), sql`${lineReactions.bodyRevision} = coalesce(${topOfMindEntries.bodyRevision}, ${signals.statementRevision}, ${principles.statementRevision}, 1)`,
      sql`NOT EXISTS (SELECT 1 FROM feedback mine JOIN feedback since ON since.profile_id = mine.profile_id AND since.target_type = mine.target_type AND (since.created_at, since.id) > (mine.created_at, mine.id)
      JOIN top_of_mind_entries judged ON judged.id = since.target_id AND judged.body = "top_of_mind_entries"."body" WHERE mine.id = "line_reactions"."feedback_id")`,
      sql`NOT EXISTS (SELECT 1 FROM feedback mine JOIN feedback since ON since.profile_id = mine.profile_id AND since.target_id = coalesce("line_reactions"."signal_id", "line_reactions"."principle_id") AND (since.created_at, since.id) > (mine.created_at, mine.id)
      WHERE mine.id = "line_reactions"."feedback_id")`))
    .orderBy(desc(lineReactions.createdAt), desc(lineReactions.id)).limit(REACTIONS_READ);
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (row.body !== null && !latest.has(row.body)) latest.set(row.body, row);
  const tried = await triedToday(db, profileId, [...latest.values()].filter(row => row.kind === 'try'));
  return new Map([...latest].map(([body, row]) => [body, { ...whatOf(row),
    kind: row.kind, at: row.at.toISOString(), days: row.days, ...(row.saidTo ? { to: row.saidTo } : {}), ...(tried.has(body) ? { tried: tried.get(body)! } : {}) }]));
}
const whatOf = (row: Record<'entryId' | 'signalId' | 'hunchId' | 'thoughtId' | 'saveId' | 'principleId' | 'askedEntryId' | 'nightId', string | null>): { of: FeltKind; id: string } => {
  const all: Array<[FeltKind, string | null]> = [['line', row.entryId], ['pattern', row.signalId], ['guess', row.hunchId], ['thought', row.thoughtId], ['save', row.saveId], ['principle', row.principleId], ['asked', row.askedEntryId], ['night', row.nightId]];
  const [of, id] = all.find(one => one[1] !== null)!;
  return { of, id: id! };
};
/** What home and any page is told of it. */
export const asFelt = ({ kind, at, days, to, tried }: LineReaction): LineReaction => ({ kind, at, days, ...(to ? { to } : {}), ...(tried ? { tried } : {}) });

/** The thoughts a reaction may put first on some day now beginning or ending somewhere, though the
    reading no longer holds them. Which day it is only their device knows, so home decides. */
export function keptByReaction(reactions: ReadonlyMap<string, GivenReaction>, of: GivenReaction['of'], now = new Date()): string[] {
  const days = [-1, 0, 1].map(off => new Date(now.getTime() + off * 86_400_000).toISOString().slice(0, 10));
  return [...reactions.values()].filter(row => row.of === of && days.some(day => ['stays', 'back'].includes(placeFor(row, day, now.getTime()) ?? ''))).map(row => row.id);
}
