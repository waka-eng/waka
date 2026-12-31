/**
 * ═══ WHAT ELSE CAN BE SAID FIRST WHEN EVERY LINE ASKS (founder, 2026-12-29:
 * "the first one should always say top of mind and then show the top of mind") ═══
 *
 * Home's first line is a line of the reading that states, else a pattern one of
 * its questions rests on (`web/src/lib/stated-for.ts`). When there is neither, "too
 * soon to say it" would be false of someone who has saved for months: patterns are
 * written in the language of the save, and older Korean ones are notes, not speech.
 * So, in this order:
 *
 *   THE NEWEST LINE OF AN EARLIER READING THAT STILL HOLDS. It was their top of
 *   mind, in words written to be said to them. What every reader of a stored line
 *   asks is asked of it: what it cites is current, each save it was written from is
 *   there, in memory and unedited, they have not taken it away or answered it no or
 *   "not quite", and it is not one that is no longer said (`hidden-lines.ts`).
 *
 *   Before either, and before a pattern: WHAT THEY PUT RIGHT (2026-12-29). They pressed
 *   Not quite on the pattern or the earlier line said here and typed what is closer;
 *   the next reading only asked, and another pattern stood where their words had. Now
 *   their words stand, over the ones they put right, until something that states is
 *   written from the same saves (`putRight`).
 *
 *   A PRINCIPLE THEY SAID YES TO. It is about how they are and not about this week,
 *   so it comes after what was on their mind. But it states, it is theirs by their
 *   own answer, and it is never false, which "too soon" would be.
 *
 * AND WHEN EVERY LINE THAT STATES WAS READ ON AN EARLIER DAY (2026-12-29). With no new
 * save the reading stands for weeks, and home opened on the same sentence every day of
 * them. What was read is known on their own device only (`web/src/lib/lines-read.ts`), so
 * the server offers a few of each, newest first, no two saying the same thing, and home
 * takes one they have not read (`web/src/lib/home-lines.ts`). What they put right there comes
 * before those, and none of those is a sentence they refused or put right.
 *
 * NO OLDER THAN `EARLIER_DAYS` SINCE IT WAS LAST SAID, not since it was written: a
 * line carried for weeks was their top of mind until it was replaced. Thirty days is
 * how far back an answer still counts here (`ANSWER_WINDOW_DAYS`); past that it is
 * a memory, and the name over it says "lately".
 *
 * UNLESS THEY HAVE SAVED NOTHING SINCE EITHER (2026-12-29). After a month of that they had
 * nothing left inside the thirty days, so home opened on the same sentence for ever. Then
 * the older ones come back, under every other rule above: never one they refused, never
 * one from before the bar. And none that rests on an inspiration they said has gone quiet
 * (`brought-back.ts`), however new.
 *
 * AND THE LINE THAT STANDS FIRST ON THEIR DEVICE (founder, 2026-12-29: "they're gone
 * already omg why switched so fast?"). It stands three days of being opened (`lines-read`),
 * so home names it when it asks (`stands`) and it is offered first, even when a newer line
 * says nearly the same or eight newer ones would crowd it out. Everything else is asked of
 * it as of any other: one they refused, or whose save is gone, is not sent. That the
 * device named it is not kept anywhere. A line their reaction keeps or brings back
 * (`line-reactions.ts`) is offered the same way, on every device; so is one of those that asks,
 * which stands behind and never first.
 *
 * ONLY THIS PERSON'S: every table is read by their own profile id.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { sameLanguage, saysAsTheyDo, standsFirstOver } from '../../../web/src/lib/stated-for.js';
import { inspirations, principles, signals, topOfMindEntries, topOfMinds } from '../db/index.js';
import { mayComeBack } from './brought-back.js';
import type { getDb } from './db.js';
import { hiddenLineIds } from './hidden-lines.js';
import { notBehindIds } from './unshown-lines.js';
import { answerLineKey, ANSWER_WINDOW_DAYS, isTheSameSentence, type CorrectedLine, type PersonAnswers } from './person-answers.js';
import { personalEntrySupportCurrent, personalPrincipleReadable, personalSignalReadable } from './personal-output.js';
import { PRINCIPLE_MIN_SIGNALS } from './principle-generation.js';
import { PRINCIPLE_ASK_SINCE } from './principle-proposal.js';
import { evidenceSupportCurrent } from './signal-support-state.js';
import { groundNotTender, loadLiftable } from './tender.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'execute'>;

export const EARLIER_DAYS = ANSWER_WINDOW_DAYS;
/** Newest earlier readings looked at: more than a month of daily ones. */
const EARLIER_READINGS = 40;

