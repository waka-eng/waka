/**
 * THE MOMENT'S NOTE (goal `the-week-comes-home`, task E2): reads and writes.
 *
 * The note is the student's own running page during a talk. It is never
 * material: nothing here enqueues derivation, embedding or a model call for
 * the note itself, and nothing else in the product reads `notes`. A MARK is
 * the one bridge: it makes an ordinary inspiration from the marked lines (or,
 * with nothing typed, one that holds only the time) and records where it
 * came from, in the same transaction.
 */
import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import { groupInspirations, groupMembers, groupMoments, inspirationNoteOrigins, inspirations, notes } from '../db/index.js';
import type { getDb } from './db.js';
import { requestSignalDerivation } from './inspiration-derivation-requests.js';
import { placeInCohort } from './cohorts.js';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';

type Db = ReturnType<typeof getDb>;

export const NOTE_MAX_CHARS = 50_000;

export interface NoteRecord { id: string; momentId: string | null; text: string; updatedAt: string; marks: Array<{ inspirationId: string; lineStart: number; lineEnd: number; markedAt: string; /** what the speaker was saying, once the talk's recording has been read */ quote: string | null; quoteKo: string | null }> }

/** Of a save that was taken from the talk's page and is no line of its note: a photo, a voice note. */
export const NO_LINE = -1;
/** Of a save whose words stand on no line of the note any more: past the end of the longest note there is. */
export const OFF_PAGE = NOTE_MAX_CHARS + 1;

/**
 * A PHOTO OR A VOICE NOTE TAKEN FROM A TALK'S PAGE STAYS WITH THE TALK (January 10
 * walked, 2026-12-30). A typed line did; these were saved on home and the page never
 * heard of them. Tied to their own note of the talk, as a line is, and read back only
 * to them; nothing is put in the cohort. A talk that is not theirs ties nothing: the
 * save is kept all the same.
 */
export async function tieToTalk(tx: Pick<Db, 'select' | 'insert'>, input: { profileId: string; inspirationId: string; momentId: string; at: Date }): Promise<boolean> {
  if (!await momentIsTheirs(tx as Db, input.profileId, input.momentId)) return false;
  await tx.insert(notes).values({ profileId: input.profileId, groupMomentId: input.momentId }).onConflictDoNothing({ target: [notes.profileId, notes.groupMomentId] });
  const [note] = await tx.select({ id: notes.id }).from(notes).where(and(eq(notes.profileId, input.profileId), eq(notes.groupMomentId, input.momentId)));
  if (!note) return false;
  await tx.insert(inspirationNoteOrigins).values({ profileId: input.profileId, inspirationId: input.inspirationId, noteId: note.id, markedAt: input.at, lineStart: NO_LINE, lineEnd: NO_LINE })
    .onConflictDoNothing({ target: inspirationNoteOrigins.inspirationId });
  return true;
}

/** `FROM` the note a save was pressed in, and its `talk`, while they are in the program. For a read of `inspirations`. */
export const talkOfMoment = (profileId: string) => sql`FROM inspiration_note_origins origin
    JOIN notes note ON note.id = origin.note_id AND note.profile_id = origin.profile_id
    JOIN group_moments talk ON talk.id = note.group_moment_id
    JOIN group_members seat ON seat.group_id = talk.group_id AND seat.profile_id = origin.profile_id
    WHERE origin.profile_id = ${profileId}::uuid AND origin.inspiration_id = ${inspirations.id} AND origin.line_start > ${NO_LINE}`;

/** A moment the person may write under: one of a cohort they sit in. */
export async function momentIsTheirs(db: Db, profileId: string, momentId: string): Promise<boolean> {
  const [row] = await db.select({ id: groupMoments.id }).from(groupMoments)
    .innerJoin(groupMembers, and(eq(groupMembers.groupId, groupMoments.groupId), eq(groupMembers.profileId, profileId)))
    .where(eq(groupMoments.id, momentId));
  return Boolean(row);
}

