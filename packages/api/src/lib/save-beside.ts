/**
 * ═══ ONE INSPIRATION BESIDE ANOTHER (founder, 2026-12-29) ═══
 * One of theirs stays, and the next one it goes with comes beside it, with
 * the line WAKA wrote about those two. Only what is ALREADY written: nothing
 * is asked of a model, and two nobody has written about are never put
 * together here. No other: an empty answer, and the page offers nothing.
 *
 * A line belongs to the later of its two (`save_reactions`), so the others
 * are looked for from both ends: the one this one's line rests on, and those
 * whose line rests on this one. Each is judged as it is read, as every line
 * about two is (`lineOverEarlier`), against both as they are now. Left out:
 * a line they put right, one they refused anywhere (`said-no.ts`), and any
 * whose other half is in Trash, left out of memory, or was an agent's keep.
 */
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';

import { inspirations, saveReactions } from '../db/index.js';
import { reactionSayable } from './tender.js';
import { readReactionAsks } from './chat-openings.js';
import type { getDb } from './db.js';
import { amongFirst, asShown, firstPhotos, litBeside, shownWords, type CloseSave, type OwnShown } from './save-close.js';
import { readLineWords } from './line-words.js';
import { lineWordsAvailable } from './line-words-flag.js';
import { loadSaveMaterials } from './save-material.js';
import { lineOverEarlier } from './save-thought.js';
import { isRefused, saidNo } from './said-no.js';
import { eachOnce } from './shared-words.js';

type Db = ReturnType<typeof getDb>;

/** The newest lines looked at, and how many of the others one page can go through. */
const BESIDE_READ = 24, BESIDE_SHOWN = 8;

/** `id`: whose line it is, which is what "Not quite" and the chat about it stand on. */
export interface Beside { id: string; save: CloseSave; why: string; asks: string[] | null }

export async function readBeside(db: Db, profileId: string, inspirationId: string): Promise<{ own: OwnShown | null; beside: Beside[] }> {
  const rows = await db.select({ id: saveReactions.inspirationId, to: sql<string>`${saveReactions.connectsTo}[1]`, line: saveReactions.line, moment: saveReactions.moment })
    .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), isNull(saveReactions.closerAt), reactionSayable(profileId), sql`cardinality(${saveReactions.connectsTo}) > 0`,
      or(eq(saveReactions.inspirationId, inspirationId), sql`${saveReactions.connectsTo}[1] = ${inspirationId}::uuid`)))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(BESIDE_READ);
  if (!rows.length) return { own: null, beside: [] };
  const others = rows.map(row => row.id === inspirationId ? row.to : row.id);
  const [materials, photos, no, theirs] = await Promise.all([loadSaveMaterials(db, profileId, [inspirationId, ...others]), firstPhotos(db, profileId, others), saidNo(db, profileId), notAnAgents(db, profileId, [inspirationId, ...others])]);
  const own = materials.get(inspirationId), named = lineWordsAvailable();
  if (!own || !theirs.has(inspirationId)) return { own: null, beside: [] };
  const found: Array<Omit<Beside, 'asks'>> = [];
  for (const [at, row] of rows.entries()) {
    const other = materials.get(others[at]!);
    if (!other || !theirs.has(other.id) || isRefused(row.line, no)) continue;
    const [later, earlier] = row.id === inspirationId ? [own, other] : [other, own];
    /* Two of their first few may meet within one sitting: asked only when it decides. */
    const why = lineOverEarlier(later, earlier, row.line) ?? (await amongFirst(db, profileId, later.id) ? lineOverEarlier(later, earlier, row.line, true) : null);
    const save = why ? asShown(other, photos.get(other.id) ?? null) : null;
    const on = named ? readLineWords(row.moment) : null;
    if (save && why) found.push({ id: row.id, save: litBeside(own, other, save, why, on && later === other ? { own: on.other, other: on.own } : on), why });
  }
  const shown = eachOnce(found, row => row.save.photoId ? null : row.save.words).slice(0, BESIDE_SHOWN);
  const asks = await Promise.all(shown.map(row => readReactionAsks(db, profileId, row.id, row.why)));
  return { own: { words: shownWords(own) }, beside: shown.map((row, at) => ({ ...row, asks: asks[at]! })) };
}

async function notAnAgents(db: Db, profileId: string, ids: string[]): Promise<Set<string>> {
  const rows = await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), eq(inspirations.source, 'app')));
  return new Set(rows.map(row => row.id));
}
