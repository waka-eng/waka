/**
 * Cohort tenancy is enforced by Postgres, not by a query someone remembered
 * to scope (plan rule 8): a save put in a cohort must be its owner's, its
 * owner must be a member, and a named moment must belong to that cohort.
 * Leaving the group takes the member's rows; deleting a save takes its row.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The subject is the schema's
 * own foreign keys, so rows are written straight in and the refusals come
 * from the database. Save text mixes Korean and English and must arrive
 * unchanged.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';

let t: TestDatabase;
const MIXED = '서울 talk에서: 작은 팀이 big company보다 빨리 배운다 🌱';

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`cohort-${Math.random()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'P') RETURNING id`;
  return profile!.id as string;
}
async function cohort(owner: string) {
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone)
    VALUES ('SNUTI 2027', ${`code-${Math.random()}`}, ${owner}, 'cohort', 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner}, 'owner')`;
  return group!.id as string;
}
async function moment(groupId: string) {
  const [row] = await t.sql`INSERT INTO group_moments (group_id, title, speaker, starts_at, ends_at)
    VALUES (${groupId}, '첫 talk', 'Host', '2027-01-24T01:00:00Z', '2027-01-24T02:00:00Z') RETURNING id`;
  return row!.id as string;
}
async function save(profileId: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profileId}, ${MIXED}) RETURNING id`;
  return row!.id as string;
}

it('keeps a member\'s own save under its own cohort\'s moment, words unchanged', async () => {
  const a = await person();
  const g = await cohort(a);
  const m = await moment(g);
  const s = await save(a);
  await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${g}, ${s}, ${a}, ${m})`;
  const [row] = await t.sql`SELECT i.text FROM group_inspirations gi JOIN inspirations i ON i.id = gi.inspiration_id WHERE gi.group_id = ${g}`;
  expect(row!.text).toBe(MIXED);
  const [kind] = await t.sql`SELECT kind FROM groups WHERE id = ${g}`;
  expect(kind!.kind).toBe('cohort');
});

it('refuses another person\'s save, a non-member\'s save, and another cohort\'s moment', async () => {
  const a = await person();
  const b = await person();
  const g = await cohort(a);
  const other = await cohort(b);
  const otherMoment = await moment(other);
  const bSave = await save(b);
  const aSave = await save(a);
  /* a names b's save as their own */
  await expect(t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${g}, ${bSave}, ${a})`)
    .rejects.toThrow(/group_inspirations_inspiration_fk/);
  /* b's own save, but b is not a member of g */
  await expect(t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${g}, ${bSave}, ${b})`)
    .rejects.toThrow(/group_inspirations_member_fk/);
  /* a's own save in a's cohort, under b's cohort's moment */
  await expect(t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${g}, ${aSave}, ${a}, ${otherMoment})`)
    .rejects.toThrow(/group_inspirations_moment_fk/);
});

it('leaving takes the member\'s rows; deleting the save takes its row; a moment with saves is not deleted', async () => {
  const a = await person();
  const b = await person();
  const g = await cohort(a);
  const m = await moment(g);
  await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${g}, ${b})`;
  const bSave = await save(b);
  const aSave = await save(a);
  await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${g}, ${bSave}, ${b}, ${m})`;
  await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${g}, ${aSave}, ${a})`;

  await expect(t.sql`DELETE FROM group_moments WHERE id = ${m}`).rejects.toThrow(/group_inspirations_moment_fk/);

  await t.sql`DELETE FROM group_members WHERE group_id = ${g} AND profile_id = ${b}`;
  expect(await t.sql`SELECT 1 FROM group_inspirations WHERE profile_id = ${b}`).toHaveLength(0);

  await t.sql`DELETE FROM inspirations WHERE id = ${aSave}`;
  expect(await t.sql`SELECT 1 FROM group_inspirations WHERE group_id = ${g}`).toHaveLength(0);
});

it('a kept room-era row reads as a room, and a moment must end after it starts', async () => {
  const a = await person();
  const [legacy] = await t.sql`INSERT INTO groups (name, join_code) VALUES ('old', ${`code-${Math.random()}`}) RETURNING kind`;
  expect(legacy!.kind).toBe('room');
  const g = await cohort(a);
  await expect(t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at)
    VALUES (${g}, 'x', '2027-01-24T02:00:00Z', '2027-01-24T01:00:00Z')`).rejects.toThrow(/group_moments_window/);
});
