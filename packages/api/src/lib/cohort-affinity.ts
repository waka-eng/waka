/**
 * HOW MUCH TWO CLASSMATES SHARE, ACROSS THE WEEK (goal `the-week-comes-home`,
 * Phase 9). Read from cohort-visible saves only: each save's words and vector
 * are joined to its placement row (`group_inspirations`) by id AND owner, so
 * a save nobody put in the cohort has nothing to join to. The words are
 * compared here and never returned. One WAKA leaves alone (`tender.ts`) brings
 * nobody together: it is not read here, and stays placed as its owner chose.
 *
 * The score is what they share that the cohort does NOT all share: rare
 * words, weighted by how few people hold them (`rareWeight`), plus closeness
 * in meaning between the centres of their saves after the cohort's mean is
 * taken out. Everyone in one hall keeps the same talks, so the talk alone is
 * worth nothing here (audit 2026-12-23, findings 1 and 2).
 */
import { sql } from 'drizzle-orm';

import type { getDb } from './db.js';
import { noAnswerUnder, placedReadings, placedWords, type PlacedReading } from './placed-words.js';
import { notTender } from './tender.js';
import { meaningWeight, rareWeight } from './who-else.js';

type Db = ReturnType<typeof getDb>;

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export interface CohortAffinity {
  /** Everyone read, in id order. */
  people: string[];
  /** The pull between two of them; 0 for anyone not read. */
  between(a: string, b: string): number;
}

export async function readCohortAffinity(db: Db, groupId: string, profileIds: readonly string[]): Promise<CohortAffinity> {
  const ids = [...new Set(profileIds)].sort();
  const rows = ids.length ? await db.execute(sql`
    SELECT gi.profile_id, i.text, i.arrived_via, ${placedReadings('gi')} AS readings,
      (SELECT e.embedding FROM inspiration_embeddings e
        WHERE e.inspiration_id = gi.inspiration_id AND e.profile_id = gi.profile_id AND e.input_scope = 'personal' AND ${noAnswerUnder('gi')}
        ORDER BY e.updated_at DESC LIMIT 1) AS vector,
      (SELECT e.model FROM inspiration_embeddings e
        WHERE e.inspiration_id = gi.inspiration_id AND e.profile_id = gi.profile_id AND e.input_scope = 'personal' AND ${noAnswerUnder('gi')}
        ORDER BY e.updated_at DESC LIMIT 1) AS model
    FROM group_inspirations gi
    JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
    WHERE ${notTender('i')} AND gi.group_id = ${groupId} AND gi.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
  `) as unknown as Array<{ profile_id: string; text: string | null; arrived_via: string | null; readings: PlacedReading[] | null; vector: number[] | null; model: string | null }> : [];

  const words = new Map<string, Set<string>>();
  /* Exclude pairs where BOTH saves arrived via a shared list, so identical
     list text never inflates person-to-person affinity. */
  const ownWords = new Map<string, Set<string>>();
  const holders = new Map<string, number>();
  for (const row of rows) {
    const extracted = placedWords(row.text, row.readings);
    const theirs = words.get(row.profile_id) ?? new Set<string>();
    const own = ownWords.get(row.profile_id) ?? new Set<string>();
    for (const word of extracted) {
      theirs.add(word);
      if (row.arrived_via !== 'list') own.add(word);
    }
    words.set(row.profile_id, theirs);
    ownWords.set(row.profile_id, own);
  }
  for (const set of words.values()) for (const word of set) holders.set(word, (holders.get(word) ?? 0) + 1);
  const total = Math.max(ids.length, words.size);

  /* One model's vectors are comparable: the most common one. */
  const models = new Map<string, number>();
  for (const row of rows) if (row.model && Array.isArray(row.vector)) models.set(row.model, (models.get(row.model) ?? 0) + 1);
  const model = [...models.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  const vectors = rows.filter((row): row is typeof row & { vector: number[] } => row.model === model && Array.isArray(row.vector) && row.vector.length > 0);
  const width = vectors[0]?.vector.length ?? 0;
  const centres = new Map<string, number[]>();
  const hasOwnVector = new Set<string>();
  if (width) {
    const mean = new Array<number>(width).fill(0);
    for (const row of vectors) for (let i = 0; i < width; i += 1) mean[i]! += (row.vector[i] ?? 0) / vectors.length;
    for (const row of vectors) {
      if (row.vector.length !== width) continue;
      if (row.arrived_via !== 'list') hasOwnVector.add(row.profile_id);
      const centre = centres.get(row.profile_id) ?? new Array<number>(width).fill(0);
      for (let i = 0; i < width; i += 1) centre[i]! += row.vector[i]! - mean[i]!;
      centres.set(row.profile_id, centre);
    }
  }

  const cache = new Map<string, number>();
  return {
    people: ids,
    between(a, b) {
      if (a === b) return 0;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const known = cache.get(key);
      if (known !== undefined) return known;
      let score = 0;
      const wa = words.get(a); const wb = words.get(b);
      const oa = ownWords.get(a); const ob = ownWords.get(b);
      if (wa && wb) {
        for (const word of wa) {
          if (wb.has(word) && (oa?.has(word) || ob?.has(word))) {
            score += rareWeight(holders.get(word) ?? 0, total) ** 2;
          }
        }
      }
      const ca = centres.get(a); const cb = centres.get(b);
      if (ca && cb && (hasOwnVector.has(a) || hasOwnVector.has(b))) {
        score += meaningWeight(wa ?? new Set(), wb ?? new Set()) * Math.max(0, cosine(ca, cb));
      }
      cache.set(key, score);
      return score;
    },
  };
}
