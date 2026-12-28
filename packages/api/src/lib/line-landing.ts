/**
 * ═══ WHAT LANDS WITH THIS PERSON (docs/what-lands.md) ═════════════════════
 *
 * The founder, of home's line: "I like it only sometimes; it should be good
 * every time." When more than one line cleared the bar, today's order takes
 * the best scored. This module asks a second question of the same lines:
 * which KIND of line has this person done something with before?
 *
 * OFF UNLESS `WAKA_LINE_LANDING=1` (`lineLandingAvailable`). Unset, no line is
 * scored here, nothing is read or written, and the page is told nothing.
 *
 * IN SHADOW. `recordHomeLineChoice` writes down what this order would have
 * said beside what was said. No screen and no choice reads the answer. The
 * rule for turning it on is in `line-landing-report.ts`.
 *
 * WHAT COUNTS, one outcome a line (`landingOf`):
 *   no         they dismissed it or judged it not true            -1
 *   corrected  they said it was not quite, and what is closer     -0.5
 *   partly     half true, no words                                 0
 *   opened     they opened it to what it stands on                +0.5
 *   yes, kept, chatted                                            +1
 *   passed     on screen, and nothing came of it: -1 at a tenth of the weight
 * A line that was never on screen, or was there too lately to tell, has no
 * outcome. SILENCE IS NOT A NO.
 *
 * ONLY THIS PERSON'S OWN PAST, EVER. Every read is by one profile id, and
 * the pure functions take one person's lines and nothing else.
 */
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';

import { conversations, feedback, homeLineChoices, topOfMindEntries, topOfMinds, type TopOfMindEntryType } from '../db/index.js';
import type { HomeLineCandidate, HomeLineShape } from '../db/schema-home-lines.js';
import { openingSubjectHash } from './chat-openings.js';
import type { getDb } from './db.js';
import { DISTANT_MIN_DAYS } from './distant-pairs.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select' | 'selectDistinctOn'>;

/**
 * The feature flag, read exactly as `cohortsAvailable` reads its own. Off:
 * the privacy policy must say WAKA keeps which lines a person was shown and
 * opened before the founder turns this on (docs/what-lands.md).
 */
export function lineLandingAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_LINE_LANDING === '1';
}

/** The rule a stored `shadow_pick` was made by. Change it with any number below. */
export const LANDING_RULE = 'landing-1';
/** How far back a person's own lines are read. */
export const LANDING_WINDOW_DAYS = 120;
/** A reaction this old counts half. */
export const LANDING_HALF_LIFE_DAYS = 30;
/** Weight of "no opinion", in reactions: what a kind of line starts with. */
export const LANDING_PRIOR_WEIGHT = 5;
/** The most a person's past may move a line's score, either way. Small on
 * purpose: a clearly better line of a kind they pass over still leads. */
