/**
 * ═══ WHAT THEY FELT AT A THOUGHT, AND WHAT IT CHANGES (founder, 2026-12-29: "user
 * should be able to react to these top of minds"; "so reacting is so easy") ═══
 *
 * One press gives it, the same press takes it away, and whatever it did goes with it.
 * What each of the five does is written once, in `web/src/lib/line-reactions.ts`.
 *
 * NO SECOND RULE BESIDE THE ONES THERE ARE. "That is me" is filed as the yes every line
 * takes, and "no" as the no every line takes (`feedback`), so the hold, the writer, the
 * refused list and every reader of them know it without being told. The answer's id is
 * kept, and taking the reaction back deletes that answer alone: what they said of the
 * line before it, or have said since, stands.
 *
 * BY ITS WORDS. A reading that writes nothing new carries a line forward as a new row, so
 * a line said again is the same line, and its reaction is found by the words it was
 * given to. Rewritten since, it was given to other words and is not shown.
 *
 * ONLY THIS PERSON'S: every read and write is by one profile id, and the table is held
 * to it by the database.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import { placeFor, type LineReaction, type LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { feedback, lineReactions, topOfMindEntries, topOfMinds } from '../db/index.js';
import { persistFeedback } from '../routes/feedback.js';
import { chargeReaction } from './chat-rate-limit.js';
import type { getDb } from './db.js';
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from './queue.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Reader = Pick<Db, 'select'>;

/** The newest looked at: more than a year of thoughts. */
const REACTIONS_READ = 400;
/** The most days kept of one: more than any of them is counted to. */
const DAYS_KEPT = 12;
const ANSWERS: Partial<Record<LineReactionKind, 'true' | 'not_true'>> = { me: 'true', no: 'not_true' };

export interface GivenReaction extends LineReaction { entryId: string }

const given = eq(lineReactions.bodyRevision, topOfMindEntries.bodyRevision);

/** Each of theirs by the words it was given to, the newest first. */
export async function readLineReactions(db: Reader, profileId: string): Promise<ReadonlyMap<string, GivenReaction>> {
  const rows = await db.select({ body: topOfMindEntries.body, entryId: lineReactions.entryId, kind: lineReactions.kind, at: lineReactions.createdAt, days: lineReactions.days })
    .from(lineReactions).innerJoin(topOfMindEntries, and(eq(topOfMindEntries.id, lineReactions.entryId), given))
    /* A yes or a no they have answered over since, by any other way, is not how they feel now. */
    .where(and(eq(lineReactions.profileId, profileId), sql`NOT EXISTS (SELECT 1 FROM feedback mine JOIN feedback since ON since.profile_id = mine.profile_id AND since.target_type = mine.target_type AND (since.created_at, since.id) > (mine.created_at, mine.id)
      JOIN top_of_mind_entries judged ON judged.id = since.target_id AND judged.body = "top_of_mind_entries"."body" WHERE mine.id = "line_reactions"."feedback_id")`))
    .orderBy(desc(lineReactions.createdAt), desc(lineReactions.id)).limit(REACTIONS_READ);
  const all = new Map<string, GivenReaction>();
  for (const row of rows) if (!all.has(row.body)) all.set(row.body, { entryId: row.entryId, kind: row.kind, at: row.at.toISOString(), days: row.days });
  return all;
}

/** The lines a reaction may put first on some day now beginning or ending somewhere, though the
    reading no longer holds them. Which day it is only their device knows, so home decides. */
export function keptByReaction(reactions: ReadonlyMap<string, GivenReaction>, now = new Date()): string[] {
  const days = [-1, 0, 1].map(off => new Date(now.getTime() + off * 86_400_000).toISOString().slice(0, 10));
  return [...reactions.values()].filter(row => days.some(day => ['stays', 'back'].includes(placeFor(row, day, now.getTime()) ?? ''))).map(row => row.entryId);
}

export type ReactionResult = { status: 'kept'; reaction: LineReaction | null } | { status: 'missing' | 'changed' };

