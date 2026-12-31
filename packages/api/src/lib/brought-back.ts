/**
 * ═══ ONE OF THEIR OWN, BROUGHT BACK (goal `end-the-geography-of-ambition`; 2026-12-29) ═══
 *
 * What moved them in the week goes quiet at home. The ones who kept going had already
 * done something with it. So on the last evening WAKA asks them to pick one, and that one
 * comes back twice, with one press each time:
 *
 *   evening  from the last talk to five the next morning: pick one for an evening at home.
 *            Nothing of theirs is shown until they ask to see it.
 *   quiet    the first time they have been home, and saved nothing, for five days: the one
 *            they picked, once, with one small act.
 *   stayed   three weeks on, until two months: the one they picked. What became of it?
 *            Asked only of something to do; else it comes back plainly (`meansToDo`).
 *
 * ONLY WHAT THEY PRESSED COMES BACK BY ITSELF. No rule here can know what an inspiration
 * says, so WAKA lifts none of them on its own, and nowhere asks whether an old one still
 * matters. Somebody who picked nothing is brought nothing.
 *
 *   alone    BUILT AND OFF (`ASKS_ANYBODY`): for anybody, a month after the last save, one
 *            they pressed themselves before and were never asked about.
 *
 * NEVER A REMINDER. Nothing says how long it has been or that nothing was saved. Shown
 * and not pressed is an answer too: it stands a while behind the first line and goes.
 *
 * NO MODEL. Which one is a choice made in code from what they typed themselves: never a
 * link, a picture, an answer to WAKA's question, something shared in, something tender,
 * or one that has gone quiet.
 *
 * "GONE QUIET" TAKES NOTHING AWAY. It stays saved and read. WAKA does not raise it by
 * itself again until something they save later touches it (`goneQuiet`).
 *
 * THE PROGRAM'S END is the end of its last talk on the schedule. A talk taken off keeps
 * its row and has no say in it (`removed_at`), as it has none in the week's reading.
 *
 * ONLY THIS PERSON'S: every read and write is by one profile id. The one reader across
 * people is `program-month-on.ts`, and it counts.
 */
import { and, asc, eq, gte, inArray, isNull, lt, ne, sql, type SQL } from 'drizzle-orm';

import { broughtBack, inspirations, lineReactions, type BroughtBackAnswer, type BroughtBackKind } from '../db/index.js';
import { meansToDo } from '../../../web/src/lib/line-asks.js';
import { fitToShow } from './fit-to-show.js';
import type { getDb } from './db.js';
import { letters } from './shared-words.js';
import { together } from './together.js';
import { beingRead, clearOfTender, notTender } from './tender.js';
import { readWeekAtHome, type WeekReadingView } from './week-reading.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select' | 'execute'>;
const DAY = 86_400_000;

/** The most of the week's they are shown when they look for one. */
const LOOK_MOST = 3;
/** The week is said on the first day home is opened, and not once the week is this far behind. */
export const WEEK_UNTIL_DAY = 4;
export const QUIET_AFTER_DAYS = 5;
export const STAYED_FROM_DAY = 21;
export const STAYED_UNTIL_DAY = 60;
/** Seen and not pressed, it stands this long behind the first line. */
export const STAYED_STANDS_DAYS = 7;
export const ALONE_AFTER_DAYS = 30;
/** A press can be changed until then: the same visit, however long it is left open. */
const CHANGE_WITHIN_MS = DAY;
const WORDS_MIN = 8, WORDS_MAX = 220, READ_MOST = 240;

/** The answers each can take. */
export const ANSWERS: Record<Exclude<BroughtBackKind, 'week' | 'here'>, readonly BroughtBackAnswer[]> = {
  evening: ['picked', 'passed'], quiet: ['sent', 'passed'], stayed: ['did', 'still', 'gone_quiet'], alone: ['did', 'still', 'gone_quiet'],
};

/**
 * One they said has gone quiet, and nothing saved since touches it: no line joins the
 * two and no pattern rests on both. A condition on `inspirations`, or on `id`.
 */
