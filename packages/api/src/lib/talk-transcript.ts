/**
 * A TALK'S TRANSCRIPT INSTEAD OF ITS SOUND (goal `the-week-comes-home`, plan
 * F3). The organizer gives a file that already says what was said when; the
 * browser reads it (`lib/talk-transcript.ts` on the web, which lists the
 * formats) and sends only timed lines. It is one more way to fill the same
 * recording row: same seat, same speaker's yes, same take down.
 *
 * A MARK'S WORDS ARE ARITHMETIC. The lines spoken around the second it was
 * pressed are its quote. No sound is stored, nothing is heard, and no model is
 * asked, so the words do not wait on the queue or a spending ceiling. Only a
 * quote that is not in Korean asks for one short text answer, once per
 * passage; if none comes the words still stand as spoken.
 *
 * WHAT IS STORED, AND FOR HOW LONG. The timed lines, without names. Where the
 * file told people apart, each line says whether the talk's speaker said it, and
 * nothing of anybody else. A mark
 * can arrive up to seven days after it was pressed (`pressedAt`), and nobody
 * knows beforehand which minute it will want. They go seven days after they
 * were sent, by the daily sweep. After that only the quotes on marks stand.
 *
 * A LINE LONGER THAN A QUOTE is a paragraph with one time at its head. Its
 * share around the mark is then found by even speech, with room on both sides:
 * right within a sentence or so, not to the word. Shorter lines go in whole.
 */
import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';

import { groupMembers, groupMoments, inspirationNoteOrigins, notes, talkPassages, talkRecordings, talkTranscriptLines } from '../db/index.js';
import type { getDb } from './db.js';
import { NO_LINE } from './moment-notes.js';
import type { HeardLine } from './said-in-talk.js';
import { mostlyKorean, type SayInKorean } from './talk-passage.js';
import { passageFor, takeDownTalkRecording, TALK_KEPT_MS, TALK_MAX_SECONDS } from './talk-recordings.js';

type Db = ReturnType<typeof getDb>;

/** One line every second for three hours is 10,800. */
export const TRANSCRIPT_MAX_LINES = 12_000;
export const TRANSCRIPT_LINE_MAX_CHARS = 5_000;
/** Three hours of fast speech is under 200,000. */
export const TRANSCRIPT_MAX_CHARS = 400_000;
export const TRANSCRIPT_MAX_BYTES = 2 * 1024 * 1024;

/** Longer than this and only the part around the mark is quoted. */
const QUOTE_WHOLE_CHARS = 900;
const QUOTE_MAX_CHARS = 1_500;
/** Room for speech that is not even, in a long paragraph. */
const UNEVEN_SECONDS = 10;
const WRITE_ROWS = 500;

export interface TimedLine { from: number; to: number; text: string; bySpeaker?: boolean }

export function transcriptFits(lines: readonly TimedLine[]): boolean {
  let chars = 0;
  for (const line of lines) {
    chars += line.text.length;
    if (line.to <= line.from || line.to > TALK_MAX_SECONDS + 60 || line.text.includes('\0')) return false;
  }
  return chars <= TRANSCRIPT_MAX_CHARS;
}

/** The part of one long line spoken around `span`, opened out to whole sentences where one is near. */
function partOf(line: TimedLine, span: { from: number; to: number }): string {
  const { text } = line, at = (second: number) => Math.round(text.length * Math.min(1, Math.max(0, (second - line.from) / (line.to - line.from))));
  let start = at(span.from - UNEVEN_SECONDS), end = at(span.to + UNEVEN_SECONDS);
  if (end - start > QUOTE_WHOLE_CHARS) { start = Math.floor((start + end - QUOTE_WHOLE_CHARS) / 2); end = start + QUOTE_WHOLE_CHARS; }
  if (start > 0) {
    const before = text.slice(Math.max(0, start - 120), start), stop = Math.max(...['. ', '? ', '! ', '。'].map((mark) => before.lastIndexOf(mark)));
    start = stop >= 0 ? start - before.length + stop + 1 : start - before.length + before.lastIndexOf(' ') + 1;
  }
  if (end < text.length) {
    const after = text.slice(end, end + 120), stop = /[.?!。](?=\s|$)/.exec(after), space = after.indexOf(' ');
    end += stop ? stop.index + 1 : space >= 0 ? space : after.length;
  }
  return text.slice(start, end).trim();
}

/** What was being said in `span`, or '' when nobody was speaking. `lines` in order. */
export function wordsIn(lines: readonly TimedLine[], span: { from: number; to: number }): string {
  const near = lines.filter((line) => line.from < span.to && line.to > span.from);
  const whole = near.reduce((sum, line) => sum + line.text.length + 1, 0) <= QUOTE_WHOLE_CHARS;
  const said = near.map((line) => (whole || line.text.length <= QUOTE_WHOLE_CHARS / 3 ? line.text : partOf(line, span))).join(' ').trim();
  const kept = said.length <= QUOTE_MAX_CHARS ? said : said.slice(0, said.lastIndexOf(' ', QUOTE_MAX_CHARS) + 1 || QUOTE_MAX_CHARS).trim();
  /* a cut through the middle of an emoji leaves half a letter the database refuses */
  return kept.replace(/\p{Surrogate}/gu, '');
}

