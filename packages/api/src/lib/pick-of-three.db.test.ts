/**
 * Pick your own of three against real Postgres: whose rows the sheet tool
 * reads, that it reads the line the person's own phone is served, and that
 * it changes nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The read goes through a
 * second connection opened the way the script opens its own (read-only by
 * default), with the driver's `debug` hook writing down every statement and
 * its parameters, so the test can say what was asked of the database and
 * about whom. The people and their lines are invented.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import * as schema from '../db/index.js';
import { PRETEND_COHORT_LINES } from './pick-of-three-foils.js';
import { buildPickSheets, readOwnLines, renderPickSheets, type Foil } from './pick-of-three.js';

let t: TestDatabase;
let readOnly: ReturnType<typeof postgres>;
let asked: Array<{ query: string; parameters: unknown[] }> = [];
const pretend: Foil[] = PRETEND_COHORT_LINES.map((foil) => ({ ...foil, source: 'pretend' as const }));

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  readOnly = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {},
    connection: { default_transaction_read_only: true },
    debug: (_connection, query, parameters) => { asked.push({ query, parameters: parameters as unknown[] }); } });
});
afterAll(async () => { await readOnly?.end(); await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); asked = []; });

let sequence = 0;
/** A person with one save, one signal on it, and a live reading whose lead cites that signal. */
async function person(line: string | null, opts: { locale?: string; pinned?: boolean; cited?: boolean; dismissed?: boolean; type?: 'human' | 'agent'; second?: string } = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`pick-${sequence += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id, type, name, preferred_locale)
    VALUES (${account!.id}, ${opts.type ?? 'human'}, ${`이름 ${sequence}`}, ${opts.locale ?? 'ko-KR'}) RETURNING id`;
  const profileId = profile!.id as string;
  if (line === null) return profileId;
  const [save] = await t.sql`INSERT INTO inspirations(profile_id, text) VALUES (${profileId}, ${`저장 원문 ${sequence}: 비밀 글`}) RETURNING id`;
  const [signal] = await t.sql`INSERT INTO signals(profile_id, statement) VALUES (${profileId}, ${`신호 문장 ${sequence}`}) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id, owner_profile_id, signal_id, inspiration_id) VALUES (${profileId}, ${profileId}, ${signal!.id}, ${save!.id})`;
  const [artifact] = await t.sql`INSERT INTO top_of_minds(profile_id, version) VALUES (${profileId}, 1) RETURNING id`;
  const add = async (body: string, sortOrder: number, flags: { pinned?: boolean; dismissed?: boolean; cited?: boolean }) => {
    const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id, type, body, sort_order, pinned_at, dismissed_at)
      VALUES (${artifact!.id}, 'tension', ${body}, ${sortOrder}, ${flags.pinned ? new Date().toISOString() : null}, ${flags.dismissed ? new Date().toISOString() : null}) RETURNING id`;
    if (flags.cited !== false) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id, signal_id) VALUES (${entry!.id}, ${signal!.id})`;
  };
  await add(line, 0, { pinned: opts.pinned, dismissed: opts.dismissed, cited: opts.cited });
  if (opts.second) await add(opts.second, 1, {});
  return profileId;
}
const db = () => drizzle(readOnly, { schema });
const LINES = {
  a: '제주 감귤 창고 사진 옆에 서울 팝업 임대료 표를 같이 저장했어요.',
  b: '할머니 손글씨 레시피를 남긴 날, 무인 주문기 견적도 받아 뒀네요.',
  c: 'You saved the ferry timetable to Mokpo beside a spreadsheet of warehouse rents in Seongsu.',
  bystander: '새벽 수영 기록과 투자자 미팅 일정이 같은 화면에 나란히 있어요.',
};