export const goneQuiet = (profileId: string, id: SQL = sql`"inspirations"."id"`): SQL => sql`EXISTS (SELECT 1 FROM brought_back quiet
  WHERE quiet.profile_id = ${profileId}::uuid AND quiet.inspiration_id = ${id} AND quiet.answer = 'gone_quiet'
    AND NOT EXISTS (SELECT 1 FROM inspirations newer WHERE newer.profile_id = ${profileId}::uuid AND newer.created_at > quiet.answered_at AND (
      EXISTS (SELECT 1 FROM save_reactions line WHERE line.profile_id = ${profileId}::uuid AND line.inspiration_id = newer.id AND quiet.inspiration_id = ANY(line.connects_to))
      OR EXISTS (SELECT 1 FROM signal_evidence mine JOIN signal_evidence other ON other.signal_id = mine.signal_id AND other.owner_profile_id = mine.owner_profile_id
        WHERE mine.owner_profile_id = ${profileId}::uuid AND mine.inspiration_id = quiet.inspiration_id AND other.inspiration_id = newer.id))))`;

/**
 * WHAT MAY COME BACK BY ITSELF, on its own or under an older line. A condition on
 * `inspirations`, and the one place for it: not gone quiet, and not judged to speak of
 * something WAKA leaves alone (`tender.ts`), whenever that was judged.
 */
export const mayComeBack = (profileId: string): SQL => sql`(NOT ${goneQuiet(profileId)} AND ${notTender()} AND NOT ${beingRead()})`;

/** What they pressed themselves: the ones they picked for an evening. */
const holds = async (db: Pick<Db, 'select'>, profileId: string): Promise<Set<string | null>> => new Set((await db.select({ id: broughtBack.inspirationId }).from(broughtBack)
  .where(and(eq(broughtBack.profileId, profileId), eq(broughtBack.answer, 'picked')))).map(row => row.id));

export interface Program { groupId: string; name: string; first: Date; last: Date; /** Five in the morning after the last talk, where the program is. */ home: Date; zone: string }

/** The program of theirs that ended last, as its schedule stands now. A talk that runs past midnight is still that evening's. */
export async function lastProgram(db: Pick<Db, 'execute'>, profileId: string, now: Date): Promise<Program | null> {
  const [row] = await db.execute(sql`SELECT id, name, zone, first, last, (((last - interval '5 hours') AT TIME ZONE zone)::date + 1 + time '05:00') AT TIME ZONE zone AS home FROM (
    SELECT g.id, g.name, coalesce(g.timezone, 'Asia/Seoul') AS zone, min(m.starts_at) AS first, max(m.ends_at) AS last
      FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      JOIN group_moments m ON m.group_id = g.id AND m.removed_at IS NULL
      WHERE gm.profile_id = ${profileId}::uuid AND gm.role = 'member' GROUP BY g.id) week
    WHERE last <= ${now.toISOString()}::timestamptz ORDER BY last DESC LIMIT 1`) as unknown as Array<{ id: string; name: string; zone: string; first: string | Date; last: string | Date; home: string | Date }>;
  return row ? { groupId: row.id, name: row.name, zone: row.zone, first: new Date(row.first), last: new Date(row.last), home: new Date(row.home) } : null;
}

export interface BroughtItem { id: string; words: string; savedAt: string; answer: BroughtBackAnswer | null }
export interface BroughtBackView {
  kind: 'evening' | 'week' | 'quiet' | 'stayed' | 'alone';
  /** The program it is of; null for `alone`. */
  groupId: string | null;
  items: BroughtItem[];
  /** `week` only: what the program is called, so the question says which week it is of. */
  program?: string;
  /** `week` only: the week's reading as it stands, or null where one can be asked for. */
  reading?: Pick<WeekReadingView, 'id' | 'body' | 'verdict' | 'novelty'> | null;
}

const LINK = /https?:\/\/|www\.|\b[\w-]+\.(?:com|net|org|io|co|kr|me|tv|be)\b/iu;
/** Whether these words, alone, are theirs to be reminded of: held to what WAKA would hold up in a picture, since a
    hard night is not to be asked about over three faces, nor offered to be sent. `clear`: judged, as it reads now,
    to be none of what WAKA leaves alone. The words are the net for what was never judged. */
