/**
 * A PRINCIPLE ITS OWNER PUT IN THEIR COHORT (goal `principles-find-people`,
 * phase 5). The only writer and the only cohort reader of `group_principles`
 * (`db/schema-cohorts.ts`).
 *
 * WHAT CROSSES, AND NOTHING ELSE: the sentence, what it is chosen over,
 * and the sharer's name and hue (with the profile id every
 * cohort payload carries beside a name, for the read ledger). Never a save,
 * a signal, evidence, a date, a rank, the principle's id or a count. And
 * never its exception (`unless_when`): the yes names the sentence, what it
 * wins over and a name, so the exception stays its owner's. It is not
 * selected here at all.
 *
 * WHO IS SHOWN IT: classmates who have themselves put a principle in the
 * same cohort, and only while theirs stands. Somebody who has shared nothing
 * is shown nothing, so a one-sided yes is seen by nobody. The organizer's
 * seat neither shares nor is shown (founder's decision 6, 2026-12-27).
 *
 * THE YES IS FOR ONE EXACT SENTENCE. Every read joins the placement to the
 * principle by id, owner and `statement_revision`: a sentence rewritten
 * after the yes has no row to join and is shared with nobody. The rewrite
 * and revert routes also take the row away, and so does a change to what
 * the sentence is chosen over, which the revision does not count.
 *
 * WHO CHOSE THE SAME WAY (phase 6): under each of the viewer's own shared
 * principles, at most three classmates whose shared principle shares a rare
 * word on the same side of the choice (`principle-sides.ts`), by name and
 * hue. Never a count, never the opposite choice, nobody when nobody. The
 * same comparison was tried as a term of the cohort's affinity and taken
 * back out: it moved neither meetings nor pods (goal Log, 2026-12-27).
 *
 * BEHIND TWO FLAGS, BOTH OFF. `WAKA_SHARED_PRINCIPLES` only counts together
 * with `WAKA_COHORTS`; with either unset every door here answers 404.
 */
import { and, eq, sql } from 'drizzle-orm';

import { principleOnRefusedSignal } from './signal-refusal.js';

import { groupPrinciples } from '../db/index.js';
import { cohortsAvailable } from './cohorts.js';
import type { getDb } from './db.js';
import { sameChoice, sidesOf, type PrincipleSides } from './principle-sides.js';
import { apartAmong } from './people-apart.js';
import { hueOf, rareWeight } from './who-else.js';

type Db = ReturnType<typeof getDb>;
type Executor = Pick<Db, 'delete'>;

/** The wording of the yes asked at the moment of sharing (`principleShareAsk`
    in the web catalogs). Its own version: the cohort's notice is not this. */
export const PRINCIPLE_SHARE_CONSENT_VERSION = 'principle-share-2026-12-27';

export function sharedPrinciplesAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return cohortsAvailable(env) && env.WAKA_SHARED_PRINCIPLES === '1';
}

/* A sentence the person holds and has not disputed: said yes to, put in
   their own words, or declared. A question still asked of them is not one, and
   neither is WAKA's sentence once they said no to a pattern under it. */
const holdable = sql`(p.locked_at IS NOT NULL OR p.origin = 'declared' OR (p.held_since IS NOT NULL AND NOT ${principleOnRefusedSignal('p')})) AND p.state <> 'contested'`;

export type ShareOutcome = 'ok' | 'missing' | 'changed';

export async function sharePrinciple(db: Db, input: { groupId: string; profileId: string; principleId: string; statementRevision: string; locale: string }): Promise<ShareOutcome> {
  return db.transaction(async (tx) => {
    const [row] = await tx.execute(sql`
      SELECT p.statement_revision::text AS revision FROM principles p
      WHERE p.id = ${input.principleId} AND p.profile_id = ${input.profileId} AND ${holdable}
      FOR UPDATE`) as unknown as Array<{ revision: string }>;
    if (!row) return 'missing';
    /* The yes was given to the sentence they were reading. If it is not that sentence any more, it is not a yes. */
    if (row.revision !== input.statementRevision) return 'changed';
    await tx.insert(groupPrinciples).values({ groupId: input.groupId, principleId: input.principleId, profileId: input.profileId,
      statementRevision: BigInt(input.statementRevision), consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, consentLocale: input.locale })
      .onConflictDoUpdate({ target: [groupPrinciples.groupId, groupPrinciples.principleId],
        set: { statementRevision: BigInt(input.statementRevision), consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, consentLocale: input.locale, createdAt: new Date() } });
    return 'ok';
  });
}

/** One press, at once: the row is gone and so is every read of it. */
export async function unsharePrinciple(db: Executor, input: { groupId: string; profileId: string; principleId: string }): Promise<void> {
  await db.delete(groupPrinciples).where(and(eq(groupPrinciples.groupId, input.groupId), eq(groupPrinciples.principleId, input.principleId),
    eq(groupPrinciples.profileId, input.profileId)));
}

/** The words changed, or what they are chosen over did: no cohort holds this principle until its owner chooses again. */
export async function unsharePrincipleEverywhere(db: Executor, input: { profileId: string; principleId: string }): Promise<void> {
  await db.delete(groupPrinciples).where(and(eq(groupPrinciples.principleId, input.principleId), eq(groupPrinciples.profileId, input.profileId)));
}

