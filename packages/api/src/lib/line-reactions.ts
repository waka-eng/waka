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
 * EVERY THOUGHT HOME SHOWS (2026-12-30), BY THE SAME PRESS: a line of a reading, a pattern
 * said in the first line's place, the early guess. The id in the address says which. A
 * pattern takes the yes and the no it always took. A guess has none in `feedback`: its yes
 * is filed on the pattern under it, and its no is read here by `said-no.ts`. What moved
 * them of either stands as a line would, over a newer guess and into the first readings.
 *
 * ONLY THIS PERSON'S: every read and write is by one profile id, and the table is held
 * to it by the database.
 */
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';

import type { LineReaction, LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { feedback, hunches, lineReactions, signals, topOfMindEntries, topOfMinds } from '../db/index.js';
import { chargeReaction } from './chat-rate-limit.js';
import type { getDb } from './db.js';
import { feltWords, withWhatWasFelt } from './felt-thoughts.js';
import { persistFeedback } from './feedback-write.js';
import { signalsBehind } from './hunches.js';
import { enqueueHunchAfterCorrection, enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from './queue.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** The most days kept of one: more than any of them is counted to. */
const DAYS_KEPT = 12;
const ANSWERS: Partial<Record<LineReactionKind, 'true' | 'not_true'>> = { me: 'true', no: 'not_true' };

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
    const line = await thoughtOf(tx, profileId, input.entryId);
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
    /* A yes to a guess is a yes to the pattern under it, as "Yes" under a guess always was; one, so that taking it back takes all of it. */
    const target = line.of !== 'guess' ? { targetType: line.of === 'line' ? 'top_of_mind_entry' as const : 'signal' as const, targetId: line.id }
      : value === 'true' ? (await signalsBehind(tx, profileId, line.saveIds)).slice(0, 1).map(id => ({ targetType: 'signal' as const, targetId: id }))[0] : undefined;
    const answer = value && target ? await persistFeedback(tx, { profileId, ...target, value }) : null;
    /* What the next reading read as an answer is one no longer. */
    if (answers.length && !answer) await enqueueTopOfMindRefresh(profileId, 'signals_changed', tx);
    /* There is no reading yet to write again: another guess is. */
    const another = line.of === 'guess' && kind === 'no';
    if (another) await enqueueHunchAfterCorrection(profileId, tx);
    const woke = Boolean(answer || answers.length || another);
    if (!kind) return { status: 'kept', reaction: null, woke };
    const [row] = await tx.insert(lineReactions).values({ profileId, ...(line.of === 'line' ? { topOfMindId: line.readingId, entryId: line.id } : line.of === 'pattern' ? { signalId: line.id } : { hunchId: line.id }), bodyRevision: line.revision, kind, feedbackId: answer?.id ?? null,
      days: kind === 'moved' ? [...new Set(input.days ?? [])].sort().slice(-DAYS_KEPT) : [] }).returning();
    return { status: 'kept', reaction: { kind, at: row!.createdAt.toISOString(), days: row!.days }, woke };
  });
  if ('woke' in result && result.woke) await wakeCommittedBackgroundJobs();
  return result.status === 'kept' ? { status: 'kept', reaction: result.reaction } : result;
}

/** What the id in the address is of: a line of any reading of theirs, a pattern, a guess. */
async function thoughtOf(tx: Tx, profileId: string, id: string): Promise<{ of: 'line' | 'pattern' | 'guess'; id: string; body: string; revision: bigint; readingId: string | null; saveIds: string[] } | null> {
  const [line] = await tx.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, revision: topOfMindEntries.bodyRevision, readingId: topOfMindEntries.topOfMindId })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMindEntries.id, id), eq(topOfMinds.profileId, profileId))).limit(1);
  if (line) return { of: 'line', ...line, saveIds: [] };
  const [pattern] = await tx.select({ id: signals.id, body: signals.statement, revision: signals.statementRevision }).from(signals)
    .where(and(eq(signals.id, id), eq(signals.profileId, profileId))).limit(1);
  if (pattern) return { of: 'pattern', ...pattern, readingId: null, saveIds: [] };
  /* One they answered is no guess any more. */
  const [guess] = await tx.select({ id: hunches.id, body: hunches.body, saveIds: hunches.inspirationIds }).from(hunches)
    .where(and(eq(hunches.id, id), eq(hunches.profileId, profileId), inArray(hunches.status, ['pending', 'replaced']))).limit(1);
  return guess ? { of: 'guess', ...guess, revision: 1n, readingId: null } : null;
}

/** What stands on these words now, in whichever reading it was given. */
const standing = (tx: Tx, profileId: string, body: string) => withWhatWasFelt(tx.select({ id: lineReactions.id, kind: lineReactions.kind, feedbackId: lineReactions.feedbackId, at: lineReactions.createdAt, days: lineReactions.days })
  .from(lineReactions).$dynamic())
  .where(and(eq(lineReactions.profileId, profileId), eq(feltWords, body))).orderBy(desc(lineReactions.createdAt), desc(lineReactions.id));

/** It stood first on this day of theirs. Said once a day by each device; a day already known is not added. */
export async function keepReactionDay(db: Pick<Db, 'update'>, profileId: string, id: string, day: string): Promise<boolean> {
  const rows = await db.update(lineReactions).set({ days: sql`array_append(${lineReactions.days}, ${day}::text)` })
    .where(and(eq(lineReactions.profileId, profileId), inArray(lineReactions.kind, ['moved', 'think']),
      sql`NOT ${day}::text = ANY(${lineReactions.days}) AND cardinality(${lineReactions.days}) < ${DAYS_KEPT}`,
      or(eq(lineReactions.signalId, id), eq(lineReactions.hunchId, id), sql`(SELECT held.body FROM top_of_mind_entries held WHERE held.id = ${lineReactions.entryId})
        = (SELECT asked.body FROM top_of_mind_entries asked JOIN top_of_minds reading ON reading.id = asked.top_of_mind_id WHERE asked.id = ${id}::uuid AND reading.profile_id = ${profileId}::uuid)`)))
    .returning({ id: lineReactions.id });
  return rows.length > 0;
}