/** The one transcript of a moment. It replaces what was there, sound or words, and every quote made from it. */
export async function takeInTalkTranscript(db: Db, input: { groupId: string; momentId: string; startedAt: Date; lines: readonly TimedLine[]; now?: Date }): Promise<boolean> {
  const now = input.now ?? new Date();
  const [moment] = await db.select({ id: groupMoments.id }).from(groupMoments).where(and(eq(groupMoments.id, input.momentId), eq(groupMoments.groupId, input.groupId), isNull(groupMoments.removedAt)));
  if (!moment) return false;
  await db.transaction(async (tx) => {
    await takeDownTalkRecording(tx, input);
    await tx.insert(talkRecordings).values({ groupMomentId: input.momentId, groupId: input.groupId, source: 'transcript', key: `transcript-${randomUUID()}`, startedAt: input.startedAt,
      seconds: input.lines.reduce((last, line) => Math.max(last, line.to), 0), speakerSaidYesAt: now, arrivedAt: now, expiresAt: new Date(now.getTime() + TALK_KEPT_MS) });
    for (let at = 0; at < input.lines.length; at += WRITE_ROWS) {
      await tx.insert(talkTranscriptLines).values(input.lines.slice(at, at + WRITE_ROWS)
        .map((line, i) => ({ groupMomentId: input.momentId, position: at + i, fromSecond: line.from, toSecond: line.to, text: line.text, bySpeaker: line.bySpeaker ?? null })));
    }
    await tx.update(groupMoments).set({ transcriptStatus: 'done' }).where(eq(groupMoments.id, input.momentId));
  });
  return true;
}

/** Its lines. A photo or a voice note taken from its page was not written as somebody spoke, and may arrive much later. */
const ofMoment = (momentId: string, profileId?: string) => and(eq(notes.groupMomentId, momentId), gt(inspirationNoteOrigins.lineStart, NO_LINE), ...(profileId ? [eq(inspirationNoteOrigins.profileId, profileId)] : []));

/**
 * The words for every mark under a talk that has none yet, or for one
 * student's. Answers with the students whose quotes are not in Korean, or null
 * when the talk has no transcript.
 */
export async function quoteFromTranscript(db: Db, input: { momentId: string; profileId?: string }): Promise<string[] | null> {
  return db.transaction(async (tx) => {
    /* Held while the quotes are written, so a take down waits and then clears them. */
    const [recording] = await tx.select().from(talkRecordings).where(and(eq(talkRecordings.groupMomentId, input.momentId), eq(talkRecordings.source, 'transcript'))).for('share');
    if (!recording) return null;
    if (recording.expiresAt <= new Date()) return [];
    const marks = (await tx.select({ profileId: inspirationNoteOrigins.profileId, inspirationId: inspirationNoteOrigins.inspirationId, markedAt: inspirationNoteOrigins.markedAt }).from(inspirationNoteOrigins)
      .innerJoin(notes, and(eq(notes.profileId, inspirationNoteOrigins.profileId), eq(notes.id, inspirationNoteOrigins.noteId)))
      /* someone who left is not read any more */
      .innerJoin(groupMembers, and(eq(groupMembers.groupId, recording.groupId), eq(groupMembers.profileId, inspirationNoteOrigins.profileId)))
      .where(and(ofMoment(input.momentId, input.profileId), isNull(inspirationNoteOrigins.quote))))
      .flatMap((mark) => { const span = passageFor(recording, mark.markedAt); return span ? [{ ...mark, span }] : []; });
    if (!marks.length) return [];
    const lines = await tx.select({ from: talkTranscriptLines.fromSecond, to: talkTranscriptLines.toSecond, text: talkTranscriptLines.text }).from(talkTranscriptLines)
      .where(and(eq(talkTranscriptLines.groupMomentId, input.momentId),
        lt(talkTranscriptLines.fromSecond, Math.max(...marks.map((mark) => mark.span.to))), gt(talkTranscriptLines.toSecond, Math.min(...marks.map((mark) => mark.span.from)))))
      .orderBy(asc(talkTranscriptLines.position));
    /* one reading of the lines for each half minute, however many marked it */
    const said = new Map<number, string>(), waiting = new Set<string>();
    const quoted = marks.flatMap((mark) => {
      let words = said.get(mark.span.from);
      if (words === undefined) said.set(mark.span.from, words = wordsIn(lines, mark.span));
      if (!words) return [];
      if (!mostlyKorean(words)) waiting.add(mark.profileId);
      return [{ p: mark.profileId, i: mark.inspirationId, q: words }];
    });
    for (let at = 0; at < quoted.length; at += WRITE_ROWS) {
      await tx.execute(sql`UPDATE inspiration_note_origins AS mark SET quote = said.q
        FROM jsonb_to_recordset(${JSON.stringify(quoted.slice(at, at + WRITE_ROWS))}::text::jsonb) AS said(p uuid, i uuid, q text)
        WHERE mark.profile_id = said.p AND mark.inspiration_id = said.i AND mark.quote IS NULL`);
    }
    return [...waiting];
  });
}

