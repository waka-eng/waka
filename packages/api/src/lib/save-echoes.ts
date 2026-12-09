/**
 * ═══ AN ECHO ACROSS TIME: THE SAVE THAT CAME BACK (founder, 2026-12-06) ═══
 *
 * "time axis is sooo important and we're not leveraging it well enough" and
 * "wow moments with raw inspirations … literally our moat".
 *
 * The reaction used to see only the last eight saves, so the connection most
 * worth noticing could never be made: something you saved months ago, worded
 * differently, coming back today. Once eight newer saves sat between them it
 * was out of sight. A return after going quiet is also the evidence the time
 * axis prizes (`signal-trajectory.ts`: a return is what makes a pattern
 * enduring), so it is the moment the creature should catch.
 *
 * So the reaction also gets the person's OLDER saves that sit nearest this
 * one by meaning, found with the same stored vectors and the same search the
 * pattern extractor uses for recurrence (`findRelatedInspirations`). No new
 * model call in the usual case: the save's own vector is the one derivation
 * computes anyway (whichever job runs first makes it, the other reuses it).
 *
 * Only saves at least ECHO_MIN_AGE_DAYS older are offered here: a save from
 * last week is already among the eight recent ones, and "again" about last
 * week is not news. When the line says when, it says it in words code chose
 * ("a couple of months ago"), never a date, and the gate refuses any other
 * distance in time (`gateSaveReaction`).
 *
 * Never fails the reaction: no key, no index, a slow embedding or any error
 * leaves the echo list empty and the line is written from the recent saves.
 */
import { configuredEmbeddingClient } from './embedding-provider.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import type { getDb } from './db.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import { EPISODE_GAP_DAYS, RETURN_DORMANT_DAYS, RETURN_GUARD } from './signal-trajectory.js';
import { findRelatedInspirations } from './signal-derivation.js';

type Db = ReturnType<typeof getDb>;

/** An echo is older than a forgetting: the same quiet a return needs. */
export const ECHO_MIN_AGE_DAYS = RETURN_DORMANT_DAYS;
/** At most this many echoes are offered, strongest first. */
export const SAVE_ECHO_LIMIT = 2;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The newest a save may be and still be an echo of one saved at `savedAt`. */
/** THE ECHOES READ FURTHER BACK than recurrence does (research report,
    2026-12-06: "the echo search reads only the newest 500 saves"). With no
    vector index, a scan reads stored vectors newest first; for someone with
    years of saves, 500 before the cutoff can stop short of the spring the
    echo is about. This many reaches years for nearly everyone, and the job
    is a background one: a few thousand cosines, no model call. */
export const ECHO_HISTORY_SCAN_ROWS = 2000;
export const echoCutoff = (savedAt: Date) => new Date(savedAt.getTime() - ECHO_MIN_AGE_DAYS * MS_PER_DAY);

/** How long ago, in words for each language: a distance, never a date. */
export function agoWords(days: number): { en: string; ko: string } {
  if (days < 35) return { en: 'a few weeks ago', ko: '몇 주 전' };
  if (days < 60) return { en: 'about a month ago', ko: '한 달쯤 전' };
  if (days < 120) return { en: 'a couple of months ago', ko: '두어 달 전' };
  if (days < 300) return { en: 'months ago', ko: '몇 달 전' };
  if (days < 540) return { en: 'about a year ago', ko: '일 년쯤 전' };
  return { en: 'over a year ago', ko: '일 년도 더 전' };
}

/** Of the nearest saves by meaning, the ones old enough to be an echo (the
    search already scans only those; this holds for any search passed in). */
export function pickEchoes(related: ReadonlyArray<{ id: string; createdAt: Date }>, savedAt: Date, exclude: ReadonlySet<string>) {
  return related
    .filter(row => !exclude.has(row.id) && savedAt.getTime() - row.createdAt.getTime() >= ECHO_MIN_AGE_DAYS * MS_PER_DAY)
    .slice(0, SAVE_ECHO_LIMIT)
    .map(row => row.id);
}

/**
 * THE RETURN, NOT JUST THE ECHO (research review, 2026-12-06: the top-ranked
 * moment in docs/craft/wow-moments-research.md). An older save near this one
 * is an echo; it CAME BACK only when nothing near it in meaning was saved in
 * between and the person kept saving other things through the quiet (three
 * saves at least, in two separate stretches). Otherwise a month away from the
 * app, or a subject fed every week, would read as a return. The line may say
 * "came back" only of an echo that did; of any other, only that it sits close
 * to the one from back then.
 */
export function cameBack(echoAt: Date, savedAt: Date, near: ReadonlyArray<{ id: string; createdAt: Date }>, savedBetween: readonly Date[]): boolean {
  const from = echoAt.getTime(), to = savedAt.getTime();
  if (near.some(row => row.createdAt.getTime() > from && row.createdAt.getTime() < to)) return false;
  const between = savedBetween.map(date => date.getTime()).filter(time => time > from && time < to).sort((a, b) => a - b);
  let stretches = 0;
  for (let index = 0; index < between.length; index += 1) {
    if (index === 0 || (between[index]! - between[index - 1]!) / MS_PER_DAY >= EPISODE_GAP_DAYS) stretches += 1;
  }
  return between.length >= RETURN_GUARD.otherSavesDuringGap && stretches >= RETURN_GUARD.otherEpisodesDuringGap;
}

type Near = Array<{ id: string; createdAt: Date }>;
/** `older`: the nearest saves older than the cutoff (echo candidates).
    `near`: the nearest of any age, to tell whether the subject was fed in
    between. */
export type FindEchoes = (input: { profileId: string; inspirationId: string; savedBefore: Date }) => Promise<{ older: Near; near: Near }>;

/** The person's saves nearest this one by meaning, strongest first, or none. */
export function embeddingEchoes(db: Db): FindEchoes {
  return async ({ profileId, inspirationId, savedBefore }) => {
    try {
      const policy = await readEmbeddingIndexPolicy(db, profileId);
      /* Tight deadlines: the web waits about three seconds for the line. */
      const { client } = configuredEmbeddingClient({ timeoutMs: 2_000, exchangeTimeoutMs: 2_500 }, policy);
      if (!client) return { older: [], near: [] };
      const own = await ensureInspirationEmbedding({ profileId, inspirationId, inputScope: 'personal', db, client, embeddingPolicy: policy });
      if (!own.embedding) return { older: [], near: [] };
      const search = { profileId, inspirationId, embedding: own.embedding.embedding, model: own.embedding.model, policy };
      /* Two scans of stored vectors, no model call: the older ones, and the
         nearest of any age to see whether the subject was fed in between. */
      const [older, near] = await Promise.all([findRelatedInspirations(db, { ...search, savedBefore, scanRows: ECHO_HISTORY_SCAN_ROWS }), findRelatedInspirations(db, search)]);
      return { older, near };
    } catch (error) {
      console.warn('[save-reaction] no echoes; the line is written from recent saves', { reason: error instanceof Error ? error.name : 'unknown' });
      return { older: [], near: [] };
    }
  };
}
