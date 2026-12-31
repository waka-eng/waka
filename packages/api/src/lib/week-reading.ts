/**
 * THE WEEK'S READING (goal `the-week-comes-home`, plan F2; audit 2026-12-23
 * finding 4: /week showed one entry of the whole-history top of mind,
 * without its saves, written from the three or four saves its signals held).
 *
 * Written from EVERY save the student kept in the cohort's week (their own,
 * private or placed; it is shown only to them), read through each save's
 * material (`renderSaveMaterial`: typed words, a link's page, a picture's
 * words, a recording's transcript). It does not read signals, so a student
 * with eight saves and no active signal gets one. It is shown with the
 * saves it rests on, and answered once, on the server.
 *
 * Written when the student asks ("Read my week"): the world moves only when
 * they move it. A reading newer than their newest week save is returned as
 * it is, so asking twice spends nothing.
 */
import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm';

import { groupMoments, inspirations, profiles, weekReadings } from '../db/index.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { HunchInput, ModelProvider } from './model-provider.js';
import { hasSaveMaterial, renderSaveMaterial } from './save-material.js';
import { loadLiftable, loadLiftableRead, noneTender, notForNow, notTender } from './tender.js';
import { citedSaves, type CitedSave } from './cited-saves.js';
import { acrossTalks, saveTalks } from './save-talks.js';
import { allOrNone, heldBack } from './outcomes-report.js';
import { eachOnce } from './shared-words.js';
import { stillKept } from './tonight-line.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

/** At most this many of the week's saves are read, from every talk. */
export const WEEK_READING_SAVES = 24;
/** Fewer than this and there is no week to read yet. */
export const WEEK_READING_MIN_SAVES = 3;
const WEEK_SAVE_CHARS = 600;
/** A week is never longer than this many saves back. */
const WEEK_LOOK_BACK = 240;
/** Readings already said that the next one must not say again. */
const WEEK_EARLIER = 3;
/** The week starts this long before the first talk: saves on the way count. */
const WEEK_LEAD_MS = 24 * 3_600_000;

async function weekStart(db: Pick<Db, 'select'>, groupId: string): Promise<Date | null> {
  const [first] = await db.select({ startsAt: groupMoments.startsAt }).from(groupMoments)
    .where(and(eq(groupMoments.groupId, groupId), isNull(groupMoments.removedAt))).orderBy(asc(groupMoments.startsAt)).limit(1);
  return first ? new Date(first.startsAt.getTime() - WEEK_LEAD_MS) : null;
}

/** Everything of theirs since the week began that may be read at all, newest first. */
const weekRows = (db: Pick<Db, 'select'>, profileId: string, since: Date) =>
  db.select({ id: inspirations.id, text: inspirations.text, prompt: inspirations.prompt, createdAt: inspirations.createdAt })
    .from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), notTender(), gte(inspirations.createdAt, since)))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(WEEK_LOOK_BACK);
type WeekRow = Awaited<ReturnType<typeof weekRows>>[number];

/** Those of them that carry anything to read.
    The same words written twice are one thing to read (`eachOnce`): twice,
    they took two of the places and a line could rest on both. The newest. */
const carrying = (rows: readonly WeekRow[], materials: Awaited<ReturnType<typeof loadLiftableRead>>) =>
  eachOnce(rows, (row) => materials.get(row.id)?.attachments.length ? null : row.text).flatMap((row) => {
    const material = materials.get(row.id);
    return material && hasSaveMaterial(material) ? [{ row, material }] : [];
  });

/** What `loadLiftableRead` gives, asked for in one trip: enough to OFFER a reading, never to write one. `weekSaves` asks
    again, in turn, before anything is written, and there a yes that came in between is heard. */
async function liftableToOffer(db: Pick<Db, 'select'>, profileId: string, ids: readonly string[]) {
  const [materials, held] = await together(() => loadLiftable(db, profileId, ids), () => notForNow(db, profileId, ids));
  for (const id of held) materials.delete(id);
  return materials;
}

/** The student's saves this week that carry anything to read, each with its
    talk, newest first; when there are too many, some from every talk. */
