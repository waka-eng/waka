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
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import { attachments, inspirationEmbeddings, inspirations, saveReactions } from '../db/index.js';
import type { getDb } from './db.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import { judgeSaveLink, linkTier, SAME_SITTING_MINUTES } from './save-link.js';
import { loadSaveMaterials, type SaveMaterial } from './save-material.js';
import { saveExcerpt, saveGround, saveVoice } from './save-reaction-material.js';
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
  const ids = [...new Set([...cited, ...await nearest(db, profileId, inspirationId, own.createdAt) ?? []])].slice(0, CLOSE_SAVES_SHOWN);
  if (!ids.length) return [];
  const [materials, photos] = await Promise.all([loadSaveMaterials(db, profileId, ids), firstPhotos(db, profileId, ids)]);
  return ids.flatMap((id) => { const save = materials.get(id), shown = save ? asShown(save, photos.get(id) ?? null) : null; return shown ? [shown] : []; });
}

/** The first picture of each save that has one. */
async function firstPhotos(db: Db, profileId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await db.select({ id: attachments.id, inspirationId: attachments.inspirationId }).from(attachments)
    .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids), eq(attachments.type, 'image'))).orderBy(asc(attachments.createdAt), asc(attachments.id));
  const first = new Map<string, string>();
  for (const row of rows) if (row.inspirationId && !first.has(row.inspirationId)) first.set(row.inspirationId, row.id);
  return first;
}

/** A save as it is shown from another: its own words, or its picture. */
function asShown(save: SaveMaterial, photoId: string | null): CloseSave | null {
  const words = saveExcerpt(save, CLOSE_SAVE_CHARS);
  return words || photoId ? { id: save.id, words, photoId, savedAt: save.createdAt.toISOString() } : null;
}

/**
 * ═══ THE LINK THAT STANDS NOW (founder, 2026-12-26; `save-link.ts`) ═══
 * What the moment after a save shows: the ONE earlier save its stored line
 * is about, as that save, and the line as the why. Judged again as it is
 * read, against both saves as they are now, so an edit to either, a line
 * written before links were held to both saves, or a save since left out of
 * memory shows nothing rather than a line the person cannot check. No model
 * and no vectors: the closeness bar was decided when the line was written.
 */
export interface ShownSaveLink { save: CloseSave; why: string }

export async function readSaveLink(db: Db, profileId: string, inspirationId: string, reaction: { line: string; connectsTo: readonly string[] } | null): Promise<ShownSaveLink | null> {
  const to = reaction?.connectsTo[0];
  if (!reaction || !to) return null;
  const [materials, photos] = await Promise.all([loadSaveMaterials(db, profileId, [inspirationId, to]), firstPhotos(db, profileId, [to])]);
  const own = materials.get(inspirationId), earlier = materials.get(to);
  if (!own || !earlier) return null;
  const judged = judgeSaveLink({ to, line: reaction.line }, { ground: saveGround(own), voice: saveVoice(own), savedAt: own.createdAt,
    candidates: [{ id: to, savedAt: earlier.createdAt, ground: saveGround(earlier), near: true, sharesSignal: null }] });
  const save = 'refused' in judged ? null : asShown(earlier, photos.get(to) ?? null);
  return save && !('refused' in judged) ? { save, why: judged.line } : null;
}

/** Earlier saves nearest this one by stored vectors, strongest first; null
    while this save's own vector is not made yet. */
async function nearest(db: Db, profileId: string, inspirationId: string, savedBefore: Date): Promise<string[] | null> {
  const policy = await readEmbeddingIndexPolicy(db, profileId);
  const [vector] = await db.select({ embedding: inspirationEmbeddings.embedding, model: inspirationEmbeddings.model }).from(inspirationEmbeddings)
    .where(and(eq(inspirationEmbeddings.profileId, profileId), eq(inspirationEmbeddings.inspirationId, inspirationId),
      eq(inspirationEmbeddings.model, policy.activeSpace), eq(inspirationEmbeddings.inputScope, 'personal'))).limit(1);
  if (!vector) return null;
  return (await findRelatedInspirations(db, { profileId, inspirationId, embedding: vector.embedding, model: vector.model, policy, savedBefore })).map((row) => row.id);
}

