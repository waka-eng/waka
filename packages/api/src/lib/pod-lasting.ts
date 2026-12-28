/**
 * WHAT STAYS OF A POD (goal `the-week-comes-home`, "What has to be true",
 * assumption 3: groups formed this way last without living in the same
 * place). The only writer of `pod_lasting` (`db/schema-pods.ts`).
 *
 *   - when the organizer approves a pod: how it formed (from a both-sided
 *     "keep talking", or from shared saves alone) and whether its members
 *     gave the same city or different ones;
 *   - when a pod says it has done its step: the first time, kept after the
 *     step itself has gone with a member who left;
 *   - while a pod's step waits for an answer: that there is one, so that a
 *     step lost with a save or a member can be told from one never written.
 *
 * NO PERSON IS WRITTEN. The row holds the pod, the cohort, two words and two
 * times. The cities are compared here and not kept; who said "keep talking"
 * to whom is read as both-sided pairs only (`readMutualPairs`), so a
 * one-sided yes or a "not now" never reaches this file.
 *
 * NOBODY IS SERVED THIS. The one reader is the counts in
 * `cohort-assumptions.ts`, with the small-number floor.
 */
import { sql } from 'drizzle-orm';

import type { PodCities, PodOrigin } from '../db/index.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };

/** One city written two ways, most common first. Only the cities a January cohort is likely to write; anything else is compared as written. */
const SAME_CITY: readonly string[][] = [
  ['seoul', '서울'], ['busan', '부산', 'pusan'], ['incheon', '인천'], ['daegu', '대구'], ['daejeon', '대전'], ['gwangju', '광주'], ['ulsan', '울산'],
  ['suwon', '수원'], ['seongnam', '성남'], ['pohang', '포항'], ['jeju', '제주'], ['sejong', '세종'],
  ['sanfrancisco', 'sf', '샌프란시스코'], ['newyork', 'nyc', '뉴욕'], ['losangeles', 'la', '로스앤젤레스'], ['tokyo', '도쿄', '東京'], ['singapore', '싱가포르'],
];

/**
 * A city in a form two people's spellings can be compared in: the part
 * before a comma ("Seoul, Korea"), without case, spaces, dots or dashes,
 * without "시 / 특별시 / 광역시 / city", and one key for a city written in
 * Korean and in English. Null when nothing was given.
 */
