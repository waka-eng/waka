/**
 * THE WORDS A PLACED SAVE HOLDS, FOR MATCHING ONLY (goal
 * `the-week-comes-home`). In a hall, many saves are a photo of the slide with
 * nothing typed, or a link. Matched on typed words alone, such a save shared
 * nothing with anyone. So what WAKA read off a photo, what was said in a voice
 * note and a link's title count beside what was typed.
 *
 * COMPARED, NEVER RETURNED. A classmate reads what the cohort's field shows
 * (`readCohortField`), and that does not show these words. The caller's
 * statement must reach the save through its placement row
 * (`group_inspirations`): this reads the attachments of that row's save and
 * owner, and nothing else.
 */
import { sql, type SQL } from 'drizzle-orm';

import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import { splitImageReading } from './save-material.js';
import { readingWords } from './top-of-mind-quality.js';

const HANGUL_PARTICLE = /(?:에서|으로|에게|까지|부터|처럼|이랑|하고|은|는|이|가|을|를|에|의|도|로|와|과|랑|만)$/u;

/** A save's words, Korean particles off, for comparing what is rare. */
export function wordsIn(text: string): Set<string> {
  return new Set(readingWords(text).map((word) => /\p{Script=Hangul}/u.test(word) ? word.replace(HANGUL_PARTICLE, '') || word : word).filter((word) => [...word].length >= 2));
}

export interface PlacedReading { type: string; text: string }

/** A photo of a page of text is one save, not hundreds of words in common: its first words speak for it. */
export const WORDS_READ_OFF_ONE = 40;

/** The ready readings of one placement row's photos and voice notes, and its links' titles. `row` is that row's alias. */
export function placedReadings(row: 'gi' | 'o'): SQL {
  const placed = sql.raw(row);
  return sql`(SELECT json_agg(json_build_object('type', attachments.type, 'text', CASE WHEN attachments.type = 'link' THEN attachments.title ELSE ${effectiveAttachmentText} END) ORDER BY attachments.id) FROM attachments
    WHERE attachments.inspiration_id = ${placed}.inspiration_id AND attachments.profile_id = ${placed}.profile_id
      AND ((attachments.type = 'link' AND attachments.title IS NOT NULL)
        OR (attachments.type IN ('image', 'audio') AND ${effectiveAttachmentStatus} = 'ready' AND ${effectiveAttachmentText} IS NOT NULL)))`;
}

/**
 * A save's vector is made of everything it holds, the answer its owner gave
 * privately under it included (`inspiration-embedding-source.ts`). One save of
 * mine that is close to that answer named its owner to me: "also kept by". So
 * a save with an answer under it is matched by its words alone, never by its
 * vector. `row` is the placement row's alias.
 */
export function noAnswerUnder(row: 'gi' | 'c'): SQL {
  const placed = sql.raw(row);
  return sql`NOT EXISTS (SELECT 1 FROM reflections r WHERE r.inspiration_id = ${placed}.inspiration_id AND r.profile_id = ${placed}.profile_id
    AND NOT r.skipped AND coalesce(btrim(r.answer), '') <> '')`;
}

/** What was typed, and what was read off the photo, heard in the voice note or named by the link. The picture's description is WAKA's, so it is not counted. */
export function placedWords(typed: string | null, readings: readonly PlacedReading[] | null): Set<string> {
  const words = wordsIn(typed ?? '');
  for (const reading of readings ?? []) {
    const said = reading.type === 'image' ? splitImageReading(reading.text).words : reading.text;
    if (!said || /^none\.?$/iu.test(said.trim())) continue;
    for (const word of [...wordsIn(said)].slice(0, WORDS_READ_OFF_ONE)) words.add(word);
  }
  return words;
}