export const LANDING_MAX_SHIFT = 0.15;
export const LANDING_OPENED_VALUE = 0.5;
export const LANDING_CORRECTED_VALUE = -0.5;
/** How much a line that was seen and left alone weighs, against an answer's 1. */
export const LANDING_PASSED_WEIGHT = 0.1;
/** Days after it was seen before a line left alone counts as passed over. */
export const LANDING_SETTLE_DAYS = 3;
/** Newest readings looked at. */
export const LANDING_HISTORY_READINGS = 150;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** What kind of line it is. Pure; the words are read here and never kept. */
export function lineShape(line: { type: TopOfMindEntryType; body: string; savedAt: readonly Date[] | null }): HomeLineShape {
  const move = line.type === 'action' ? 'act' : line.type === 'question' || /[?？]["'”’」』)]*\s*$/u.test(line.body) ? 'question' : 'thought';
  const times = (line.savedAt ?? []).map(at => at.getTime());
  const ground = !times.length ? null : times.length === 1 ? 'one'
    : Math.max(...times) - Math.min(...times) >= DISTANT_MIN_DAYS * MS_PER_DAY ? 'far' : 'near';
  return { type: line.type, move, ground };
}

export type LandingKind = 'no' | 'corrected' | 'partly' | 'opened' | 'yes' | 'kept' | 'chatted' | 'passed';
export interface Landing { kind: LandingKind; value: number; weight: number; at: Date }
export interface LineReactions {
  dismissedAt?: Date | null; keptAt?: Date | null;
  /** Their latest verdict on these words. */
  verdict?: { value: 'true' | 'partly' | 'not_true'; corrected: boolean; at: Date } | null;
  chattedAt?: Date | null; openedAt?: Date | null; seenAt?: Date | null;
}

/** The one outcome of a line: what they said of it outranks what they did
 * with it, and doing anything outranks leaving it. Null: nothing is known. */
export function landingOf(line: LineReactions, now: Date): Landing | null {
  const said = (kind: LandingKind, value: number, at: Date, weight = 1): Landing => ({ kind, value, weight, at });
  if (line.dismissedAt) return said('no', -1, line.dismissedAt);
  if (line.keptAt) return said('kept', 1, line.keptAt);
  if (line.verdict?.value === 'not_true') return said('no', -1, line.verdict.at);
  if (line.verdict?.corrected) return said('corrected', LANDING_CORRECTED_VALUE, line.verdict.at);
  if (line.verdict?.value === 'true') return said('yes', 1, line.verdict.at);
  if (line.chattedAt) return said('chatted', 1, line.chattedAt);
  if (line.verdict) return said('partly', 0, line.verdict.at);
  if (line.openedAt) return said('opened', LANDING_OPENED_VALUE, line.openedAt);
  if (line.seenAt && now.getTime() - line.seenAt.getTime() >= LANDING_SETTLE_DAYS * MS_PER_DAY) return said('passed', -1, line.seenAt, LANDING_PASSED_WEIGHT);
  return null;
}

export interface PastLine { shape: HomeLineShape; landing: Landing | null }

const TRAITS = ['type', 'move', 'ground'] as const;
const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/**
 * How much better or worse than this person's usual line a kind of line has
 * gone, in [-1, 1]; 0 with nothing to go on. Pure.
 *
 * AGAINST THEIR OWN AVERAGE, so it learns only from a difference: someone
 * who answers everything, or nothing, moves no kind above another, and a kind
 * that was simply shown more often gains nothing by it.
 */
export function landingTaste(shape: HomeLineShape, past: readonly PastLine[], now: Date): number {
  const read = past.flatMap(({ shape: was, landing }) => {
    if (!landing) return [];
    const age = Math.max(0, now.getTime() - landing.at.getTime()) / MS_PER_DAY;
    return [{ was, value: landing.value, weight: landing.weight * 0.5 ** (age / LANDING_HALF_LIFE_DAYS) }];
  });
  const total = read.reduce((sum, row) => sum + row.weight, 0);
  if (!total) return 0;
  const usual = read.reduce((sum, row) => sum + row.weight * row.value, 0) / total;
  const lifts = TRAITS.map(trait => {
    if (shape[trait] === null) return 0;
    const same = read.filter(row => row.was[trait] === shape[trait]);
    const weight = same.reduce((sum, row) => sum + row.weight, 0);
    return same.reduce((sum, row) => sum + row.weight * (row.value - usual), 0) / (weight + LANDING_PRIOR_WEIGHT);
  });
  return clamp(lifts.reduce((sum, lift) => sum + lift, 0) / TRAITS.length);
}

/**
 * The same lines, in the order this person's past would put them: places in
 * `candidates`, best first. Pure. `candidates` arrive in today's order, and
 * with nothing to go on that order is what comes back: a line that stands
 * second today for another reason than its score is never lifted by it.
 */
export function landingOrder(candidates: readonly HomeLineCandidate[], past: readonly PastLine[], now: Date): number[] {
  let ceiling = Number.POSITIVE_INFINITY;
  return candidates.map((line, index) => {
    ceiling = Math.min(ceiling, line.score ?? 0);
    return { index, score: ceiling * (1 + LANDING_MAX_SHIFT * landingTaste(line, past, now)) };
  }).sort((a, b) => b.score - a.score || a.index - b.index).map(row => row.index);
}

export interface PastHomeLine extends PastLine {
  /** Only when this line's choice was recorded. */
  choice: { id: string; rule: string; candidates: HomeLineCandidate[]; shadowPick: number; at: Date } | null;
}

/**
 * This person's own earlier lead lines, newest first, each wording once, and
 * what came of each. Reads rows other parts of the product already keep; only
 * "seen" and "opened" come from `home_line_choices`. Runs in the background
 * job and in the operator's report, never when home is opened.
 */
export async function loadPastHomeLines(db: Reader, profileId: string, now: Date, windowDays = LANDING_WINDOW_DAYS): Promise<PastHomeLine[]> {
  const since = new Date(now.getTime() - windowDays * MS_PER_DAY);
  /* The line each reading led with. A line dismissed later still led; one
     carried along already dismissed never did. By the reading and not its
     number: the numbers begin again when no reading stood before. */
  const leads = await db.selectDistinctOn([topOfMinds.createdAt, topOfMinds.id], { at: topOfMinds.createdAt, entryId: topOfMindEntries.id,
    type: topOfMindEntries.type, body: topOfMindEntries.body, dismissedAt: topOfMindEntries.dismissedAt,
    lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), gte(topOfMinds.createdAt, since),
      or(isNull(topOfMindEntries.dismissedAt), sql`${topOfMindEntries.dismissedAt} > ${topOfMinds.createdAt}`)))
    .orderBy(desc(topOfMinds.createdAt), desc(topOfMinds.id), sql`${topOfMindEntries.pinnedAt} IS NULL`, asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id))
    .limit(LANDING_HISTORY_READINGS);
  if (!leads.length) return [];
  const bodies = [...new Set(leads.map(row => row.body))];
  const own = eq(topOfMinds.profileId, profileId), theseWords = inArray(topOfMindEntries.body, bodies);
  /* What the reading that stands says of a line outranks an older row of it:
     a dismissal they took back is not a no. */
  const standing = await db.select({ body: topOfMindEntries.body, dismissedAt: topOfMindEntries.dismissedAt, lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId)).where(and(own, eq(topOfMinds.status, 'live'), theseWords));
  const verdicts = await db.selectDistinctOn([topOfMindEntries.body], { body: topOfMindEntries.body, value: feedback.value, at: feedback.createdAt,
    corrected: sql<boolean>`${feedback.correctionText} IS NOT NULL` })
    .from(feedback).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, feedback.targetId)).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(feedback.profileId, profileId), own, eq(feedback.targetType, 'top_of_mind_entry'), theseWords,
      sql`coalesce(${feedback.targetRevision}, 1) = ${topOfMindEntries.bodyRevision}`))
    .orderBy(topOfMindEntries.body, desc(feedback.createdAt), desc(feedback.id));
  const hashOf = (body: string) => openingSubjectHash('top_of_mind_entry', '', body);
  /* A chat counts once they said something in it. */
  const chats = await db.select({ hash: conversations.subjectHash, at: sql<string>`min(${conversations.createdAt})::text` }).from(conversations)
    .where(and(eq(conversations.profileId, profileId), isNull(conversations.deletedAt), inArray(conversations.subjectHash, bodies.map(hashOf)),
      sql`EXISTS (SELECT 1 FROM conversation_messages m WHERE m.profile_id = ${profileId}::uuid AND m.conversation_id = ${conversations.id} AND m.role = 'user')`))
    .groupBy(conversations.subjectHash);
  const choices = await db.select({ choice: homeLineChoices, body: topOfMindEntries.body }).from(homeLineChoices)
    .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, homeLineChoices.entryId))
    .where(and(eq(homeLineChoices.profileId, profileId), theseWords)).orderBy(desc(homeLineChoices.createdAt));

  return bodies.map(body => {
    const row = leads.find(lead => lead.body === body)!;
    const state = standing.find(line => line.body === body) ?? row, verdict = verdicts.find(line => line.body === body);
    const chat = chats.find(line => line.hash === hashOf(body)), stored = choices.find(line => line.body === body)?.choice;
    return {
      shape: stored?.candidates[0] ?? lineShape({ type: row.type, body, savedAt: null }),
      landing: landingOf({ dismissedAt: state.dismissedAt, keptAt: state.lockedAt ?? state.pinnedAt, verdict: verdict ?? null,
        chattedAt: chat ? new Date(chat.at) : null, openedAt: stored?.openedAt, seenAt: stored?.seenAt }, now),
      choice: stored ? { id: stored.id, rule: stored.rule, candidates: stored.candidates, shadowPick: stored.shadowPick, at: stored.createdAt } : null,
    };
  });
}

