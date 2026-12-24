/**
 * The cohort baseline against real Postgres: who counts as active, who holds
 * three active signals, saves per week, the embedding space, the room-era
 * `public` flag and the kept group rows.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `profiles`, `accounts`, `inspirations`, `signals`,
 * `profile_embedding_indexes`, `groups`, `group_members` and
 * `signal_shares`, and for the mission measure `group_moments`,
 * `pod_meetings` and `group_inspirations`; the SQL is what is under test, so rows are written
 * straight in. Saves mix Korean and English, and the report must print none
 * of their words.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readCohortBaseline, readCohortMission, renderCohortBaseline, renderCohortMission } from './cohort-baseline.js';

let t: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-23T00:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
const MIXED = '서울에서 들은 talk: 작은 팀이 big company보다 빨리 배운다';

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person(opts: { guest?: boolean; type?: 'human' | 'agent' } = {}) {
  const [account] = await t.sql`INSERT INTO accounts (email, guest_expires_at)
    VALUES (${`baseline-${Math.random()}@example.test`}, ${opts.guest ? ago(-3) : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${opts.type ?? 'human'}, 'P') RETURNING id`;
  return profile!.id as string;
}
async function saves(profileId: string, daysAgo: number[], visibility: 'private' | 'public' = 'private') {
  for (const d of daysAgo) {
    await t.sql`INSERT INTO inspirations (profile_id, text, visibility, created_at) VALUES (${profileId}, ${MIXED}, ${visibility}, ${ago(d)})`;
  }
}
/* An active signal needs three pieces of evidence (a trigger refuses less),
   so each is born emerging, given three saves of distinct words (identical text counts once), then
   promoted. They are older than the window, so they change no save count. */
