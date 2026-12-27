/**
 * The weekly "that's me" reading against real Postgres: verdicts in the
 * week, the question's asks, answers and holds, the holdout arm's following
 * saves, and days to a new account's first "true".
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `feedback`, `save_reactions`, `inspirations`, `attachments`, `profiles` and `accounts`,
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
  expect(week.verdicts).toEqual([{ targetType: 'top_of_mind_entry', true: 2, partly: 1, notTrue: 1, profiles: 2, knew: 0, new: 0 }]);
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

it("pairs each no with a yes the same person kept of the same kind, near in time", async () => {
  const a = await person(-60);
  const b = await person(-60);
  const verdict = (who: string, value: string, day: number, type = 'principle') => t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, created_at)
    VALUES (${who}, ${type}, gen_random_uuid(), ${value}, ${at(day)})`;
  await verdict(a, 'not_true', 2); await verdict(a, 'true', -5);   // paired: a yes a week before
  await verdict(a, 'not_true', 3); // also paired, by the same yes
  await verdict(b, 'not_true', 4); await verdict(b, 'true', -30, 'top_of_mind_entry'); // only another kind's yes, and far: not paired
  await verdict(b, 'not_true', 5, 'top_of_mind_entry'); await verdict(b, 'true', 25, 'top_of_mind_entry'); // 20 days on: too far
  const harvest = (who: string, status: string, day: number) => t.sql`INSERT INTO harvest_candidates (profile_id, status, reason, decided_at, created_at)
    VALUES (${who}, ${status}, ${status === 'declined' ? 'not_mine' : null}, ${at(day)}, ${at(day)})`;
  await harvest(a, 'declined', 1); await harvest(a, 'kept', 6);
  await harvest(b, 'declined', 1); await harvest(a, 'declined', 20); // the week's end is day 7
  await t.sql`INSERT INTO signals (profile_id, statement, status, dismissed_at) VALUES (${b}, 's', 'retired', ${at(2)})`;
  await verdict(b, 'true', 3, 'signal');

  const week = await readSeenWeek(t.db, new Date(from), new Date(to));
  expect(week.nos).toEqual([
    { kind: 'harvest line', nos: 2, paired: 1, profiles: 2 },
    { kind: 'signal', nos: 1, paired: 1, profiles: 1 },
    { kind: 'verdict on principle', nos: 3, paired: 2, profiles: 2 },
    { kind: 'verdict on top_of_mind_entry', nos: 1, paired: 0, profiles: 1 },
  ]);
  const report = renderSeenReport(week);
  expect(report).toContain('| verdict on principle | 3 | 2 | 2 |');
  expect(report).toContain("## The no's, beside a kept yes");
});

it('counts the week\'s saves by what arrived, and the share from outside WAKA', async () => {
  const a = await person(-60);
  const b = await person(-60);
  const attach = (id: string, who: string, type: string) => t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url)
    VALUES (${who}, ${id}, ${type}, 'https://example.test/x')`;
  await save(a, 1); await save(b, 2);                                        // words
  await attach(await save(a, 3), a, 'image');                               // screenshot
  const shared = await save(b, 3);
  await attach(shared, b, 'link');                                          // link
  await t.sql`UPDATE inspirations SET arrived_via = 'share' WHERE id = ${shared}`;
  const chat = await save(a, 4);
  await t.sql`UPDATE inspirations SET text = ${'Should I take it?\n\n> It depends.'} WHERE id = ${chat}`;
  await attach(chat, a, 'link');                                            // a quoted reply wins over its link
  await t.sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${b}, 'seen', 'agent', ${at(5)})`;
  await save(a, 20);                                                        // after the week

  const week = await readSeenWeek(t.db, new Date(from), new Date(to));
  expect(week.arrivals).toEqual([
    { shape: 'agent', saves: 1, profiles: 1 },
    { shape: 'ai chat', saves: 1, profiles: 1 },
    { shape: 'screenshot', saves: 1, profiles: 1 },
    { shape: 'link', saves: 1, profiles: 1 },
    { shape: 'words', saves: 2, profiles: 2 },
  ]);
  const report = renderSeenReport(week);
  expect(report).toContain('From outside WAKA (an AI chat, a screenshot, a link, a file): 3 of 6 (50%).');
  expect(report).toContain('| ai chat | 1 | 1 |');
  expect(week.doors).toEqual([{ door: 'share', saves: 1 }, { door: 'typed in WAKA, or not recorded', saves: 5 }]);
  expect(report).toContain('| share | 1 |');
  expect(report).not.toContain('It depends');
});

it('with a group, reads only that group\'s members, and counts "I knew this" and "I hadn\'t seen this" by what they were about', async () => {
  const inside = await person(-40);
  const outside = await person(-40);
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id) VALUES ('코호트 cohort', ${`seen-${Math.random()}`}, ${inside}) RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${inside})`;
  for (const who of [inside, outside]) {
    await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, created_at)
      VALUES (${who}, 'top_of_mind_entry', gen_random_uuid(), 'true', ${at(3)})`;
    await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${who}, '서울 talk에서 들은 한 줄', ${at(2)})`;
  }
  /* The second answer under a True or a Partly on a principle (goal
     principles-find-people, phase 3): one new, one known, one unanswered. */
  for (const [value, novelty] of [['true', 'new'], ['partly', 'knew'], ['true', null], ['not_true', null]] as const) {
    await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, novelty, created_at)
      VALUES (${inside}, 'principle', gen_random_uuid(), ${value}, ${novelty}, ${at(4)})`;
  }
  await t.sql`INSERT INTO feedback (profile_id, target_type, target_id, value, novelty, created_at)
    VALUES (${outside}, 'principle', gen_random_uuid(), 'true', 'new', ${at(4)})`;
  const all = await readSeenWeek(t.db, new Date(from), new Date(to));
  const cohort = await readSeenWeek(t.db, new Date(from), new Date(to), { groupId: group!.id as string });
  expect(all.verdicts.find((row) => row.targetType === 'top_of_mind_entry')).toMatchObject({ true: 2, profiles: 2 });
  expect(all.verdicts.find((row) => row.targetType === 'principle')).toMatchObject({ true: 3, partly: 1, notTrue: 1, knew: 1, new: 2 });
  expect(cohort.verdicts).toEqual([
    { targetType: 'principle', true: 2, partly: 1, notTrue: 1, profiles: 1, knew: 1, new: 1 },
    { targetType: 'top_of_mind_entry', true: 1, partly: 0, notTrue: 0, profiles: 1, knew: 0, new: 0 },
  ]);
  expect(cohort.arrivals).toEqual([{ shape: 'words', saves: 1, profiles: 1 }]);
  const report = renderSeenReport(cohort);
  expect(report).toContain('| About | I knew this | I hadn\'t seen this | Said neither |');
  expect(report).toContain('| principle | 1 | 1 | 1 |');
  expect(report).toContain('| top_of_mind_entry | 0 | 0 | 1 |');
  expect(report).not.toContain('not recorded yet');
  expect(report).not.toMatch(/서울|talk/);
});
