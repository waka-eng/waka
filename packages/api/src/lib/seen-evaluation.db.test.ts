/**
 * The weekly "that's me" reading against real Postgres: verdicts in the
 * week, the question's asks, answers and holds, the holdout arm's following
 * saves, and days to a new account's first "true".
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `feedback`, `save_reactions`, `inspirations`, `profiles` and `accounts`,
 * and the SQL is what is under test, so rows are written straight in.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readSeenWeek, renderSeenReport } from './seen-evaluation.js';

let t: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;
const to = new Date(Date.now() - 10 * DAY);
const from = new Date(to.getTime() - 7 * DAY);
const at = (daysAfterFrom: number) => new Date(from.getTime() + daysAfterFrom * DAY).toISOString();

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person(createdDaysAfterFrom: number) {
  const [account] = await t.sql`INSERT INTO accounts (email, created_at) VALUES (${`seen-${Math.random()}@example.test`}, ${at(createdDaysAfterFrom)}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'P') RETURNING id`;
  return profile!.id as string;
}
async function save(profileId: string, day: number) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${profileId}, 'x', ${at(day)}) RETURNING id`;
  return row!.id as string;
}

it('reads the week: verdicts, the question and its holdout, and the first "true"', async () => {
  const a = await person(0.5);
  const b = await person(-40);
  for (const [value, day, who] of [['true', 3, a], ['true', 4, b], ['not_true', 4, b], ['partly', 5, b], ['true', 9, b]] as const) {
    await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, created_at)
      VALUES (${who}, 'top_of_mind_entry', gen_random_uuid(), ${value}, ${at(day)})`;
  }
  const asked = await save(a, 1);
  const held = await save(a, 2);
  await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, question, options, answered_at, created_at)
    VALUES (${a}, ${asked}, 'l', 'q?', ARRAY['one','two'], ${at(1.1)}, ${at(1)})`;
  await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, ask_withheld, created_at)
    VALUES (${a}, ${held}, 'l', 'holdout', ${at(2)})`;
  await save(a, 2.5); await save(a, 3); // two saves after both

  const week = await readSeenWeek(t.db, new Date(from), new Date(to));
  expect(week.verdicts).toEqual([{ targetType: 'top_of_mind_entry', true: 2, partly: 1, notTrue: 1, profiles: 2 }]);
  expect(week.question).toMatchObject({ reactions: 2, asked: 1, answered: 1, withheld: { holdout: 1 } });
  /* after the asked save (day 1): days 2, 2.5, 3; after the held one (day 2): 2.5, 3 */
  expect(week.question.followingSaves).toEqual({ heldOut: 2, asked: 3, heldOutReactions: 1, askedReactions: 1 });
  /* b started 40 days before the week, outside the four weeks counted; a
     started half a day in and said "true" on day 3. */
  expect(week.firstTrue).toEqual({ accountsStarted: 1, reachedTrue: 1, medianDays: 2.5 });

  const report = renderSeenReport(week);
  expect(report).toContain('| top_of_mind_entry | 2 | 1 | 1 | 25% | 2 |');
  expect(report).not.toContain('q?');
});
