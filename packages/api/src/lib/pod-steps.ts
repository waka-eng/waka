/**
 * THE POD'S STEP (goal `the-week-comes-home`, plan F5; audit 2026-12-23
 * finding 11: a pod left with nothing to make together).
 *
 * Each approved pod gets one small thing to make together, finishable in a
 * week, written from its members' COHORT saves only (`group_inspirations`
 * joined to the saver's own row: never a private save, never anyone outside
 * the pod) and resting on saves of at least two members. Written when the
 * organizer asks; a pod that has one keeps it. Done / Not for me is the
 * pod's, pressed by any member. It quotes its members, so it goes when any
 * of them leaves the pod or erases their account (`dropPodSteps`).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';

import { groupInspirations, groupMembers, podSteps, profiles } from '../db/index.js';
import type { getDb } from './db.js';
import type { ModelProvider, PodStepInput } from './model-provider.js';
import { recordPodStepAnswer, recordPodStepWritten, unansweredStepWrittenAt } from './pod-lasting.js';
import { loadSaveMaterials, renderSaveMaterial } from './save-material.js';

type Db = ReturnType<typeof getDb>;

const POD_STEP_SAVE_CHARS = 500;


/** The pods under a cohort, each with who sits in it. */
async function podsUnder(db: Pick<Db, 'execute'>, cohortId: string) {
  const rows = await db.execute(sql`
    SELECT g.id AS pod_id, gm.profile_id FROM groups g JOIN group_members gm ON gm.group_id = g.id
    WHERE g.parent_group_id = ${cohortId} AND g.kind = 'pod' ORDER BY g.created_at, gm.created_at`) as unknown as Array<{ pod_id: string; profile_id: string }>;
  const pods = new Map<string, string[]>();
  for (const row of rows) pods.set(row.pod_id, [...(pods.get(row.pod_id) ?? []), row.profile_id]);
  return pods;
}

/** What the writer reads for one pod: its members' cohort saves, nothing else. */
export async function podStepInput(db: Db, cohortId: string, members: string[]): Promise<PodStepInput | null> {
  if (!members.length) return null;
  const placed = await db.execute(sql`
    SELECT gi.inspiration_id, gi.profile_id FROM group_inspirations gi
    JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
    WHERE gi.group_id = ${cohortId} AND gi.profile_id IN (${sql.join(members.map((id) => sql`${id}::uuid`), sql`, `)})
    ORDER BY i.created_at DESC, i.id`) as unknown as Array<{ inspiration_id: string; profile_id: string }>;
  const key = new Map(members.map((id, index) => [id, `m${index + 1}`]));
  const saves: PodStepInput['saves'] = [];
  for (const member of members) {
    const ids = placed.filter((row) => row.profile_id === member).map((row) => row.inspiration_id);
    if (!ids.length) continue;
    const materials = await loadSaveMaterials(db, member, ids);
    for (const id of ids) {
      const material = materials.get(id);
      if (material) saves.push({ id, member: key.get(member)!, material: renderSaveMaterial(material, POD_STEP_SAVE_CHARS) });
    }
  }
  if (new Set(saves.map((save) => save.member)).size < 2) return null;
  const locales = await db.select({ locale: profiles.preferredLocale }).from(profiles).where(inArray(profiles.id, members));
  const english = locales.length > 0 && locales.every((row) => row.locale === 'en-US');
  return { preferredLocale: english ? 'en-US' : 'ko-KR', saves };
}

/** How many approved pods under the cohort have no step yet: no model call. */
export async function podsWithoutStep(db: Db, cohortId: string): Promise<number> {
  const pods = await podsUnder(db, cohortId);
  if (!pods.size) return 0;
  const have = await db.select({ id: podSteps.podGroupId }).from(podSteps).where(inArray(podSteps.podGroupId, [...pods.keys()]));
  return pods.size - have.length;
}

/** Writes a step for every approved pod under the cohort that has none. The
 * model call: run only by the queue's drain (`write_pod_steps`). */
