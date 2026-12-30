/**
 * ═══ THE OLDER SAVES OUR OWN LISTS WOULD FIND NOW (2026-12-30) ═══════════
 *
 * A save judged before the lists grew keeps the mark it was given (`tender.ts`), and some forty readers ask only for
 * that mark. This counts, over everybody, the ones that say plainly that they do not want to live or that somebody
 * hurts them, and have no yes. ONLY THOSE TWO: the words of a loss or an illness are wider and are wrong more often.
 *
 * NOBODY RUNS IT BY ITSELF: no job, no route and no deploy names it (`scripts/count-older-hard-saves.ts`). It counts.
 * `write` marks them as a save read today is marked. The mark is the list's and goes with a corrected list, but WHAT
 * GOES WITH IT CANNOT BE PUT BACK: what WAKA wrote from such a save and
 * nobody answered is deleted by the database in the same statement (migration 0158), and a new reading is asked for
 * where one rested on it, which is paid for. Numbers leave here, never a word or an id.
 */
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';

import { inspirationRevisions, inspirations, profiles } from '../db/index.js';
import { saysBeingHurt } from './being-hurt.js';
import type { getDb } from './db.js';
import { ownWordsOf } from './save-material.js';
import { acquireSignalDerivationLock } from './signal-match-or-mint.js';
import { keepTender } from './tender.js';
import { wearyAmong } from './weary-words.js';
import { withdrawFromSignals } from './withdraw-from-signals.js';

type Db = ReturnType<typeof getDb>;
export type HardKind = 'dying' | 'hurt';
export interface OlderHardSaves {
  /** Saves with no yes that were read. */
  read: number;
  found: Record<HardKind, number>;
  /** How many of those found a reader had called ordinary; the rest were never judged. */
  calledOrdinary: Record<HardKind, number>;
  people: number;
  /** What WAKA wrote from them that nobody answered, and would be deleted. */
  wouldGo: { guesses: number; linesAfterASave: number; chatOpenings: number; weekReadings: number; eveningLines: number };
  marked: number;
  /** Changed or judged while this ran, or it failed: left as they were. */
  left: number;
}

export const hardKind = (own: readonly string[]): HardKind | null =>
  wearyAmong([...own]) === 'plain' ? 'dying' : own.some(saysBeingHurt) ? 'hurt' : null;

/** Half of the two flags is a mistake, and stops it. */
export function mayWrite(flags: { write?: boolean; 'yes-this-cannot-be-undone'?: boolean }): boolean {
  const said = Boolean(flags['yes-this-cannot-be-undone']);
  if (Boolean(flags.write) !== said) throw new Error('Marking needs both --write and --yes-this-cannot-be-undone. Nothing was read or changed.');
  return said;
}

const PAGE = 200;

export async function olderHardSaves(db: Db, { write = false }: { write?: boolean } = {}): Promise<OlderHardSaves> {
  const out: OlderHardSaves = { read: 0, found: { dying: 0, hurt: 0 }, calledOrdinary: { dying: 0, hurt: 0 }, people: 0,
    wouldGo: { guesses: 0, linesAfterASave: 0, chatOpenings: 0, weekReadings: 0, eveningLines: 0 }, marked: 0, left: 0 };
  const people = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.type, 'human')).orderBy(asc(profiles.id));
  for (const { id: profileId } of people) {
    const hard: Array<{ id: string; revision: string }> = [];
    for (let after: string | null = null; ;) {
      const page: Array<{ id: string; tender: boolean | null; revision: string }> = await db.select({ id: inspirations.id, tender: inspirations.tender, revision: sql<string>`${inspirationRevisions.personalRevision}::text` }).from(inspirations)
        .innerJoin(inspirationRevisions, and(eq(inspirationRevisions.inspirationId, inspirations.id), eq(inspirationRevisions.profileId, inspirations.profileId)))
        .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), sql`${inspirations.tender} IS NOT TRUE`, after ? gt(inspirations.id, after) : undefined))
        .orderBy(asc(inspirations.id)).limit(PAGE);
      const words = await ownWordsOf(db, profileId, page.map(row => row.id));
      for (const row of page) {
        const kind = hardKind(words.get(row.id) ?? []);
        out.read += 1;
        if (!kind) continue;
        out.found[kind] += 1; if (row.tender === false) out.calledOrdinary[kind] += 1;
        hard.push(row);
      }
      if (page.length < PAGE) break;
      after = page.at(-1)!.id;
    }
    if (!hard.length) continue;
    out.people += 1;
    const ids = sql`ARRAY[${sql.join(hard.map(row => sql`${row.id}::uuid`), sql`, `)}]`;
    /* As the trigger of 0158 lets go of them. */
    const [goes] = await db.execute<Record<keyof OlderHardSaves['wouldGo'], number>>(sql`SELECT
      (SELECT count(*)::int FROM hunches h WHERE h.profile_id = ${profileId}::uuid AND h.inspiration_ids && ${ids} AND h.status NOT IN ('affirmed', 'declined') AND h.correction IS NULL
        AND NOT EXISTS (SELECT 1 FROM line_reactions r WHERE r.hunch_id = h.id)) AS "guesses",
      (SELECT count(*)::int FROM save_reactions s WHERE s.profile_id = ${profileId}::uuid AND (s.inspiration_id = ANY(${ids}) OR s.connects_to && ${ids}) AND s.closer IS NULL AND s.answered_at IS NULL) AS "linesAfterASave",
      (SELECT count(*)::int FROM chat_openings c WHERE c.profile_id = ${profileId}::uuid AND (c.inspiration_id = ANY(${ids}) OR c.other_inspiration_id = ANY(${ids}))) AS "chatOpenings",
      (SELECT count(*)::int FROM week_readings w WHERE w.profile_id = ${profileId}::uuid AND w.inspiration_ids && ${ids} AND w.verdict IS NULL) AS "weekReadings",
      (SELECT count(*)::int FROM tonight_lines t WHERE t.profile_id = ${profileId}::uuid AND t.inspiration_ids && ${ids} AND t.verdict IS NULL) AS "eveningLines"`);
    for (const key of Object.keys(out.wouldGo) as Array<keyof OlderHardSaves['wouldGo']>) out.wouldGo[key] += Number(goes![key]);
    if (!write) continue;
    for (const { id, revision } of hard) {
      try {
        const yes = await db.transaction(async tx => {
          await acquireSignalDerivationLock(tx, profileId);
          const kept = await keepTender(tx, { profileId, inspirationId: id, read: null, listed: true, revision, whole: true });
          /* No row came back: its words changed since they were read here. */
          if (kept.turned) await withdrawFromSignals(tx, profileId, id, 'if_it_stood');
          return kept.turned;
        });
        if (yes) out.marked += 1; else out.left += 1;
      } catch { out.left += 1; }
    }
  }
  return out;
}