it('reads each given person\'s language and the line their own phone is served', async () => {
  const a = await person(LINES.a);
  const b = await person('먼저 쓰인 문장이에요.', { second: LINES.b, dismissed: true });
  const c = await person(LINES.c, { locale: 'en-US' });
  /* Its support is gone and nobody pinned it: the app holds it back, so the sheet must too. */
  const held = await person('근거가 사라진 문장이에요.', { cited: false });
  const none = await person(null);
  const lines = await readOwnLines(db(), { profileIds: [a, b, c, held, none, a.toUpperCase()] });
  expect(new Map(lines.map((line) => [line.profileId, line]))).toEqual(new Map([
    [a, { profileId: a, locale: 'ko-KR', line: LINES.a }],
    [b, { profileId: b, locale: 'ko-KR', line: LINES.b }],
    [c, { profileId: c, locale: 'en-US', line: LINES.c }],
    [held, { profileId: held, locale: 'ko-KR', line: null }],
    [none, { profileId: none, locale: 'ko-KR', line: null }],
  ]));
});

it('puts a pinned line first, as home does', async () => {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES ('pin@example.test') RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id, type, name) VALUES (${account!.id}, 'human', 'P') RETURNING id`;
  const [artifact] = await t.sql`INSERT INTO top_of_minds(profile_id, version) VALUES (${profile!.id}, 1) RETURNING id`;
  await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id, type, body, sort_order, pinned_at) VALUES
    (${artifact!.id}, 'tension', 'first by order', 0, NULL), (${artifact!.id}, 'tension', 'pinned by the person', 1, now())`;
  expect(await readOwnLines(db(), { profileIds: [profile!.id as string] })).toEqual([{ profileId: profile!.id, locale: 'en-US', line: 'pinned by the person' }]);
});

it('PRIVACY: asks the database only about the people given, with reads only, and prints nobody else\'s words', async () => {
  const a = await person(LINES.a);
  const b = await person(LINES.b);
  const bystander = await person(LINES.bystander);
  const agent = await person('에이전트의 문장이에요.', { type: 'agent' });
  const before = await t.sql`SELECT (SELECT count(*) FROM top_of_minds) AS readings, (SELECT count(*) FROM top_of_mind_entries) AS entries,
    (SELECT count(*) FROM profiles) AS profiles, (SELECT count(*) FROM background_jobs) AS jobs, (SELECT max(updated_at) FROM top_of_mind_entries) AS touched`;
  asked = [];
  const lines = await readOwnLines(db(), { profileIds: [a, b] });
  expect(lines.map((line) => line.line).sort()).toEqual([LINES.a, LINES.b].sort());

  /* Every statement is a read, or the opening and closing of a read-only transaction. */
  expect(asked.length).toBeGreaterThan(4);
  for (const { query } of asked) {
    expect(query.trim(), query).toMatch(/^(select|begin|commit|rollback|set transaction isolation level repeatable read read only$)/i);
    expect(query, query).not.toMatch(/\b(insert|update|delete|truncate|alter|drop|create|grant|copy|nextval|setval)\b/i);
  }
  /* One read-only snapshot per person, opened by the app's own reading read. */
  expect(asked.filter(({ query }) => /^begin/i.test(query.trim()))).toHaveLength(2);
  expect(asked.filter(({ query }) => /^set transaction .* read only$/i.test(query.trim()))).toHaveLength(2);
  /* Nobody but the two given is ever named to the database. */
  const named = JSON.stringify(asked.map((statement) => [statement.query, statement.parameters]));
  expect(named).toContain(a);
  expect(named).toContain(b);
  expect(named).not.toContain(bystander);
  expect(named).not.toContain(agent);
  /* Every statement that reads a person's material is keyed by one of the
     two, or by a reading, line, signal or save that is theirs; and no id
     that is anyone else's is ever a parameter. */
  const idsOf = async (owners: string[]) => new Set<string>([...owners, ...(await t.sql`
    SELECT id::text FROM top_of_minds WHERE profile_id = ANY(${owners}::uuid[])
    UNION ALL SELECT e.id::text FROM top_of_mind_entries e JOIN top_of_minds m ON m.id = e.top_of_mind_id WHERE m.profile_id = ANY(${owners}::uuid[])
    UNION ALL SELECT id::text FROM signals WHERE profile_id = ANY(${owners}::uuid[])
    UNION ALL SELECT id::text FROM inspirations WHERE profile_id = ANY(${owners}::uuid[])`).map((row) => row.id as string)]);
  const theirs = await idsOf([a, b]);
  const others = await idsOf([bystander, agent]);
  expect(others.size).toBe(10);
  const flat = (parameters: unknown[]) => parameters.flatMap((value) => (Array.isArray(value) ? value : [value])).map(String);
  for (const { query, parameters } of asked) {
    expect(flat(parameters).filter((value) => others.has(value)), query).toEqual([]);
    if (!/\b(top_of_minds|top_of_mind_entries|top_of_mind_entry_signals|inspirations|signals|profiles|generation_revisions)\b/.test(query)) continue;
    expect(flat(parameters).some((value) => theirs.has(value)), query).toBe(true);
  }

  /* The connection the script opens refuses a write outright. */
  await expect(readOnly`UPDATE profiles SET name = 'changed' WHERE id = ${a}`).rejects.toThrow(/read-only transaction/);
  expect(await t.sql`SELECT (SELECT count(*) FROM top_of_minds) AS readings, (SELECT count(*) FROM top_of_mind_entries) AS entries,
    (SELECT count(*) FROM profiles) AS profiles, (SELECT count(*) FROM background_jobs) AS jobs, (SELECT max(updated_at) FROM top_of_mind_entries) AS touched`).toEqual(before);

  /* And what is printed holds the two lines, pretend foils, and nothing of anyone else. */
  const built = buildPickSheets({ lines, pretend, seed: 'db' });
  const printed = `${renderPickSheets(built.sheets)}`;
  for (const words of [LINES.bystander, '에이전트의 문장', '저장 원문', '비밀 글', '신호 문장', '이름', 'example.test', a, b, bystander]) expect(printed).not.toContain(words);
  for (const sheet of built.sheets) {
    const own = sheet.own === LINES.a ? LINES.b : LINES.a;
    expect(renderPickSheets([sheet])).not.toContain(own);
  }
});