type Lines = { lineStart: number; lineEnd: number };

/** The marks of a note, each where its words stand in it now (`onItsWords`), and where it was `held` before that. */
async function heldMarks(db: Db, profileId: string, note: { id: string; text: string }) {
  const rows = await db.select({ words: inspirations.text, untouched: sql<boolean>`${inspirations.updatedAt} = ${inspirations.createdAt}`, inspirationId: inspirationNoteOrigins.inspirationId, lineStart: inspirationNoteOrigins.lineStart,
    lineEnd: inspirationNoteOrigins.lineEnd, quote: inspirationNoteOrigins.quote, quoteKo: inspirationNoteOrigins.quoteKo, markedAt: inspirationNoteOrigins.markedAt })
    .from(inspirationNoteOrigins)
    .innerJoin(inspirations, and(eq(inspirations.profileId, inspirationNoteOrigins.profileId), eq(inspirations.id, inspirationNoteOrigins.inspirationId)))
    .where(and(eq(inspirationNoteOrigins.profileId, profileId), eq(inspirationNoteOrigins.noteId, note.id), gt(inspirationNoteOrigins.lineStart, NO_LINE)))
    .orderBy(inspirationNoteOrigins.markedAt, inspirationNoteOrigins.inspirationId);
  return onItsWords(note.text, rows.map((row) => ({ ...row, held: { lineStart: row.lineStart, lineEnd: row.lineEnd } })));
}
type HeldMark = Awaited<ReturnType<typeof heldMarks>>[number];
const shownMarks = (marks: HeldMark[]): NoteRecord['marks'] => marks.map(({ words: _words, untouched: _untouched, held: _held, ...mark }) => ({ ...mark, markedAt: mark.markedAt.toISOString() }));
const marksOf = async (db: Db, profileId: string, note: { id: string; text: string }) => shownMarks(await heldMarks(db, profileId, note));
/** Written down in one statement, however many a line above them moved. */
async function moveMarks(tx: Pick<Db, 'execute'>, profileId: string, marks: readonly HeldMark[]): Promise<void> {
  const moved = marks.filter((mark) => mark.lineStart !== mark.held.lineStart || mark.lineEnd !== mark.held.lineEnd);
  if (!moved.length) return;
  const to = JSON.stringify(moved.map((mark) => ({ id: mark.inspirationId, a: mark.lineStart, b: mark.lineEnd })));
  await tx.execute(sql`UPDATE inspiration_note_origins AS mark SET line_start = next.a, line_end = next.b
    FROM jsonb_to_recordset(${to}::jsonb) AS next(id uuid, a int, b int) WHERE mark.profile_id = ${profileId}::uuid AND mark.inspiration_id = next.id`);
}

/**
 * WHAT A MARK SAYS IS HELD TO THE SAVE ITSELF. Notes written before a mark went with
 * its words, and a save back from Trash, have a number that may be another line's: it
 * is put right as it is read, and nobody's words are touched. A mark stands where its
 * save's words are, or some of its lines; else on the nearest lines that say them and
 * are not all another save's; else on none. A save they changed since says nothing of the
 * line it was taken from, so it stays where it is.
 */
