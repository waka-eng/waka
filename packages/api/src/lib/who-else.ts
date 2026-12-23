/**
 * WHO ELSE KEPT THIS (goal `the-week-comes-home`, task D2).
 *
 * After a student keeps something in the cohort, the classmates who kept the
 * same thing: the same moment, the same link, or a save close in meaning
 * (`RELATED_INSPIRATION_MIN_COSINE`). Names and a hue each, never a count:
 * states render, numerals never.
 *
 * TWO STATEMENTS, EACH STARTING FROM `group_inspirations`. Another person's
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

/** At most this many of the cohort's other placed saves are compared in meaning. */
const MEANING_CANDIDATES = 400;

export async function readWhoElse(db: Db, input: { inspirationId: string; profileId: string }): Promise<WhoElsePerson[]> {
  /* The asker's own save must be in a cohort; it is the anchor of both
     statements. Another of the asker's own profiles is never named, nor a
     nameless profile. */
  const mine = sql`mine AS (
      SELECT gi.group_id, gi.group_moment_id, gi.inspiration_id
      FROM group_inspirations gi
      JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
      WHERE gi.inspiration_id = ${input.inspirationId} AND gi.profile_id = ${input.profileId}
    ),
    others AS (
      SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id, mine.group_moment_id AS my_moment, gi.created_at
      FROM group_inspirations gi
      JOIN mine ON mine.group_id = gi.group_id
      JOIN profiles p ON p.id = gi.profile_id
      WHERE gi.profile_id <> ${input.profileId}
        AND p.account_id <> (SELECT account_id FROM profiles WHERE id = ${input.profileId})
        AND coalesce(btrim(p.name), '') <> ''
    )`;

  /* 1. The same moment or the same link: decided in SQL, one row a person. */
  const near = await db.execute(sql`
    WITH ${mine},
    my_links AS (
      SELECT DISTINCT ${LINK('coalesce(a.final_url, a.url)')} AS link
      FROM mine JOIN attachments a ON a.inspiration_id = mine.inspiration_id AND a.profile_id = ${input.profileId} AND a.type = 'link'
    )
    SELECT o.profile_id, p.name
    FROM others o
    JOIN profiles p ON p.id = o.profile_id
    WHERE (o.group_moment_id IS NOT NULL AND o.group_moment_id = o.my_moment)
      OR EXISTS (
        SELECT 1 FROM attachments a
        WHERE a.inspiration_id = o.inspiration_id AND a.profile_id = o.profile_id AND a.type = 'link'
          AND ${LINK('coalesce(a.final_url, a.url)')} IN (SELECT link FROM my_links WHERE link <> '')
      )
    GROUP BY o.profile_id, p.name
  `) as unknown as Array<{ profile_id: string; name: string }>;

  const people = new Map<string, WhoElsePerson>();
  for (const row of near) people.set(row.profile_id, { profileId: row.profile_id, name: row.name, hue: hueOf(row.profile_id) });

  /* 2. Close in meaning: the asker's vector once, and the newest of everyone
     else's not yet named, bounded. */
  if (people.size < WHO_ELSE_LIMIT) {
    const named = [...people.keys()];
    const far = await db.execute(sql`
      WITH ${mine},
      my_vector AS (
        SELECT e.model, e.embedding
        FROM mine JOIN inspiration_embeddings e ON e.inspiration_id = mine.inspiration_id AND e.profile_id = ${input.profileId} AND e.input_scope = 'personal'
        ORDER BY e.updated_at DESC LIMIT 1
      ),
      candidates AS (
        SELECT o.profile_id, o.inspiration_id FROM others o
        WHERE EXISTS (SELECT 1 FROM my_vector)
          ${named.length ? sql`AND o.profile_id NOT IN (${sql.join(named.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
        ORDER BY o.created_at DESC LIMIT ${MEANING_CANDIDATES}
      )
      SELECT NULL::uuid AS profile_id, NULL::text AS name, (SELECT embedding FROM my_vector) AS vector
      UNION ALL
      SELECT c.profile_id, p.name, e.embedding
      FROM candidates c
      JOIN profiles p ON p.id = c.profile_id
      JOIN inspiration_embeddings e ON e.inspiration_id = c.inspiration_id AND e.profile_id = c.profile_id
        AND e.input_scope = 'personal' AND e.model = (SELECT model FROM my_vector)
    `) as unknown as Array<{ profile_id: string | null; name: string | null; vector: number[] | null }>;
    const mineVector = far.find((row) => row.profile_id === null)?.vector ?? null;
    if (mineVector) {
      for (const row of far) {
        if (!row.profile_id || !row.vector || people.has(row.profile_id)) continue;
        if (cosine(mineVector, row.vector) >= RELATED_INSPIRATION_MIN_COSINE) {
          people.set(row.profile_id, { profileId: row.profile_id, name: row.name ?? '', hue: hueOf(row.profile_id) });
        }
      }
    }
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')).slice(0, WHO_ELSE_LIMIT);
}
