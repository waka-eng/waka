/**
 * ═══ A HUNCH FROM THE FIRST SAVES (insight goal, phase 3, 2026-11-26) ═══
 *
 * Before a reading can be published (two distinct saves and the reviewer),
 * a person with one save heard "Nothing to say yet". Now the creature
 * guesses out loud from what is there and asks "Am I close?": Yes affirms
 * the saves' patterns and asks for the reading; Not quite records what the
 * person said instead and asks for a new hunch that must honour it.
 *
 * Only while there is no live reading: once one exists, the reading is what
 * the creature says, and no more hunches are written.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { hunches, inspirations, profiles, signalEvidence, signals, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { hasSaveMaterial, loadSaveMaterials, renderSaveMaterial } from './save-material.js';
import { isSupportedLocale } from './locales.js';
import type { HunchInput, ModelProvider } from './model-provider.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** How many recent saves a hunch reads. */
export const HUNCH_SAVES = 10;

/** A reading counts as live only when it shows something: a live version
 * whose every entry was dismissed (or that has none) says nothing, and must
 * not silence the hunch for good (2026-11-28). */
export async function hasLiveReading(db: Pick<Db, 'select'>, profileId: string): Promise<boolean> {
  const [row] = await db.select({ id: topOfMinds.id }).from(topOfMinds)
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'),
      sql`EXISTS (SELECT 1 FROM ${topOfMindEntries} WHERE ${topOfMindEntries.topOfMindId} = ${topOfMinds.id}
        AND ${topOfMindEntries.dismissedAt} IS NULL AND btrim(${topOfMindEntries.body}) <> '')`)).limit(1);
  return Boolean(row);
}

/** How much of one save a hunch reads, rendered by `renderSaveMaterial`. */
export const HUNCH_SAVE_CHARS = 500;

/** What a hunch is written from: the newest saves (typed or not), and what was declined. */
export async function loadHunchInput(db: Pick<Db, 'select'>, profileId: string): Promise<HunchInput | null> {
  const [profile] = await db.select({ preferredLocale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile) return null;
  /* An image, link or recording saved without typed words is a save like any
     other (2026-11-28): it used to be skipped for having empty text, so a
     person whose first saves were photos heard nothing. A save counts when
     its rendering carries anything at all; one still being read is skipped
     until its reading is ready. */
  const recent = await db.select({ id: inspirations.id, text: inspirations.text, prompt: inspirations.prompt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt)))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(HUNCH_SAVES * 2);
  const materials = await loadSaveMaterials(db, profileId, recent.map(row => row.id));
  const saves = recent.flatMap(row => {
    const material = materials.get(row.id);
    return material && hasSaveMaterial(material)
      ? [{ id: row.id, text: row.text, prompt: row.prompt, material: renderSaveMaterial(material, HUNCH_SAVE_CHARS) }] : [];
  }).slice(0, HUNCH_SAVES);
  if (!saves.length) return null;
  const declined = await db.select({ body: hunches.body, correction: hunches.correction }).from(hunches)
    .where(and(eq(hunches.profileId, profileId), eq(hunches.status, 'declined')))
    .orderBy(desc(hunches.updatedAt)).limit(2);
  return {
    preferredLocale: isSupportedLocale(profile.preferredLocale) ? profile.preferredLocale : 'en-US',
    saves,
    declined: declined.filter((row): row is { body: string; correction: string } => Boolean(row.correction)),
  };
}

/**
 * ONE WRITER PER BURST (code review, 2026-11-28). Of the saves that asked
 * for a hunch, the newest one's job writes; an older job yields to any job
 * of a newer save that is still to run ('waiting', re-checked later) or that
 * ran with a hunch written since it was asked ('superseded'). A save that asked for nothing (an
 * agent's save) never counts, and a newer job that failed for good, or ran
 * and wrote nothing, leaves this one to write ('write').
 */