/**
 * Korean for one student's quotes that are not in Korean. The same passage is
 * asked for once in a talk, whoever marked it. One that fails does not cost
 * the others theirs; a second in a row stops the run, and the queue tries again.
 */
export async function koreanForQuotes(db: Db, inKorean: SayInKorean, input: { profileId: string; momentId: string }): Promise<number> {
  if (await quoteFromTranscript(db, input) === null) return 0;
  const [recording] = await db.select().from(talkRecordings).where(eq(talkRecordings.groupMomentId, input.momentId));
  if (recording?.source !== 'transcript') return 0;
  const marks = await db.select({ inspirationId: inspirationNoteOrigins.inspirationId, markedAt: inspirationNoteOrigins.markedAt, quote: inspirationNoteOrigins.quote }).from(inspirationNoteOrigins)
    .innerJoin(notes, and(eq(notes.profileId, inspirationNoteOrigins.profileId), eq(notes.id, inspirationNoteOrigins.noteId)))
    .where(and(ofMoment(input.momentId, input.profileId), isNotNull(inspirationNoteOrigins.quote), isNull(inspirationNoteOrigins.quoteKo)))
    .orderBy(asc(inspirationNoteOrigins.markedAt));
  let written = 0, failed: unknown, failedLast = false;
  for (const mark of marks) {
    const spoken = mark.quote!, span = passageFor(recording, mark.markedAt);
    if (!span || mostlyKorean(spoken)) continue;
    try {
      const [known] = await db.select({ korean: talkPassages.korean }).from(talkPassages).where(and(eq(talkPassages.groupMomentId, input.momentId), eq(talkPassages.spoken, spoken))).limit(1);
      const korean = known ? known.korean : await inKorean(spoken);
      const kept = await db.transaction(async (tx) => {
        /* Taken down, or sent again, while it was being asked: nothing of it is written. */
        const [still] = await tx.select({ key: talkRecordings.key }).from(talkRecordings).where(eq(talkRecordings.groupMomentId, input.momentId)).for('share');
        if (still?.key !== recording.key) return false;
        if (!known) await tx.insert(talkPassages).values({ groupMomentId: input.momentId, fromSecond: span.from, spoken, korean }).onConflictDoNothing();
        if (korean) await tx.update(inspirationNoteOrigins).set({ quoteKo: korean })
          .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(inspirationNoteOrigins.inspirationId, mark.inspirationId), eq(inspirationNoteOrigins.quote, spoken)));
        return true;
      });
      if (!kept) return written;
      if (korean) written += 1;
      failedLast = false;
    } catch (error) {
      failed ??= error;
      if (failedLast) break;
      failedLast = true;
    }
  }
  if (failed !== undefined) throw failed;
  return written;
}

/** What was said in a talk, in order, or null when there is no transcript or its week is over. */
export async function talkTranscriptWords(db: Db, input: { groupId: string; momentId: string }, now: Date): Promise<Array<HeardLine & { position: number }> | null> {
  const rows = await db.select({ position: talkTranscriptLines.position, text: talkTranscriptLines.text, bySpeaker: talkTranscriptLines.bySpeaker }).from(talkTranscriptLines)
    .innerJoin(talkRecordings, and(eq(talkRecordings.groupMomentId, talkTranscriptLines.groupMomentId), eq(talkRecordings.groupId, input.groupId), gt(talkRecordings.expiresAt, now)))
    .where(eq(talkTranscriptLines.groupMomentId, input.momentId)).orderBy(asc(talkTranscriptLines.position));
  return rows.length ? rows : null;
}

/**
 * The organizer was there, and says a line the file put under another name is
 * the speaker's too: "One thing:" opens a sentence, and was read as a person.
 * False when there is no such line, or its week is over.
 */
export async function lineIsTheSpeakers(db: Db, input: { groupId: string; momentId: string; position: number }, now: Date): Promise<boolean> {
  const live = db.select({ id: talkRecordings.groupMomentId }).from(talkRecordings).where(and(eq(talkRecordings.groupId, input.groupId), eq(talkRecordings.groupMomentId, input.momentId), gt(talkRecordings.expiresAt, now)));
  return (await db.update(talkTranscriptLines).set({ bySpeaker: true })
    .where(and(inArray(talkTranscriptLines.groupMomentId, live), eq(talkTranscriptLines.position, input.position))).returning({ position: talkTranscriptLines.position })).length > 0;
}

/** Whole transcripts past their week. The quotes on marks stay; the row stays too, so it can still be taken down. */
export async function sweepTalkTranscripts(db: Pick<Db, 'delete' | 'select'>, now: Date): Promise<number> {
  const past = db.select({ id: talkRecordings.groupMomentId }).from(talkRecordings).where(lte(talkRecordings.expiresAt, now));
  return (await db.delete(talkTranscriptLines).where(inArray(talkTranscriptLines.groupMomentId, past)).returning({ position: talkTranscriptLines.position })).length;
}
