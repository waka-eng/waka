/**
 * ═══ HOW THEIR THOUGHTS CHANGED, AND WHAT MOVED THEM (founder, 2026-12-29:
 * "i also think its valuable to show uer how their top of mind evolved over time",
 * "seeing progress of it evolving via certain inspirations being saved,
 * experiences being experienced sounds so valuable") ═══
 *
 * Every reading there ever was is kept, so nothing new is stored and no model is asked.
 * A thought is a line that stated, once, by its words. What this says is only what is
 * on record:
 *
 *   ONE THOUGHT CAME AFTER ANOTHER when they share something: an inspiration both were
 *   written from, or a pattern both cite. Two that share nothing are two thoughts, and
 *   neither became the other.
 *   AN INSPIRATION MOVED IT when the newer line is stored as written from it
 *   (`ground_save_ids`) and it was saved after the earlier one was first said. With
 *   none, nothing is said to have. The page lets it fall into WAKA by itself (2026-12-31),
 *   so only one judged a no for the words it has now (`clearOfTender`); another is left
 *   out, and nothing is said of it.
 *   A TALK is named when the inspiration was marked in their own note of that talk.
 *
 * SAID AGAIN IN OTHER WORDS IT IS ONE THOUGHT: the newest words, on the day it first came.
 *
 * WHAT NEVER APPEARS: a line they took away, said no to, or rewrote (their own words
 * stand for it); one that is no longer said (`hidden-lines.ts`); one whose inspiration
 * is gone, edited or left out of memory. A line from before the bar (`LINE_BAR_SINCE`)
 * appears only when they said yes to it: of 32 such first lines judged, none passed
 * (docs/goals/lines-worth-reading.md), and the check in code cannot tell which are poor.
 * No age limit: this is where they go back.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { askBeyond } from '../../../web/src/lib/same-thought.js';
import { groupMoments, inspirationNoteOrigins, inspirations, notes, topOfMindEntries } from '../db/index.js';
import type { getDb } from './db.js';
import { groundStands } from './earlier-statement.js';
import { loadGroundSaves, sharedLines, type GroundSave } from './ground-saves.js';
import { hiddenLineIds } from './hidden-lines.js';
import { readLineReactions } from './felt-thoughts.js';
import type { Answered } from '../../../web/src/lib/line-does.js';
import type { LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { isTheSameSentence } from './person-answers.js';
import { personalEntrySupportCurrent } from './personal-output.js';
import { clearOfTender, loadLiftable } from './tender.js';
import { together } from './together.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'selectDistinctOn' | 'execute'>;

/** The most different lines looked at, newest first: more than a year of them. */
const LINES_READ = 400;
export const PAST_PAGE = 12;

export interface Thought { id: string; text: string; /** When it was first said. */ at: Date; live: boolean;
  signalIds: readonly string[]; saveIds: readonly string[] }
export interface Moved<T> { thought: T; /** It came after the one before it in this order. */ follows: boolean; movedBy: string[] }

const shares = (a: Thought, b: Thought) => a.saveIds.some(id => b.saveIds.includes(id)) || a.signalIds.some(id => b.signalIds.includes(id));

/** Pure. Each thought once, the newest first, those that came one after another together. `savedAt`: when each inspiration was saved. */
export function howTheyChanged(lines: readonly Thought[], savedAt: ReadonlyMap<string, Date>): Array<Moved<Thought>> {
  const thoughts: Thought[] = [];
  for (const line of [...lines].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const again = thoughts.findIndex(one => isTheSameSentence(line.text, [one.text]) || shares(one, line) && askBeyond(one.text, [line.text]) === null);
    if (again < 0) thoughts.push(line);
    /* Its newest words and what it stands on now; the day, and what it was first written from, are the first's. */
    else thoughts[again] = { ...line, at: thoughts[again]!.at, saveIds: thoughts[again]!.saveIds, signalIds: [...new Set([...thoughts[again]!.signalIds, ...line.signalIds])] };
  }
  const after = new Map<Thought, Thought>(), taken = new Set<Thought>();
  thoughts.forEach((thought, at) => {
    const before = thoughts.slice(0, at).reverse().find(one => one.at < thought.at && !taken.has(one) && shares(one, thought));
    if (before) { after.set(thought, before); taken.add(before); }
  });
  /* From the newest back: each one, then what it came after, and so on. */
  return thoughts.filter(one => !taken.has(one)).reverse().flatMap(newest => {
    const strand: Array<Moved<Thought>> = [];
    for (let thought: Thought | undefined = newest; thought; thought = after.get(thought)) {
      const before = after.get(thought), at = thought.at;
      strand.push({ thought, follows: Boolean(before), movedBy: !before ? [] : thought.saveIds.filter(id => { const saved = savedAt.get(id); return saved && saved > before.at && saved <= at && !before.saveIds.includes(id); }) });
    }
    return strand;
  });
}