export async function weekSaves(db: Pick<Db, 'select'>, profileId: string, groupId: string, onlyOffers = false) {
  const since = await weekStart(db, groupId);
  if (!since) return [];
  const rows = await weekRows(db, profileId, since);
  const [materials, talks] = await Promise.all([onlyOffers ? liftableToOffer(db, profileId, rows.map((row) => row.id)) : loadLiftableRead(db, profileId, rows.map((row) => row.id)), saveTalks(db, profileId, groupId, rows)]);
  return acrossTalks(carrying(rows, materials).map(({ row, material }) => ({ ...row, talk: talks.get(row.id) ?? null, material: renderSaveMaterial(material, WEEK_SAVE_CHARS) })), WEEK_READING_SAVES);
}

/**
 * What home asks about the week, for somebody who has just read the schedule: the reading as
 * it stands, and the week's saves beside it, in one trip. `first` is the first talk still on it.
 */
export async function readWeekAtHome(db: Pick<Db, 'select'>, profileId: string, groupId: string, first: Date) {
  const [[reading], rows] = await together(() => db.select({ id: weekReadings.id, body: weekReadings.body, verdict: weekReadings.verdict }).from(weekReadings)
    .where(and(noneTender(profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, groupId), eq(weekReadings.profileId, profileId)))
    .orderBy(desc(weekReadings.writtenAt)).limit(1), () => weekRows(db, profileId, new Date(first.getTime() - WEEK_LEAD_MS)));
  return { reading: reading ?? null, /** Whether there is a week to read: what `weekSaves` would give, counted, and nothing more asked for too few. */
    enough: async (): Promise<boolean> => {
      if (rows.length < WEEK_READING_MIN_SAVES) return false;
      return carrying(rows, await liftableToOffer(db, profileId, rows.map((row) => row.id))).length >= WEEK_READING_MIN_SAVES;
    } };
}

/**
 * When the week last gained something to read: a save made, or a photo,
 * voice note or link read after it was saved. One answer for both the press
 * and what the press does, so the page never offers a reading the server
 * would refuse. A save left out of memory, or with nothing to read in it
 * yet, is not news.
 */
async function lastGained(db: Pick<Db, 'select'>, profileId: string, groupId: string): Promise<Date | null> {
  const since = await weekStart(db, groupId);
  if (!since) return null;
  const readable = sql`EXISTS (SELECT 1 FROM attachments WHERE attachments.inspiration_id = ${inspirations.id} AND attachments.profile_id = ${inspirations.profileId}
    AND ((${effectiveAttachmentStatus} = 'ready' AND coalesce(btrim(${effectiveAttachmentText}), '') <> '') OR coalesce(btrim(attachments.title), '') <> ''))`;
  const readAt = sql`(SELECT max(attachments.enrichment_updated_at) FROM attachments WHERE attachments.inspiration_id = ${inspirations.id} AND attachments.profile_id = ${inspirations.profileId}
    AND attachments.enrichment_status = 'ready')`;
  const [row] = await db.select({ at: sql<string | Date | null>`max(greatest(${inspirations.createdAt}, ${readAt}))` }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), notTender(), gte(inspirations.createdAt, since),
      sql`(btrim(${inspirations.text}) <> '' OR ${readable})`));
  return row?.at ? new Date(row.at) : null;
}

export type WeekReadingOutcome = 'written' | 'current' | 'too_few' | 'unavailable';

/** Whether a week reading would be written now, with no model call: what the
 * route answers at once, before it asks the queue for one. */
export async function weekReadingDue(db: Db, input: { profileId: string; groupId: string }): Promise<'too_few' | 'current' | 'due'> {
  const saves = await weekSaves(db, input.profileId, input.groupId);
  return dueFor(db, input, saves);
}

async function dueFor(db: Db, input: { profileId: string; groupId: string }, saves: Awaited<ReturnType<typeof weekSaves>>): Promise<'too_few' | 'current' | 'due'> {
  if (saves.length < WEEK_READING_MIN_SAVES) return 'too_few';
  /* One they answered that rests on something WAKA leaves alone since is kept and not shown (`tender.ts`): it is not their latest. */
  const [latest] = await db.select({ writtenAt: weekReadings.writtenAt }).from(weekReadings)
    .where(and(noneTender(input.profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, input.groupId), eq(weekReadings.profileId, input.profileId)))
    .orderBy(desc(weekReadings.writtenAt)).limit(1);
  if (!latest) return 'due';
  const gained = await lastGained(db, input.profileId, input.groupId);
  return gained && gained > latest.writtenAt ? 'due' : 'current';
}

