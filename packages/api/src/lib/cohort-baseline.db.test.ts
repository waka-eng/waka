/**
 * The cohort baseline against real Postgres: who counts as active, who holds
 * three active signals, saves per week, the embedding space, the room-era
 * `public` flag and the kept group rows.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `profiles`, `accounts`, `inspirations`, `signals`,
 * `profile_embedding_indexes`, `groups`, `group_members` and
 * `signal_shares`, and for the mission measure `group_moments`,
 * `pod_meetings` and `group_inspirations`, and for the moments after a save
 * `save_moments` and `save_reactions`; the SQL is what is under test, so rows are written
 * straight in. Saves mix Korean and English, and the report must print none
 * of their words.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { MOMENT_FLOOR, readCohortBaseline, readCohortMission, readSaveMoments, renderCohortBaseline, renderCohortMission, renderSaveMoments } from './cohort-baseline.js';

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

/* A save with the moment it came to stored for it (`save_moments`), as
   `lib/save-moment.ts` writes it. `null`: a line from before moments were
   kept, with nothing stored; `undefined`: no line and no moment at all.
   `line: false`: a moment with no line (the call failed, or its line was
   refused): counted like any other. */
async function momentSave(profileId: string, daysAgo: number, moment?: { outcome: string; linkedId?: string; kept?: true; shownAt?: string; openedAt?: string } | null, opts: { line?: boolean } = {}) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${profileId}, ${`${MIXED} ${Math.random()}`}, ${ago(daysAgo)}) RETURNING id`;
  if (moment !== undefined && opts.line !== false) await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line) VALUES (${profileId}, ${row!.id}, '작은 팀 small team')`;
  if (moment) await t.sql`INSERT INTO save_moments (profile_id, inspiration_id, outcome, linked_id, kept, shown_at, opened_at)
    VALUES (${profileId}, ${row!.id}, ${moment.outcome}, ${moment.linkedId ?? null}, ${moment.kept ?? false}, ${moment.shownAt ?? null}, ${moment.openedAt ?? null})`;
  return row!.id as string;
}

it('counts, per person, saves around their first link, each outcome, and links shown and opened', async () => {
  const a = await person(), b = await person(), guest = await person({ guest: true });
  /* a: two saves in the week before the first link, three in the week after,
     one long before and one long after. */
  /* The first of its kind had no line (its call failed): it is counted, and
     its promise is the one kept below. */
  const promised = await momentSave(a, 40, { outcome: 'first_of_kind', shownAt: ago(40) }, { line: false });
  await momentSave(a, 24, { outcome: 'none' }, { line: false });
  await momentSave(a, 22);
  const first = await momentSave(a, 20, { outcome: 'link_only', linkedId: promised, shownAt: ago(20), kept: true });
  await momentSave(a, 19, { outcome: 'link_with_why', linkedId: first, shownAt: ago(19), openedAt: ago(19) });
  await momentSave(a, 16, { outcome: 'link_with_why', linkedId: first });
  await momentSave(a, 14, null);
  await momentSave(a, 2, { outcome: 'first_of_kind' });
  /* b: never a link; its first link is yet to come. */
  await momentSave(b, 3, { outcome: 'first_of_kind', shownAt: ago(3) });
  await momentSave(guest, 3, { outcome: 'link_only', shownAt: ago(3) });

  const moments = await readSaveMoments(t.db as never, now);
  expect(moments.people).toBe(2);
  expect(moments.perPerson).toEqual([
    { saves: 8, savesBeforeFirstLink: 2, savesAfterFirstLink: 3, afterComplete: true,
      outcomes: { linkWithWhy: 2, linkOnly: 1, firstOfKind: 2, none: 1, unrecorded: 2 }, shownLinks: 2, openedLinks: 1, promisesKept: 1 },
    { saves: 1, savesBeforeFirstLink: null, savesAfterFirstLink: null, afterComplete: null,
      outcomes: { linkWithWhy: 0, linkOnly: 0, firstOfKind: 1, none: 0, unrecorded: 0 }, shownLinks: 0, openedLinks: 0, promisesKept: 0 },
  ]);
  expect(moments.total).toMatchObject({ saves: 9, peopleWithFirstLink: 1, savesBeforeFirstLink: 2, savesAfterFirstLink: 3, shownLinks: 2, openedLinks: 1 });
  /* Read three days after the first link: the week after is still running. */
  const early = await readSaveMoments(t.db as never, new Date(now.getTime() - 17 * DAY));
  expect(early.perPerson[0]).toMatchObject({ saves: 5, savesAfterFirstLink: 1, afterComplete: false });

  const report = renderSaveMoments(moments, now);
  expect(report).toContain('| A person | 8 | 2 | 3 | 2 | 1 | 2 | 1 | 2 | 2 | 1 | 1 |');
  expect(report).toContain('| All | 9 | 2 | 3 |');
  for (const secret of [a, b, first, promised, '서울', 'small team']) expect(report).not.toContain(secret);
  expect(JSON.stringify(moments)).not.toContain(first);
  expect(JSON.stringify(moments)).not.toContain(promised);
});

it('for one cohort: sums only, and nothing at all under the floor', async () => {
  const cohort = await group('cohort', 'SNUTI 2027 서울 cohort');
  const members: string[] = [];
  for (let i = 0; i < MOMENT_FLOOR; i += 1) {
    const member = await person();
    members.push(member);
    if (i < MOMENT_FLOOR - 1) await seat(cohort, member);
    await momentSave(member, 10, { outcome: 'link_only', shownAt: ago(10), ...(i === 0 ? { openedAt: ago(10) } : {}) });
    await momentSave(member, 8, { outcome: 'first_of_kind' });
  }
  const outsider = await person();
  await momentSave(outsider, 5, { outcome: 'link_with_why' });

  const few = await readSaveMoments(t.db as never, now, { groupId: cohort });
  expect(few).toMatchObject({ belowFloor: true, people: 0, perPerson: [] });
  expect(few.total).toMatchObject({ saves: 0, shownLinks: 0, openedLinks: 0 });
  expect(renderSaveMoments(few, now)).toContain(`Fewer than ${MOMENT_FLOOR} members have saved`);
  expect(renderSaveMoments(few, now)).not.toContain('|');

  await seat(cohort, members[MOMENT_FLOOR - 1]!);
  const enough = await readSaveMoments(t.db as never, now, { groupId: cohort });
  expect(enough).toMatchObject({ belowFloor: false, people: MOMENT_FLOOR, perPerson: [] });
  expect(enough.total).toMatchObject({ saves: MOMENT_FLOOR * 2, peopleWithFirstLink: MOMENT_FLOOR, savesAfterFirstLink: MOMENT_FLOOR, shownLinks: MOMENT_FLOOR, openedLinks: 1,
    outcomes: { linkWithWhy: 0, linkOnly: MOMENT_FLOOR, firstOfKind: MOMENT_FLOOR, none: 0, unrecorded: 0 } });
  const report = renderSaveMoments(enough, now);
  expect(report).not.toContain('A person');
  expect(report).not.toContain(cohort);
});
