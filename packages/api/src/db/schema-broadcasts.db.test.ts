/**
 * Schema invariants for `broadcast_lists`, `broadcast_items`,
 * `broadcast_item_saves`, `broadcast_list_reads`, and `account_activity_days`
 * (goal `broadcast-lists`, Phase 1).
 *
 * Specifically proves the two column-list `ON DELETE SET NULL` constraints:
 * - Deleting a talk moment nulls ONLY `group_moment_id` — never `group_id` —
 *   so a cohort list can never silently become global.
 * - Deleting a cohort group cascades the cohort list — never turns it global.
 * - Deleting a saved inspiration nulls ONLY `inspiration_id` on
 *   `broadcast_item_saves` — keeping `profile_id` and `times` intact.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { activityDayFor } from '../lib/session.js';

let t: TestDatabase;

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`bl-${Math.random()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'P') RETURNING id`;
  return { accountId: account!.id as string, profileId: profile!.id as string };
}

async function cohort(ownerProfileId: string) {
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone)
    VALUES ('SNUTI 2027', ${`code-${Math.random()}`}, ${ownerProfileId}, 'cohort', 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${ownerProfileId}, 'owner')`;
  return group!.id as string;
}

async function moment(groupId: string) {
  const [row] = await t.sql`INSERT INTO group_moments (group_id, title, speaker, starts_at, ends_at)
    VALUES (${groupId}, 'Opening talk', 'Host', '2027-01-24T01:00:00Z', '2027-01-24T02:00:00Z') RETURNING id`;
  return row!.id as string;
}

it('deleting a moment nulls only group_moment_id and never turns a cohort list global', async () => {
  const owner = await person();
  const groupId = await cohort(owner.profileId);
  const momentId = await moment(groupId);
  const [list] = await t.sql`
    INSERT INTO broadcast_lists (audience, group_id, group_moment_id, created_by_profile_id, title, status, published_at)
    VALUES ('cohort', ${groupId}, ${momentId}, ${owner.profileId}, 'Talk picks', 'published', now())
    RETURNING id`;

  await t.sql`DELETE FROM group_moments WHERE id = ${momentId}`;

  const [after] = await t.sql`SELECT audience, group_id, group_moment_id FROM broadcast_lists WHERE id = ${list!.id}`;
  expect(after).toEqual({ audience: 'cohort', group_id: groupId, group_moment_id: null });
});

it('deleting a group cascades its cohort list and never leaves it global', async () => {
  const owner = await person();
  const groupId = await cohort(owner.profileId);
  const [list] = await t.sql`
    INSERT INTO broadcast_lists (audience, group_id, created_by_profile_id, title, status, published_at)
    VALUES ('cohort', ${groupId}, ${owner.profileId}, 'Cohort picks', 'published', now())
    RETURNING id`;

  await t.sql`DELETE FROM groups WHERE id = ${groupId}`;

  const rows = await t.sql`SELECT id, audience, group_id FROM broadcast_lists WHERE id = ${list!.id}`;
  expect(rows).toHaveLength(0);
});

it('refuses mismatched audience and group_id combinations', async () => {
  const owner = await person();
  const groupId = await cohort(owner.profileId);

  await expect(t.sql`
    INSERT INTO broadcast_lists (audience, group_id, title)
    VALUES ('everyone', ${groupId}, 'Bad global list')
  `).rejects.toThrow();

  await expect(t.sql`
    INSERT INTO broadcast_lists (audience, group_id, title)
    VALUES ('cohort', NULL, 'Bad cohort list')
  `).rejects.toThrow();
});

it('deleting a saved inspiration nulls only inspiration_id on broadcast_item_saves', async () => {
  const user = await person();
  const [list] = await t.sql`
    INSERT INTO broadcast_lists (audience, title, status, published_at)
    VALUES ('everyone', 'Global picks', 'published', now())
    RETURNING id`;
  const [item] = await t.sql`
    INSERT INTO broadcast_items (list_id, position, kind, body)
    VALUES (${list!.id}, 0, 'text', 'Keep what stayed.')
    RETURNING id`;
  const [insp] = await t.sql`
    INSERT INTO inspirations (profile_id, text, arrived_via)
    VALUES (${user.profileId}, 'Keep what stayed.', 'list')
    RETURNING id`;
  await t.sql`
    INSERT INTO broadcast_item_saves (profile_id, item_id, inspiration_id, item_revision, times)
    VALUES (${user.profileId}, ${item!.id}, ${insp!.id}, 1, 2)`;

  await t.sql`DELETE FROM inspirations WHERE id = ${insp!.id}`;

  const [after] = await t.sql`
    SELECT profile_id, item_id, inspiration_id, times FROM broadcast_item_saves
    WHERE profile_id = ${user.profileId} AND item_id = ${item!.id}`;
  expect(after).toEqual({ profile_id: user.profileId, item_id: item!.id, inspiration_id: null, times: 2 });
});

it('formats activityDayFor consistently in Asia/Seoul', () => {
  // 2026-12-28T16:30:00Z is 2026-12-29 01:30:00 in Asia/Seoul (UTC+9)
  expect(activityDayFor(new Date('2026-12-28T16:30:00Z'))).toBe('2026-12-29');
  expect(activityDayFor(new Date('2026-12-28T14:59:59Z'))).toBe('2026-12-28');
});