async function supersession(db: Pick<Db, 'execute'>, profileId: string, inspirationId: string): Promise<'write' | 'waiting' | 'superseded'> {
  const rows = await db.execute<{ waiting: boolean; wrote: boolean }>(sql`
    SELECT bool_or(j.status IN ('pending', 'running')) AS waiting,
      bool_or(j.status = 'succeeded' AND EXISTS (SELECT 1 FROM hunches h
        WHERE h.profile_id = j.profile_id AND h.created_at >= j.created_at)) AS wrote
    FROM background_jobs j
    JOIN inspirations newer ON newer.profile_id = j.profile_id AND newer.id::text = j.payload->>'inspirationId'
    JOIN inspirations mine ON mine.profile_id = j.profile_id AND mine.id = ${inspirationId}::uuid
    WHERE j.profile_id = ${profileId}::uuid AND j.type = 'generate_hunch'
      AND newer.memory_excluded_at IS NULL
      AND (newer.created_at, newer.id) > (mine.created_at, mine.id)`);
  const [row] = rows as unknown as Array<{ waiting: boolean | null; wrote: boolean | null }>;
  return row?.waiting ? 'waiting' : row?.wrote ? 'superseded' : 'write';
}

/**
 * Writes one hunch, or nothing. A save's job (`newestId`) yields to a newer
 * save's job (`supersession`): 'waiting' asks the queue to check again once
 * that job has run. The commit holds the profile's hunch lock, re-checks that
 * no reading went live meanwhile, then replaces any pending hunch with the
 * new one, so two writers can never leave two pending hunches.
 */
export async function writeHunchForProfile(db: Db, provider: Pick<ModelProvider, 'writeHunch'>, input: {
  profileId: string; newestId?: string; beforeCommit?: (tx: Tx) => Promise<void>;
}): Promise<'written' | 'skipped' | 'waiting'> {
  if (!provider.writeHunch || await hasLiveReading(db, input.profileId)) return 'skipped';
  if (input.newestId) {
    const turn = await supersession(db, input.profileId, input.newestId);
    if (turn === 'waiting') return 'waiting';
    if (turn === 'superseded') return 'skipped';
  }
  const material = await loadHunchInput(db, input.profileId);
  if (!material) return 'skipped';
  const result = await provider.writeHunch(material);
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.hunch:${input.profileId}`}, 0))`);
    await input.beforeCommit?.(tx);
    if (await hasLiveReading(tx, input.profileId)) return 'skipped';
    const cited = await tx.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, input.profileId), inArray(inspirations.id, result.inspirationIds), isNull(inspirations.memoryExcludedAt)));
    if (cited.length !== result.inspirationIds.length) return 'skipped';
    await tx.update(hunches).set({ status: 'replaced', updatedAt: sql`now()` })
      .where(and(eq(hunches.profileId, input.profileId), eq(hunches.status, 'pending')));
    await tx.insert(hunches).values({ profileId: input.profileId, body: result.hunch, inspirationIds: result.inspirationIds });
    return 'written';
  });
}

export type HunchView = { id: string; body: string; inspirationIds: string[]; status: 'pending' | 'affirmed' | 'declined' };

/** The hunch the creature says now: the newest pending one, while no reading is live. */
export async function readCurrentHunch(db: Pick<Db, 'select'>, profileId: string): Promise<HunchView | null> {
  if (await hasLiveReading(db, profileId)) return null;
  const [row] = await db.select({ id: hunches.id, body: hunches.body, inspirationIds: hunches.inspirationIds, status: hunches.status })
    .from(hunches).where(and(eq(hunches.profileId, profileId), eq(hunches.status, 'pending')))
    .orderBy(desc(hunches.createdAt)).limit(1);
  return row ? { ...row, status: 'pending' } : null;
}

/** Signals resting on the cited saves, for Yes to affirm. */
export async function signalsBehind(db: Pick<Db, 'selectDistinct'>, profileId: string, inspirationIds: string[]): Promise<string[]> {
  if (!inspirationIds.length) return [];
  /* Never through a save excluded from memory (code review, 2026-11-26). */
  const rows = await db.selectDistinct({ id: signals.id }).from(signalEvidence)
    .innerJoin(signals, eq(signals.id, signalEvidence.signalId))
    .innerJoin(inspirations, eq(inspirations.id, signalEvidence.inspirationId))
    .where(and(eq(signalEvidence.profileId, profileId), inArray(signalEvidence.inspirationId, inspirationIds), eq(signals.profileId, profileId),
      eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt)))
    .limit(3);
  return rows.map(row => row.id);
}