/** How many of each are offered: with the reading's own lines, about two weeks of days. */
const EARLIER_OFFERED = 8, PRINCIPLES_OFFERED = 3;

export interface EarlierStatement { id: string; body: string; signalIds: string[]; groundSaveIds: string[]; /** What it does, in its writer's word. */ does: string | null; /** What its saves share. */ common: string | null; /** It may be said first on its day, and not behind another (`old-form.ts`). */ notBehind: boolean }

/** The first few that say something neither those standing nor one before them says, and that is not a sentence they
    answered (`said`: refused, or put right and what they said instead), however it was written. */
function eachNew<Row extends object>(rows: readonly Row[], words: (row: Row) => string, standing: readonly string[], said: readonly string[], most: number, stands: readonly (Row | undefined)[] = []): Row[] {
  const chosen = stands.flatMap(row => row && !isTheSameSentence(words(row), said) ? [row] : []);
  for (const row of rows) if (chosen.length < most && !isTheSameSentence(words(row), said) && standsFirstOver(words(row), [...standing, ...chosen.map(words)])) chosen.push(row);
  return chosen;
}

const savedSince = async (db: Db, profileId: string, since: string) => (await db.select({ id: inspirations.id }).from(inspirations)
  .where(and(eq(inspirations.profileId, profileId), sql`${inspirations.createdAt} >= ${since}::timestamptz`)).limit(1)).length > 0;

/** Each save a line was written from still stands under what it cites, is as it was then, and is not one WAKA leaves alone (`tender.ts`). */
export const groundStands = (profileId: string) => sql`${groundNotTender(profileId, sql`"top_of_mind_entries"."ground_save_ids"`)} AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof("top_of_mind_entries"."ground_save_ids") = 'array'
          THEN "top_of_mind_entries"."ground_save_ids" ELSE '[]'::jsonb END) AS ground(save_id)
        WHERE NOT EXISTS (SELECT 1 FROM top_of_mind_entry_signals cited JOIN signals ON signals.id = cited.signal_id
          JOIN signal_evidence proof ON proof.signal_id = cited.signal_id AND proof.profile_id = ${profileId}::uuid AND proof.owner_profile_id = ${profileId}::uuid
          JOIN inspiration_revisions material ON material.inspiration_id = proof.inspiration_id AND material.profile_id = proof.owner_profile_id
          WHERE cited.entry_id = "top_of_mind_entries"."id" AND proof.inspiration_id::text = ground.save_id
            AND (material.personal_revision = 1 OR material.updated_at <= "top_of_mind_entries"."created_at") AND ${evidenceSupportCurrent('proof')}))`;

import type { saidNo } from './said-no.js';