/** The model call: run only by the queue's drain (`write_week_reading`), where the per-account budget counts it. */
export async function writeWeekReading(db: Db, provider: Pick<ModelProvider, 'writeHunch' | 'writeWeekReading'>, input: { profileId: string; groupId: string }): Promise<WeekReadingOutcome> {
  const write = provider.writeWeekReading ?? provider.writeHunch;
  if (!write) return 'unavailable';
  /* Dated from when the saves were read, by the database's clock: what is
     kept while the writer works is newer than the reading, not lost to it. */
  const [clock] = await db.execute(sql`SELECT clock_timestamp() AS at`) as unknown as Array<{ at: string | Date }>;
  const saves = await weekSaves(db, input.profileId, input.groupId);
  const due = await dueFor(db, input, saves);
  if (due !== 'due') return due;
  const [profile] = await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, input.profileId)).limit(1);
  const said = await db.select({ body: weekReadings.body, verdict: weekReadings.verdict, novelty: weekReadings.novelty }).from(weekReadings)
    .where(and(noneTender(input.profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, input.groupId), eq(weekReadings.profileId, input.profileId)))
    .orderBy(desc(weekReadings.writtenAt)).limit(WEEK_EARLIER);
  const request: HunchInput = {
    preferredLocale: isSupportedLocale(profile?.locale) ? profile!.locale as HunchInput['preferredLocale'] : 'ko-KR',
    saves: saves.map((save) => ({ id: save.id, text: save.text ?? '', prompt: save.prompt, material: save.material, talk: save.talk })),
    earlier: said.map((row) => ({ body: row.body, answer: row.verdict === 'not_true' ? 'not_true' as const : (row.novelty as 'knew' | 'new' | null) ?? null })),
    declined: [],
    kin: [],
  };
  /* A writer that did not answer (or whose line failed the gates) leaves no
     reading: the student sees "try again soon", never an error. */
  let result: Awaited<ReturnType<NonNullable<typeof write>>>;
  try { result = await write.call(provider, request); } catch { return 'unavailable'; }
  const allowed = new Set(saves.map((save) => save.id));
  const cited = [...new Set(result.inspirationIds)].filter((id) => allowed.has(id));
  if (!result.hunch.trim() || !cited.length) return 'unavailable';
  return db.transaction(async (tx) => {
    /* a save deleted while the writer ran must not leave a sentence quoting it */
    if (!await stillKept(tx, input.profileId, cited)) return 'unavailable';
    await tx.insert(weekReadings).values({ groupId: input.groupId, profileId: input.profileId, body: result.hunch.trim(), inspirationIds: cited, savesRead: saves.length, locale: request.preferredLocale, writtenAt: new Date(clock!.at) });
    return 'written';
  });
}

/** The one job that writes it: asking again while one waits joins it. */
export const weekReadingJobKey = (profileId: string, groupId: string) => `write_week_reading:${profileId}:${groupId}`;

/**
 * Whether the reading they asked for is still being written (January 10 walked,
 * 2026-12-30). A writer that finds nothing to say leaves no reading, so the page
 * could not tell it from one still at work: it watched for a minute, and then said
 * "cannot" of both. Work whose worker died is not going on.
 */
const goesOn = (profileId: string, groupId: string) => sql<boolean>`EXISTS (SELECT 1 FROM background_jobs
    WHERE idempotency_key = ${weekReadingJobKey(profileId, groupId)} AND profile_id = ${profileId}::uuid
      AND (status = 'pending'::background_job_status
        OR (status = 'running'::background_job_status AND locked_at > now() - interval '15 minutes')))`;

/** After the first, a reading is offered again only once this much is new… */
const WEEK_OFFER_NEW_SAVES = 3;
/** …and this long after the last: about once a day, never save after save. */
const WEEK_OFFER_REST_MS = 12 * 3_600_000;

/**
 * Whether to say, right after a save, that there is a reading to be had
 * (founder, 2026-12-26: a strong reason to use it "from day one"). A student's
 * first one is there from their third save, on the first day, and nothing said
 * so. Only an offer: it is written when they press.
 */
export async function weekReadingOffered(db: Db, input: { profileId: string; groupId: string }): Promise<boolean> {
  const [saves, [latest]] = await together(() => weekSaves(db, input.profileId, input.groupId, true), () => db.select({ writtenAt: weekReadings.writtenAt }).from(weekReadings)
    .where(and(noneTender(input.profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, input.groupId), eq(weekReadings.profileId, input.profileId)))
    .orderBy(desc(weekReadings.writtenAt)).limit(1));
  if (saves.length < WEEK_READING_MIN_SAVES) return false;
  if (!latest) return true;
  return Date.now() - latest.writtenAt.getTime() >= WEEK_OFFER_REST_MS
    && saves.filter((save) => save.createdAt > latest.writtenAt).length >= WEEK_OFFER_NEW_SAVES;
}

