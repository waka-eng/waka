/**
 * ═══ WHAT WAS SAVED BEFORE IS JUDGED BY A CALL THAT READS IT ANYWAY (2026-12-29) ═══
 *
 * Everything saved before `tender.ts` is not judged, and nothing is read again
 * for it. The reading already reads up to 24 of a person's inspirations, so its
 * first draft also says which of the ones nobody has judged are to be left
 * alone, by number: no call is made for it. Only one shown to it in full is
 * asked about; one that was cut waits for its own reading.
 *
 * ONLY A YES IS KEPT. One it missed among two dozen would count as a no, and a
 * no is what lets WAKA lay an inspiration as a card in the game (`clearOfTender`).
 * How careful a reader is with many at once is not known: until it is, the rest
 * stay not judged, are asked about again, and the game stays thinner.
 *
 * KEPT AFTER THE READING IS WRITTEN, never before: a yes is a change of their
 * material, and kept first it would throw away the reading that was paid for.
 * Until then the run itself leaves out every line that rests on one
 * (`top-of-mind-synthesis.ts`). Words changed since they were read: not kept.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { inspirationRevisions, inspirations } from '../db/index.js';
import type { getDb } from './db.js';
import { renderSaveMaterial, type SaveMaterial } from './save-material.js';
import { acquireSignalDerivationLock } from './signal-match-or-mint.js';
import { holdSaves, keepTender } from './tender.js';
import { withdrawFromSignals } from './withdraw-from-signals.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** More than any block of one inspiration can hold. */
const ALL_OF_IT = 1_000_000;
/** Everything of it has been read, and none of it is cut in `shown`. */
export const shownInFull = (save: SaveMaterial, shown: string): boolean =>
  save.attachments.every(row => row.type === 'file' || row.text !== null) && renderSaveMaterial(save, ALL_OF_IT) === shown;

/** Of these, the ones nobody has judged, with the state of each that is read now. */
export async function unjudgedOf(db: Pick<Db, 'select'>, profileId: string, saves: Iterable<SaveMaterial>): Promise<Map<string, string>> {
  const ids = [...saves].filter(save => save.tender === undefined).map(save => save.id);
  if (!ids.length) return new Map();
  return new Map((await db.select({ id: inspirations.id, revision: sql<string>`${inspirationRevisions.personalRevision}::text` }).from(inspirations)
    .innerJoin(inspirationRevisions, and(eq(inspirationRevisions.inspirationId, inspirations.id), eq(inspirationRevisions.profileId, inspirations.profileId)))
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), isNull(inspirations.tender)))).map(row => [row.id, row.revision]));
}

/** The numbers it gave, as ids. One number that was never shown, and none of the answer is taken. */
export function numbered(asked: readonly string[], numbers: readonly number[] | undefined): ReadonlySet<string> | null {
  if (!numbers || numbers.some(at => !Number.isInteger(at) || at < 1 || at > asked.length)) return null;
  return new Set(numbers.map(at => asked[at - 1]!));
}

/** Keeps the yes a reading gave each of these. It takes with it what rested on it, as one judged late does anywhere. */
export async function keepLeftAlone(db: Db, profileId: string, named: ReadonlyArray<{ save: SaveMaterial; revision: string }>,
  guard?: (tx: Tx) => Promise<void>): Promise<void> {
  if (!named.length) return;
  await db.transaction(async tx => {
    await acquireSignalDerivationLock(tx, profileId);
    await holdSaves(tx, profileId, named.map(({ save }) => save.id));
    await guard?.(tx);
    for (const { save, revision } of [...named].sort((a, b) => a.save.id.localeCompare(b.save.id))) {
      const kept = await keepTender(tx, { profileId, inspirationId: save.id, read: true, listed: false, revision, whole: true });
      if (kept.yes) await withdrawFromSignals(tx, profileId, save.id, 'if_it_stood');
    }
  });
}
