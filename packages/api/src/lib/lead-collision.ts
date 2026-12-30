/**
 * ═══ CHOOSE THE SAVES FIRST, THEN WRITE FROM THEM (founder, 2026-12-26) ════
 *
 * "idk why we're having such a hard time making wow-inducing top of minds."
 * The lead was written from many saves and their statements, and the saves
 * shown under it were picked AFTERWARDS from the cited signals' evidence. So
 * the proof under the line was not necessarily what the line was written
 * from, and the line drifted to a theme.
 *
 * Now code picks ONE pair of the person's own saves before any model is
 * called, the writer is handed exactly that pair and asked for one sentence
 * about the pull between them, code checks that the sentence carries a
 * concrete word from each, and the pair is stored with the entry
 * (`top_of_mind_entries.ground_save_ids`) so the screen shows it.
 *
 * A pair qualifies when all of these hold:
 *   - both saves stand as evidence under a SELECTED signal that is not in
 *     an unresolved dispute, and both have words a sentence can carry;
 *   - they are not one sitting (`GROUND_SAVES_SITTING_MS`, 30 minutes) and
 *     not the same material saved twice;
 *   - they are close in meaning but do not say the same thing: cosine of
 *     their stored save vectors inside the band
 *     [`COLLISION_MIN_COSINE`, `COLLISION_MAX_COSINE`);
 *   - the same pair was not the grounds of one of the person's last
 *     `COLLISION_RECENT_LEADS` leads.
 *
 * Score, each factor in (0, 1], multiplied (see `scoreCollision`):
 *   meaning × time apart × different signals × not used lately.
 *
 * THE GATE MAY SURFACE NOTHING, AND IT FAILS SAFE. No qualifying pair is
 * `none`: a standing reading written within `COLLISION_HOLD_MAX_DAYS` is
 * kept and no new lead is written. With no reading yet, or a standing one
 * older than that, the refresh writes as it did before the gate, because
 * the band is not calibrated on real saves. `unmeasured` is different again:
 * fewer than two candidate saves have a readable vector (the embedding space
 * is held, or the vectors are not made yet), so closeness cannot be judged
 * at all and the refresh also takes the earlier path. An embedding outage
 * must not freeze every reading.
 *
 * Pairs only for now. The "hidden twin" why-vector is in shadow by a
 * standing founder ruling and is NOT read here: only the ordinary save
 * vector the closeness lookup already uses.
 */
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import { inspirationEmbeddings, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { DISTANT_MIN_DAYS } from './distant-pairs.js';
import { cosineSimilarity } from '../scoring/vector.js';
import type { EmbeddingIndexPolicy } from './embedding-policy.js';
import { embeddingInSpace, readableEmbeddingSpace } from './embedding-provider.js';
import { GROUND_SAVES_SITTING_MS, RELATED_INSPIRATION_MIN_COSINE, SIGNAL_MATCH_MIN_COSINE } from './signal-derivation-thresholds.js';
import { COLLISION_REFUSED_SAVE_WEIGHT } from './person-answers.js';
import { groundNotTender } from './tender.js';
import { readingWords, sameStem } from './top-of-mind-quality.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

/** Below this two saves are not about the same thing at all. It is the
 * related-save floor of the earlier embedding space (0.6). The vectors read
 * here are the readable space's, whose own related floor is higher (0.75,
 * `EMBEDDING_2_CANDIDATE_RULES.related`): this floor sits BELOW that on
 * purpose, so a pair the closeness lookup would not already show the person
 * can still meet. A first choice, not calibrated on real saves. */
export const COLLISION_MIN_COSINE = RELATED_INSPIRATION_MIN_COSINE;
/** At or above this two texts say the same thing: the bar at which signal
 * matching attaches without asking. A pair this close is a repeat, and a
 * line about a repeat restates it. */
export const COLLISION_MAX_COSINE = SIGNAL_MATCH_MIN_COSINE;
/** How many of the person's last leads are "already said". */
export const COLLISION_RECENT_LEADS = 3;
/** And for a reading written with nothing new (`new-from-old.ts`): three would bring
 * the first pair back at the fifth, since nothing else about the choice has changed. */
export const COLLISION_RECENT_LEADS_NOTHING_NEW = 30;
/** The gate may hold a standing reading for at most this many days. Past
 * it, a refresh with no qualifying pair writes as it did before the gate:
 * the band is uncalibrated, and no number may freeze a reading for good. */
export const COLLISION_HOLD_MAX_DAYS = 7;
/** Characters of each chosen save the lead writer reads. */
export const COLLISION_SAVE_CHARS = 800;
/** A pair behind one and the same signal scores this share of a pair behind two. */
export const COLLISION_SAME_SIGNAL_WEIGHT = 0.6;
/** Each save that stood under one of the last leads halves the pair's score. */
export const COLLISION_USED_SAVE_WEIGHT = 0.5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface CollisionSave {
  id: string;
  savedAt: Date;
  /** The selected, undisputed signals this save stands under, strongest first. */
  signalIds: readonly string[];
  /** The stored save vector, when the embedding space is readable. */
  vector: readonly number[] | null;
  /** The save's own words and readings, as the gates fingerprint them. */
  texts: readonly string[];
  /** Same material saved twice shares this. */
  fingerprint: string | null;
}

/** Ids, numbers and labels only: safe for the job trace. */
export type CollisionChoice =
  | { status: 'chosen'; saveIds: string[]; signalIds: string[]; similarity: number; daysApart: number; score: number; qualifying: number;
    /** The saves under the line they just put right, not a pair code picked. */
    back?: true }
  | { status: 'none'; reason: 'no_pair_in_band' | 'already_said'; measured: number; tooClose: number; tooFar: number; oneSitting: number; alreadySaid: number }
  | { status: 'unmeasured'; reason: 'no_vectors'; measured: number };

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The score of one qualifying pair, pure. Every factor is in (0, 1]:
 *   meaning    1 at the middle of the band, 0.5 at either edge. The middle is
 *              deliberately the best: near the top two saves almost repeat
 *              each other, near the bottom the link is forced.
 *   time       0.5 for the same day, rising to 1 at `DISTANT_MIN_DAYS` (21)
 *              days apart, the line distant pairs already draw for "far
 *              apart in time".
 *   signals    1 when no selected signal holds both saves, else
 *              `COLLISION_SAME_SIGNAL_WEIGHT`.
 *   fresh      `COLLISION_USED_SAVE_WEIGHT` for each of the two saves that
 *              stood under one of the last leads.
 *   answered   `COLLISION_REFUSED_SAVE_WEIGHT` for each of the two saves a
 *              line the person said no to lately was written from, unless a
 *              line they accepted or corrected was written from it too
 *              (`person-answers.ts`). Lowered, never excluded.
 */
export function scoreCollision(input: { similarity: number; daysApart: number; sharedSignal: boolean; usedSaves: number; refusedSaves?: number }): number {
  const middle = (COLLISION_MIN_COSINE + COLLISION_MAX_COSINE) / 2, half = (COLLISION_MAX_COSINE - COLLISION_MIN_COSINE) / 2;
  const meaning = 0.5 + 0.5 * Math.max(0, 1 - Math.abs(input.similarity - middle) / half);
  const time = 0.5 + 0.5 * Math.min(1, Math.max(0, input.daysApart) / DISTANT_MIN_DAYS);
  const spread = input.sharedSignal ? COLLISION_SAME_SIGNAL_WEIGHT : 1;
  return meaning * time * spread * COLLISION_USED_SAVE_WEIGHT ** input.usedSaves * COLLISION_REFUSED_SAVE_WEIGHT ** (input.refusedSaves ?? 0);
}

/**
 * Pure choice of the one pair the lead is written from. `recentGrounds` are
 * the save ids under each of the person's last leads, newest first;
 * `refusedSaveIds` are the saves a line they said no to lately was written
 * from. The result depends only on its inputs.
 */
export function chooseCollision(saves: readonly CollisionSave[], recentGrounds: ReadonlyArray<readonly string[]> = [],
  refusedSaveIds: ReadonlySet<string> = new Set(), goBackTo: readonly string[] = []): CollisionChoice {
  const eligible = saves.filter(save => save.signalIds.length > 0 && save.texts.flatMap(readingWords).length > 0);
  /* THEY PUT A LINE RIGHT, SO THE NEXT ONE IS WRITTEN FROM ITS SAVES
     (first-week audit, 2026-12-28: they said what was closer, and seventeen
     seconds later the line was about something else). "Already said" kept
     the corrected pair out, though nothing true had been said of it yet. The
     band and the sitting rule choose between unknown pairs; this one the
     person has answered. All of its saves must still stand here. */
  const back = [...new Set(goBackTo)].map(id => eligible.find(save => save.id === id));
  if (back.length >= 2 && back.every(save => save !== undefined)) {
    const [first, ...rest] = [...back].sort((a, b) => a.savedAt.getTime() - b.savedAt.getTime());
    return { status: 'chosen', back: true, saveIds: back.map(save => save.id), signalIds: [...new Set(back.map(save => save.signalIds[0]!))],
      similarity: 0, daysApart: Math.round((rest.at(-1)!.savedAt.getTime() - first!.savedAt.getTime()) / MS_PER_DAY), score: 1, qualifying: 1 };
  }
  const measured = eligible.filter(save => save.vector !== null);
  if (measured.length < 2) return { status: 'unmeasured', reason: 'no_vectors', measured: measured.length };
  const used = new Set(recentGrounds.flat());
  const said = new Set(recentGrounds.map(ids => [...ids].sort().join('|')));
  const counts = { tooClose: 0, tooFar: 0, oneSitting: 0, alreadySaid: 0 };
  let best: { a: CollisionSave; b: CollisionSave; similarity: number; daysApart: number; score: number } | null = null;
  let qualifying = 0;
  for (let i = 0; i < measured.length; i += 1) {
    for (let j = i + 1; j < measured.length; j += 1) {
      const [a, b] = measured[i]!.savedAt <= measured[j]!.savedAt ? [measured[i]!, measured[j]!] : [measured[j]!, measured[i]!];
      const gap = b.savedAt.getTime() - a.savedAt.getTime();
      if (gap < GROUND_SAVES_SITTING_MS) { counts.oneSitting += 1; continue; }
      if (a.fingerprint !== null && a.fingerprint === b.fingerprint) { counts.tooClose += 1; continue; }
      const similarity = cosineSimilarity(a.vector as number[], b.vector as number[]);
      if (similarity === null || !Number.isFinite(similarity) || similarity < COLLISION_MIN_COSINE) { counts.tooFar += 1; continue; }
      if (similarity >= COLLISION_MAX_COSINE) { counts.tooClose += 1; continue; }
      if (said.has([a.id, b.id].sort().join('|'))) { counts.alreadySaid += 1; continue; }
      qualifying += 1;
      const daysApart = gap / MS_PER_DAY;
      const score = scoreCollision({ similarity, daysApart, sharedSignal: a.signalIds.some(id => b.signalIds.includes(id)),
        usedSaves: Number(used.has(a.id)) + Number(used.has(b.id)),
        refusedSaves: Number(refusedSaveIds.has(a.id)) + Number(refusedSaveIds.has(b.id)) });
      // Highest score; then the pair whose later save is newest; then ids.
      const wins = !best || score > best.score || (score === best.score && (b.savedAt.getTime() > best.b.savedAt.getTime() ||
        (b.savedAt.getTime() === best.b.savedAt.getTime() && `${a.id}|${b.id}` < `${best.a.id}|${best.b.id}`)));
      if (wins) best = { a, b, similarity, daysApart, score };
    }
  }
  if (!best) return { status: 'none', reason: counts.alreadySaid > 0 ? 'already_said' : 'no_pair_in_band', measured: measured.length, ...counts };
  /* Cited through one signal per save, the strongest it stands under, and
     through a signal they share when no other covers one of them. */
  const signalIds = [...new Set([best.a.signalIds[0]!, best.b.signalIds[0]!])];
  return { status: 'chosen', saveIds: [best.a.id, best.b.id], signalIds, similarity: round(best.similarity),
    daysApart: Math.round(best.daysApart), score: round(best.score), qualifying };
}

/**
 * THE CODE CHECK: the sentence carries a concrete word from EACH chosen
 * save, and not the same word for two of them (a word both saves hold
 * proves only one). Words are compared as the reading gates compare them
 * (`readingWords`, `sameStem`: content words, Korean particles absorbed).
 * A save none of whose words is in the sentence's script (an English save
 * under a Korean sentence) cannot be repeated word for word; it is left to
 * the reviewer, exactly as `reusesConcreteSourceWord` leaves it.
 */
export function leadCarriesEachSave(sentence: string, saves: ReadonlyArray<readonly string[]>): boolean {
  const words = [...new Set(readingWords(sentence))];
  const letters = sentence.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return false;
  const hangul = (word: string) => /\p{Script=Hangul}/u.test(word);
  const sentenceHangul = (sentence.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= letters;
  const carried: number[][] = [];
  for (const texts of saves) {
    const source = [...new Set(texts.flatMap(readingWords))];
    const lettered = source.filter(word => /\p{L}/u.test(word));
    if (lettered.length > 0 && !lettered.some(word => hangul(word) === sentenceHangul)) continue;
    const held = words.flatMap((word, index) => source.some(own => sameStem(word, own)) ? [index] : []);
    if (!held.length) return false;
    carried.push(held);
  }
  // A different word for each save: distinct representatives, by search
  // (at most three saves, a handful of words each).
  const assign = (at: number, taken: ReadonlySet<number>): boolean => at === carried.length ||
    carried[at]!.some(index => !taken.has(index) && assign(at + 1, new Set([...taken, index])));
  return assign(0, new Set());
}

/** Stored save vectors of the candidate saves, when the profile's embedding
 * space is readable; empty otherwise. Reads only, scoped to the profile. */
export async function loadCollisionVectors(db: Db, profileId: string, policy: EmbeddingIndexPolicy | undefined,
  ids: readonly string[]): Promise<Map<string, number[]>> {
  const space = ids.length ? readableEmbeddingSpace(policy) : null;
  if (!space) return new Map();
  const rows = await db.select({ id: inspirationEmbeddings.inspirationId, vector: inspirationEmbeddings.embedding }).from(inspirationEmbeddings)
    .where(and(eq(inspirationEmbeddings.profileId, profileId), inArray(inspirationEmbeddings.inspirationId, [...ids]),
      eq(inspirationEmbeddings.inputScope, 'personal'), eq(inspirationEmbeddings.model, space.model), eq(inspirationEmbeddings.dimensions, space.dimensions)));
  return new Map(rows.filter(row => embeddingInSpace(row.vector, space.dimensions, space)).map(row => [row.id, row.vector]));
}

export interface RecentLead { body: string; groundSaveIds: string[] }

/** The person's last few leads that were written from a chosen pair, newest
 * first, each once: what has already been said, and the saves it stood on. */
export async function loadRecentLeads(db: Db, profileId: string, limit = COLLISION_RECENT_LEADS): Promise<RecentLead[]> {
  const rows = await db.select({ body: topOfMindEntries.body, groundSaveIds: topOfMindEntries.groundSaveIds })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), isNotNull(topOfMindEntries.groundSaveIds), groundNotTender(profileId, topOfMindEntries.groundSaveIds)))
    .orderBy(desc(topOfMinds.version), topOfMindEntries.sortOrder).limit(limit * 12);
  const leads: RecentLead[] = [];
  for (const row of rows) {
    if (leads.length >= limit) break;
    if (!Array.isArray(row.groundSaveIds) || leads.some(lead => lead.body === row.body)) continue;
    leads.push({ body: row.body, groundSaveIds: row.groundSaveIds.filter((id): id is string => typeof id === 'string') });
  }
  return leads;
}