export async function writePodSteps(db: Db, provider: Pick<ModelProvider, 'writePodStep'>, cohortId: string): Promise<{ written: number; skipped: number }> {
  if (!provider.writePodStep) return { written: 0, skipped: 0 };
  const pods = await podsUnder(db, cohortId);
  const have = new Set(pods.size ? (await db.select({ id: podSteps.podGroupId }).from(podSteps).where(inArray(podSteps.podGroupId, [...pods.keys()]))).map((row) => row.id) : []);
  let written = 0, skipped = 0;
  for (const [podId, members] of pods) {
    if (have.has(podId)) continue;
    const input = await podStepInput(db, cohortId, members);
    if (!input) { skipped += 1; continue; }
    let result;
    try { result = await provider.writePodStep(input); } catch { skipped += 1; continue; }
    const memberOf = new Map(input.saves.map((save) => [save.id, save.member]));
    const cited = [...new Set(result.inspirationIds)].filter((id) => memberOf.has(id));
    /* the pod's, not one person's: it rests on two members' saves or more */
    if (!result.step.trim() || new Set(cited.map((id) => memberOf.get(id))).size < 2) { skipped += 1; continue; }
    /* the pod may have changed while the writer ran: write only if every member is still seated */
    const now = await db.select({ profileId: groupMembers.profileId }).from(groupMembers).where(eq(groupMembers.groupId, podId));
    if (now.length !== members.length || !members.every((id) => now.some((row) => row.profileId === id))) { skipped += 1; continue; }
    const inserted = await db.transaction(async (tx) => {
      /* and every save it quotes must still be in the cohort, held until the
         step is written: one taken out meanwhile leaves no step quoting it */
      const held = await tx.select({ id: groupInspirations.inspirationId }).from(groupInspirations)
        .where(and(eq(groupInspirations.groupId, cohortId), inArray(groupInspirations.inspirationId, cited))).for('share');
      if (held.length !== cited.length) return [];
      const step = await tx.insert(podSteps).values({ podGroupId: podId, body: result.step.trim(), inspirationIds: cited }).onConflictDoNothing().returning({ id: podSteps.podGroupId });
      if (step.length) await recordPodStepWritten(tx, podId);
      return step;
    });
    if (inserted.length) written += 1; else skipped += 1;
  }
  return { written, skipped };
}

export type PodStepView = { body: string; answer: 'done' | 'not_for_me' | null };

export async function readPodStep(db: Pick<Db, 'select'>, podGroupId: string): Promise<PodStepView | null> {
  const [row] = await db.select({ body: podSteps.body, answer: podSteps.answer }).from(podSteps).where(eq(podSteps.podGroupId, podGroupId));
  return row ? { body: row.body, answer: (row.answer as PodStepView['answer']) ?? null } : null;
}

/** Any member's press is the pod's; pressing the other one changes it. */
export async function answerPodStep(db: Db, input: { cohortId: string; profileId: string; answer: 'done' | 'not_for_me' }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx.execute(sql`
      UPDATE pod_steps s SET answer = ${input.answer}, answered_at = now()
      FROM groups g JOIN group_members gm ON gm.group_id = g.id
      WHERE s.pod_group_id = g.id AND g.parent_group_id = ${input.cohortId} AND g.kind = 'pod' AND gm.profile_id = ${input.profileId}
      RETURNING s.pod_group_id`) as unknown as Array<{ pod_group_id: string }>;
    /* that the pod made something stays after the step has gone with a member who left ("what has to be true", 3) */
    await recordPodStepAnswer(tx, { podGroupIds: updated.map((row) => row.pod_group_id), answer: input.answer });
    return updated.length > 0;
  });
}

/**
 * THOSE WHO STAY ARE NOT LEFT WITHOUT A STEP. This member's pod had one nobody
 * had answered, and it has gone: a member left, or a save it quoted was edited,
 * deleted or taken out. Null when the pod has its step, never had one, answered
 * it, or has nobody left to do it with. Until 2026-12-28 it came back only when
 * the organizer thought to ask, and nothing told them to
 * (`cohort-rehearsal.db.test.ts`).
 */
export async function findLostPodStep(db: Db, input: { cohortId: string; profileId: string }): Promise<{ podGroupId: string; organizerProfileId: string; writtenAt: string } | null> {
  const [pod] = await db.execute(sql`SELECT g.id, o.profile_id AS organizer FROM groups g
    JOIN group_members gm ON gm.group_id = g.id AND gm.profile_id = ${input.profileId}
    JOIN group_members o ON o.group_id = g.parent_group_id AND o.role = 'owner'
    WHERE g.parent_group_id = ${input.cohortId} AND g.kind = 'pod'
      AND NOT EXISTS (SELECT 1 FROM pod_steps s WHERE s.pod_group_id = g.id)
      AND (SELECT count(*) FROM group_members still WHERE still.group_id = g.id) > 1
    LIMIT 1`) as unknown as Array<{ id: string; organizer: string }>;
  const writtenAt = pod ? await unansweredStepWrittenAt(db, pod.id) : null;
  return pod && writtenAt ? { podGroupId: pod.id, organizerProfileId: pod.organizer, writtenAt } : null;
}

/**
 * The steps of every pod these people sit in (under one cohort, or any):
 * called before they leave a pod or erase their account, because a step
 * quotes its members.
 */
export async function dropPodSteps(tx: Pick<Db, 'execute'>, profileIds: string[], cohortId?: string): Promise<void> {
  if (!profileIds.length) return;
  await tx.execute(sql`DELETE FROM pod_steps s USING groups g, group_members gm
    WHERE s.pod_group_id = g.id AND gm.group_id = g.id AND g.kind = 'pod'
      AND gm.profile_id IN (${sql.join(profileIds.map((id) => sql`${id}::uuid`), sql`, `)})
      ${cohortId ? sql`AND g.parent_group_id = ${cohortId}` : sql``}`);
}

