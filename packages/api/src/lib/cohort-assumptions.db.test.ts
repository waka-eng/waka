/**
 * What has to be true, counted, against real Postgres (goal
 * `the-week-comes-home`, "What has to be true").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read is SQL over
 * `week_readings` and `tonight_lines`, and for all four assumptions in one
 * place (`readAssumptions`) over `group_consents`, `group_placement_events`,
 * `who_else_first_shown`, `group_tallies`, `inspirations` (counted, never
 * read), `pod_meetings`, `pod_steps` and `group_read_ledger`; the SQL is what is under test, so
 * rows are written straight in. Readings and saves mix Korean and English,
 * and the result must carry no word of them, no person and no id, and no
 * count of fewer than five people.
 */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { ASSUMPTION_FLOOR, readAssumptions, readReadingAccuracy, renderAssumptions } from './cohort-assumptions.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`a-${Math.random()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', '민지 Kim') RETURNING id`;
  return profile!.id as string;
}
async function cohort(name: string) {
  const [row] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES (${name}, ${`code-${Math.random()}`}, 'cohort') RETURNING id`;
  return row!.id as string;
}
const seat = (groupId: string, profileId: string) => t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${profileId}, 'member')`;
const BODY = '작은 팀이 big company보다 빨리 배운다고 믿는 사람';
async function week(groupId: string, profileId: string, saves: number, locale: string | null, verdict: string | null, novelty: string | null = null) {
  const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${profileId}, '당도계 sweetness meter') RETURNING id`;
  await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, locale, verdict, novelty, written_at)
    VALUES (${groupId}, ${profileId}, ${BODY}, ${[save!.id]}, ${saves}, ${locale}, ${verdict}, ${novelty}, now() - (random() * interval '1 hour'))`;
}
async function tonight(groupId: string, profileId: string, evening: string, read: number, locale: string, body: string | null, verdict: string | null) {
  const trace = { rule: 'tonight-2', writer: 'recording', read: Array.from({ length: read }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`), refused: [] };
  await t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, trace, locale, verdict) VALUES (${groupId}, ${profileId}, ${evening}, ${body}, ${JSON.stringify(trace)}::jsonb, ${locale}, ${verdict})`;
}

it('True or Partly by the saves a reading was written from and by language, and "had not seen"', async () => {
  const snuti = await cohort('SNUTI 2027'), other = await cohort('다른 기수');
  const [a, b, c] = [await person(), await person(), await person()];
  for (const p of [a, b, c]) await seat(snuti, p);
  await seat(other, a);
  await week(snuti, a, 3, 'ko-KR', 'true', 'new');
  await week(snuti, a, 4, 'ko-KR', 'not_true');
  await week(snuti, b, 5, 'ko-KR', 'partly', 'knew');
  await week(snuti, b, 9, 'en-US', null);
  await week(snuti, c, 24, 'en-US', 'true', 'new');
  await week(snuti, c, 15, null, 'true', 'knew');
  await week(other, a, 3, 'ko-KR', 'true', 'new');
  await tonight(snuti, a, '2027-01-20', 6, 'ko-KR', '오늘은 당도계 얘기가 남았네요', 'partly');
  await tonight(snuti, b, '2027-01-20', 2, 'ko-KR', 'Short one', null);
  await tonight(snuti, c, '2027-01-20', 12, 'en-US', null, null);

  const rows = await readReadingAccuracy(t.db, snuti);
  const count = (row: (typeof rows)[number]) => [row.written, row.answered, row.trueOrPartly, row.notTrue, row.hadNotSeen];
  const of = (kind: string, bucket: string, locale: string) => { const row = rows.find((r) => r.kind === kind && r.bucket === bucket && r.locale === locale); return row ? count(row) : null; };
  expect(of('week', '3-4', 'ko-KR')).toEqual([2, 2, 1, 1, 1]);
  expect(of('week', '5-7', 'ko-KR')).toEqual([1, 1, 1, 0, 0]);
  expect(of('week', '8-14', 'en-US')).toEqual([1, 0, 0, 0, 0]);
  expect(of('week', '15+', 'en-US')).toEqual([1, 1, 1, 0, 1]);
  expect(of('week', '15+', 'unknown')).toEqual([1, 1, 1, 0, 0]);
  expect(of('tonight', '5-7', 'ko-KR')).toEqual([1, 1, 1, 0, 0]);
  expect(of('tonight', 'under-3', 'ko-KR')).toEqual([1, 0, 0, 0, 0]);
  /* an evening that stayed silent is not a reading */
  expect(of('tonight', '8-14', 'en-US')).toBeNull();
  expect(rows).toHaveLength(7);
  /* counts only: no person, no word */
  const printed = JSON.stringify(rows);
  for (const secret of [a, b, c, '당도계', 'big company', '민지']) expect(printed).not.toContain(secret);
});

it('an empty cohort, an unknown id and a pod read as nothing', async () => {
  const snuti = await cohort('SNUTI 2027');
  const [pod] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('팟', ${`code-${Math.random()}`}, 'pod', ${snuti}) RETURNING id`;
  expect(await readReadingAccuracy(t.db, snuti)).toEqual([]);
  expect(await readReadingAccuracy(t.db, pod!.id)).toEqual([]);
  expect(await readReadingAccuracy(t.db, '00000000-0000-4000-8000-000000000000')).toEqual([]);
});