export interface SharedPrinciple {
  profileId: string;
  name: string;
  hue: number;
  statement: string;
  chosenOver: string | null;
}

/** At most this many names under one shared principle (phase 6). */
export const SAME_WAY_LIMIT = 3;

export interface SameWayPerson { profileId: string; name: string; hue: number }

export interface SharedPrinciples {
  /** Which of my own principles stand shared here, by id, each with the few
      classmates whose shared principle chooses the same way. Names, never a
      count; nobody when nobody. Mine alone. */
  mine: Array<{ principleId: string; sameWay: SameWayPerson[] }>;
  /** What classmates shared, shown only while one of mine stands. */
  shared: SharedPrinciple[];
}

const byName = new Intl.Collator('ko');

interface StandingRow { profile_id: string; principle_id: string; name: string; statement: string; chosen_over: string | null }

/** Every principle standing in the cohort: placement joined to its principle
    by id, owner AND revision, and to a current, non-organizer seat. */
async function standingRows(db: Db, groupId: string): Promise<StandingRow[]> {
  return await db.execute(sql`
    SELECT gp.profile_id, gp.principle_id, pr.name, p.statement, p.chosen_over
    FROM group_principles gp
    JOIN principles p ON p.id = gp.principle_id AND p.profile_id = gp.profile_id AND p.statement_revision = gp.statement_revision
    JOIN group_members gm ON gm.group_id = gp.group_id AND gm.profile_id = gp.profile_id AND gm.role <> 'owner'
    JOIN profiles pr ON pr.id = gp.profile_id
    WHERE gp.group_id = ${groupId} AND ${holdable}
  `) as unknown as StandingRow[];
}

/** How many students sit in the cohort. Used to weigh a word, never returned. */
async function seatsIn(db: Db, groupId: string): Promise<number> {
  const [row] = await db.execute(sql`SELECT count(*)::int AS n FROM group_members WHERE group_id = ${groupId} AND role <> 'owner'`) as unknown as Array<{ n: number }>;
  return row?.n ?? 0;
}

/**
 * The two sides of every standing principle that has both, and how rare each
 * word is: how few of the cohort's students hold it in a shared principle.
 * Against the whole cohort, not against the sharers alone, so the first
 * three who share the same choice are not each other's "everybody".
 */
function sidesAmong(rows: readonly StandingRow[], seats: number): { sides: Map<string, PrincipleSides>; weight: (word: string) => number } {
  const sides = new Map<string, PrincipleSides>();
  const holders = new Map<string, Set<string>>();
  for (const row of rows) {
    const read = sidesOf(row.statement, row.chosen_over);
    if (!read) continue;
    sides.set(row.principle_id, read);
    for (const word of [...read.chosen, ...read.over]) holders.set(word, (holders.get(word) ?? new Set()).add(row.profile_id));
  }
  const total = Math.max(seats, new Set(rows.map((row) => row.profile_id)).size);
  return { sides, weight: (word) => rareWeight(holders.get(word)?.size ?? 0, total) };
}

export async function readSharedPrinciples(db: Db, groupId: string, viewerProfileId: string): Promise<SharedPrinciples> {
  const rows = await standingRows(db, groupId);
  const own = rows.filter((row) => row.profile_id === viewerProfileId);
  if (own.length === 0) return { mine: [], shared: [] };
  const { sides, weight } = sidesAmong(rows, await seatsIn(db, groupId));
  const others = rows.filter((row) => row.profile_id !== viewerProfileId && row.name.trim() !== '');
  const apart = await apartAmong(db, [viewerProfileId, ...new Set(others.map((row) => row.profile_id))]);
  const mine = own.map((row) => {
    const read = sides.get(row.principle_id);
    /* each classmate once, by their closest principle; only the same way, never the opposite */
    const best = new Map<string, { row: StandingRow; score: number }>();
    if (read) for (const other of others.filter((row) => !apart(viewerProfileId, row.profile_id))) {
      const theirs = sides.get(other.principle_id);
      const score = theirs ? sameChoice(read, theirs, weight) : 0;
      if (score > 0 && score > (best.get(other.profile_id)?.score ?? 0)) best.set(other.profile_id, { row: other, score });
    }
    const sameWay = [...best.values()].sort((a, b) => b.score - a.score || a.row.profile_id.localeCompare(b.row.profile_id)).slice(0, SAME_WAY_LIMIT)
      .map(({ row: other }) => ({ profileId: other.profile_id, name: other.name, hue: hueOf(other.profile_id) }));
    return { principleId: row.principle_id, sameWay };
  }).sort((a, b) => a.principleId.localeCompare(b.principleId));
  const shared = others
    .sort((a, b) => byName.compare(a.name, b.name) || a.profile_id.localeCompare(b.profile_id) || a.statement.localeCompare(b.statement))
    .map((row) => ({ profileId: row.profile_id, name: row.name, hue: hueOf(row.profile_id), statement: row.statement, chosenOver: row.chosen_over }));
  return { mine, shared };
}