export function onItsWords<T extends Lines & { words: string; untouched: boolean }>(text: string, marks: readonly T[]): T[] {
  const lines = text.split('\n'), bare = lines.map((line) => line.trim()), taken = new Set<number>();
  const take = (at: Lines) => { for (let line = at.lineStart; line <= at.lineEnd && line < lines.length; line += 1) taken.add(line); };
  /** All of them, some of them (the rest was changed), or none. */
  const says = marks.map((mark): 'all' | 'some' | 'none' => {
    if (mark.lineStart >= lines.length) return mark.words ? 'none' : 'all';
    const there = linesOfList(lines, mark.lineStart, mark.lineEnd);
    if (there === mark.words || mark.words && !mark.untouched) return 'all';
    const own = new Set(mark.words.split('\n').map((line) => line.trim()));
    return there && there.split('\n').every((line) => !line.trim() || own.has(line.trim())) ? 'some' : 'none';
  });
  marks.forEach((mark, i) => { if (says[i] === 'all' && mark.words) take(mark); });
  return marks.map((mark, i) => {
    if (says[i] === 'all') return mark;
    const own = mark.words.split('\n'), long = own.length - 1, first = own[0]!.trim();
    let near = -1;
    if (mark.words) for (let at = 0; at + long < lines.length; at += 1) {
      if (bare[at] !== first || near >= 0 && Math.abs(at - mark.lineStart) >= Math.abs(near - mark.lineStart)) continue;
      if (linesOfList(lines, at, at + long) === mark.words && lines.slice(at, at + long + 1).some((_, n) => !taken.has(at + n))) near = at;
    }
    const next = near < 0 ? (says[i] === 'some' ? { lineStart: mark.lineStart, lineEnd: mark.lineEnd } : { lineStart: OFF_PAGE, lineEnd: OFF_PAGE }) : { lineStart: near, lineEnd: near + long };
    take(next);
    return { ...mark, ...next };
  });
}

function record(row: typeof notes.$inferSelect, marks: NoteRecord['marks']): NoteRecord {
  return { id: row.id, momentId: row.groupMomentId, text: row.text, updatedAt: row.updatedAt.toISOString(), marks };
}

export async function readNote(db: Db, profileId: string, momentId: string | null): Promise<NoteRecord | null> {
  const [row] = await db.select().from(notes)
    .where(and(eq(notes.profileId, profileId), momentId ? eq(notes.groupMomentId, momentId) : isNull(notes.groupMomentId)))
    .orderBy(sql`${notes.updatedAt} DESC`).limit(1);
  return row ? record(row, await marksOf(db, profileId, row)) : null;
}

export async function readNoteById(db: Db, profileId: string, noteId: string): Promise<NoteRecord | null> {
  const [row] = await db.select().from(notes).where(and(eq(notes.profileId, profileId), eq(notes.id, noteId)));
  return row ? record(row, await marksOf(db, profileId, row)) : null;
}

/**
 * One note a talk: writing again replaces its words, unless they were begun
 * from other words than the ones held (`was`, '' for none): then nothing is
 * written and what is held is the answer. The row is locked before it is
 * compared, so of two devices at the same moment one is told. The same words
 * again are accepted: that is an answer that was lost.
 */
export async function writeTalkNote(db: Db, input: { profileId: string; momentId: string; text: string; was?: string }): Promise<{ note: NoteRecord; changed: boolean }> {
  return db.transaction(async (tx) => {
    const now = new Date(), mine = and(eq(notes.profileId, input.profileId), eq(notes.groupMomentId, input.momentId));
    /* No note yet: made here, or by whoever was first, whose row is then waited for. */
    const [made] = await tx.insert(notes).values({ profileId: input.profileId, groupMomentId: input.momentId, text: input.text, updatedAt: now })
      .onConflictDoNothing({ target: [notes.profileId, notes.groupMomentId] }).returning();
    if (made) return { note: record(made, []), changed: false };
    const [held] = await tx.select().from(notes).where(mine).for('update');
    if (!held) throw new Error('The note went away while it was being written');
    const stand = await heldMarks(tx as unknown as Db, input.profileId, held), marks = shownMarks(stand);
    if (held.text === input.text) return { note: record(held, marks), changed: false };
    if (input.was !== undefined && input.was !== held.text) return { note: record(held, marks), changed: true };
    const [row] = await tx.update(notes).set({ text: input.text, updatedAt: now }).where(mine).returning();
    /* With its words where they went; and back on them where they were put back. */
    const moved = onItsWords(input.text, stand.map((mark) => ({ ...mark, ...placeNow(held.text, input.text, mark) })));
    await moveMarks(tx, input.profileId, moved);
    return { note: record(row!, shownMarks(moved)), changed: false };
  });
}