/** `standing`: every line of the reading in front of them, the ones that ask first. */
export async function earlierStatements(
  db: Db,
  profileId: string,
  standing: readonly string[],
  said: readonly string[],
  now = new Date(),
  stands: readonly string[] = [],
  older = false,
  prefetchedRefused?: Awaited<ReturnType<typeof saidNo>>,
): Promise<EarlierStatement[]> {
  const since = (older ? new Date(0) : new Date(now.getTime() - EARLIER_DAYS * 86_400_000)).toISOString();
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, does: topOfMindEntries.does, common: topOfMindEntries.common, groundSaveIds: topOfMindEntries.groundSaveIds, sortOrder: topOfMindEntries.sortOrder,
    lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt,
    signalIds: sql<string[]>`ARRAY(SELECT cited.signal_id::text FROM top_of_mind_entry_signals cited WHERE cited.entry_id = "top_of_mind_entries"."id" AND cited.signal_id IS NOT NULL ORDER BY cited.id)` })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId),
      sql`${topOfMinds.id} IN (SELECT past.id FROM top_of_minds past WHERE past.profile_id = ${profileId}::uuid AND past.status <> 'live'
        AND coalesce(past.replaced_at, past.created_at) >= ${since}::timestamptz ORDER BY past.version DESC LIMIT ${EARLIER_READINGS})`,
      sql`${topOfMindEntries.dismissedAt} IS NULL`,
      /* The newest row with these words speaks for them: one they took away later is gone. */
      sql`NOT EXISTS (SELECT 1 FROM top_of_mind_entries later JOIN top_of_minds held ON held.id = later.top_of_mind_id
        WHERE held.profile_id = ${profileId}::uuid AND held.version > "top_of_minds"."version" AND later.body = "top_of_mind_entries"."body")`,
      /* Their latest answer to these words, in whichever reading they gave it, is nothing or a plain yes. */
      sql`coalesce((SELECT answer.value = 'true' AND coalesce(btrim(answer.correction_text), '') = '' FROM feedback answer
        JOIN top_of_mind_entries judged ON judged.id = answer.target_id JOIN top_of_minds held ON held.id = judged.top_of_mind_id
        WHERE answer.profile_id = ${profileId}::uuid AND held.profile_id = ${profileId}::uuid AND answer.target_type = 'top_of_mind_entry'
          AND coalesce(answer.target_revision, 1) = judged.body_revision AND judged.body = "top_of_mind_entries"."body"
        ORDER BY answer.created_at DESC, answer.id DESC LIMIT 1), true)`,
      personalEntrySupportCurrent(profileId),
      sql`NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof("top_of_mind_entries"."ground_save_ids") = 'array' THEN "top_of_mind_entries"."ground_save_ids" ELSE '[]'::jsonb END) AS ground(save_id)
        JOIN inspirations ON inspirations.id::text = ground.save_id AND inspirations.profile_id = ${profileId}::uuid WHERE NOT ${mayComeBack(profileId)})`,
      groundStands(profileId)))
    .orderBy(desc(topOfMinds.version), asc(topOfMindEntries.sortOrder));
  /* Whichever reading its id is of, it is its words that stand. */
  const named = stands.length ? await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body }).from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId)).where(and(inArray(topOfMindEntries.id, [...stands]), eq(topOfMinds.profileId, profileId))) : [];
  const held = [...new Set(stands.flatMap(id => named.find(row => row.id === id)?.body ?? []))].filter(words => standing[0] && sameLanguage(words, standing[0]) && !standing.includes(words));
  const fits = rows.filter(row => held.includes(row.body) || standsFirstOver(row.body, standing));
  /* A save nobody has judged goes by our own word lists, as it does for every writer. Read beside the
     hidden lines, so the page waits for nothing more. */
  const grounds = (row: { groundSaveIds: unknown }) => Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === 'string') : [];
  const [hidden, old, liftable] = fits.length ? await Promise.all([hiddenLineIds(db, profileId, fits, now, prefetchedRefused !== undefined ? { refused: prefetchedRefused } : undefined), notBehindIds(db, profileId, fits), loadLiftable(db, profileId, fits.flatMap(grounds))]) : [new Set<string>(), new Set<string>(), new Map<string, unknown>()];
  /* One said the old way that stood behind the first then does not become first now, unless it already stands there. */
  const open = fits.filter(row => !hidden.has(row.id) && !(old.has(row.id) && row.sortOrder > 0 && !held.includes(row.body)) && grounds(row).every(id => liftable.has(id)));
  const offered = eachNew(open, row => row.body, standing, said, EARLIER_OFFERED, held.map(words => open.find(row => row.body === words)));
  if (!offered.length && !older && !await savedSince(db, profileId, since)) return earlierStatements(db, profileId, standing, said, now, stands, true, prefetchedRefused);
  return offered.map(row => ({ id: row.id, body: row.body, signalIds: row.signalIds, groundSaveIds: grounds(row), does: row.does, common: row.common, notBehind: old.has(row.id) }));
}

