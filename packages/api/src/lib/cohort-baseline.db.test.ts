/**
 * The cohort baseline against real Postgres: who counts as active, who holds
 * three active signals, saves per week, the embedding space, the room-era
 * `public` flag and the kept group rows.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `profiles`, `accounts`, `inspirations`, `signals`,
 * `profile_embedding_indexes`, `groups`, `group_members` and
 * `signal_shares`; the SQL is what is under test, so rows are written
 * straight in. Saves mix Korean and English, and the report must print none
 * of their words.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readCohortBaseline, renderCohortBaseline } from './cohort-baseline.js';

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