export const canComeBack = (text: string, clear = false): boolean => {
  const words = text.trim();
  return letters(words) >= WORDS_MIN && words.length <= WORDS_MAX && !LINK.test(words) && (clear || fitToShow({ text: words }));
};
/** Something they wished for or meant to do says so in its own words. */
export const wishes = (text: string): boolean =>
  /싶(?:다|어|은|네|었)|좋겠|않을까|해\s?볼까|해\s?봐야|해\s?보자|하면 어떨까|\b(?:i(?:'d| would) (?:like|love)|i (?:want|wish|could)|we could|why not|what if|someday|let'?s)\b/iu.test(text);

type Own = { id: string; text: string; createdAt: Date };

/** What they typed themselves, for its own sake, that can stand alone and has not gone quiet; oldest first. */
async function ownWords(db: Pick<Db, 'select'>, profileId: string, where: SQL | undefined): Promise<Own[]> {
  const rows = await db.select({ id: inspirations.id, text: inspirations.text, createdAt: inspirations.createdAt, clear: clearOfTender() }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, 'app'), isNull(inspirations.arrivedVia), isNull(inspirations.prompt),
      isNull(inspirations.memoryExcludedAt), sql`${inspirations.kind} IS DISTINCT FROM 'decision'`, sql`btrim(${inspirations.text}) <> ''`, mayComeBack(profileId), where))
    .orderBy(sql`${inspirations.createdAt} DESC`, asc(inspirations.id)).limit(READ_MOST);
  return rows.filter(row => canComeBack(row.text, row.clear)).reverse();
}

/** A wish, then the rest, for somebody looking for one; never two of one day while another day has one. */
export function inTurn(rows: readonly Own[], zone: string, most: number): Own[] {
  const dayOf = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(at);
  const order = [...rows].sort((a, b) => Number(wishes(b.text)) - Number(wishes(a.text)));
  const chosen: Own[] = [], seen = new Set<string>(), said = new Set<string>();
  const take = (row: Own) => { chosen.push(row); seen.add(dayOf(row.createdAt)); said.add(row.text.trim()); };
  for (const row of order) if (chosen.length < most && !seen.has(dayOf(row.createdAt)) && !said.has(row.text.trim())) take(row);
  for (const row of order) if (chosen.length < most && !chosen.includes(row) && !said.has(row.text.trim())) take(row);
  return chosen;
}

const view = (row: Own, answer: BroughtBackAnswer | null = null): BroughtItem => ({ id: row.id, words: row.text.trim(), savedAt: row.createdAt.toISOString(), answer });

/**
 * NOBODY OUTSIDE A PROGRAM IS ASKED ABOUT AN OLD ONE (2026-12-29). Off here, in code. It may
 * come on only for something they pressed themselves, and only once `lib/tender.ts` says it
 * is none of what WAKA leaves alone.
 */
const ASKS_ANYBODY = false;
type Asking = { /** `ASKS_ANYBODY`, for the tests that hold what it would do. */ anybody?: boolean; today: Date; now?: Date; /** `WAKA_COHORTS`: without it nothing of a program is read. */ programs: boolean };

/** What stands to be brought back now, or nothing. Reads only. `today`: the start of their own day. */
export async function readBroughtBack(db: Reader, profileId: string, { today, now = new Date(), programs, anybody = ASKS_ANYBODY }: Asking): Promise<BroughtBackView | null> {
  return standing(db, profileId, programs ? await lastProgram(db, profileId, now) : null, { today, now, anybody });
}

/** Home's own question: that they are here is written beside it, the program looked up once for both. */
export async function openBroughtBack(db: Db, profileId: string, { today, now = new Date(), programs, anybody = ASKS_ANYBODY }: Asking): Promise<BroughtBackView | null> {
  const program = programs ? await lastProgram(db, profileId, now) : null;
  const [, back] = await together(() => noteHere(db, profileId, program, now), () => standing(db, profileId, program, { today, now, anybody }));
  return back;
}

async function standing(db: Reader, profileId: string, program: Program | null, { today, now, anybody }: { today: Date; now: Date; anybody: boolean }): Promise<BroughtBackView | null> {
  const daysHome = program ? (now.getTime() - program.home.getTime()) / DAY : Infinity;
  if (program && daysHome < STAYED_UNTIL_DAY) return ofProgram(db, profileId, program, daysHome, today, now);
  return anybody ? alone(db, profileId, today, now) : null;
}

/** Whether home has one of their own to bring now, or had this evening's answered since `began`: the program's lines wait for it (`program-evening.ts`). */
export async function theirOwnFirst(db: Reader, profileId: string, { today, began, now }: { today: Date; began: Date; now: Date }): Promise<boolean> {
  if (await readBroughtBack(db, profileId, { today, now, programs: true })) return true;
  return (await db.select({ kind: broughtBack.kind }).from(broughtBack).where(and(eq(broughtBack.profileId, profileId), eq(broughtBack.kind, 'evening'), gte(broughtBack.shownAt, began))).limit(1)).length > 0;
}