/* ── all four, in one place (`cohort-baseline.ts --assumptions`) ─────────── */

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2027-02-01T00:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const WORDS = '비밀 secret: 당도계 sweetness meter';
async function student(groupId: string, opts: { joined?: number; left?: number } = {}) {
  const id = await person();
  await seat(groupId, id);
  await t.sql`INSERT INTO group_consents (group_id, profile_id, notice_version, locale, accepted_at, withdrawn_at)
    VALUES (${groupId}, ${id}, 'v1', 'ko-KR', ${ago(opts.joined ?? 10)}, ${opts.left === undefined ? null : ago(opts.left)})`;
  return id;
}
async function made(profileId: string, days: number) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${profileId}, ${WORDS}, ${ago(days)}) RETURNING id`;
  return row!.id as string;
}
const event = (groupId: string, profileId: string, inspirationId: string, act: 'put_in' | 'taken_out', days: number, cause = 'chosen') =>
  t.sql`INSERT INTO group_placement_events (group_id, profile_id, acted_by_profile_id, inspiration_id, act, cause, notice_version, at)
    VALUES (${groupId}, ${profileId}, ${profileId}, ${inspirationId}, ${act}, ${cause}, 'v1', ${ago(days)})`;

/** The save the `week` helper writes under each reading is dated by the clock; put it before any cohort here, so these counts do not move with the day the test runs. */
const beforeTheCohort = () => t.sql`UPDATE inspirations SET created_at = '2000-01-01T00:00:00Z' WHERE text = '당도계 sweetness meter'`;

it('all four assumptions for one cohort: counts only, and no count of fewer than five people', async () => {
  const snuti = await cohort('SNUTI 2027 서울'), other = await cohort('다른 기수');
  const organizer = await person();
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${snuti}, ${organizer}, 'owner')`;
  await made(organizer, 5); // the organizer is not a student

  /* five who share: two saves before they first see who else (one put in), two after (both put in) */
  const sharers: string[] = [];
  const savesOf = new Map<string, string[]>();
  for (let i = 0; i < 5; i += 1) {
    const p = await student(snuti);
    sharers.push(p);
    await made(p, 20); // before the cohort: not a save of the week
    const [a, , c, d] = [await made(p, 8), await made(p, 7), await made(p, 5), await made(p, 4)];
    await event(snuti, p, a!, 'put_in', 8);
    await t.sql`INSERT INTO who_else_first_shown (group_id, profile_id, shown_at) VALUES (${snuti}, ${p}, ${ago(6)})`;
    await event(snuti, p, c!, 'put_in', 5);
    await event(snuti, p, d!, 'put_in', 4);
    savesOf.set(p, [a!, c!, d!]);
    await week(snuti, p, 3, 'ko-KR', i < 3 ? 'true' : 'not_true');
  }
  /* one takes a save out by choice; one deletes a save that was in */
  await event(snuti, sharers[0]!, savesOf.get(sharers[0]!)![0]!, 'taken_out', 3);
  await event(snuti, sharers[1]!, savesOf.get(sharers[1]!)![2]!, 'taken_out', 3, 'save_deleted');
  await t.sql`DELETE FROM inspirations WHERE id = ${savesOf.get(sharers[1]!)![2]!}`;
  /* the same person's sharing in another cohort is another cohort's */
  await student(other);
  await seat(other, sharers[0]!);
  await event(other, sharers[0]!, savesOf.get(sharers[0]!)![1]!, 'put_in', 2);

  /* five who save and share nothing; the last of them left on day 1, and what they saved after is not the cohort's */
  const quiet: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const p = await student(snuti, i === 4 ? { left: 1 } : {});
    quiet.push(p);
    await made(p, 9); await made(p, 8);
  }
  await t.sql`DELETE FROM group_members WHERE group_id = ${snuti} AND profile_id = ${quiet[4]!}`;
  await t.sql`INSERT INTO inspirations (profile_id, text, created_at) VALUES (${quiet[4]!}, ${WORDS}, ${ago(0.5)})`;
  /* one reading by one student alone: a row that would point at them */
  await week(snuti, quiet[0]!, 24, 'en-US', 'true', 'new');

  await t.sql`INSERT INTO group_tallies (group_id, kind, count) VALUES (${snuti}, 'declined', 7), (${snuti}, 'erased', 2), (${other}, 'declined', 40)`;

  /* two pods: five who met on two days, three who met once and made something */
  const pod = async (members: string[]) => {
    const [row] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('팟 pod', ${`code-${Math.random()}`}, 'pod', ${snuti}) RETURNING id`;
    for (const m of members) await seat(row!.id as string, m);
    return row!.id as string;
  };
  const big = await pod(sharers), small = await pod(quiet.slice(0, 3));
  await t.sql`INSERT INTO pod_meetings (group_id, profile_id, met_at, how) VALUES
    (${big}, ${sharers[0]!}, ${ago(3)}, 'in_person'), (${big}, ${sharers[1]!}, ${ago(3)}, 'in_person'),
    (${big}, ${sharers[0]!}, ${ago(2)}, 'online'), (${small}, ${quiet[0]!}, ${ago(2)}, NULL)`;
  await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids, answer) VALUES (${small}, '같이 당도계 만들기', ${[savesOf.get(sharers[0]!)![0]!]}, 'done')`;

  /* the read ledger: the organizer read the roster (nine students, on two days); one student read two classmates' names */
  const seated = [...sharers, ...quiet.slice(0, 4)];
  for (const day of [1, 0]) for (const p of seated) {
    await t.sql`INSERT INTO group_read_ledger (group_id, read_profile_id, reader_profile_id, reader_seat, door, day, at)
      VALUES (${snuti}, ${p}, ${organizer}, 'organizer', 'roster', (now() AT TIME ZONE 'UTC')::date - ${day}::int, ${ago(day)})`;
  }
  for (const p of sharers.slice(1, 3)) await t.sql`INSERT INTO group_read_ledger (group_id, read_profile_id, reader_profile_id, reader_seat, door) VALUES (${snuti}, ${p}, ${sharers[0]!}, 'member', 'people')`;
  await t.sql`INSERT INTO group_read_ledger (group_id, read_profile_id, reader_profile_id, reader_seat, door) VALUES (${other}, ${sharers[0]!}, ${seated[5]!}, 'member', 'people')`;

  await beforeTheCohort();
  const read = await readAssumptions(t.db, snuti);
  expect(read).toMatchObject({ found: true, belowFloor: false });
  /* 1: the row five students stand in is shown; the row of one is held back */
  expect(read.readings).toEqual({ rows: [{ kind: 'week', bucket: '3-4', locale: 'ko-KR', written: 5, answered: 5, trueOrPartly: 3, notTrue: 2, hadNotSeen: 0 }], heldBackRows: 1 });
  /* 2 */
  expect(read.sharing).toEqual({
    students: 10,
    byShare: { noSaves: 0, none: 5, underHalf: 0, halfOrMore: 5 },
    saves: 5 * 4 + 5 * 2, putIn: 15, stillIn: 13, takenOutByChoice: 1, takenOutByLeaving: 0, takenOutByDeleting: 1,
    /* one student took one out: a count of one is not printed */
    studentsWhoTookOut: null,
    studentsShownWhoElse: 5,
    aroundFirstWhoElse: { students: 5, savesBefore: 10, putInBefore: 5, savesAfter: 10, putInAfter: 10 },
    consent: { accepted: 10, withdrawn: null, declinedPresses: 7, erased: null },
  });
  /* 3: the pod of three that made something is fewer than five people */
  expect(read.lasting).toEqual({ pods: 2, membersInPods: 8, podsMetTwice: 1, podsMadeSomething: null, meetingDays: { inPerson: 1, online: 1, notSaid: 1 } });

  /* 4: the report (nine seated students), and the ledger by door; the door two people were read through is held back */
  expect(read.paying!.report).toMatchObject({ found: true, belowFloor: false, students: 9,
    figures: { saved: 9, putInCohort: 0, givenReading: null, answeredReading: null, inPod: null } });
  expect(read.paying!.ledger).toEqual([
    { door: 'roster', readBy: 'organizer', peopleRead: 9, lines: 18 },
    { door: 'people', readBy: 'member', peopleRead: null, lines: null },
  ]);

  const printed = renderAssumptions(read, NOW);
  expect(printed).toContain('| roster | the organizer | 9 | 18 |');
  expect(printed).toContain('| people | a member | fewer than 5 | — |');
  expect(printed).toContain('| Are in the cohort | 9 |');
  expect(printed).toContain('| Were given a reading of their week | held back |');
  expect(printed).not.toContain('Not recorded yet: the ledger');
  expect(printed).toContain('| Students who took at least one out by choice | fewer than 5 |');
  expect(printed).toContain('| Their saves before the first showing: made / put in | 10 / 5 |');
  expect(printed).toContain('| Their saves after it: made / put in | 10 / 10 |');
  expect(printed).toContain('| Notice: "Not now" pressed (presses, not people) | 7 |');
  expect(printed).toContain('| Accounts erased | fewer than 5 |');
  expect(printed).toContain('| Pods that made something | fewer than 5 |');
  /* counts only: no id, no name, no word anyone wrote, in the data or on the page */
  for (const text of [printed, JSON.stringify({ ...read, groupId: '', paying: { ...read.paying, report: { ...read.paying!.report, groupId: '' } } })]) {
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(text).not.toMatch(/비밀|secret|당도계|sweetness|민지|Kim|SNUTI|팟|big company/);
  }
  /* the floor the page names is the one it applies */
  expect(printed).toContain(`between 1 and ${ASSUMPTION_FLOOR - 1}`);
});

