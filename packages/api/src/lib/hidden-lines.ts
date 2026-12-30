/**
 * ═══ LINES THAT ARE STORED AND NO LONGER SAID (founder, 2026-12-28) ═══
 *
 * A line WAKA wrote under the old rule was still on the home screen hours
 * after the new bar shipped, because a rewrite waited for the next ordinary
 * refresh. Once the bar has begun (`LINE_BAR_SINCE`) such a line is not
 * said anywhere: home, the public page, a new chat, the next questions.
 *
 * ONE RULE FOR EVERY READER, so none of them can disagree. A line is hidden
 * when nobody has touched it and either
 *   it left another language's word in its sentence (`leavesForeignWord`), or
 *   it points at a thing it never named (`pointsAtNothing`), or
 *   it gives an inspiration a feeling nothing in it shows (`untrue-lines.ts`, 2026-12-30), unless they said yes to it
 *   or felt anything at it but "no", or
 *   it is a sentence they said no to or put right, of any kind (`said-no.ts`;
 *   2026-12-29), until a yes to it. A line of the reading they put right
 *   still stands: home crosses it out over their words. Or
 *   the same words already stood in a version written before the bar, unless
 *   the person's latest answer to those words is a yes.
 * And, touched or not by a yes, a line written from an inspiration that is
 * judged since to speak of something WAKA leaves alone (`tender.ts`).
 * By its words and not by its version's date: a run that writes nothing new
 * carries the old line into a newer version, and the line is still old.
 *
 * NOTHING IS DELETED. The row stays, and a line the person kept, pinned,
 * rewrote or dismissed is theirs and is never judged here.
 */
import { and, eq, inArray, isNull, lt, not, or, sql } from 'drizzle-orm';

import { topOfMindEntries, topOfMinds } from '../db/index.js';
import { claimsFeeling } from './borrowed-feeling.js';
import type { getDb } from './db.js';
import { LINE_BAR_SINCE, leavesForeignWord, pointsAtNothing } from './line-bar.js';
import { answerLineKey, loadPersonAnswers } from './person-answers.js';
import { isRefused, saidNo, type SaidNo } from './said-no.js';
import { groundNotTender } from './tender.js';
import { together } from './together.js';
import { isUntrue, lineIsTheirs, lineRestsOn, wordsOf } from './untrue-lines.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'execute'>;

export interface LineForHiding { id: string; body: string; lockedAt: Date | null; pinnedAt: Date | null; dismissedAt: Date | null }

/** Every yes counts here, however long ago: a line they agreed with stays. */
const EVER = new Date(0);

/** The ids, of these lines of this profile's own reading, that are not said. */
export async function hiddenLineIds(db: Db, profileId: string, rows: readonly LineForHiding[], now = new Date(),
  /** What they said no to, when the caller reads it too: once is enough for one answer. */
  readNo: () => Promise<SaidNo[]> = () => saidNo(db, profileId)): Promise<ReadonlySet<string>> {
  const open = rows.filter(row => row.lockedAt === null && row.pinnedAt === null && row.dismissedAt === null);
  const hidden = new Set(open.filter(row => leavesForeignWord(row.body) || pointsAtNothing(row.body)).map(row => row.id));
  /* One that says two share a feeling is held to the words of both, on the question asked of every line anyway
     (`untrue-lines.ts`). Nearly always there is none, and then nothing more is read. */
  const claims = open.filter(row => !hidden.has(row.id) && claimsFeeling(row.body));
  const tenderGround = sql<boolean>`${not(groundNotTender(profileId, topOfMindEntries.groundSaveIds))}`, claimed = inArray(sql.raw('"top_of_mind_entries"."id"'), claims.map(row => row.id));
  /* Neither needs the other, so they are asked for together (`together.ts`). */
  const judged = now.getTime() >= LINE_BAR_SINCE.getTime() ? open.filter(row => !hidden.has(row.id)) : [];
  const [refused, before, left] = await together(() => open.length ? readNo() : [],
    () => judged.length ? db.select({ body: topOfMindEntries.body }).from(topOfMindEntries)
      .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
      .where(and(eq(topOfMinds.profileId, profileId), lt(topOfMinds.createdAt, LINE_BAR_SINCE),
        inArray(topOfMindEntries.body, judged.map(row => row.body)))) : [],
    () => open.length ? db.select({ id: topOfMindEntries.id, tender: tenderGround, words: claims.length ? sql<string[] | null>`CASE WHEN ${claimed} AND NOT ${lineIsTheirs(profileId)} THEN ${wordsOf(profileId, lineRestsOn(profileId))} END` : sql<null>`NULL` })
      .from(topOfMindEntries).where(and(inArray(topOfMindEntries.id, open.map(row => row.id)), or(tenderGround, claims.length ? claimed : undefined))) : []);
  const bodies = new Map(claims.map(row => [row.id, row.body]));
  for (const row of left) if (row.tender || isUntrue(bodies.get(row.id) ?? '', row.words)) hidden.add(row.id);
  const crossed = new Set(refused.filter(row => row.crossedOut).map(row => row.words));
  if (refused.length) for (const row of open) if (!crossed.has(row.body) && isRefused(row.body, refused)) hidden.add(row.id);
  const unjudged = judged.filter(row => !hidden.has(row.id)), old = new Set(before.map(row => row.body));
  if (!old.size) return hidden;
  const agreed = new Set((await loadPersonAnswers(db, profileId, now, EVER)).affirmed.map(line => answerLineKey(line.body)));
  for (const row of unjudged) if (old.has(row.body) && !agreed.has(answerLineKey(row.body))) hidden.add(row.id);
  return hidden;
}

/** The hidden lines of the live reading, for readers that limit in SQL. */
export async function hiddenLiveLines(db: Db, profileId: string, now = new Date()): Promise<Array<{ id: string; body: string }>> {
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, lockedAt: topOfMindEntries.lockedAt,
    pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt }).from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt)));
  const hidden = await hiddenLineIds(db, profileId, rows, now);
  return rows.filter(row => hidden.has(row.id)).map(({ id, body }) => ({ id, body }));
}
