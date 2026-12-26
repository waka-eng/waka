/**
 * WHAT A SAVE IS CLOSE TO (founder, 2026-12-26: right after a save, "find
 * connections with other things that they saved throughout the week or in
 * the past"). The person's own earlier saves, to open from the one just made.
 *
 * First the ones the creature's line itself cited; then the nearest by
 * meaning, with the bar the pattern extractor uses for a related save
 * (`findRelatedInspirations`). That bar is a first choice, not calibrated on
 * real saves. No model is asked: a save whose vector is not made yet has only
 * what its line cited, and the web looks again a little later.
 */
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { attachments, inspirationEmbeddings, inspirations } from '../db/index.js';
import type { getDb } from './db.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import { loadSaveMaterials } from './save-material.js';
import { saveExcerpt } from './save-reaction-material.js';
import { readSaveReaction } from './save-reactions.js';
import { findRelatedInspirations } from './signal-derivation.js';

type Db = ReturnType<typeof getDb>;

/** A few to follow, never a list to search. */
export const CLOSE_SAVES_SHOWN = 3;
const CLOSE_SAVE_CHARS = 600;

export interface CloseSave { id: string; words: string; photoId: string | null; savedAt: string }

export async function readCloseSaves(db: Db, profileId: string, inspirationId: string): Promise<CloseSave[]> {
  const [own] = await db.select({ createdAt: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt))).limit(1);
  if (!own) return [];
  const cited = (await readSaveReaction(db, profileId, inspirationId))?.connectsTo ?? [];
  const ids = [...new Set([...cited, ...await nearest(db, profileId, inspirationId, own.createdAt)])].slice(0, CLOSE_SAVES_SHOWN);
  if (!ids.length) return [];
  const [materials, photos] = await Promise.all([
    loadSaveMaterials(db, profileId, ids),
    db.select({ id: attachments.id, inspirationId: attachments.inspirationId }).from(attachments)
      .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids), eq(attachments.type, 'image'))).orderBy(asc(attachments.createdAt), asc(attachments.id)),
  ]);
  return ids.flatMap((id) => {
    const save = materials.get(id);
    if (!save) return [];
    const words = saveExcerpt(save, CLOSE_SAVE_CHARS), photoId = photos.find((row) => row.inspirationId === id)?.id ?? null;
    return words || photoId ? [{ id, words, photoId, savedAt: save.createdAt.toISOString() }] : [];
  });
}

/** Earlier saves nearest this one by stored vectors, strongest first. */
async function nearest(db: Db, profileId: string, inspirationId: string, savedBefore: Date): Promise<string[]> {
  const policy = await readEmbeddingIndexPolicy(db, profileId);
  const [vector] = await db.select({ embedding: inspirationEmbeddings.embedding, model: inspirationEmbeddings.model }).from(inspirationEmbeddings)
    .where(and(eq(inspirationEmbeddings.profileId, profileId), eq(inspirationEmbeddings.inspirationId, inspirationId),
      eq(inspirationEmbeddings.model, policy.activeSpace), eq(inspirationEmbeddings.inputScope, 'personal'))).limit(1);
  if (!vector) return [];
  return (await findRelatedInspirations(db, { profileId, inspirationId, embedding: vector.embedding, model: vector.model, policy, savedBefore })).map((row) => row.id);
}