async function ofProgram(db: Reader, profileId: string, program: Program, daysHome: number, today: Date, now: Date): Promise<BroughtBackView | null> {
  const kind = daysHome < 0 ? 'evening' : daysHome < WEEK_UNTIL_DAY ? 'week' : daysHome >= STAYED_FROM_DAY ? 'stayed' : daysHome >= QUIET_AFTER_DAYS ? 'quiet' : null;
  if (!kind) return null;
  const week = () => ownWords(db, profileId, and(gte(inspirations.createdAt, new Date(program.first.getTime() - DAY)), lt(inspirations.createdAt, program.home)));
  const [rows, ofWeek, atHome] = await together(() => db.select().from(broughtBack).where(and(eq(broughtBack.profileId, profileId), eq(broughtBack.groupId, program.groupId))),
    () => kind === 'evening' ? week() : [], () => kind === 'week' ? readWeekAtHome(db, profileId, program.groupId, program.first) : null);
  const mine = rows.filter(row => row.kind === kind), picked = rows.find(row => row.answer === 'picked')?.inspirationId ?? null;
  const base = { kind, groupId: program.groupId } as const;
  /* The one they picked, while it may still come back; silently nothing when it may not. */
  const held = async () => picked ? (await week()).find(row => row.id === picked) ?? null : null;

  if (kind === 'evening') {
    const passed = new Set(mine.filter(row => row.answer === 'passed').map(row => row.inspirationId));
    if (picked || passed.size >= LOOK_MOST) return null;
    const items = inTurn(ofWeek, program.zone, READ_MOST).filter(row => !passed.has(row.id)).slice(0, LOOK_MOST - passed.size);
    return items.length ? { ...base, items: items.map(row => view(row)) } : null;
  }
  if (atHome) {
    const { reading } = atHome;
    if (mine.some(row => row.shownAt < today)) return null;
    if (reading) return reading.verdict ? null : { ...base, items: [], reading: { id: reading.id, body: reading.body, verdict: null, novelty: null } };
    /* Nothing is written for them unasked: the press asks, as it does on their week's own page. */
    return await atHome.enough() ? { ...base, program: program.name, items: [], reading: null } : null;
  }
  if (kind === 'quiet') {
    const shown = mine[0];
    if (shown && (shown.answer || shown.shownAt < today)) return null;
    const [last] = await db.select({ at: sql<string | Date | null>`max(${inspirations.createdAt})` }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, 'app')));
    if (last?.at && now.getTime() - new Date(last.at).getTime() < QUIET_AFTER_DAYS * DAY) return null;
    const item = await held();
    return item ? { ...base, items: [view(item)] } : null;
  }
  const first = mine.reduce<Date | null>((least, row) => !least || row.shownAt < least ? row.shownAt : least, null);
  if (first && now.getTime() - first.getTime() > STAYED_STANDS_DAYS * DAY) return null;
  const item = mine.some(row => row.answer) ? null : await held();
  /* One that gave them nothing to do is not asked about. It comes back as a memo does, in the first of those days and
     never counted as a question; whatever they have felt at it, they have answered. */
  if (item && !meansToDo(item.text) && (daysHome >= STAYED_FROM_DAY + STAYED_STANDS_DAYS || await feltAt(db, profileId, item.id))) return null;
  return item ? { ...base, items: [view(item)] } : null;
}

async function alone(db: Reader, profileId: string, today: Date, now: Date): Promise<BroughtBackView | null> {
  const monthAgo = new Date(now.getTime() - ALONE_AFTER_DAYS * DAY);
  const [last] = await db.select({ at: sql<string | Date | null>`max(${inspirations.createdAt})` }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, 'app')));
  if (!last?.at || new Date(last.at) > monthAgo) return null;
  const rows = await db.select().from(broughtBack).where(and(eq(broughtBack.profileId, profileId), inArray(broughtBack.kind, ['alone', 'stayed'])));
  const standing = rows.find(row => row.kind === 'alone' && row.shownAt >= today && !row.answer);
  if (!standing && rows.some(row => (row.answeredAt ?? row.shownAt) > monthAgo)) return null;
  const asked = new Set(rows.map(row => row.inspirationId)), pressed = await holds(db, profileId);
  const own = (await ownWords(db, profileId, lt(inspirations.createdAt, monthAgo))).reverse();
  const item = standing ? own.find(row => row.id === standing.inspirationId) : own.filter(row => pressed.has(row.id) && !asked.has(row.id) && meansToDo(row.text)).sort((a, b) => Number(wishes(b.text)) - Number(wishes(a.text)))[0];
  return item ? { kind: 'alone', groupId: null, items: [view(item)] } : null;
}

