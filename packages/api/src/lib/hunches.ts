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

/** How long an older save's job may wait on newer ones before it settles without writing. */
export const HUNCH_WAIT_LIMIT_MS = 60 * 60 * 1000;
/** The shortest and the longest single wait before an older job looks again. */
export const HUNCH_RECHECK_MIN_MS = 30 * 1000;
export const HUNCH_RECHECK_MAX_MS = 5 * 60 * 1000;

type Turn = { turn: 'write' | 'superseded' | 'gone' } | { turn: 'waiting'; wakeAt: Date };

/**
 * THE HUNCH FOR A BURST BELONGS TO ITS NEWEST SAVE (code review, round 3,
 * 2026-11-29). For the job of save 'mine', look only at hunch jobs of
 * NEWER saves of this profile (any age: a backlog never lets an older job
 * win), and never at hunches older saves wrote:
 *   - 'gone': mine was deleted or excluded; settle with no model call;
 *   - 'superseded': a newer save's job has run; its turn is taken;
 *   - 'waiting': a newer save's job is pending, or running on a live lease
 *     (a lock older than `staleLockSeconds` is a dead lease and never
 *     blocks); woken when that job is due, between 30 seconds and five
 *     minutes out;
 *   - else 'write'. A save that asked for nothing (an agent's save) never
 *     counts, and a newer job that failed for good leaves this one to write.
 */
async function supersession(db: Pick<Db, 'execute'>, profileId: string, inspirationId: string, staleLockSeconds?: number): Promise<Turn> {
  const live = staleLockSeconds === undefined ? sql`TRUE`
    : sql`j.locked_at >= now() - (${staleLockSeconds} || ' seconds')::interval`;
  const rows = await db.execute(sql`
    WITH mine AS (SELECT id, created_at FROM inspirations
      WHERE profile_id = ${profileId}::uuid AND id = ${inspirationId}::uuid AND memory_excluded_at IS NULL),
    newer AS (SELECT j.status::text AS status, j.run_after, (j.status = 'pending' OR (j.status = 'running' AND ${live})) AS live
      FROM background_jobs j
      JOIN inspirations later ON later.profile_id = j.profile_id AND later.id::text = j.payload->>'inspirationId'
      CROSS JOIN mine
      WHERE j.profile_id = ${profileId}::uuid AND j.type = 'generate_hunch'
        AND j.status IN ('pending', 'running', 'succeeded')
        AND later.memory_excluded_at IS NULL
        AND (later.created_at, later.id) > (mine.created_at, mine.id))
    SELECT EXISTS (SELECT 1 FROM mine) AS present,
      EXISTS (SELECT 1 FROM newer WHERE status = 'succeeded') AS ran,
      (SELECT min(CASE WHEN status = 'pending' THEN run_after ELSE now() END) FROM newer WHERE live) AS "wakeAt"`);
  const [row] = rows as unknown as Array<{ present: boolean; ran: boolean; wakeAt: Date | string | null }>;
  if (!row?.present) return { turn: 'gone' };
  if (row.ran) return { turn: 'superseded' };
  if (row.wakeAt !== null && row.wakeAt !== undefined) {
    const now = Date.now();
    const due = Math.min(Math.max(new Date(row.wakeAt).getTime(), now + HUNCH_RECHECK_MIN_MS), now + HUNCH_RECHECK_MAX_MS);
    return { turn: 'waiting', wakeAt: new Date(due) };
  }
  return { turn: 'write' };
}

/**
 * Writes one hunch, or nothing. A save's job (`newestId`, asked at
 * `askedAt`) yields to newer saves' jobs (`supersession`): 'waiting' hands
 * `onWaiting` the time to look again, and after an hour of waiting the job
 * settles without writing. The commit holds the profile's hunch lock and
 * asks again: if a newer save's job is live or has run, it writes nothing,
 * so a hunch from older material never lands over the newest save's turn,
 * and two writers can never leave two pending hunches. `staleLockSeconds`
 * is the queue's dead-lease window.
 */
export async function writeHunchForProfile(db: Db, provider: Pick<ModelProvider, 'writeHunch'>, input: {
  profileId: string; newestId?: string; askedAt?: Date; staleLockSeconds?: number;
  onWaiting?: (wakeAt: Date) => void; beforeCommit?: (tx: Tx) => Promise<void>;
}): Promise<'written' | 'skipped' | 'waiting'> {
  if (!provider.writeHunch || await hasLiveReading(db, input.profileId)) return 'skipped';
  if (input.newestId) {
    const turn = await supersession(db, input.profileId, input.newestId, input.staleLockSeconds);
    if (turn.turn === 'waiting') {
      if (input.askedAt && Date.now() - input.askedAt.getTime() > HUNCH_WAIT_LIMIT_MS) return 'skipped';
      input.onWaiting?.(turn.wakeAt);
      return 'waiting';
    }
    if (turn.turn !== 'write') return 'skipped';
  }
  const material = await loadHunchInput(db, input.profileId);
  if (!material) return 'skipped';
  const result = await provider.writeHunch(material);
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.hunch:${input.profileId}`}, 0))`);
    await input.beforeCommit?.(tx);
    if (await hasLiveReading(tx, input.profileId)) return 'skipped';
    // Asked again under the lock: a newer save asked while this one was thinking.
    if (input.newestId && (await supersession(tx, input.profileId, input.newestId, input.staleLockSeconds)).turn !== 'write') return 'skipped';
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
