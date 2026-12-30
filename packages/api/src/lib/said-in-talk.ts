/**
 * WHOSE WORDS A LINE IS (goal `broadcast-lists`, "Lines from a talk"). A line
 * counts as said in a talk only when its words stand in that talk's transcript,
 * and as its speaker's only when they are not somebody else's there: a
 * student's question is nobody's to give a yes for. Pieces of one voice that
 * follow each other are read as one, so a quote may run over several lines.
 *
 * Words are compared by their letters and digits. A line typed from memory with
 * another comma, or other spaces, is still that line. A NUMBER IS WHAT IT SAYS:
 * its point, its minus and its unit are part of it, and "15배" is not in "1.5배".
 * What is answered, and kept, is the transcript's own words, never the typed ones.
 */
import { and, asc, eq, gt, isNull } from 'drizzle-orm';

import { groupMoments, talkRecordings, talkTranscriptLines } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;

export interface HeardLine { text: string; /** null: the file did not say who spoke */ bySpeaker: boolean | null }
export type Voice = 'speaker' | 'unknown' | 'another';
/** Whose words they are, and how the transcript has them. */
export interface Heard { voice: Voice; words: string }

/** One word: a minus is kept as "¬", a point or a stroke only between digits, and a comma only where it is no thousands mark. */
const plain = (word: string) => word.normalize('NFKC').toLowerCase().replaceAll('¬', ' ')
  .replace(/percent|퍼센트/gu, '%')
  .replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '').replace(/(?<![\p{L}\p{N}.])[-−–](?=[\p{Sc}]?\d)/gu, '¬')
  .replace(/(?<!\d)[.,:/⁄]|[.,:/⁄](?!\d)/gu, ' ').replace(/[^\p{L}\p{M}\p{N}\p{Sc}¬%°.,:/⁄]+/gu, ' ').trim();
/** What a number counts, when it stands apart from it. */
const UNIT = /^(?:%|°|[배명원만억조천백년월달주일시분초개번살도]|(?:times|x|hundred|thousand|million|billion|trillion|k|m|years?|months?|weeks?|days?|hours?|minutes?|people|dollars?|won)(?![\p{L}\p{N}]))/u;
/** "5만 5천" is one number, as "5만5천" is: what goes on from a number in ten thousands belongs to it. */
const LARGE = '[십백천만억조]|hundred|thousand|million|billion|trillion', GOES_ON = new RegExp(`\\d(?:${LARGE})+$`, 'u'), MORE = new RegExp(`^(?:\\d|(?:${LARGE})+(?=$|[명원개배번]))`, 'u');

interface Run { words: string[]; text: string; /** which word each letter of `text` is in */ at: number[]; first: number }
/** One voice's words in a row, and their letters alone. */
interface Voiced extends Run { tight: string }
/** The words as they are compared, and the way back to how they were written. */
function read(words: string[], first = 0, plainly = words.map(plain)): Run {
  let text = '', digit = false, large = false, token = ''; const at: number[] = [];
  plainly.forEach((one, n) => {
    if (!one) return;
    if (text && !(digit && UNIT.test(one)) && !(large && MORE.test(one))) { text += ' '; at.push(n); token = ''; }
    text += one; while (at.length < text.length) at.push(n);
    digit = /\d$/.test(one); token = (token + one).split(' ').at(-1)!; large = GOES_ON.test(token) && !/[.,?!。、]$/u.test(words[n]!);
  });
  return { words, text, at, first };
}
const lettersOf = (words: string) => read(words.split(/\s+/u)).text;
const together = (words: string) => words.replaceAll(' ', '');
/** Shorter than this and spaces have to agree too: "art" is not said in "a start". */
const LETTERS_ALONE = 8;