/** Whether they have pressed a face at this memo (`line-reactions.ts`). */
const feltAt = async (db: Pick<Db, 'select'>, profileId: string, id: string): Promise<boolean> =>
  (await db.select({ id: lineReactions.id }).from(lineReactions).where(and(eq(lineReactions.profileId, profileId), eq(lineReactions.saveId, id))).limit(1)).length > 0;

export type BroughtResult = 'kept' | 'missing' | 'closed';

/** It was in front of them. Only of what stands now, so nothing can be marked that was not offered. */
export async function markBrought(db: Db, profileId: string, input: { kind: keyof typeof ANSWERS | 'week'; id?: string | null | undefined }, asking: Asking): Promise<BroughtResult> {
  const now = asking.now ?? new Date(), stands = await readBroughtBack(db, profileId, { ...asking, now });
  if (stands?.kind !== input.kind || (input.kind === 'week' ? input.id : !stands.items.some(item => item.id === input.id))) return 'missing';
  await db.insert(broughtBack).values({ profileId, groupId: stands.groupId, inspirationId: input.id ?? null, kind: input.kind, shownAt: now }).onConflictDoNothing();
  return 'kept';
}

/** The press; null takes it back. It can be changed the same day, while the question stands. */
export async function answerBrought(db: Db, profileId: string, input: { kind: keyof typeof ANSWERS; id: string; answer: BroughtBackAnswer | null }, asking: Asking): Promise<BroughtResult> {
  const now = asking.now ?? new Date();
  if (input.answer && !ANSWERS[input.kind].includes(input.answer)) return 'missing';
  if (!(input.kind === 'alone' ? asking.anybody ?? ASKS_ANYBODY : asking.programs)) return 'missing';
  const mine = and(eq(broughtBack.profileId, profileId), eq(broughtBack.kind, input.kind), eq(broughtBack.inspirationId, input.id));
  const [had] = await db.select().from(broughtBack).where(mine).limit(1);
  if (!had) {
    if (!input.answer) return 'missing';
    const marked = await markBrought(db, profileId, input, asking);
    if (marked !== 'kept') return marked;
  } else if (had.answeredAt && now.getTime() - had.answeredAt.getTime() > CHANGE_WITHIN_MS) return 'closed';
  /* The program's counts are taken once, after this: nothing changes under them. */
  if (input.kind === 'stayed') {
    const program = await lastProgram(db, profileId, now);
    if (!program || now.getTime() - program.home.getTime() >= STAYED_UNTIL_DAY * DAY) return 'closed';
  }
  await db.update(broughtBack).set({ answer: input.answer, answeredAt: input.answer ? now : null }).where(mine);
  /* One evening, one pick. */
  if (input.answer === 'picked') await db.update(broughtBack).set({ answer: null, answeredAt: null })
    .where(and(eq(broughtBack.profileId, profileId), eq(broughtBack.kind, 'evening'), eq(broughtBack.answer, 'picked'), ne(broughtBack.inspirationId, input.id), had?.groupId ? eq(broughtBack.groupId, had.groupId) : sql`${broughtBack.groupId} = (SELECT group_id FROM brought_back WHERE profile_id = ${profileId}::uuid AND kind = 'evening' AND inspiration_id = ${input.id}::uuid)`));
  return 'kept';
}

/** They opened WAKA while the program's question stood: once, so a program can be told how many never did. */
async function noteHere(db: Db, profileId: string, program: Program | null, now: Date): Promise<void> {
  const days = program ? (now.getTime() - program.home.getTime()) / DAY : -1;
  if (!program || days < STAYED_FROM_DAY || days >= STAYED_UNTIL_DAY) return;
  await db.insert(broughtBack).values({ profileId, groupId: program.groupId, kind: 'here', shownAt: now }).onConflictDoNothing();
}
