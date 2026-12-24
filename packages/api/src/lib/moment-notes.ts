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
import { and, eq, isNull, sql } from 'drizzle-orm';

import { groupInspirations, groupMembers, groupMoments, inspirationNoteOrigins, inspirations, notes } from '../db/index.js';
import type { getDb } from './db.js';
import { requestSignalDerivation } from './inspiration-derivation-requests.js';
import { placeInCohort } from './cohorts.js';
import { MAX_TEXT_CHARS } from '../routes/inspirations-validation.js';

type Db = ReturnType<typeof getDb>;

export const NOTE_MAX_CHARS = 50_000;

export interface NoteRecord { id: string; momentId: string | null; text: string; updatedAt: string; marks: Array<{ inspirationId: string; lineStart: number; lineEnd: number; markedAt: string; /** what the speaker was saying, once the talk's recording has been read */ quote: string | null; quoteKo: string | null }> }

/** A moment the person may write under: one of a cohort they sit in. */
export async function momentIsTheirs(db: Db, profileId: string, momentId: string): Promise<boolean> {
  const [row] = await db.select({ id: groupMoments.id }).from(groupMoments)
    .innerJoin(groupMembers, and(eq(groupMembers.groupId, groupMoments.groupId), eq(groupMembers.profileId, profileId)))
    .where(eq(groupMoments.id, momentId));
  return Boolean(row);
}

async function marksOf(db: Db, profileId: string, noteId: string) {
  const rows = await db.select({ inspirationId: inspirationNoteOrigins.inspirationId, lineStart: inspirationNoteOrigins.lineStart,
    lineEnd: inspirationNoteOrigins.lineEnd, quote: inspirationNoteOrigins.quote, quoteKo: inspirationNoteOrigins.quoteKo, markedAt: inspirationNoteOrigins.markedAt })
    .from(inspirationNoteOrigins)
    .where(and(eq(inspirationNoteOrigins.profileId, profileId), eq(inspirationNoteOrigins.noteId, noteId)))
    .orderBy(inspirationNoteOrigins.markedAt);
  return rows.map((row) => ({ ...row, markedAt: row.markedAt.toISOString() }));
}

function record(row: typeof notes.$inferSelect, marks: NoteRecord['marks']): NoteRecord {
  return { id: row.id, momentId: row.groupMomentId, text: row.text, updatedAt: row.updatedAt.toISOString(), marks };
}

export async function readNote(db: Db, profileId: string, momentId: string | null): Promise<NoteRecord | null> {
  const [row] = await db.select().from(notes)
    .where(and(eq(notes.profileId, profileId), momentId ? eq(notes.groupMomentId, momentId) : isNull(notes.groupMomentId)))
    .orderBy(sql`${notes.updatedAt} DESC`).limit(1);
  return row ? record(row, await marksOf(db, profileId, row.id)) : null;
}

export async function readNoteById(db: Db, profileId: string, noteId: string): Promise<NoteRecord | null> {
  const [row] = await db.select().from(notes).where(and(eq(notes.profileId, profileId), eq(notes.id, noteId)));
  return row ? record(row, await marksOf(db, profileId, row.id)) : null;
}

/** One note a moment: writing again replaces its words. A note outside any moment is addressed by id. */
export async function writeNote(db: Db, input: { profileId: string; momentId: string | null; noteId?: string; text: string }): Promise<NoteRecord | null> {
  const now = new Date();
  if (input.noteId) {
    const [row] = await db.update(notes).set({ text: input.text, updatedAt: now })
      .where(and(eq(notes.id, input.noteId), eq(notes.profileId, input.profileId))).returning();
    return row ? record(row, await marksOf(db, input.profileId, row.id)) : null;
  }
  if (input.momentId) {
    const [row] = await db.insert(notes).values({ profileId: input.profileId, groupMomentId: input.momentId, text: input.text, updatedAt: now })
      .onConflictDoUpdate({ target: [notes.profileId, notes.groupMomentId], set: { text: input.text, updatedAt: now } }).returning();
    return row ? record(row, await marksOf(db, input.profileId, row.id)) : null;
  }
  const [row] = await db.insert(notes).values({ profileId: input.profileId, groupMomentId: null, text: input.text, updatedAt: now }).returning();
  return row ? record(row, []) : null;
}

/** The marked lines, as they stand in the note now; '' for a line past its end. */
export function linesOf(text: string, lineStart: number, lineEnd: number): string {
  return text.split('\n').slice(lineStart, lineEnd + 1).join('\n').trim();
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
    const [saved] = await tx.insert(inspirations).values({ profileId: input.profileId, text: words, kind: 'note', source: 'app', createdAt: now, updatedAt: now })
      .returning({ id: inspirations.id });
    if (!saved) throw new Error('Failed to keep the mark');
    await tx.insert(inspirationNoteOrigins).values({ profileId: input.profileId, inspirationId: saved.id, noteId: note.id,
      markedAt: pressedAt(input.markedAt, now), lineStart: input.lineStart, lineEnd: input.lineEnd, clientMarkId: input.clientMarkId ?? null });
    if (words) await requestSignalDerivation({ profileId: input.profileId, inspirationId: saved.id, reason: 'created' }, tx);
    /* Ruling 1: private unless this mark is put in the cohort, under the
       note's own talk. Only a note written under a talk can be. */
    let placed = false;
    if (input.inCohort && note.groupMomentId) {
      const [moment] = await tx.select({ groupId: groupMoments.groupId }).from(groupMoments)
        .innerJoin(groupMembers, and(eq(groupMembers.groupId, groupMoments.groupId), eq(groupMembers.profileId, input.profileId)))
        .where(eq(groupMoments.id, note.groupMomentId));
      if (moment) placed = await placeInCohort(tx as unknown as Db, { profileId: input.profileId, inspirationId: saved.id, groupId: moment.groupId, momentId: note.groupMomentId }) === 'ok';
    }
    return { ok: true, inspirationId: saved.id, text: words, inCohort: placed };
  });
}

/** The note as Markdown: a heading, then the words as written; marked lines quoted. */
export function noteMarkdown(note: NoteRecord, heading: string): string {
  const marked = new Set(note.marks.flatMap((mark) => Array.from({ length: mark.lineEnd - mark.lineStart + 1 }, (_, i) => mark.lineStart + i)));
  const body = note.text.split('\n').map((line, at) => (marked.has(at) && line.trim() ? `> ${line}` : line)).join('\n');
  return `# ${heading}\n\n${body}\n`;
}
