/**
 * WHO ELSE KEPT THIS (goal `the-week-comes-home`, task D2).
 *
 * After a student keeps something in the cohort, the classmates who kept the
 * same thing: the same moment, the same link, or a save close in meaning
 * (`RELATED_INSPIRATION_MIN_COSINE`). Names and a hue each, never a count:
 * states render, numerals never.
 *
 * ONE STATEMENT, AND IT STARTS FROM `group_inspirations`. Another person's
 * save is a candidate only through a row its owner put in this cohort, so a
 * save kept privately cannot be read here, compared or named. The asking
 * student's own save must be in the cohort too: a private save asks nobody.
 * `who-else.db.test.ts` records every statement this runs and holds it to
 * that shape.
 */
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';

import type { getDb } from './db.js';
import { RELATED_INSPIRATION_MIN_COSINE } from './signal-derivation-thresholds.js';

type Db = ReturnType<typeof getDb>;

/** At most this many names come back: the bubble names a few, not a roster. */
export const WHO_ELSE_LIMIT = 8;

export interface WhoElsePerson { profileId: string; name: string; hue: number }

/** A person's hue, stable across every surface that names them. */
export function hueOf(profileId: string): number {
  return parseInt(createHash('sha256').update(profileId).digest('hex').slice(0, 8), 16) % 360;
}

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/* A link is the same link without its fragment, a trailing slash or case. */
/**
 * The canonical link: no fragment, no scheme, no `www.`, no tracking
 * parameters (`utm_*`, `fbclid`, `gclid`, `igshid`, `si`), no trailing `/`, `?`
 * or `&`, lower case. The rest of the query stays: `watch?v=` names the video.
 */
const LINK = (column: string) => sql.raw(`lower(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
  split_part(${column}, '#', 1),
  '^[a-z]+://(www\\.)?', '', 'i'),
  '([?&])(utm_[a-z_]+|fbclid|gclid|igshid|si)=[^&]*', '\\1', 'gi'),
  '([?&])[?&]+', '\\1', 'g'),
  '[/?&]+$', ''))`);

export async function readWhoElse(db: Db, input: { inspirationId: string; profileId: string }): Promise<WhoElsePerson[]> {
  const rows = await db.execute(sql`
    WITH mine AS (
      SELECT gi.group_id, gi.group_moment_id, gi.inspiration_id
      FROM group_inspirations gi
      JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
      WHERE gi.inspiration_id = ${input.inspirationId} AND gi.profile_id = ${input.profileId}
    ),
    my_links AS (
      SELECT DISTINCT ${LINK('coalesce(a.final_url, a.url)')} AS link
      FROM mine JOIN attachments a ON a.inspiration_id = mine.inspiration_id AND a.profile_id = ${input.profileId} AND a.type = 'link'
    ),
    my_vector AS (
      SELECT e.model, e.embedding
      FROM mine JOIN inspiration_embeddings e ON e.inspiration_id = mine.inspiration_id AND e.profile_id = ${input.profileId} AND e.input_scope = 'personal'
      ORDER BY e.updated_at DESC LIMIT 1
    ),
    theirs AS (
      SELECT DISTINCT gi.profile_id, gi.inspiration_id,
        (gi.group_moment_id IS NOT NULL AND gi.group_moment_id = mine.group_moment_id) AS same_moment
      FROM group_inspirations gi
      JOIN mine ON mine.group_id = gi.group_id
      WHERE gi.profile_id <> ${input.profileId}
    )
    SELECT t.profile_id, p.name, t.same_moment,
      EXISTS (
        SELECT 1 FROM attachments a
        WHERE a.inspiration_id = t.inspiration_id AND a.profile_id = t.profile_id AND a.type = 'link'
          AND ${LINK('coalesce(a.final_url, a.url)')} IN (SELECT link FROM my_links)
      ) AS same_link,
      (SELECT e.embedding FROM inspiration_embeddings e, my_vector v
        WHERE e.inspiration_id = t.inspiration_id AND e.profile_id = t.profile_id AND e.input_scope = 'personal' AND e.model = v.model
        ORDER BY e.updated_at DESC LIMIT 1) AS their_vector,
      (SELECT v.embedding FROM my_vector v) AS my_vector
    FROM theirs t
    JOIN profiles p ON p.id = t.profile_id
  `) as unknown as Array<{ profile_id: string; name: string | null; same_moment: boolean; same_link: boolean; their_vector: number[] | null; my_vector: number[] | null }>;

  const people = new Map<string, WhoElsePerson>();
  for (const row of rows) {
    const close = row.same_moment || row.same_link
      || (row.my_vector && row.their_vector ? cosine(row.my_vector, row.their_vector) >= RELATED_INSPIRATION_MIN_COSINE : false);
    if (!close || people.has(row.profile_id)) continue;
    people.set(row.profile_id, { profileId: row.profile_id, name: row.name ?? '', hue: hueOf(row.profile_id) });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')).slice(0, WHO_ELSE_LIMIT);
}
