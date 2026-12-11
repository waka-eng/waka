import {and,eq,inArray,isNull,sql} from 'drizzle-orm';
import {inspirations,reflections} from '../db/index.js';
import type {getDb} from './db.js';
import {keptWords} from './first-principle-evidence.js';

export const READING_ORIGINAL_LIMIT=48;
const partLimit=1200;
const childLimit=4;

/** Bounded owned excerpts for the Principle grounding review. */
export async function loadOwnedReadingOriginals(
  db:Pick<ReturnType<typeof getDb>,'select'>,profileId:string,ids:string[],
){
  if(!ids.length)return [];
  if(ids.length>READING_ORIGINAL_LIMIT)throw new Error('Reading originals exceed source limit');
  // Keep this outer reference qualified inside the correlated subquery.
  const originalId = sql`"inspirations"."id"`;
  return db.select({
    id:inspirations.id,kind:inspirations.kind,
    /* The person's own words: typed, or spoken in a voice note. Typed text
       alone hid every voice note from grounding, which then dropped each
       principle resting on one before it was judged (2026-12-09). */
    /* A save with no words of theirs shows the page they kept, labelled as
       such (`keptWords`, Form S), so a principle standing partly on it can
       be judged against something rather than nothing. */
    text:sql<string>`left(${keptWords('"inspirations"')},${partLimit+1})`,
    reflections:sql<string[]>`ARRAY(SELECT left(${reflections.answer},${partLimit+1}) FROM ${reflections}
      WHERE ${reflections.profileId}=${profileId}::uuid AND ${reflections.inspirationId}=${originalId}
        AND NOT ${reflections.skipped} AND btrim(${reflections.answer})<>''
      ORDER BY ${reflections.createdAt},${reflections.id} LIMIT ${childLimit+1})`,
  }).from(inspirations).where(and(eq(inspirations.profileId,profileId),inArray(inspirations.id,ids),isNull(inspirations.memoryExcludedAt)));
}