/** What a choice came to, before it is written: labels and places only. */
export interface ShadowChoice { candidates: HomeLineCandidate[]; shadowPick: number; reactionsRead: number }

/** What this order would have said. `candidates` in today's order. */
export async function shadowChoice(db: Reader, profileId: string, candidates: HomeLineCandidate[], now: Date): Promise<ShadowChoice> {
  /* One line is not a choice: nothing is read for it. */
  if (candidates.length < 2) return { candidates, shadowPick: 0, reactionsRead: 0 };
  const past = await loadPastHomeLines(db, profileId, now);
  return { candidates, shadowPick: landingOrder(candidates, past, now)[0]!, reactionsRead: past.filter(line => line.landing).length };
}

/** Write the choice beside the reading that carries it, in its transaction. */
export async function recordHomeLineChoice(db: Pick<Db, 'insert'>, input: { profileId: string; topOfMindId: string; entryId: string; choice: ShadowChoice }): Promise<void> {
  /* Written out field by field: nothing but these labels can be stored. */
  await db.insert(homeLineChoices).values({ profileId: input.profileId, topOfMindId: input.topOfMindId, entryId: input.entryId, rule: LANDING_RULE,
    candidates: input.choice.candidates.map(({ type, move, ground, score }) => ({ type, move, ground, score })),
    shadowPick: input.choice.shadowPick, reactionsRead: input.choice.reactionsRead }).onConflictDoNothing();
}