/**
 * A SAVED LINE IS ITS WORDS, NOT ITS NUMBER (2026-12-31). The number stayed when the
 * note was written again: a heading typed above a saved line was shown as saved and
 * the line was saved twice; a first line written after "save this moment", or words
 * put into a saved line, said "저장했어요" and were in no save. A mark goes with its
 * words, and stands on no line once they are changed or somebody wrote on its empty one.
 */
export function placeNow(was: string, now: string, mark: { lineStart: number; lineEnd: number }): { lineStart: number; lineEnd: number } {
  const off = { lineStart: OFF_PAGE, lineEnd: OFF_PAGE }, { lineStart, lineEnd } = mark;
  const words = linesOf(was, lineStart, lineEnd);
  if (!words) return linesOf(now, lineStart, lineEnd) ? off : { lineStart, lineEnd };
  const from = was.split('\n'), to = now.split('\n'), shorter = Math.min(from.length, to.length), moved = to.length - from.length;
  let head = 0, foot = 0;
  while (head < shorter && from[head] === to[head]) head += 1;
  while (foot < shorter - head && from[from.length - 1 - foot] === to[to.length - 1 - foot]) foot += 1;
  if (lineEnd < head) return { lineStart, lineEnd };
  const below = from.length - foot;
  if (lineStart >= below) return { lineStart: lineStart + moved, lineEnd: lineEnd + moved };
  const long = lineEnd - lineStart;
  let near = -1;
  for (let at = 0; at + long < to.length; at += 1) if ((near < 0 || Math.abs(at - lineStart) < Math.abs(near - lineStart)) && linesOfList(to, at, at + long) === words) near = at;
  if (near >= 0) return { lineStart: near, lineEnd: near + long };
  /* Of several lines, the ones not touched are still saved. */
  if (lineStart < head) return { lineStart, lineEnd: head - 1 };
  return lineEnd >= below ? { lineStart: below + moved, lineEnd: lineEnd + moved } : off;
}
const linesOfList = (lines: string[], lineStart: number, lineEnd: number) => lines.slice(lineStart, lineEnd + 1).join('\n').trim();
/** The marked lines, as they stand in the note now; '' for a line past its end. */
export function linesOf(text: string, lineStart: number, lineEnd: number): string {
  return linesOfList(text.split('\n'), lineStart, lineEnd);
}

/**
 * Mark lines of a note: one inspiration from them, with its origin row, in
 * one transaction. With nothing on those lines, the save holds only its
 * time. Only the marked words travel; the rest of the note stays behind.
 */
export type MarkResult =
  | { ok: true; inspirationId: string; text: string; inCohort: boolean }
  | { ok: false; reason: 'not_found' | 'changed' | 'too_long' };

/** A mark's words are a save's words: no longer than a save may be. */
export const MARK_MAX_CHARS = MAX_TEXT_CHARS;

/** The phone's time, unless it cannot be right: never later than now, nor older than a queue would hold it. */
const MARK_WAIT_MAX_MS = 7 * 24 * 60 * 60 * 1000;
export function pressedAt(said: Date | undefined, now: Date): Date {
  return said && said <= now && now.getTime() - said.getTime() <= MARK_WAIT_MAX_MS ? said : now;
}

