/**
 * PODS (goal `the-week-comes-home`, tasks F4 and G1; ruling 2: opt-in, from
 * visible saves, each approved by the organizer).
 *
 *   A student says yes to a pod (and, if they like, their city). The
 *   organizer asks the former for proposals; the former reads ONLY what
 *   opted-in students put in the cohort (`group_inspirations`, their
 *   moments and those saves' vectors) and the cities they gave, and never a
 *   private save. Each proposal shows a trace of exactly which cohort-visible
 *   saves it reads. The stored trace holds no person: who, which saves and
 *   which city are read from rows that go with the person (their seat, their
 *   yes, what they still keep in the cohort), so a no, leaving or erasure
 *   leaves nothing of them in any proposal, approved or not. The organizer approves (and may edit the members or write
 *   the pod's line), or rejects. Only approval makes a pod: a `groups` row of
 *   kind `pod` under the cohort, its members seated in it.
 *
 * The pod's line is written by the organizer for now; a model-written line
 * waits for ruling 4 (live model spend), and when it comes it is checked by
 * `introduction-leak-check.ts` against the members' visible saves.
 */
import { dropPodSteps, readPodStep } from './pod-steps.js';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { groupMembers, groupMembershipEvents, groups, podOptIns, podProposalMembers, podProposals, profiles } from '../db/index.js';
import type { getDb } from './db.js';
import { apartAmong } from './people-apart.js';
import { formPods, podAffinity, POD_RULE_VERSION, type PodCandidate } from './pod-former.js';
import { readCohortAffinity } from './cohort-affinity.js';
import { readMutualPairs } from './meetings.js';
import { citiesOf, originOf, recordPodFormed } from './pod-lasting.js';
import { noAnswerUnder, wordsIn } from './placed-words.js';
import { beingRead, notTender } from './tender.js';
import { together } from './together.js';
import { hueOf, rareWeight } from './who-else.js';

type Db = ReturnType<typeof getDb>;

export const POD_LINE_MAX = 200;
export const POD_EDIT_MIN = 2;
export const POD_EDIT_MAX = 8;

export interface PodPerson { profileId: string; name: string; hue: number }

export async function setPodOptIn(db: Db, input: { groupId: string; profileId: string; city: string | null }): Promise<void> {
  await db.insert(podOptIns).values({ groupId: input.groupId, profileId: input.profileId, city: input.city })
    .onConflictDoUpdate({ target: [podOptIns.groupId, podOptIns.profileId], set: { city: input.city } });
}

/** Every pod change in one cohort takes this lock first, so two at once cannot seat one person twice. */
async function holdCohort(tx: Db, groupId: string): Promise<void> {
  await tx.execute(sql`SELECT 1 FROM groups WHERE id = ${groupId} FOR UPDATE`);
}

/**
 * A no after a yes: out of the opt-ins, out of every proposal (waiting or
 * decided), and out of the pod they sit in. The yes was the consent.
 */
export async function clearPodOptIn(db: Db, input: { groupId: string; profileId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await holdCohort(tx as unknown as Db, input.groupId);
    await tx.delete(podOptIns).where(and(eq(podOptIns.groupId, input.groupId), eq(podOptIns.profileId, input.profileId)));
    await tx.delete(podProposalMembers).where(and(eq(podProposalMembers.groupId, input.groupId), eq(podProposalMembers.profileId, input.profileId)));
    await leavePods(tx as unknown as Db, input.groupId, input.profileId);
  });
}

/** Out of every pod under the cohort, each with its `left` event. */
export async function leavePods(tx: Db, cohortId: string, profileId: string): Promise<void> {
  await dropPodSteps(tx, [profileId], cohortId);
  const left = await tx.execute(sql`DELETE FROM group_members gm USING groups g
    WHERE gm.group_id = g.id AND g.parent_group_id = ${cohortId} AND g.kind = 'pod' AND gm.profile_id = ${profileId}
    RETURNING gm.group_id`) as unknown as Array<{ group_id: string }>;
  if (left.length) await tx.insert(groupMembershipEvents).values(left.map((row) => ({ groupId: row.group_id, profileId, kind: 'left' as const })));
}

