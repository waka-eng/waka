/**
 * WHOSE WORDS A LINE IS (goal `broadcast-lists`, "Lines from a talk"). A line
 * counts as said in a talk only when its words stand in that talk's transcript,
 * and as its speaker's only when they are not somebody else's there: a
 * student's question is nobody's to give a yes for. Pieces of one voice that
 * follow each other are read as one, so a quote may run over several lines.
 *
 * Words are compared by their letters and digits. A line typed from memory with
 * another comma, or other spaces, is still that line.
 */
import { and, asc, eq, gt, isNull } from 'drizzle-orm';

import { groupMoments, talkRecordings, talkTranscriptLines } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;

export interface HeardLine { text: string; /** null: the file did not say who spoke */ bySpeaker: boolean | null }
export type Voice = 'speaker' | 'unknown' | 'another';

const lettersOf = (words: string) => words.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/** Shorter than this and spaces have to agree too: "art" is not said in "a start". */
const LETTERS_ALONE = 8;
const standsIn = (words: string, said: string) => ` ${said} `.includes(` ${words} `)
  || (words.replaceAll(' ', '').length >= LETTERS_ALONE && said.replaceAll(' ', '').includes(words.replaceAll(' ', '')));

/** Whether `words` stand in `said`, whatever the commas and spaces. */
export const wordsStand = (words: string, said: string) => Boolean(lettersOf(words)) && standsIn(lettersOf(words), lettersOf(said));
/** Long enough to be somebody's sentence. "Thank you" typed by an organizer is their own. */
export const isSentence = (words: string) => lettersOf(words).replaceAll(' ', '').length >= LETTERS_ALONE;

/** Asks whose words they are, of one transcript: null when nobody said them. */
export function whoSaid(lines: readonly HeardLine[]): (words: string) => Voice | null {
  const runs = (counts: (line: HeardLine) => boolean) => {
    const said: string[][] = [[]];
    for (const line of lines) if (counts(line)) said.at(-1)!.push(line.text); else if (said.at(-1)!.length) said.push([]);
    return said.map((run) => lettersOf(run.join(' '))).filter(Boolean);
  };
  const voices: Array<[Voice, string[]]> = [['speaker', runs((line) => line.bySpeaker === true)], ['unknown', runs((line) => line.bySpeaker !== false)], ['another', runs(() => true)]];
  return (words) => {
    const wanted = lettersOf(words);
    return (wanted && voices.find(([, said]) => said.some((run) => standsIn(wanted, run)))?.[0]) || null;
  };
}

/**
 * The transcript of a talk on the schedule, inside its week, HELD until the
 * transaction ends: a take back waits for the line being saved, and then takes
 * it too. Called before the list is locked, in the order a take back and a
 * change of schedule lock: the talk, its recording, the lists.
 */
export async function holdTranscript(tx: Pick<Db, 'select'>, input: { groupId: string; momentId: string | null }): Promise<HeardLine[] | null> {
  if (!input.momentId) return null;
  const [moment] = await tx.select({ id: groupMoments.id }).from(groupMoments)
    .where(and(eq(groupMoments.id, input.momentId), eq(groupMoments.groupId, input.groupId), isNull(groupMoments.removedAt))).for('key share');
  if (!moment) return null;
  const [recording] = await tx.select({ id: talkRecordings.groupMomentId }).from(talkRecordings)
    .where(and(eq(talkRecordings.groupMomentId, moment.id), eq(talkRecordings.source, 'transcript'), gt(talkRecordings.expiresAt, new Date()))).for('share');
  if (!recording) return null;
  const lines = await tx.select({ text: talkTranscriptLines.text, bySpeaker: talkTranscriptLines.bySpeaker }).from(talkTranscriptLines)
    .where(eq(talkTranscriptLines.groupMomentId, moment.id)).orderBy(asc(talkTranscriptLines.position));
  return lines.length ? lines : null;
}