export interface PastThought { id: string; text: string; at: string; live: boolean; follows: boolean;
  /** Their words over a line they put right: no chat begins from what they crossed out. */
  theirs?: true;
  /** It may be on a picture made to be shown (`web/ThenNowShare`): every save under it was judged a no for the words it has
      now, and our own lists say nothing of any. Not so where nothing is known of what it stands on. */
  mayShare?: true;
  /** What they felt at it (`line-reactions.ts`), as it stands now. */
  reaction?: LineReactionKind;
  /** What the line did when they felt it (`line-answers.ts`). */
  reactionTo?: Answered;
  movedBy: Array<GroundSave & { /** The talk whose note it was marked in. */ talk?: string }>;
  /** What the saves it was written from share (`sharedLines`); null when it cannot be said. */
  inCommon: string | null;
  /** What the line was written from, for its own page. */
  groundSaves: GroundSave[] }

const ids = (value: unknown): string[] => Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
const sameSet = (a: readonly string[], b: readonly string[]) => a.length > 0 && a.length === b.length && a.every(id => b.includes(id));

/** Of these, the ones held out to be shown to others: as strict as a line held out to people (`people-found.ts`). */
async function mayBeShown(db: Db, profileId: string, thoughts: readonly Thought[]): Promise<ReadonlySet<string>> {
  if (!thoughts.length) return new Set();
  const rows = await db.select({ id: topOfMindEntries.id, under: sql<string[]>`ARRAY(SELECT i.id::text FROM inspirations i WHERE i.profile_id = ${profileId}::uuid
      AND CASE WHEN jsonb_typeof("top_of_mind_entries"."ground_save_ids") = 'array' AND jsonb_array_length("top_of_mind_entries"."ground_save_ids") > 0 THEN "top_of_mind_entries"."ground_save_ids" ? i.id::text
        ELSE EXISTS (SELECT 1 FROM top_of_mind_entry_signals c JOIN signal_evidence ev ON ev.signal_id = c.signal_id WHERE c.entry_id = "top_of_mind_entries"."id" AND ev.inspiration_id = i.id) END)` })
    .from(topOfMindEntries).where(inArray(topOfMindEntries.id, thoughts.map(one => one.id)));
  /* What it was first written from too: said again it is the same thought. */
  const under = new Map(rows.map(row => [row.id, [...new Set([...row.under, ...thoughts.find(one => one.id === row.id)!.saveIds])]])), ids = [...new Set([...under.values()].flat())];
  if (!ids.length) return new Set();
  const liftable = await loadLiftable(db as never, profileId, ids);
  const clear = new Set((await db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), clearOfTender()))).map(row => row.id));
  return new Set([...under].filter(([, of]) => of.length > 0 && of.every(id => clear.has(id) && liftable.has(id))).map(([id]) => id));
}

