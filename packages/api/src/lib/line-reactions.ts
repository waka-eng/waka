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
 * AND EVERYTHING ELSE WAKA SAYS THERE ("if something is not a top of mind, still ... let them
 * react to it"). The thought after a save, the answer to an old question, last night's line:
 * a no is read here by `said-no.ts`, "that is me" by the next writer (`person-answers.ts`),
 * and `felt-near.ts` keeps one near that moved them. Last night's line has a verdict of its
 * own, which an organizer sees counted; A FACE NEVER FILES ONE. A no to a memo of theirs is
 * read by home alone and holds nothing else back from it.
 *
 * A NO TO A PRINCIPLE WAITS UNTIL THEY HAVE LEFT IT. They had said yes to it, and one light
 * press must not take it away under their eyes: until then only this row knows (`leavePrinciple`).
 * Taken back at any time, it stands exactly where it stood.
 *
 * ONLY THIS PERSON'S: every read and write is by one profile id, and the table is held
 * to it by the database.
 */
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';

import type { Answered } from '../../../web/src/lib/line-does.js';
import { feltSave, type LineReaction, type LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { askedBefore, feedback, hunches, inspirations, lineReactions, principles, saveReactions, signals, tonightLines, topOfMindEntries, topOfMinds } from '../db/index.js';
import { chargeReaction } from './chat-rate-limit.js';
import type { getDb } from './db.js';
import { feltWords, withWhatWasFelt, type FeltKind } from './felt-thoughts.js';
import { persistFeedback } from './feedback-write.js';
import { askedBeforeAvailable } from './asked-before-flag.js';
import { signalsBehind } from './hunches.js';
import { groundNotTender, noneTender, notTender, reactionSayable } from './tender.js';
import { principleProposed } from './principle-proposal.js';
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
  /** What the sentence did, and so which word they pressed (`line-answers.ts`). It changes nothing a face does. */
  to?: Answered;
  /** The days it already stood first on the device that asks. */
  days?: readonly string[];
  /** Pressed this long ago, and only now arrived. What they answered since stands; `over` was on its way then, and is no such answer. */
  late?: { ago: number; over?: LineReactionKind | 'none' } }): Promise<ReactionResult> {
  const at = input.late && new Date(Date.now() - input.late.ago);
  const { profileId, kind } = input;
  const result = await db.transaction(async (tx): Promise<ReactionResult & { woke?: boolean }> => {
    /* One press at a time for one person: two devices pressing at once end on one reaction, not two. */
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`line-reaction:${profileId}`}, 0))`);
    const before = await standing(tx, profileId, input.line), since = before[0];
    if (at && since && since.at > at && since.kind !== input.late!.over) return { status: 'kept', reaction: { kind: since.kind, at: since.at.toISOString(), days: since.days, ...(since.saidTo ? { to: since.saidTo } : {}) } };
    /* TAKING BACK ONLY REMOVES (2026-12-30): what they gave to these words goes also where WAKA would no longer say
       them, as when what they rest on has since been judged tender. Giving asks for all of it. */
    const line = !kind && before.length ? null : await thoughtOf(tx, profileId, input.entryId, input.line);
    if (!line && (kind || !before.length)) return { status: 'missing' };
    if (line && line.body !== input.line) return { status: 'changed' };
    /* Pressed twice on a slow line, or here and there: it is given once. */
    if (before[0]?.kind === kind && before.length === 1) return { status: 'kept', reaction: { kind: before[0].kind, at: before[0].at.toISOString(), days: before[0].days, ...(before[0].saidTo ? { to: before[0].saidTo } : {}) } };
    if (!before.length && !kind) return { status: 'kept', reaction: null };
    await chargeReaction(tx, input.accountId);
    const answers = before.flatMap(row => row.feedbackId ?? []);
    if (before.length) await tx.delete(lineReactions).where(and(eq(lineReactions.profileId, profileId), inArray(lineReactions.id, before.map(row => row.id))));
    if (answers.length) await tx.delete(feedback).where(and(eq(feedback.profileId, profileId), inArray(feedback.id, answers)));
    for (const row of before) if (row.principleId && row.stood) await tx.update(principles).set({ state: row.stood, updatedAt: new Date() })
      .where(and(eq(principles.id, row.principleId), eq(principles.profileId, profileId), eq(principles.state, 'contested'), isNull(principles.conflictsWithId)));
    const value = kind ? ANSWERS[kind] : undefined;
    /* A yes to a guess, or to a thought after a save, is a yes to the pattern under it, as "Yes" under a guess always was; one, so that taking it back takes all of it. */
    const target = !line || line.of !== 'line' && line.of !== 'pattern' && line.of !== 'guess' && line.of !== 'thought' ? undefined : line.of === 'line' || line.of === 'pattern' ? { targetType: line.of === 'line' ? 'top_of_mind_entry' as const : 'signal' as const, targetId: line.id }
      : value === 'true' ? (await signalsBehind(tx, profileId, line.saveIds)).slice(0, 1).map(id => ({ targetType: 'signal' as const, targetId: id }))[0] : undefined;
    const answer = value && target ? await persistFeedback(tx, { profileId, ...target, value }) : null;
    /* What the next reading read as an answer is one no longer. */
    if (answers.length && !answer && before.some(row => !row.principleId)) await enqueueTopOfMindRefresh(profileId, 'signals_changed', tx);
    /* There is no reading yet to write again: another guess is. */
    const another = kind === 'no' && line && (line.of === 'guess' || line.of === 'thought' && await isTheGuessToo(tx, profileId, line.body));
    if (another) await enqueueHunchAfterCorrection(profileId, tx);
    const woke = Boolean(answer || answers.length || another);
    if (!kind || !line) return { status: 'kept', reaction: null, woke };
    const [row] = await tx.insert(lineReactions).values({ profileId, ...columnFor(line), bodyRevision: line.revision, kind, saidTo: input.to ?? null, feedbackId: answer?.id ?? null, ...(at ? { createdAt: at } : {}),
      days: kind === 'moved' ? [...new Set(input.days ?? [])].sort().slice(-DAYS_KEPT) : [] }).returning();
    return { status: 'kept', reaction: { kind, at: row!.createdAt.toISOString(), days: row!.days, ...(row!.saidTo ? { to: row!.saidTo } : {}) }, woke };
  });
  if ('woke' in result && result.woke) await wakeCommittedBackgroundJobs();
  return result.status === 'kept' ? { status: 'kept', reaction: result.reaction } : result;
}

interface Felt { of: FeltKind; id: string; body: string; revision: bigint; readingId: string | null; saveIds: string[] }
const columnFor = ({ of, id, readingId }: Felt) => of === 'line' ? { topOfMindId: readingId, entryId: id } : of === 'pattern' ? { signalId: id } : of === 'guess' ? { hunchId: id } : of === 'thought' ? { thoughtId: id }
  : of === 'save' ? { saveId: id } : of === 'principle' ? { principleId: id } : of === 'asked' ? { askedEntryId: id } : { nightId: id };
/** With one memo the early guess is its thought (`theOneThoughtSaid`): a no to one is a no to both. */
const isTheGuessToo = async (tx: Tx, profileId: string, body: string) => (await tx.select({ id: hunches.id }).from(hunches)
  .where(and(eq(hunches.profileId, profileId), eq(hunches.status, 'pending'), eq(hunches.body, body))).limit(1)).length > 0;

/** What the id in the address is of, among what is theirs. A memo's id names the memo and the thought
    after it, and a question's the line it was and what answered it, so the words in front of them say which. */
async function thoughtOf(tx: Tx, profileId: string, id: string, said: string): Promise<Felt | null> {
  if (said === feltSave(id)) {
    const [own] = await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.id, id), eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), notTender())).limit(1);
    return own ? { of: 'save', id, body: said, revision: 1n, readingId: null, saveIds: [id] } : null;
  }
  const plain = (of: FeltKind, body: string, saveIds: string[] = [], revision = 1n): Felt => ({ of, id, body, revision, readingId: null, saveIds });
  const line = await lineOrGuess(tx, profileId, id);
  if (line?.body === said) return line;
  const [thought] = await tx.select({ body: saveReactions.line, joins: saveReactions.connectsTo }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, id), isNull(saveReactions.closerAt), reactionSayable(profileId))).limit(1);
  if (thought) return plain('thought', thought.body, [id, ...thought.joins]);
  const [told] = !askedBeforeAvailable() ? [] : await tx.select({ body: askedBefore.sentence }).from(askedBefore)
    .where(and(eq(askedBefore.profileId, profileId), eq(askedBefore.entryId, id), isNotNull(askedBefore.sentence), isNull(askedBefore.closerAt), noneTender(profileId, sql`ARRAY[${askedBefore.inspirationId}]`))).limit(1);
  if (told) return plain('asked', told.body!);
  const [night] = await tx.select({ body: tonightLines.body }).from(tonightLines)
    .where(and(eq(tonightLines.profileId, profileId), eq(tonightLines.id, id), isNotNull(tonightLines.body), noneTender(profileId, sql`${tonightLines.inspirationIds}`))).limit(1);
  if (night) return plain('night', night.body!);
  /* One still asked ("Is this you?") is answered by its own yes and no. */
  const [own] = await tx.select({ body: principles.statement, revision: principles.statementRevision }).from(principles)
    .where(and(eq(principles.profileId, profileId), eq(principles.id, id), sql`NOT ${principleProposed()}`)).limit(1);
  return own ? plain('principle', own.body, [], own.revision) : line;
}
/** Something WAKA may bring up is still under this pattern: an inspiration, or what they answered about it themselves.
    A judgement takes away the one it leaves alone (`withdrawFromSignals`), so a pattern on that alone has nothing. */
const stillStands = (profileId: string) => sql`(EXISTS (SELECT 1 FROM signal_evidence under WHERE under.signal_id = ${signals.id} AND ${noneTender(profileId, sql`ARRAY[under.inspiration_id]`)})
  OR EXISTS (SELECT 1 FROM signal_review_evidence told WHERE told.signal_id = ${signals.id} AND told.profile_id = ${signals.profileId}))`;
/* A phone may still hold one of the three from before the inspiration under it was judged to speak of something WAKA
   leaves alone: a face is not given to it then, as to the other kinds (2026-12-30). */
async function lineOrGuess(tx: Tx, profileId: string, id: string): Promise<Felt | null> {
  const [line] = await tx.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, revision: topOfMindEntries.bodyRevision, readingId: topOfMindEntries.topOfMindId })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMindEntries.id, id), eq(topOfMinds.profileId, profileId), groundNotTender(profileId, topOfMindEntries.groundSaveIds))).limit(1);
  if (line) return { of: 'line', ...line, saveIds: [] };
  const [signal] = await tx.select({ id: signals.id, body: signals.statement, revision: signals.statementRevision }).from(signals)
    .where(and(eq(signals.id, id), eq(signals.profileId, profileId), stillStands(profileId))).limit(1);
  if (signal) return { of: 'pattern', ...signal, readingId: null, saveIds: [] };
  /* One they answered is no guess any more. */
  const [guess] = await tx.select({ id: hunches.id, body: hunches.body, saveIds: hunches.inspirationIds }).from(hunches)
    .where(and(eq(hunches.id, id), eq(hunches.profileId, profileId), inArray(hunches.status, ['pending', 'replaced']), noneTender(profileId, sql`${hunches.inspirationIds}`))).limit(1);
  return guess ? { of: 'guess', ...guess, revision: 1n, readingId: null } : null;
}

/** What stands on these words now, in whichever reading it was given. */
const standing = (tx: Tx, profileId: string, body: string) => withWhatWasFelt(tx.select({ id: lineReactions.id, kind: lineReactions.kind, saidTo: lineReactions.saidTo, feedbackId: lineReactions.feedbackId, principleId: lineReactions.principleId, stood: lineReactions.stood, at: lineReactions.createdAt, days: lineReactions.days })
  .from(lineReactions).$dynamic())
  .where(and(eq(lineReactions.profileId, profileId), eq(feltWords(), body))).orderBy(desc(lineReactions.createdAt), desc(lineReactions.id));

/** It stood first on this day of theirs. Said once a day by each device; a day already known is not added. */
export async function keepReactionDay(db: Pick<Db, 'update'>, profileId: string, id: string, day: string): Promise<boolean> {
  const rows = await db.update(lineReactions).set({ days: sql`array_append(${lineReactions.days}, ${day}::text)` })
    .where(and(eq(lineReactions.profileId, profileId), inArray(lineReactions.kind, ['moved', 'think']),
      sql`NOT ${day}::text = ANY(${lineReactions.days}) AND cardinality(${lineReactions.days}) < ${DAYS_KEPT}`,
      or(eq(lineReactions.signalId, id), eq(lineReactions.hunchId, id), eq(lineReactions.thoughtId, id), eq(lineReactions.saveId, id), eq(lineReactions.principleId, id), eq(lineReactions.askedEntryId, id), eq(lineReactions.nightId, id), sql`(SELECT held.body FROM top_of_mind_entries held WHERE held.id = ${lineReactions.entryId})
        = (SELECT asked.body FROM top_of_mind_entries asked JOIN top_of_minds reading ON reading.id = asked.top_of_mind_id WHERE asked.id = ${id}::uuid AND reading.profile_id = ${profileId}::uuid)`)))
    .returning({ id: lineReactions.id });
  return rows.length > 0;
}

/** They have left a principle they said no to: only now is it the no there is (`feedback`), and it is theirs no more.
    Where it stood is kept with the no. Said again, or already in dispute by another way, it changes nothing. */
export async function leavePrinciple(db: Db, profileId: string, principleId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`line-reaction:${profileId}`}, 0))`);
    const [row] = await tx.select({ id: lineReactions.id, state: principles.state }).from(lineReactions)
      .innerJoin(principles, and(eq(principles.id, lineReactions.principleId), eq(principles.statementRevision, lineReactions.bodyRevision)))
      .where(and(eq(lineReactions.profileId, profileId), eq(lineReactions.principleId, principleId), eq(lineReactions.kind, 'no'), isNull(lineReactions.feedbackId))).limit(1);
    if (!row || row.state === 'contested') return false;
    const answer = await persistFeedback(tx, { profileId, targetType: 'principle', targetId: principleId, value: 'not_true' });
    if (!answer) return false;
    await tx.update(lineReactions).set({ feedbackId: answer.id, stood: row.state }).where(eq(lineReactions.id, row.id));
    return true;
  });
}