/** Where `words` stand in `said`: both as they are compared. */
function find(words: string, said: string, tight = together(said)): [number, number] | null {
  const spaced = ` ${said} `.indexOf(` ${words} `);
  if (spaced >= 0) return [spaced, spaced + words.length];
  if (together(words).length < LETTERS_ALONE || !tight.includes(together(words))) return null;
  /* any spaces between the letters, but none to make one number of two, and a number at either end is there whole */
  const parts = words.split(' '), whole = (part: string) => /\d/.test(part);
  let letters = '', last = '', apart = false;
  for (const one of words) {
    if (one === ' ') { apart = true; continue; }
    if (last) letters += /\d/.test(one) && /\d/.test(last) ? (apart ? ' ' : '') : ' ?';
    letters += one.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&'); last = one; apart = false;
  }
  const found = new RegExp(`${whole(parts[0]!) ? '(?<= |^)' : ''}${letters}${whole(parts.at(-1)!) ? '(?= |$)' : ''}`, 'u').exec(said);
  return found && [found.index, found.index + found[0].length];
}

/** Whether `words` stand in `said`, whatever the commas and spaces. */
export const wordsStand = (words: string, said: string) => { const wanted = lettersOf(words); return Boolean(wanted) && find(wanted, lettersOf(said)) !== null; };
/** Long enough to be somebody's sentence. "Thank you" typed by an organizer is their own. */
export const isSentence = (words: string) => together(lettersOf(words)).length >= LETTERS_ALONE;

/** Fewer words than this are a name, a title or a greeting, and anybody's: "Thank you." is a whole sentence of every talk. */
const enough = (asked: string) => asked.split(' ').length >= (/\p{Script=Hangul}/u.test(asked) ? 3 : 4);

/** This many words of the talk in a row are its words, wherever they stand. */
const WORDS_IN_A_ROW = 8;