/**
 * The line was on screen, or was opened: the first time each, on the row its
 * choice made. By its words, because a line gets a new entry with every
 * version of the reading. False when there is nothing to mark: another
 * person's line, one the person wrote, or one from before choices were kept.
 */
export async function markHomeLine(db: Pick<Db, 'select' | 'update'>, input: { profileId: string; entryId: string; act: 'seen' | 'opened' }): Promise<boolean> {
  const [line] = await db.select({ body: topOfMindEntries.body }).from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMindEntries.id, input.entryId), eq(topOfMinds.profileId, input.profileId))).limit(1);
  if (!line) return false;
  const [row] = await db.select({ id: homeLineChoices.id }).from(homeLineChoices).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, homeLineChoices.entryId))
    .where(and(eq(homeLineChoices.profileId, input.profileId), eq(topOfMindEntries.body, line.body))).orderBy(desc(homeLineChoices.createdAt)).limit(1);
  if (!row) return false;
  const first = input.act === 'opened' ? homeLineChoices.openedAt : homeLineChoices.seenAt;
  /* Opened is also seen: it cannot have been opened off screen. */
  const marked = await db.update(homeLineChoices).set({ seenAt: sql`coalesce(${homeLineChoices.seenAt}, now())`,
    ...(input.act === 'opened' ? { openedAt: sql`now()` } : {}) })
    .where(and(eq(homeLineChoices.id, row.id), eq(homeLineChoices.profileId, input.profileId), isNull(first))).returning({ id: homeLineChoices.id });
  return marked.length > 0;
}