export interface WeekReadingView {
  id: string;
  body: string;
  writtenAt: string;
  /** The saves it rests on, the student's own, each with the talk it was
      saved in (null: their own time). */
  saves: CitedSave[];
  verdict: 'true' | 'partly' | 'not_true' | null;
  novelty: 'knew' | 'new' | null;
  /** The week gained something to read since: a newer reading can be asked for. */
  newer: boolean;
}

export async function readWeekReading(db: Pick<Db, 'select'>, profileId: string, groupId: string): Promise<WeekReadingView | null> {
  const [row] = await db.select().from(weekReadings)
    .where(and(noneTender(profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, groupId), eq(weekReadings.profileId, profileId)))
    .orderBy(desc(weekReadings.writtenAt)).limit(1);
  return row ? asShown(db, profileId, groupId, row) : null;
}

/** The week's page: the reading, and whether the one asked for is still being written. ONE QUESTION (2026-12-30), so
    both are of one moment: asked apart, a reading written in between could be missed, or the page waited a trip more. */
export async function readWeekReadingAndWriting(db: Pick<Db, 'select'>, profileId: string, groupId: string): Promise<{ reading: WeekReadingView | null; writing: boolean }> {
  const [found] = await db.select({ writing: goesOn(profileId, groupId), row: weekReadings }).from(sql`(SELECT 1) AS here`)
    .leftJoin(weekReadings, and(noneTender(profileId, sql`${weekReadings.inspirationIds}`), eq(weekReadings.groupId, groupId), eq(weekReadings.profileId, profileId)))
    .orderBy(sql`${weekReadings.writtenAt} DESC NULLS LAST`).limit(1);
  return { reading: found?.row ? await asShown(db, profileId, groupId, found.row) : null, writing: found?.writing === true };
}

async function asShown(db: Pick<Db, 'select'>, profileId: string, groupId: string, row: typeof weekReadings.$inferSelect): Promise<WeekReadingView> {
  const [gained, saves] = await together(() => lastGained(db, profileId, groupId), () => citedSaves(db, profileId, groupId, row.inspirationIds));
  return {
    id: row.id,
    body: row.body,
    writtenAt: row.writtenAt.toISOString(),
    saves,
    verdict: (row.verdict as WeekReadingView['verdict']) ?? null,
    novelty: (row.novelty as WeekReadingView['novelty']) ?? null,
    newer: Boolean(gained && gained > row.writtenAt),
  };
}

/** The student's answer to their own reading. Novelty only after True or Partly. */
export async function answerWeekReading(db: Pick<Db, 'update'>, input: {
  profileId: string; groupId: string; readingId: string; verdict: 'true' | 'partly' | 'not_true'; novelty?: 'knew' | 'new' | null;
}): Promise<boolean> {
  const novelty = input.verdict === 'not_true' ? null : input.novelty ?? null;
  const updated = await db.update(weekReadings).set({ verdict: input.verdict, novelty, answeredAt: new Date() })
    .where(and(eq(weekReadings.id, input.readingId), eq(weekReadings.profileId, input.profileId), eq(weekReadings.groupId, input.groupId)))
    .returning({ id: weekReadings.id });
  return updated.length > 0;
}

/**
 * Outcome 1, countable per cohort: among students who kept at least
 * `minSaves` non-empty saves in the week, their latest reading's answer.
 * Never served as it is: `readWeekReadingTotals` is.
 */