export async function markNote(db: Db, input: { profileId: string; noteId: string; lineStart: number; lineEnd: number; inCohort?: boolean;
  /** The words the phone saw on those lines; a different note on the server refuses the mark. */
  expected?: string;
  /** The phone's id for this mark: sent twice, it is still one save. */
  clientMarkId?: string;
  /** When it was pressed, on the phone's clock. A mark made with no network arrives later than it was made. */
  markedAt?: Date }): Promise<MarkResult> {
  return db.transaction(async (tx) => {
    const [note] = await tx.select().from(notes).where(and(eq(notes.id, input.noteId), eq(notes.profileId, input.profileId))).for('update');
    if (!note) return { ok: false, reason: 'not_found' };
    if (input.clientMarkId) {
      const [again] = await tx.select({ inspirationId: inspirationNoteOrigins.inspirationId }).from(inspirationNoteOrigins)
        .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(inspirationNoteOrigins.clientMarkId, input.clientMarkId)));
      if (again) {
        /* the mark's own save, read as its owner's (audit 2026-12-23 finding 21) */
        const [held] = await tx.select({ text: inspirations.text }).from(inspirations).where(and(eq(inspirations.id, again.inspirationId), eq(inspirations.profileId, input.profileId)));
        const [placed] = await tx.select({ groupId: groupInspirations.groupId }).from(groupInspirations)
          .where(and(eq(groupInspirations.inspirationId, again.inspirationId), eq(groupInspirations.profileId, input.profileId))).limit(1);
        return { ok: true, inspirationId: again.inspirationId, text: held?.text ?? '', inCohort: Boolean(placed) };
      }
    }
    const words = linesOf(note.text, input.lineStart, input.lineEnd);
    if (input.expected !== undefined && words !== input.expected.trim()) return { ok: false, reason: 'changed' };
    if (words.length > MARK_MAX_CHARS) return { ok: false, reason: 'too_long' };
    const now = new Date();
    /* The same line pressed on another device, or changed and put back: it is that save, while it still says these
       words. One they changed since, or threw away, is not: these words are in no save, and are saved. */
    const marks = words && input.clientMarkId ? await heldMarks(tx as unknown as Db, input.profileId, note) : [];
    const same = marks.find((mark) => mark.words === words && mark.lineStart === input.lineStart && mark.lineEnd === input.lineEnd);
    const had = same && { id: same.inspirationId };
    if (same) await moveMarks(tx, input.profileId, [same]);
    const [saved] = had ? [had] : await tx.insert(inspirations).values({ profileId: input.profileId, text: words, kind: 'note', source: 'app', createdAt: now, updatedAt: now })
      .returning({ id: inspirations.id });
    if (!saved) throw new Error('Failed to keep the mark');
    if (!had) await tx.insert(inspirationNoteOrigins).values({ profileId: input.profileId, inspirationId: saved.id, noteId: note.id,
      markedAt: pressedAt(input.markedAt, now), lineStart: input.lineStart, lineEnd: input.lineEnd, clientMarkId: input.clientMarkId ?? null });
    if (words && !had) await requestSignalDerivation({ profileId: input.profileId, inspirationId: saved.id, reason: 'created' }, tx);
    /* Ruling 1: private unless this mark is put in the cohort, under the
       note's own talk. Only a note written under a talk can be. */
    let placed = false;
    if (input.inCohort && note.groupMomentId) {
      const [moment] = await tx.select({ groupId: groupMoments.groupId }).from(groupMoments)
        .innerJoin(groupMembers, and(eq(groupMembers.groupId, groupMoments.groupId), eq(groupMembers.profileId, input.profileId)))
        .where(eq(groupMoments.id, note.groupMomentId));
      if (moment) placed = await placeInCohort(tx as unknown as Db, { profileId: input.profileId, inspirationId: saved.id, groupId: moment.groupId, momentId: note.groupMomentId }) === 'ok';
    }
    if (had && !placed) placed = Boolean((await tx.select({ id: groupInspirations.groupId }).from(groupInspirations)
      .where(and(eq(groupInspirations.inspirationId, had.id), eq(groupInspirations.profileId, input.profileId))).limit(1)).length);
    return { ok: true, inspirationId: saved.id, text: words, inCohort: placed };
  });
}

/** The note as Markdown: a heading, then the words as written; marked lines quoted. */
export function noteMarkdown(note: NoteRecord, heading: string): string {
  const marked = new Set(note.marks.flatMap((mark) => Array.from({ length: mark.lineEnd - mark.lineStart + 1 }, (_, i) => mark.lineStart + i)));
  const body = note.text.split('\n').map((line, at) => (marked.has(at) && line.trim() ? `> ${line}` : line)).join('\n');
  return `# ${heading}\n\n${body}\n`;
}