/** Approved pods of a cohort and who sits in each. */
async function podsOf(db: Db, cohortId: string): Promise<Array<{ podId: string; line: string | null; members: string[] }>> {
  const rows = await db.execute(sql`
    SELECT g.id AS pod_id, pp.line, gm.profile_id
    FROM groups g
    JOIN group_members gm ON gm.group_id = g.id
    LEFT JOIN pod_proposals pp ON pp.pod_group_id = g.id
    WHERE g.parent_group_id = ${cohortId} AND g.kind = 'pod'
    ORDER BY g.created_at, gm.created_at`) as unknown as Array<{ pod_id: string; line: string | null; profile_id: string }>;
  const pods = new Map<string, { podId: string; line: string | null; members: string[] }>();
  for (const row of rows) {
    const pod = pods.get(row.pod_id) ?? { podId: row.pod_id, line: row.line, members: [] };
    pod.members.push(row.profile_id);
    pods.set(row.pod_id, pod);
  }
  return [...pods.values()];
}

async function namesOf(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: profiles.id, name: profiles.name }).from(profiles).where(inArray(profiles.id, ids));
  return new Map(rows.map((row) => [row.id, row.name ?? '']));
}

/** A student's own standing: their yes, their city, and their pod once approved (names only). */
/** A press stands for the day they met: long enough to be taken back, gone
    before the next meeting. */
const MET_STANDS = sql.raw("interval '12 hours'");

export type PodMetHow = 'in_person' | 'online';
async function podMetToday(db: Pick<Db, 'execute'>, podId: string): Promise<{ met: boolean; how: PodMetHow | null }> {
  const [row] = await db.execute(sql`SELECT how FROM pod_meetings WHERE group_id = ${podId} AND met_at > now() - ${MET_STANDS} ORDER BY met_at DESC LIMIT 1`) as unknown as Array<{ how: PodMetHow | null }>;
  return { met: Boolean(row), how: row?.how ?? null };
}

/**
 * "We met today", the pod's, pressed by any member; pressed again it is taken
 * back. Only that they met, and whether in person or online, is kept: no
 * place, no words, nobody's absence.
 * False when the asker sits in no pod of this cohort.
 */
export async function setPodMet(db: Db, input: { cohortId: string; profileId: string; met: boolean; how?: PodMetHow }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [pod] = await tx.execute(sql`
      SELECT g.id FROM groups g JOIN group_members gm ON gm.group_id = g.id
      WHERE g.parent_group_id = ${input.cohortId} AND g.kind = 'pod' AND gm.profile_id = ${input.profileId} FOR UPDATE OF g`) as unknown as Array<{ id: string }>;
    if (!pod) return false;
    if (!input.met) await tx.execute(sql`DELETE FROM pod_meetings WHERE group_id = ${pod.id} AND met_at > now() - ${MET_STANDS}`);
    else if (!(await podMetToday(tx, pod.id)).met) await tx.execute(sql`INSERT INTO pod_meetings (group_id, profile_id, how) VALUES (${pod.id}, ${input.profileId}, ${input.how ?? null})`);
    return true;
  });
}