/** Asks whose words they are, of one transcript. */
export function hearing(lines: readonly HeardLine[]) {
  const words: string[] = [], plainly: string[] = [], ends: boolean[] = [], by: Array<boolean | null> = [];
  for (const line of lines) {
    const own = line.text.split(/\s+/u).filter(Boolean);
    own.forEach((word, n) => { words.push(word); plainly.push(plain(word)); by.push(line.bySpeaker); ends.push(/[.?!。？！…]["'”’)\]]*$/u.test(word) || (n === own.length - 1 && /[요다죠까]$/u.test(word))); });
  }
  const runs = (counts: (who: boolean | null) => boolean) => {
    const said: Voiced[] = [];
    for (let from = 0; from < words.length; from += 1) {
      if (!counts(by[from]!)) continue;
      let to = from; while (to < words.length && counts(by[to]!)) to += 1;
      const run = read(words.slice(from, to), from, plainly.slice(from, to)); said.push({ ...run, tight: together(run.text) }); from = to;
    }
    return said.filter((run) => run.text);
  };
  /* the best that can be said of words found more than once: a speaker who repeats a question said it too */
  const voices: Array<[Voice, Voiced[]]> = [['speaker', runs((who) => who === true)]];
  if (by.includes(null)) voices.push(['unknown', runs((who) => who !== false)]);
  if (by.includes(false)) voices.push(['another', runs(() => true)]);
  const own = (run: Run, from: number, to: number): [number, number] => [run.first + run.at[from]!, run.first + run.at[to - 1]!];

  /** The words, all of them, as one stretch of what was said; null when nobody said them. */
  const said = (asked: string): Heard | null => {
    const wanted = lettersOf(asked);
    if (wanted) for (const [voice, all] of voices) for (const run of all) {
      const found = find(wanted, run.text, run.tight);
      if (found) { const [from, to] = own(run, ...found); return { voice, words: words.slice(from, to + 1).join(' ') }; }
    }
    return null;
  };

  type Place = { voice: Voice; from: number; to: number };
  let known: { rows: Map<string, Place>; sentences: Map<string, Place>; /** by how they open */ opening: Map<string, Array<[string, Place]>> } | null = null;
  const whole = () => {
    if (known) return known;
    known = { rows: new Map(), sentences: new Map(), opening: new Map() };
    for (const [voice, all] of voices) for (const run of all) {
      const starts = [...run.text.matchAll(/\S+/gu)].map((one) => [one.index, one.index + one[0].length] as const);
      for (let n = 0; n + WORDS_IN_A_ROW <= starts.length; n += 1) {
        const from = starts[n]![0], to = starts[n + WORDS_IN_A_ROW - 1]![1], key = run.text.slice(from, to);
        if (!known.rows.has(key)) { const [a, b] = own(run, from, to); known.rows.set(key, { voice, from: a, to: b }); }
      }
      let from = 0;
      run.words.forEach((_, n) => {
        if (!ends[run.first + n] && n < run.words.length - 1) return;
        const key = read(run.words.slice(from, n + 1), 0, plainly.slice(run.first + from, run.first + n + 1)).text;
        if (together(key).length >= LETTERS_ALONE && !known!.sentences.has(key)) known!.sentences.set(key, { voice, from: run.first + from, to: run.first + n });
        from = n + 1;
      });
    }
    for (const one of known.sentences) { if (!enough(one[0])) continue; const key = together(one[0]).slice(0, LETTERS_ALONE); const same = known.opening.get(key); if (same) same.push(one); else known.opening.set(key, [one]); }
    return known;
  };
  /** A whole sentence of the talk, or eight of its words in a row, inside words of somebody's own. Another's among them makes it another's. */
  const within = (text: string): Heard | null => {
    const typed = lettersOf(text), letters = together(typed), found: Place[] = [];
    if (letters.length < LETTERS_ALONE) return null;
    const { rows, opening } = whole(), row = typed.split(' ');
    for (let n = 0; n + WORDS_IN_A_ROW <= row.length; n += 1) { const place = rows.get(row.slice(n, n + WORDS_IN_A_ROW).join(' ')); if (place) found.push(place); }
    const near = new Set(Array.from({ length: letters.length - LETTERS_ALONE + 1 }, (_, n) => letters.slice(n, n + LETTERS_ALONE)).flatMap((key) => opening.get(key) ?? []));
    for (const [key, place] of near) if (find(key, typed, letters)) found.push({ ...place, voice: said(words.slice(place.from, place.to + 1).join(' '))?.voice ?? place.voice });
    if (!found.length) return null;
    const voice = (['another', 'unknown'] as const).find((one) => found.some((place) => place.voice === one)) ?? 'speaker', kept: Array<[number, number]> = [];
    for (const { from, to } of found.sort((a, b) => a.from - b.from)) { const last = kept.at(-1); if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else kept.push([from, to]); }
    return { voice, words: kept.map(([from, to]) => words.slice(from, to + 1).join(' ')).join(' … ') };
  };

  /** Words on the list, typed or picked: said as they stand, or with something that was said in them. A few words count only where they are the whole of a sentence. */
  const heardIn = (text: string): Heard | null => (isSentence(text) && (enough(lettersOf(text)) || whole().sentences.has(lettersOf(text))) ? said(text) : null) ?? within(text);
  return { said, within, heardIn };
}
export type Hearing = ReturnType<typeof hearing>;

/**
 * The transcript of a talk on the schedule, inside its week, HELD until the
 * transaction ends: a take back waits for the line being saved, and then takes
 * it too. Called before the list is locked, in the order a take back and a
 * change of schedule lock: the talk, its recording, the lists.
 */
export async function holdTranscript(tx: Pick<Db, 'select'>, input: { groupId: string; momentId: string | null }): Promise<(Hearing & { talk: string }) | null> {
  if (!input.momentId) return null;
  const [moment] = await tx.select({ id: groupMoments.id, title: groupMoments.title }).from(groupMoments)
    .where(and(eq(groupMoments.id, input.momentId), eq(groupMoments.groupId, input.groupId), isNull(groupMoments.removedAt))).for('key share');
  if (!moment) return null;
  const [recording] = await tx.select({ id: talkRecordings.groupMomentId }).from(talkRecordings)
    .where(and(eq(talkRecordings.groupMomentId, moment.id), eq(talkRecordings.source, 'transcript'), gt(talkRecordings.expiresAt, new Date()))).for('share');
  if (!recording) return null;
  const lines = await tx.select({ text: talkTranscriptLines.text, bySpeaker: talkTranscriptLines.bySpeaker }).from(talkTranscriptLines)
    .where(eq(talkTranscriptLines.groupMomentId, moment.id)).orderBy(asc(talkTranscriptLines.position));
  return lines.length ? { ...hearing(lines), talk: moment.title } : null;
}