export async function countWeekReadings(db: Pick<Db, 'execute'>, groupId: string, minSaves = 8) {
  const [row] = await db.execute(sql`
    WITH week AS (SELECT min(starts_at) - interval '1 day' AS since FROM group_moments WHERE group_id = ${groupId} AND removed_at IS NULL),
    keepers AS (
      SELECT gm.profile_id FROM group_members gm, week
      WHERE gm.group_id = ${groupId} AND gm.role = 'member'
        AND (SELECT count(*) FROM inspirations i
             WHERE i.profile_id = gm.profile_id AND i.created_at >= week.since AND i.memory_excluded_at IS NULL
               AND (coalesce(btrim(i.text), '') <> '' OR EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.profile_id = i.profile_id))) >= ${minSaves}
    ),
    latest AS (
      SELECT DISTINCT ON (w.profile_id) w.profile_id, w.verdict, w.novelty
      FROM week_readings w JOIN keepers k ON k.profile_id = w.profile_id
      WHERE w.group_id = ${groupId}
      ORDER BY w.profile_id, w.written_at DESC
    ),
    students AS (SELECT gm.profile_id FROM group_members gm WHERE gm.group_id = ${groupId} AND gm.role = 'member'),
    saves AS (
      SELECT i.id, i.profile_id, i.text,
        EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.profile_id = i.profile_id) AS has_attachments,
        EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.profile_id = i.profile_id
          AND coalesce(btrim(a.enrichment_text), '') = '' AND coalesce(btrim(a.title), '') = '') AS has_unread
      FROM inspirations i JOIN students s ON s.profile_id = i.profile_id, week
      WHERE i.created_at >= week.since AND i.memory_excluded_at IS NULL
    ),
    heard AS (SELECT profile_id, CASE WHEN has_attachments THEN NOT has_unread ELSE coalesce(btrim(text), '') <> '' END AS read FROM saves)
    SELECT (SELECT count(*) FROM keepers)::int AS keepers,
      (SELECT count(*) FROM students)::int AS students,
      (SELECT count(*) FROM saves)::int AS saves,
      (SELECT count(*) FROM heard WHERE read)::int AS "readSaves",
      (SELECT count(DISTINCT profile_id) FROM heard)::int AS savers,
      (SELECT count(DISTINCT profile_id) FROM heard WHERE read)::int AS "readSavers",
      (SELECT count(DISTINCT profile_id) FROM heard WHERE NOT read)::int AS "unreadSavers",
      (SELECT greatest(1, ceil(extract(epoch FROM max(ends_at) - min(starts_at)) / 86400))::int FROM group_moments WHERE group_id = ${groupId} AND removed_at IS NULL) AS days,
      count(*)::int AS read,
      count(*) FILTER (WHERE verdict IS NOT NULL)::int AS answered,
      count(*) FILTER (WHERE verdict = 'true')::int AS "true",
      count(*) FILTER (WHERE verdict = 'partly')::int AS partly,
      count(*) FILTER (WHERE verdict = 'not_true')::int AS "notTrue",
      count(*) FILTER (WHERE novelty = 'knew')::int AS knew,
      count(*) FILTER (WHERE novelty = 'new')::int AS "new"
    FROM latest`) as unknown as Array<Record<string, number>>;
  /* Outcome 1's secondary measures, countable per cohort: saves per student
     per day (saves / students / days), and the share of saves whose content
     WAKA could read (a save with attachments is read when every one yielded
     words: a page, a picture's words, a transcript; one without, when it has
     words). Totals only. */
  const n = (key: string) => row?.[key] ?? 0;
  return { minSaves, students: n('students'), saves: n('saves'), readSaves: n('readSaves'), days: n('days'), keepers: n('keepers'), read: n('read'), answered: n('answered'),
    true: n('true'), partly: n('partly'), notTrue: n('notTrue'), knew: n('knew'), new: n('new'), savers: n('savers'), readSavers: n('readSavers'), unreadSavers: n('unreadSavers') };
}

/** The same, as the organizer is told it: nothing about fewer than five people, printed or left over
 * when one figure is taken from another (`heldBack`, the rule of the outcomes report). */
export async function readWeekReadingTotals(db: Pick<Db, 'execute'>, groupId: string, minSaves = 8) {
  const { savers, readSavers, unreadSavers, ...n } = await countWeekReadings(db, groupId, minSaves);
  const few = heldBack(savers, n.students) === null ? 1 : 0, read = heldBack(n.read, n.students, n.keepers), answered = heldBack(n.answered, n.students, n.keepers, n.read);
  const held = answered === null ? 1 : 0; // what the answers divide into is never shown where the answers are not
  return {
    minSaves, students: n.students, days: n.days,
    ...allOrNone({ saves: n.saves }, few),
    ...allOrNone({ readSaves: n.readSaves }, few, readSavers, unreadSavers),
    keepers: heldBack(n.keepers, n.students), read, answered,
    ...allOrNone({ true: n.true, partly: n.partly, notTrue: n.notTrue }, held, n.true, n.partly, n.notTrue),
    ...allOrNone({ knew: n.knew, new: n.new }, held, n.knew, n.new, n.answered - n.knew - n.new),
  };
}
