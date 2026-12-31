/**
 * ═══ WHICH INSPIRATIONS A SEARCH FINDS, AND HOW (2026-12-29) ══════════════
 * One read of the person's own archive that answers, for each inspiration,
 * the first of these that is true:
 *
 *   0 `time`    made in the time they named ("8월", "last summer"), and has
 *               the rest of what they typed when there is any
 *   1 (exact)   has the phrase as typed, in one place
 *   2 `words`   has every word of it, anywhere in it (`find-words.ts`)
 *
 * and they come in that order, newest first within each. WHICH time is worked
 * out on their device, whose clock and hemisphere it is: the server is sent
 * instants, never a time zone.
 *
 * What is searched is what always was: their words, their answers, and what
 * is ready to be read of what is attached, a correction in place of what it
 * corrects. The attached side is read once and folded to one row an
 * inspiration, so more words cost comparisons, never more reads. Every read
 * inside names the owner itself.
 */
import { eq, sql, type SQL } from 'drizzle-orm';

import { attachments, inspirations, reflections } from '../db/index.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import type { getDb } from './db.js';
import { likeText, findWords } from './find-words.js';
import { currentInspirationTextSearchVector } from './inspiration-search.js';
import { talkOfMoment } from './moment-notes.js';

export const FOUND = { time: 0, exact: 1, words: 2 } as const;
export interface FindTime { from: string; to: string }
export interface Find {
  /** All of what they typed. */
  query: string;
  /** The stretches of time it names, when it names any. */
  times?: readonly FindTime[];
  /** What they typed beside the time. */
  beside?: string;
  /** Their own page asks: a moment saved in a talk with no words is found by the talk's title, all it is called by. */
  talks?: boolean;
}

type Db = ReturnType<typeof getDb>;
/** `low` is already in lower case: lowering it once and not once a word is most of what a search costs. */
const has = (low: SQL, word: string) => sql`${low} like lower(${likeText(word)}) escape '!'`;
const all = (parts: SQL[]) => parts.length ? sql.join(parts, sql` and `) : sql`true`;

/** `{id, found}` for every inspiration of this profile the search finds. */
export function foundInspirations(db: Db, profileId: string, find: Find) {
  const words = findWords(find.query), beside = findWords(find.beside ?? '');
  /* Each thing looked for once, whichever of the three asks for it. */
  const terms = [...new Set([find.query, ...words, ...beside])];
  const own = sql.raw('own.low'), line = sql.raw('said.line');
  const side = sql`(select said.save_id, ${sql.join(terms.map((term, at) => sql`bool_or(${has(line, term)}) as ${sql.raw(`t${at}`)}`), sql`, `)}
    from (select ${reflections.inspirationId} as save_id, lower(${reflections.answer}) as line from ${reflections}
        where ${reflections.profileId}=${profileId} and ${reflections.skipped}=false and ${reflections.answer} is not null
      union all select ${attachments.inspirationId}, lower(concat_ws(E'\n', case when ${effectiveAttachmentStatus}='ready' then ${effectiveAttachmentText} end, ${attachments.name},
          case when ${attachments.type}='link' then concat_ws(E'\n', ${attachments.title}, ${attachments.url}) end))
        from ${attachments} where ${attachments.profileId}=${profileId} and ${attachments.inspirationId} is not null offset 0) said
    group by said.save_id) side`;
  const term = (word: string) => sql`(${has(own, word)} or coalesce(${sql.raw(`side.t${terms.indexOf(word)}`)}, false))`;
  const inTime = find.times?.length ? sql`(${sql.join(find.times.map(time => sql`(${inspirations.createdAt} >= ${time.from}::timestamptz and ${inspirations.createdAt} < ${time.to}::timestamptz)`), sql` or `)}) and ${all(beside.map(term))}` : null;
  /* Whole words whatever stands between them ("half-light" for "half light"). It drops every
     mark, so it is asked only where no mark was typed that may be what is looked for ("50%"). */
  const lexemes = /^[\p{L}\p{N}\s.,!?;:'"’“”()-]+$/u.test(find.query) ? sql`${currentInspirationTextSearchVector} @@ plainto_tsquery('simple', ${find.query})` : sql`false`;
  const found = sql<number | null>`case ${inTime ? sql`when ${inTime} then ${sql.raw(String(FOUND.time))}` : sql``}
    when ${term(find.query)} then ${sql.raw(String(FOUND.exact))}
    when ${words.length ? all(words.map(term)) : sql`false`} or ${lexemes} then ${sql.raw(String(FOUND.words))} end`;
  const low = sql`(select ${inspirations.id} as save_id, lower(${find.talks ? sql`case when ${inspirations.text}='' then coalesce((select talk.title ${talkOfMoment(profileId)}), '') else ${inspirations.text} end` : inspirations.text}) as low from ${inspirations} where ${inspirations.profileId}=${profileId} offset 0) own`;
  return db.select({ id: inspirations.id, found: found.as('found') }).from(inspirations)
    .innerJoin(low, sql`own.save_id=${inspirations.id}`)
    .leftJoin(side, sql`side.save_id=${inspirations.id}`)
    .where(eq(inspirations.profileId, profileId)).as('found_inspirations');
}