export async function readPodStanding(db: Db, groupId: string, profileId: string) {
  const [[optIn], pods] = await together(() => db.select({ city: podOptIns.city }).from(podOptIns).where(and(eq(podOptIns.groupId, groupId), eq(podOptIns.profileId, profileId))),
    () => podsOf(db, groupId));
  const mine = pods.find((pod) => pod.members.includes(profileId)) ?? null;
  if (!mine) return { optedIn: Boolean(optIn), city: optIn?.city ?? null, pod: null };
  const [names, today, step] = await together(() => namesOf(db, mine.members), () => podMetToday(db, mine.podId), () => readPodStep(db, mine.podId));
  return {
    optedIn: Boolean(optIn), city: optIn?.city ?? null,
    pod: { line: mine.line, step, met: today.met, metHow: today.how, members: mine.members.map((id) => ({ profileId: id, name: names.get(id) ?? '', hue: hueOf(id), me: id === profileId }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')) },
  };
}

/** Mean of vectors of one model; null without one. */
function centroid(vectors: number[][]): number[] | null {
  const first = vectors[0];
  if (!first) return null;
  const sum = new Array<number>(first.length).fill(0);
  for (const v of vectors) if (v.length === sum.length) v.forEach((x, i) => { sum[i]! += x; });
  return sum.map((x) => x / vectors.length);
}

/**
 * Ask the former for proposals: the waiting ones are replaced; anyone
 * already in an approved pod is left out. Reads only `group_inspirations`.
 */
export async function proposePods(db: Db, groupId: string): Promise<{ proposals: number; unplaced: number }> {
  return db.transaction(async (tx) => {
    await holdCohort(tx as unknown as Db, groupId);
    const seated = new Set((await podsOf(tx as unknown as Db, groupId)).flatMap((pod) => pod.members));
    const optIns = (await tx.select({ profileId: podOptIns.profileId, city: podOptIns.city }).from(podOptIns)
      .where(eq(podOptIns.groupId, groupId))).filter((row) => !seated.has(row.profileId));
    const ids = optIns.map((row) => row.profileId);
    /* What they put in the cohort, and nothing else; and of that, nothing WAKA leaves alone
       (`tender.ts`): nobody is grouped by a loss, nor is one the "why" an organizer reads. */
    const visible = ids.length ? await tx.execute(sql`
      SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id
      FROM group_inspirations gi
      JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
      WHERE ${notTender('i')} AND NOT ${beingRead('i')} AND gi.group_id = ${groupId} AND gi.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
      ORDER BY gi.created_at, gi.inspiration_id`) as unknown as Array<{ profile_id: string; inspiration_id: string; group_moment_id: string | null }> : [];
    const vectors = visible.length ? await tx.execute(sql`
      SELECT DISTINCT ON (gi.inspiration_id, e.model) e.profile_id, e.model, e.embedding
      FROM group_inspirations gi
      JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
      JOIN inspiration_embeddings e ON e.inspiration_id = gi.inspiration_id AND e.profile_id = gi.profile_id AND e.input_scope = 'personal'
      WHERE ${notTender('i')} AND NOT ${beingRead('i')} AND gi.group_id = ${groupId} AND gi.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) AND ${noAnswerUnder('gi')}
      ORDER BY gi.inspiration_id, e.model, e.created_at DESC`) as unknown as Array<{ profile_id: string; model: string; embedding: number[] }> : [];
    /* One model's vectors are comparable; the most common one is used. */
    const models = new Map<string, number>();
    for (const row of vectors) models.set(row.model, (models.get(row.model) ?? 0) + 1);
    const model = [...models.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];

    /* Who met and both said keep talking; nothing one-sided is read. */
    const mutual = new Map<string, string[]>();
    for (const [a, b] of await readMutualPairs(tx as unknown as Db, groupId)) {
      mutual.set(a, [...(mutual.get(a) ?? []), b]); mutual.set(b, [...(mutual.get(b) ?? []), a]);
    }
    /* What each pair shares, rare above common, from the same visible saves. */
    const affinity = await readCohortAffinity(tx as unknown as Db, groupId, ids);
    const apart = await apartAmong(tx as unknown as Db, ids);
    const candidates: PodCandidate[] = optIns.map((row) => ({
      profileId: row.profileId,
      mutual: mutual.get(row.profileId) ?? [],
      apart: new Set(ids.filter((other) => apart(row.profileId, other))),
      shared: new Map(ids.map((other) => [other, affinity.between(row.profileId, other)])),
      moments: [...new Set(visible.filter((v) => v.profile_id === row.profileId && v.group_moment_id).map((v) => v.group_moment_id!))].sort(),
      centroid: centroid(vectors.filter((v) => v.profile_id === row.profileId && v.model === model).map((v) => v.embedding)),
      city: row.city,
    }));
    const formed = formPods(candidates);
    const byId = new Map(candidates.map((c) => [c.profileId, c]));

    await tx.delete(podProposals).where(and(eq(podProposals.groupId, groupId), eq(podProposals.status, 'proposed')));
    for (const members of formed.pods) {
      const pairs: number[] = [];
      for (let i = 0; i < members.length; i += 1) for (let j = i + 1; j < members.length; j += 1) pairs.push(podAffinity(byId.get(members[i]!)!, byId.get(members[j]!)!));
      /* No person in what is stored: see `traceOf`. */
      const trace = { rule: POD_RULE_VERSION, model: null, read: 'group_inspirations', meanAffinity: pairs.length ? pairs.reduce((s, v) => s + v, 0) / pairs.length : 0 };
      const [proposal] = await tx.insert(podProposals).values({ groupId, trace }).returning({ id: podProposals.id });
      await tx.insert(podProposalMembers).values(members.map((profileId) => ({ proposalId: proposal!.id, groupId, profileId })));
    }
    return { proposals: formed.pods.length, unplaced: formed.unplaced.length };
  });
}

/**
 * The organizer's review: every proposal, its members by name, its trace; and
 * who is not yet placed. A trace's people are read now, from rows that go
 * with each person: the proposal's members (their seat), their yes and city,
 * and the saves they still keep in the cohort. Whoever said no, left or was
 * erased is in none of it; a save taken back out is no longer listed.
 */
const POD_WHY_WORDS = 5;
const POD_WHY_SAVES = 3;
const clip = (text: string, max: number) => { const flat = text.replace(/\s+/gu, ' ').trim(); return [...flat].length > max ? `${[...flat].slice(0, max - 1).join('')}…` : flat; };

export async function listPodProposals(db: Db, groupId: string) {
  const proposals = await db.select().from(podProposals).where(eq(podProposals.groupId, groupId)).orderBy(asc(podProposals.proposedAt), asc(podProposals.id));
  const members = proposals.length ? await db.select().from(podProposalMembers).where(inArray(podProposalMembers.proposalId, proposals.map((p) => p.id))) : [];
  const optIns = await db.select({ profileId: podOptIns.profileId, city: podOptIns.city }).from(podOptIns).where(eq(podOptIns.groupId, groupId));
  const shown = [...new Set(members.map((m) => m.profileId))];
  /* The trace lists ALL they placed, as the cohort's field does. One WAKA leaves alone (`tender.ts`) is NOT left
     out here: the organizer reads both, and the one missing from this list would be the one that was judged. */
  const kept = shown.length ? await db.execute(sql`
    SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id FROM group_inspirations gi
    WHERE gi.group_id = ${groupId} AND gi.profile_id IN (${sql.join(shown.map((id) => sql`${id}::uuid`), sql`, `)})
    ORDER BY gi.created_at, gi.inspiration_id`) as unknown as Array<{ profile_id: string; inspiration_id: string; group_moment_id: string | null }> : [];
  const traceOf = (stored: unknown, ids: string[]) => ({
    ...(stored as Record<string, unknown>),
    members: ids.map((id) => ({
      profileId: id,
      cohortSaves: kept.filter((k) => k.profile_id === id).map((k) => k.inspiration_id),
      moments: [...new Set(kept.filter((k) => k.profile_id === id && k.group_moment_id).map((k) => k.group_moment_id!))].sort(),
      city: optIns.find((o) => o.profileId === id)?.city ?? null,
    })),
  });
  /* WHY THESE PEOPLE (audit 2026-12-23 finding 12): the organizer approved
     pods blind, from save counts. Each proposal now carries the words two
     or more of its members put in the cohort that few others did (weighted
     as who-else weighs them), and up to three of those members' cohort saves
     that hold them. Only placements in this cohort are read, which every
     member of it can already read in the cohort's field. */
  const field = proposals.length ? await db.execute(sql`
    SELECT gi.profile_id, gi.inspiration_id, i.text FROM group_inspirations gi
    JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
    WHERE ${notTender('i')} AND NOT ${beingRead('i')} AND gi.group_id = ${groupId}
    ORDER BY gi.created_at, gi.inspiration_id`) as unknown as Array<{ profile_id: string; inspiration_id: string; text: string | null }> : [];
  const wordsOf = new Map<string, Set<string>>();
  for (const row of field) {
    const held = wordsOf.get(row.profile_id) ?? new Set<string>();
    for (const word of wordsIn(row.text ?? '')) held.add(word);
    wordsOf.set(row.profile_id, held);
  }
  const holders = new Map<string, number>();
  for (const held of wordsOf.values()) for (const word of held) holders.set(word, (holders.get(word) ?? 0) + 1);
  const whyOf = (ids: string[]) => {
    const inPod = new Map<string, number>();
    for (const id of ids) for (const word of wordsOf.get(id) ?? []) inPod.set(word, (inPod.get(word) ?? 0) + 1);
    const words = [...inPod].filter(([, n]) => n >= 2)
      .map(([word, n]) => ({ word, score: n * rareWeight(holders.get(word) ?? n, wordsOf.size) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.word.localeCompare(b.word))
      .slice(0, POD_WHY_WORDS).map((row) => row.word);
    const saves: Array<{ profileId: string; inspirationId: string; text: string }> = [];
    for (const word of words) {
      for (const row of field) {
        if (saves.length >= POD_WHY_SAVES) break;
        if (!ids.includes(row.profile_id) || saves.some((s) => s.profileId === row.profile_id || s.inspirationId === row.inspiration_id)) continue;
        if (wordsIn(row.text ?? '').has(word)) saves.push({ profileId: row.profile_id, inspirationId: row.inspiration_id, text: clip(row.text ?? '', 140) });
      }
    }
    return { words, saves };
  };
  const names = await namesOf(db, [...new Set([...members.map((m) => m.profileId), ...optIns.map((o) => o.profileId)])]);
  const person = (id: string): PodPerson & { city: string | null } => ({ profileId: id, name: names.get(id) ?? '', hue: hueOf(id), city: optIns.find((o) => o.profileId === id)?.city ?? null });
  const inSome = new Set(members.filter((m) => proposals.find((p) => p.id === m.proposalId)?.status !== 'rejected').map((m) => m.profileId));
  return {
    proposals: proposals.map((p) => ({
      id: p.id, status: p.status, line: p.line, trace: traceOf(p.trace, members.filter((m) => m.proposalId === p.id).map((m) => m.profileId)),
      why: whyOf(members.filter((m) => m.proposalId === p.id).map((m) => m.profileId)), proposedAt: p.proposedAt.toISOString(), decidedAt: p.decidedAt?.toISOString() ?? null,
      members: members.filter((m) => m.proposalId === p.id).map((m) => person(m.profileId)).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    })),
    /** Said yes, in no proposal that stands. */
    waiting: optIns.filter((o) => !inSome.has(o.profileId)).map((o) => person(o.profileId)).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
  };
}

export type PodDecision =
  | { ok: true; podGroupId: string | null }
  | { ok: false; reason: 'not_found' | 'decided' | 'members' };

/**
 * Approve (with any edit to members or line) or reject one waiting proposal.
 * Members must each have said yes and sit in no approved pod of this cohort.
 */
export async function decidePodProposal(db: Db, input: { groupId: string; proposalId: string; decidedBy: string; approve: boolean; line?: string | null; members?: string[] }): Promise<PodDecision> {
  return db.transaction(async (tx) => {
    await holdCohort(tx as unknown as Db, input.groupId);
    const [proposal] = await tx.select().from(podProposals)
      .where(and(eq(podProposals.id, input.proposalId), eq(podProposals.groupId, input.groupId))).for('update');
    if (!proposal) return { ok: false as const, reason: 'not_found' as const };
    if (proposal.status !== 'proposed') return { ok: false as const, reason: 'decided' as const };
    const now = new Date();
    if (!input.approve) {
      await tx.update(podProposals).set({ status: 'rejected', decidedAt: now, decidedByProfileId: input.decidedBy }).where(eq(podProposals.id, proposal.id));
      return { ok: true as const, podGroupId: null };
    }
    const proposed = (await tx.select({ profileId: podProposalMembers.profileId }).from(podProposalMembers).where(eq(podProposalMembers.proposalId, proposal.id))).map((m) => m.profileId);
    const chosen = [...new Set(input.members ?? proposed)];
    const yeses = await tx.select({ profileId: podOptIns.profileId, city: podOptIns.city }).from(podOptIns).where(eq(podOptIns.groupId, input.groupId));
    const said = new Set(yeses.map((o) => o.profileId));
    const seated = new Set((await podsOf(tx as unknown as Db, input.groupId)).flatMap((pod) => pod.members));
    /* Said as every other reason is: that these cannot form a pod, and not that two of them are apart. */
    const apart = await apartAmong(tx as unknown as Db, chosen);
    if (chosen.some((one, at) => chosen.slice(at + 1).some((other) => apart(one, other)))) return { ok: false as const, reason: 'members' as const };
    if (chosen.length < POD_EDIT_MIN || chosen.length > POD_EDIT_MAX || chosen.some((id) => !said.has(id) || seated.has(id))) return { ok: false as const, reason: 'members' as const };

    const [cohort] = await tx.select({ name: groups.name, timezone: groups.timezone }).from(groups).where(eq(groups.id, input.groupId));
    const line = input.line === undefined ? proposal.line : input.line;
    const [pod] = await tx.insert(groups).values({ name: line || cohort?.name || 'pod', joinCode: `P${randomBytes(9).toString('hex').toUpperCase()}`, kind: 'pod',
      parentGroupId: input.groupId, timezone: cohort?.timezone ?? null, createdByProfileId: input.decidedBy }).returning({ id: groups.id });
    await tx.insert(groupMembers).values(chosen.map((profileId) => ({ groupId: pod!.id, profileId, role: 'member' as const })));
    /* What stays of the pod, with nobody in it ("what has to be true", 3):
       whether it formed from a both-sided "keep talking" or from shared saves
       alone, and whether its members gave one city or several. */
    await recordPodFormed(tx, { cohortId: input.groupId, podGroupId: pod!.id,
      origin: originOf(chosen, await readMutualPairs(tx as unknown as Db, input.groupId)),
      cities: citiesOf(chosen.map((id) => yeses.find((o) => o.profileId === id)?.city ?? null)) });
    await tx.insert(groupMembershipEvents).values(chosen.map((profileId) => ({ groupId: pod!.id, profileId, kind: 'joined' as const })));
    await tx.delete(podProposalMembers).where(eq(podProposalMembers.proposalId, proposal.id));
    await tx.insert(podProposalMembers).values(chosen.map((profileId) => ({ proposalId: proposal.id, groupId: input.groupId, profileId })));
    await tx.update(podProposals).set({ status: 'approved', line, podGroupId: pod!.id, decidedAt: now, decidedByProfileId: input.decidedBy }).where(eq(podProposals.id, proposal.id));
    /* Whoever was just seated leaves every other waiting proposal. */
    await tx.execute(sql`DELETE FROM pod_proposal_members m USING pod_proposals p
      WHERE m.proposal_id = p.id AND p.group_id = ${input.groupId} AND p.status = 'proposed'
        AND m.profile_id IN (${sql.join(chosen.map((id) => sql`${id}::uuid`), sql`, `)})`);
    return { ok: true as const, podGroupId: pod!.id };
  });
}