export function cityKey(city: string | null | undefined): string | null {
  const first = (city ?? '').normalize('NFKC').split(/[,(/]/u)[0] ?? '';
  let key = first.toLocaleLowerCase('en').replace(/[\s.\-_'’·]/gu, '');
  key = key.replace(/(특별자치시|특별시|광역시|city)$/u, '');
  if ([...key].length > 2) key = key.replace(/시$/u, '');
  if (!key) return null;
  return SAME_CITY.find((names) => names.includes(key))?.[0] ?? key;
}

/** Same city, different cities, or not enough said to tell. */
export function citiesOf(cities: ReadonlyArray<string | null | undefined>): Exclude<PodCities, 'not_recorded'> {
  const keys = cities.map(cityKey), given = new Set(keys.filter((key): key is string => key !== null));
  if (given.size > 1) return 'different';
  return given.size === 1 && keys.every((key) => key !== null) && keys.length > 1 ? 'same' : 'not_said';
}

/** From a both-sided "keep talking" between two of its members, or from shared saves alone. */
export function originOf(members: readonly string[], mutualPairs: ReadonlyArray<readonly [string, string]>): Exclude<PodOrigin, 'not_recorded'> {
  const seated = new Set(members);
  return mutualPairs.some(([a, b]) => seated.has(a) && seated.has(b)) ? 'mutual' : 'shared_saves';
}

/** A pod was just approved. Call in the approval's transaction. */
export async function recordPodFormed(db: Executor, input: { cohortId: string; podGroupId: string; origin: Exclude<PodOrigin, 'not_recorded'>; cities: Exclude<PodCities, 'not_recorded'> }): Promise<void> {
  await db.execute(sql`INSERT INTO pod_lasting (pod_group_id, group_id, origin, cities)
    VALUES (${input.podGroupId}::uuid, ${input.cohortId}::uuid, ${input.origin}, ${input.cities})
    ON CONFLICT (pod_group_id) DO NOTHING`);
}

/**
 * A pod answered its step. "Done" keeps the first time it was said; pressing
 * the other one takes it back, as it does on the step. A pod older than the
 * record gets its row here, with how it formed not recorded.
 */
export async function recordPodStepAnswer(db: Executor, input: { podGroupIds: readonly string[]; answer: 'done' | 'not_for_me' }): Promise<void> {
  if (!input.podGroupIds.length) return;
  const pods = sql.join(input.podGroupIds.map((id) => sql`${id}::uuid`), sql`, `);
  /* answered either way, it is not written again when it goes */
  await db.execute(sql`UPDATE pod_lasting SET step_written_at = NULL WHERE pod_group_id IN (${pods})`);
  if (input.answer === 'done') {
    await db.execute(sql`INSERT INTO pod_lasting (pod_group_id, group_id, approved_at, made_something_at)
      SELECT g.id, g.parent_group_id, g.created_at, now() FROM groups g WHERE g.id IN (${pods}) AND g.kind = 'pod' AND g.parent_group_id IS NOT NULL
      ON CONFLICT (pod_group_id) DO UPDATE SET made_something_at = coalesce(pod_lasting.made_something_at, EXCLUDED.made_something_at)`);
  } else {
    await db.execute(sql`UPDATE pod_lasting SET made_something_at = NULL WHERE pod_group_id IN (${pods})`);
  }
}

/** A pod's step was just written. Call in the same transaction. */
export async function recordPodStepWritten(db: Executor, podGroupId: string): Promise<void> {
  await db.execute(sql`INSERT INTO pod_lasting (pod_group_id, group_id, approved_at, step_written_at)
    SELECT g.id, g.parent_group_id, g.created_at, now() FROM groups g WHERE g.id = ${podGroupId}::uuid AND g.kind = 'pod' AND g.parent_group_id IS NOT NULL
    ON CONFLICT (pod_group_id) DO UPDATE SET step_written_at = EXCLUDED.step_written_at`);
}

export interface LostPodStep { podGroupId: string; organizerProfileId: string; writtenAt: string }

/**
 * THOSE WHO STAY ARE NOT LEFT WITHOUT A STEP. This member's pod had one nobody
 * had answered, and it has gone: a member left, or a save it quoted was edited,
 * deleted or taken out. Null when the pod has its step, never had one, answered
 * it, or has nobody left to do it with. Until 2026-12-28 it came back only when
 * the organizer thought to ask, and nothing told them to
 * (`cohort-rehearsal.db.test.ts`).
 */
export async function findLostPodStep(db: Executor, input: { cohortId: string; profileId: string }): Promise<LostPodStep | null> {
  const [row] = await db.execute(sql`SELECT l.pod_group_id, l.step_written_at::text AS written_at, o.profile_id AS organizer
    FROM group_members gm JOIN pod_lasting l ON l.pod_group_id = gm.group_id AND l.group_id = ${input.cohortId}::uuid
    JOIN group_members o ON o.group_id = l.group_id AND o.role = 'owner'
    WHERE gm.profile_id = ${input.profileId}::uuid AND l.step_written_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM pod_steps s WHERE s.pod_group_id = l.pod_group_id)
      AND (SELECT count(*) FROM group_members still WHERE still.group_id = l.pod_group_id) > 1
    LIMIT 1`) as Array<{ pod_group_id: string; written_at: string; organizer: string }>;
  return row ? { podGroupId: row.pod_group_id, organizerProfileId: row.organizer, writtenAt: row.written_at } : null;
}

/** It was asked for again. Once for each step lost: a writer that finds nothing to say is not asked at every look. */
export async function lostPodStepAsked(db: Executor, lost: LostPodStep): Promise<void> {
  await db.execute(sql`UPDATE pod_lasting SET step_written_at = NULL WHERE pod_group_id = ${lost.podGroupId}::uuid AND step_written_at = ${lost.writtenAt}::timestamptz`);
}