/** The newest thing they put right in the first line's place, or in a reading before this one, that nothing closer has
    been said of since. Which answers count is `loadPersonAnswers`'s to say, as it is for the writer: one rule. */
export async function putRight(db: Db, profileId: string, standing: readonly string[], { corrected, refused }: Pick<PersonAnswers, 'corrected' | 'refused'>): Promise<CorrectedLine | null> {
  const here = new Set(standing.map(answerLineKey));
  /* A line of this reading they put right carries their words itself (`closer`). */
  const fits = corrected.filter(row => !asksOrOffers(row.after) && !here.has(answerLineKey(row.before)) && !here.has(answerLineKey(row.after)));
  if (!fits.length) return null;
  const lines = await db.select({ body: topOfMindEntries.body, at: sql<string>`min(${topOfMinds.createdAt})::text`,
    saveIds: sql<string[]>`coalesce(array_agg(DISTINCT ground.save_id) FILTER (WHERE ground.save_id IS NOT NULL), '{}')` })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .leftJoin(sql`LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(${topOfMindEntries.groundSaveIds}) = 'array' THEN ${topOfMindEntries.groundSaveIds} ELSE '[]'::jsonb END) AS ground(save_id)`, sql`true`)
    .where(and(eq(topOfMinds.profileId, profileId), isNull(topOfMindEntries.dismissedAt))).groupBy(topOfMindEntries.body)
    .having(sql`min(${topOfMinds.createdAt}) > ${fits.at(-1)!.at.toISOString()}::timestamptz`);
  const no = new Set(refused.map(answerLineKey));
  const since = lines.filter(line => !asksOrOffers(line.body) && !no.has(answerLineKey(line.body)));
  return fits.find(row => !since.some(line => new Date(line.at) > row.at && line.saveIds.some(id => row.saveIds.includes(id)))) ?? null;
}

/** The principles they put first, of those they said yes to: declared, in their own words, or answered. One WAKA
    wrote before it asked was never said yes to, and one in conflict with another is not held. */
export async function confirmedPrinciples(db: Db, profileId: string, standing: readonly string[], said: readonly string[], stands?: string, kept: readonly string[] = []): Promise<Array<{ id: string; statement: string }>> {
  const rows = await db.select({ id: principles.id, statement: principles.statement }).from(principles)
    .where(and(eq(principles.profileId, profileId), eq(principles.state, 'held'), personalPrincipleReadable(profileId, PRINCIPLE_MIN_SIGNALS),
      sql`(${principles.lockedAt} IS NOT NULL OR ${principles.origin} = 'declared' OR (${principles.heldSince} IS NOT NULL AND ${principles.createdAt} >= ${PRINCIPLE_ASK_SINCE}::timestamptz))`))
    .orderBy(asc(principles.rank), asc(principles.id)).limit(20);
  return eachNew(rows, row => row.statement, standing, said, PRINCIPLES_OFFERED, [...new Set([stands, ...kept])].map(id => rows.find(row => row.id === id)));
}

/** The patterns that stand first on their device, or that a reaction keeps, when no question of the reading rests on them any more. */
export async function standingSignals(db: Db, profileId: string, stands: readonly string[], like: string): Promise<Array<{ id: string; statement: string }>> {
  if (!stands.length) return [];
  const rows = await db.select({ id: signals.id, statement: signals.statement }).from(signals)
    .where(and(inArray(signals.id, [...stands]), eq(signals.profileId, profileId), personalSignalReadable(profileId)));
  return stands.flatMap(id => rows.find(row => row.id === id && saysAsTheyDo(row.statement, like)) ?? []);
}