it('when one part of a split is small, every part of it is held back', async () => {
  const snuti = await cohort('SNUTI 2027');
  for (let i = 0; i < 6; i += 1) {
    const p = await student(snuti);
    if (i === 0) continue; // one student saved nothing
    const id = await made(p, 3);
    await event(snuti, p, id, 'put_in', 3);
  }
  const read = await readAssumptions(t.db, snuti);
  /* five put everything in and one saved nothing: showing the five would give the one away */
  expect(read.sharing!.byShare).toEqual({ noSaves: null, none: null, underHalf: null, halfOrMore: null });
  expect(read.sharing).toMatchObject({ students: 6, saves: 5, putIn: 5, stillIn: 5, studentsShownWhoElse: 0, aroundFirstWhoElse: null });
  /* no pods: nothing to hold back, and nothing invented */
  expect(read.lasting).toEqual({ pods: 0, membersInPods: 0, podsMetTwice: null, podsMadeSomething: null, meetingDays: null });
  expect(renderAssumptions(read, NOW)).toContain('| Pods that met on two or more days | — |');
});

it('a cohort of fewer than five students shows nothing; an unknown id and a pod are not a cohort', async () => {
  const small = await cohort('작은 기수');
  for (let i = 0; i < ASSUMPTION_FLOOR - 1; i += 1) {
    const p = await student(small);
    const id = await made(p, 3);
    await event(small, p, id, 'put_in', 3);
    await week(small, p, 3, 'ko-KR', 'true');
  }
  const read = await readAssumptions(t.db, small);
  expect(read).toEqual({ groupId: small, found: true, belowFloor: true, readings: { rows: [], heldBackRows: 0 }, sharing: null, lasting: null, paying: null });
  expect(renderAssumptions(read, NOW)).toContain('Fewer than 5 students: nothing is shown.');
  expect(renderAssumptions(read, NOW)).not.toMatch(/\| /);

  const [pod] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('팟', ${`code-${Math.random()}`}, 'pod', ${small}) RETURNING id`;
  for (const id of [pod!.id as string, '00000000-0000-4000-8000-000000000000']) {
    const none = await readAssumptions(t.db, id);
    expect(none).toMatchObject({ found: false, sharing: null, lasting: null });
    expect(renderAssumptions(none, NOW)).toContain('No cohort with that id.');
  }
});