it('refuses a person who is not there, an agent, and a list that is not ids', async () => {
  const a = await person(LINES.a);
  const agent = await person('에이전트의 문장이에요.', { type: 'agent' });
  await expect(readOwnLines(db(), { profileIds: [a, '00000000-0000-4000-8000-000000000009'] })).rejects.toThrow(/1 of the given profiles are not people/);
  await expect(readOwnLines(db(), { profileIds: [a, agent] })).rejects.toThrow(/1 of the given profiles are not people/);
  await expect(readOwnLines(db(), { profileIds: ["x' OR 1=1 --"] })).rejects.toThrow(/not uuids/);
  await expect(readOwnLines(db(), { profileIds: [] })).rejects.toThrow(/no profile/);
  await expect(readOwnLines(db(), { groupId: 'everyone' })).rejects.toThrow(/uuid/);
});

it('reads one group\'s members and not its organizer or anyone outside it', async () => {
  const organizer = await person('진행자의 문장이에요.');
  const a = await person(LINES.a);
  const b = await person(LINES.b);
  const outside = await person(LINES.bystander);
  const [group] = await t.sql`INSERT INTO groups(name, join_code, kind) VALUES ('1기', 'PICK01', 'cohort') RETURNING id`;
  const [other] = await t.sql`INSERT INTO groups(name, join_code, kind) VALUES ('2기', 'PICK02', 'cohort') RETURNING id`;
  await t.sql`INSERT INTO group_members(group_id, profile_id, role) VALUES (${group!.id}, ${organizer}, 'owner'), (${group!.id}, ${a}, 'member'), (${group!.id}, ${b}, 'member'), (${other!.id}, ${outside}, 'member')`;
  asked = [];
  const lines = await readOwnLines(db(), { groupId: group!.id as string });
  expect(lines.map((line) => line.profileId).sort()).toEqual([a, b].sort());
  const named = JSON.stringify(asked.map((statement) => [statement.query, statement.parameters]));
  expect(named).not.toContain(outside);
  expect(named).not.toContain(organizer);
});