/** A page of them, newest first, after the thought `before`; none at all when there is only one. */
export async function pastThoughts(db: Db, profileId: string, before?: string, now = new Date()): Promise<{ thoughts: PastThought[]; next: string | null;
  /** With the first page: which day each of them came, in the same order. Only of those that are shown, so nothing tells of another. */
  days?: Array<{ id: string; at: string }> }> {
  const me = sql`${profileId}::uuid`;
  /* The newest row with these words speaks for them, whatever was answered to it since. */
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, common: topOfMindEntries.common, groundSaveIds: topOfMindEntries.groundSaveIds,
    lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt,
    first: sql<string>`mine.first_at::text`, version: sql<number>`mine.version`, live: sql<boolean>`mine.live`,
    signalIds: sql<string[]>`ARRAY(SELECT cited.signal_id::text FROM top_of_mind_entry_signals cited WHERE cited.entry_id = "top_of_mind_entries"."id" AND cited.signal_id IS NOT NULL ORDER BY cited.id)`,
    stands: sql<boolean>`${personalEntrySupportCurrent(profileId)} AND ${groundStands(profileId)}`,
    answer: sql<{ value: string; words: string } | null>`(SELECT jsonb_build_object('value', answer.value, 'words', btrim(coalesce(answer.correction_text, ''))) FROM feedback answer
      JOIN top_of_mind_entries judged ON judged.id = answer.target_id JOIN top_of_minds held ON held.id = judged.top_of_mind_id
      WHERE answer.profile_id = ${me} AND held.profile_id = ${me} AND answer.target_type = 'top_of_mind_entry'
        AND coalesce(answer.target_revision, 1) = judged.body_revision AND judged.body = "top_of_mind_entries"."body"
      ORDER BY answer.created_at DESC, answer.id DESC LIMIT 1)` })
    .from(topOfMindEntries).innerJoin(sql`(SELECT * FROM (SELECT line.id, held.version, held.status = 'live' AS live, min(held.created_at) OVER (PARTITION BY line.body) AS first_at,
        row_number() OVER (PARTITION BY line.body ORDER BY held.version DESC, line.sort_order) AS turn
      FROM top_of_mind_entries line JOIN top_of_minds held ON held.id = line.top_of_mind_id WHERE held.profile_id = ${me}) every_line
      WHERE turn = 1 ORDER BY first_at DESC LIMIT ${LINES_READ}) AS mine`, sql`mine.id = ${topOfMindEntries.id}`);
  const theirs = rows.filter(row => row.lockedAt);
  /* Their own words in its place, in a later reading, from the same inspirations. */
  const rewritten = (row: (typeof rows)[number]) => !row.lockedAt && theirs.some(own => own.version >= row.version && (sameSet(ids(own.groundSaveIds), ids(row.groundSaveIds)) || !ids(own.groundSaveIds).length && !ids(row.groundSaveIds).length && sameSet(own.signalIds, row.signalIds)));
  const said = rows.filter(row => row.stands && !row.dismissedAt && !rewritten(row)).flatMap(row => {
    const right = row.answer?.value === 'partly' && row.answer.words;
    const text = right || (!row.answer || row.answer.value === 'true' && !row.answer.words ? row.body : '');
    return text && !asksOrOffers(text) ? [{ ...row, text, right: Boolean(right) }] : [];
  });
  const saveIds = [...new Set(said.flatMap(row => ids(row.groundSaveIds)))];
  const [hidden, saved] = await together(() => said.length > 1 ? hiddenLineIds(db, profileId, said.filter(row => !row.right), now) : new Set<string>(),
    () => saveIds.length ? db.select({ id: inspirations.id, at: inspirations.createdAt }).from(inspirations).where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, saveIds), clearOfTender())) : []);
  const all = howTheyChanged(said.filter(row => !hidden.has(row.id)).map(row => ({ id: row.id, text: row.text, at: new Date(row.first), live: row.live, signalIds: row.signalIds, saveIds: ids(row.groundSaveIds) })),
    new Map(saved.map(row => [row.id, row.at])));
  const from = before ? all.findIndex(one => one.thought.id === before) + 1 : 0;
  if (all.length < 2 || before && !from) return { thoughts: [], next: null };
  const page = all.slice(from, from + PAST_PAGE), moved = page.flatMap(one => one.movedBy);
  const [grounds, talks, felt] = await together(() => loadGroundSaves(db, profileId, page.flatMap(({ thought, movedBy }) => [
    { id: thought.id, signalIds: thought.signalIds, storedSaveIds: ids(rows.find(row => row.id === thought.id)!.groundSaveIds), min: 1 },
    { id: `moved:${thought.id}`, signalIds: thought.signalIds, storedSaveIds: movedBy, only: true }])),
  () => moved.length ? db.select({ id: inspirationNoteOrigins.inspirationId, title: groupMoments.title }).from(inspirationNoteOrigins)
    .innerJoin(notes, and(eq(notes.id, inspirationNoteOrigins.noteId), eq(notes.profileId, inspirationNoteOrigins.profileId)))
    .innerJoin(groupMoments, and(eq(groupMoments.id, notes.groupMomentId), isNull(groupMoments.removedAt)))
    .where(and(eq(inspirationNoteOrigins.profileId, profileId), inArray(inspirationNoteOrigins.inspirationId, moved))) : [],
  () => readLineReactions(db, profileId));
  const common = await sharedLines(db, profileId, said.filter(row => !row.right && page.some(one => one.thought.id === row.id)), id => grounds.get(id) ?? []);
  const shown = await mayBeShown(db, profileId, page.map(one => one.thought));
  const talkOf = new Map(talks.map(row => [row.id, row.title]));
  return { next: from + PAST_PAGE < all.length ? page.at(-1)!.thought.id : null, ...(before ? {} : { days: all.map(({ thought }) => ({ id: thought.id, at: thought.at.toISOString() })) }), thoughts: page.map(({ thought, follows }) => ({ id: thought.id, text: thought.text, at: thought.at.toISOString(), live: thought.live, follows, ...(shown.has(thought.id) ? { mayShare: true as const } : {}), ...(said.find(row => row.id === thought.id)!.right ? { theirs: true as const } : felt.has(thought.text) ? { reaction: felt.get(thought.text)!.kind, ...(felt.get(thought.text)!.to ? { reactionTo: felt.get(thought.text)!.to } : {}) } : {}),
    movedBy: (grounds.get(`moved:${thought.id}`) ?? []).sort((a, b) => Date.parse(a.savedAt) - Date.parse(b.savedAt)).map(save => ({ ...save, ...(talkOf.has(save.inspirationId) ? { talk: talkOf.get(save.inspirationId)! } : {}) })),
    inCommon: common.get(thought.id) ?? null, groundSaves: grounds.get(thought.id) ?? [] })) };
}