/**
 * ═══ THE CHEAP CHECK, BEFORE ANY MODEL ANSWERS (founder, 2026-12-26: "Light
 * while it looks, but also if it found nothing, make clear what happened.
 * Also the light should make clear what its trying to do ... But i dont want
 * to kill those expectations and anticipation with nothing found every
 * time") ═══
 * The earlier saves nearest this one by meaning, from before this sitting
 * (`SAME_SITTING_MINUTES`), a few at most, the best placed first (`linkTier`:
 * an old one before a same-day one). Stored vectors only, no model.
 *
 *   null  not known yet: this save's meaning is not read. Nothing is shown.
 *   []    nothing like it: the web says so at once, with no lights, because
 *         there is nothing to look through.
 *   some  the web shows them passing while the line is written, and the
 *         looking ends in the first of them whatever the model says.
 */
export async function readLinkCandidates(db: Db, profileId: string, inspirationId: string): Promise<CloseSave[] | null> {
  const [own] = await db.select({ createdAt: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt))).limit(1);
  if (!own) return null;
  /* Cut in the scan, so a run of saves from this sitting cannot crowd every
     earlier one out of the nearest few. */
  const ids = await nearest(db, profileId, inspirationId, new Date(own.createdAt.getTime() - SAME_SITTING_MINUTES * 60_000 + 1));
  if (!ids) return null;
  if (!ids.length) return [];
  const [materials, photos] = await Promise.all([loadSaveMaterials(db, profileId, ids), firstPhotos(db, profileId, ids)]);
  return ids.flatMap((id, at) => {
    const save = materials.get(id), tier = save ? linkTier({ savedAt: save.createdAt, sharesSignal: null }, own.createdAt) : null;
    const shown = save && tier !== null ? asShown(save, photos.get(id) ?? null) : null;
    return shown ? [{ shown, tier: tier!, at }] : [];
  }).sort((a, b) => a.tier - b.tier || a.at - b.at).slice(0, CLOSE_SAVES_SHOWN).map((row) => row.shown);
}

/**
 * ═══ WHAT THE MOMENT AFTER A SAVE COMES TO (founder, 2026-12-26) ═══
 * One of three, or nothing known:
 *
 *   link_with_why   the earlier save, and the one line held to both saves;
 *   link_only       the nearest earlier save alone, when no line stood (the
 *                   model said nothing usable, or was never reached): it is
 *                   really the nearest, and the person judges with their
 *                   own eyes;
 *   first_of_kind   nothing like it before: said plainly, as a beginning;
 *   null            its meaning was never read, so nothing can be said.
 */
export type SaveMomentOutcome = 'link_with_why' | 'link_only' | 'first_of_kind';
/** `keptPromise`: the earlier save was told it was the first of its kind
    ("I'll keep it close"), and this is the save that comes back to it. */
export interface SaveMoment { outcome: SaveMomentOutcome | null; link: { save: CloseSave; why: string | null; keptPromise?: true } | null }

export async function readSaveMoment(db: Db, profileId: string, inspirationId: string, reaction: { line: string; connectsTo: readonly string[] } | null): Promise<SaveMoment> {
  const kept = async (link: { save: CloseSave; why: string | null }) =>
    (await promiseKept(db, profileId, inspirationId, link.save.id) ? { ...link, keptPromise: true as const } : link);
  const held = await readSaveLink(db, profileId, inspirationId, reaction);
  if (held) return { outcome: 'link_with_why', link: await kept(held) };
  const candidates = await readLinkCandidates(db, profileId, inspirationId);
  if (!candidates) return { outcome: null, link: null };
  return candidates[0] ? { outcome: 'link_only', link: await kept({ save: candidates[0], why: null }) } : { outcome: 'first_of_kind', link: null };
}

/**
 * ═══ THE PROMISE KEPT (founder, 2026-12-26; `save-moment.ts`) ═══
 * True when the earlier save's own stored moment was `first_of_kind`, and no
 * OTHER save has already been shown as the one that kept it: said once, so
 * it stays a moment and never becomes a mark on that save. Both reads are
 * the person's own rows only; the earlier save is one this read already
 * found among their saves in memory, so a deleted or left-out save has no
 * link and no payoff.
 */
async function promiseKept(db: Db, profileId: string, inspirationId: string, earlierId: string): Promise<boolean> {
  const [first] = await db.select({ id: saveReactions.inspirationId }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, earlierId), sql`${saveReactions.moment} ->> 'outcome' = 'first_of_kind'`)).limit(1);
  if (!first) return false;
  const [taken] = await db.select({ id: saveReactions.inspirationId }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), ne(saveReactions.inspirationId, inspirationId),
      sql`${saveReactions.moment} ->> 'linkedId' = ${earlierId}`, sql`${saveReactions.moment} ->> 'kept' = 'true'`)).limit(1);
  return !taken;
}