/** Gives a line this reaction, in the place of any other; null takes it back. */
export async function setLineReaction(db: Db, input: { accountId: string; profileId: string; entryId: string;
  /** The words that were in front of them. */
  line: string; kind: LineReactionKind | null;
  /** The days it already stood first on the device that asks. */
  days?: readonly string[] }): Promise<ReactionResult> {
  const { profileId, kind } = input;
  const result = await db.transaction(async (tx): Promise<ReactionResult & { woke?: boolean }> => {
    /* One press at a time for one person: two devices pressing at once end on one reaction, not two. */
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`line-reaction:${profileId}`}, 0))`);
    const [line] = await tx.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, revision: topOfMindEntries.bodyRevision, readingId: topOfMindEntries.topOfMindId })
      .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
      .where(and(eq(topOfMindEntries.id, input.entryId), eq(topOfMinds.profileId, profileId))).limit(1);
    if (!line) return { status: 'missing' };
    if (line.body !== input.line) return { status: 'changed' };
    const before = await standing(tx, profileId, line.body);
    /* Pressed twice on a slow line, or here and there: it is given once. */
    if (before[0]?.kind === kind && before.length === 1) return { status: 'kept', reaction: { kind: before[0].kind, at: before[0].at.toISOString(), days: before[0].days } };
    if (!before.length && !kind) return { status: 'kept', reaction: null };
    await chargeReaction(tx, input.accountId);
    const answers = before.flatMap(row => row.feedbackId ?? []);
    if (before.length) await tx.delete(lineReactions).where(and(eq(lineReactions.profileId, profileId), inArray(lineReactions.id, before.map(row => row.id))));
    if (answers.length) await tx.delete(feedback).where(and(eq(feedback.profileId, profileId), inArray(feedback.id, answers)));
    const value = kind ? ANSWERS[kind] : undefined;
    const answer = value ? await persistFeedback(tx, { profileId, targetType: 'top_of_mind_entry', targetId: line.id, value }) : null;
    /* What the next reading read as an answer is one no longer. */
    if (answers.length && !answer) await enqueueTopOfMindRefresh(profileId, 'signals_changed', tx);
    const woke = Boolean(answer || answers.length);
    if (!kind) return { status: 'kept', reaction: null, woke };
    const [row] = await tx.insert(lineReactions).values({ profileId, topOfMindId: line.readingId, entryId: line.id, bodyRevision: line.revision, kind, feedbackId: answer?.id ?? null,
      days: kind === 'moved' ? [...new Set(input.days ?? [])].sort().slice(-DAYS_KEPT) : [] }).returning();
    return { status: 'kept', reaction: { kind, at: row!.createdAt.toISOString(), days: row!.days }, woke };
  });
  if ('woke' in result && result.woke) await wakeCommittedBackgroundJobs();
  return result.status === 'kept' ? { status: 'kept', reaction: result.reaction } : result;
}

/** What stands on these words now, in whichever reading it was given. */
const standing = (tx: Tx, profileId: string, body: string) => tx.select({ id: lineReactions.id, kind: lineReactions.kind, feedbackId: lineReactions.feedbackId, at: lineReactions.createdAt, days: lineReactions.days })
  .from(lineReactions).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, lineReactions.entryId))
  .where(and(eq(lineReactions.profileId, profileId), eq(topOfMindEntries.body, body))).orderBy(desc(lineReactions.createdAt), desc(lineReactions.id));

/** It stood first on this day of theirs. Said once a day by each device; a day already known is not added. */
export async function keepReactionDay(db: Pick<Db, 'update'>, profileId: string, entryId: string, day: string): Promise<boolean> {
  const rows = await db.update(lineReactions).set({ days: sql`array_append(${lineReactions.days}, ${day}::text)` })
    .where(and(eq(lineReactions.profileId, profileId), inArray(lineReactions.kind, ['moved', 'think']),
      sql`NOT ${day}::text = ANY(${lineReactions.days}) AND cardinality(${lineReactions.days}) < ${DAYS_KEPT}`,
      sql`(SELECT held.body FROM top_of_mind_entries held WHERE held.id = ${lineReactions.entryId})
        = (SELECT asked.body FROM top_of_mind_entries asked JOIN top_of_minds reading ON reading.id = asked.top_of_mind_id WHERE asked.id = ${entryId}::uuid AND reading.profile_id = ${profileId}::uuid)`))
    .returning({ id: lineReactions.id });
  return rows.length > 0;
}