async function signalsFor(profileId: string, statuses: string[]) {
  for (const status of statuses) {
    const [signal] = await t.sql`INSERT INTO signals (profile_id, statement) VALUES (${profileId}, ${'작은 실험을 big plan보다 먼저 해요'}) RETURNING id`;
    if (status === 'emerging') continue;
    for (let i = 0; i < 3; i += 1) {
      const [old] = await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${profileId}, ${`${MIXED} #${signal!.id} ${i}`}, ${ago(60)}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence (profile_id, owner_profile_id, signal_id, inspiration_id) VALUES (${profileId}, ${profileId}, ${signal!.id}, ${old!.id})`;
    }
    await t.sql`UPDATE signals SET status = ${status} WHERE id = ${signal!.id}`;
  }
}

it('counts active people, three-signal holders, saves per week and spaces, and prints no words', async () => {
  const a = await person();
  const b = await person();
  const quiet = await person();
  const guest = await person({ guest: true });
  const agent = await person({ type: 'agent' });
  await saves(a, [1, 2, 3, 10, 20, 25]);
  await saves(b, [5], 'public');
  await saves(quiet, [45]);   // outside the window
  await saves(guest, [1, 2]); // a guest is not a student
  await saves(agent, [1]);    // nor is an agent
  await signalsFor(a, ['active', 'active', 'active', 'emerging']);
  await signalsFor(b, ['active', 'active', 'retired']);
  await t.sql`UPDATE profile_embedding_indexes SET active_space = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw',
    active_threshold_policy = 'embedding2.thresholds.v1' WHERE profile_id = ${a}`;
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id) VALUES ('옛 방 old room', 'code-1', ${a}) RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${a})`;

  const baseline = await readCohortBaseline(t.db, now);
  expect(baseline.activeProfiles).toBe(2);
  expect(baseline.withThreeActiveSignals).toBe(1);
  /* 7 saves over two people over 30/7 weeks; median of 6 and 1 is 3.5 */
  expect(baseline.savesPerWeek).toEqual({ mean: 0.82, median: 0.82, total: 7 });
  expect(baseline.embeddingSpaces).toEqual([
    { space: 'gemini-embedding-001', profiles: 1 },
    { space: 'waka.embedding.gemini-2.text-retrieval.v1.768.raw', profiles: 1 },
  ]);
  expect(baseline.publicFlaggedSaves).toBe(1);
  expect(baseline.kept).toEqual({ groups: 1, groupMembers: 1, signalShares: 0 });

  const report = renderCohortBaseline(baseline, now);
  expect(report).toContain('| Active human profiles (a save in 30 days, not guests) | 2 |');
  expect(report).not.toMatch(/서울|talk|작은|old room/);
});

it('reads an empty database as zeros, not as a failure', async () => {
  const baseline = await readCohortBaseline(t.db, now);
  expect(baseline).toMatchObject({ activeProfiles: 0, withThreeActiveSignals: 0, savesPerWeek: { mean: null, median: null, total: 0 }, embeddingSpaces: [] });
});

/* ── the mission measure (AGENTS.md, "What WAKA is for") ─────────────────── */

async function group(kind: 'cohort' | 'pod' | 'room', name: string, parent: string | null = null) {
  const [row] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id)
    VALUES (${name}, ${`code-${Math.random()}`}, ${kind}, ${parent}) RETURNING id`;
  return row!.id as string;
}
const seat = (groupId: string, profileId: string) => t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${profileId}, 'member')`;
const met = (podId: string, profileId: string, at: string) => t.sql`INSERT INTO pod_meetings (group_id, profile_id, met_at) VALUES (${podId}, ${profileId}, ${at})`;

it('mission: members, members in a pod, pods active lately, and members whose pod met on two days since the end', async () => {
  const cohort = await group('cohort', 'SNUTI 2027 서울 cohort');
  /* the week ended 30 days before `now` */
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${cohort}, '마지막 talk: Demo day', ${ago(31)}, ${ago(30)})`;
  const people = await Promise.all(Array.from({ length: 7 }, () => person()));
  for (const p of people) await seat(cohort, p);
  const podA = await group('pod', '팟 A', cohort);
  const podB = await group('pod', 'Pod B', cohort);
  for (const p of people.slice(0, 3)) await seat(podA, p);
  for (const p of people.slice(3, 5)) await seat(podB, p);
  /* pod A met on two days after the end (two people pressed for the first one) and lately */
  await met(podA, people[0]!, ago(20)); await met(podA, people[1]!, ago(20)); await met(podA, people[2]!, ago(5));
  /* pod B met twice on ONE day, and once before the week ended: not twice since */
  await met(podB, people[3]!, ago(25)); await met(podB, people[4]!, ago(25)); await met(podB, people[3]!, ago(40));
  /* another cohort's pod and an old room are not this cohort's */
  const other = await group('cohort', 'Other cohort');
  const strayPod = await group('pod', 'stray', other);
  await seat(strayPod, people[6]!); await met(strayPod, people[6]!, ago(3)); await met(strayPod, people[6]!, ago(10));
  await group('room', 'old room');

  const m = await readCohortMission(t.db as never, cohort, now);
  expect(m).toMatchObject({ found: true, members: 7, membersInPod: 5, podsActiveRecently: 1, membersWhosePodMetTwice: 3 });
  const printed = renderCohortMission(m, now);
  expect(printed).not.toContain('팟 A');
  expect(printed).not.toContain('Demo day');
});

it('mission: zeros before pods exist, and an unknown or non-cohort id says so', async () => {
  const cohort = await group('cohort', '빈 cohort');
  const p = await person(); await seat(cohort, p);
  expect(await readCohortMission(t.db as never, cohort, now)).toMatchObject({ found: true, endedAt: null, members: 1, membersInPod: 0, podsActiveRecently: 0, membersWhosePodMetTwice: 0 });
  const legacy = await group('room', 'room');
  expect((await readCohortMission(t.db as never, legacy, now)).found).toBe(false);
  expect(renderCohortMission(await readCohortMission(t.db as never, legacy, now), now)).toContain('No cohort with that id.');
});
