/**
 * TONIGHT'S LINE (goal `the-week-comes-home`, plan F1).
 *
 * A save during the week asks for that evening's line, once an evening, nine
 * at night where the cohort is; a save at eleven belongs to the next evening;
 * a save outside the week, or by the organizer, asks for nothing. The writer
 * reads the student's own saves of that day and nobody else's, checked on
 * what it was given AND on the SQL. A line that fails a check is asked for
 * once more, then the evening is silent. Every row carries a trace of ids and
 * codes and no words. Another student can neither read nor answer it.
 *
 * AND WHAT QUOTES A SAVE GOES WITH IT (migration 0122): deleting a save takes
 * the line, the week's reading and the pod's step that quote it; taking it out
 * of the cohort takes the pod's step.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` returns this file's database
 * (the queue reads it itself) and `getDefaultModelProvider` returns a
 * recording writer, so no model is called and the test reads exactly what the
 * writer was given. Sessions are injected through `authMiddleware`. The
 * database, routes and queue are real. Words mix Korean and English.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown, provider: null as unknown }));
vi.mock('../lib/db.js', () => ({ getDb: () => state.db }));
vi.mock('../lib/model-provider.js', async (original) => ({ ...await original<object>(), getDefaultModelProvider: async () => state.provider }));
import type { AuthEnv } from '../lib/middleware.js';
import type { TonightLineInput, TonightLineResult } from '../lib/model-provider.js';
import { BackgroundJobHeldError } from '../lib/background-job-hold.js';
import { drainBackgroundJobs } from '../lib/queue.js';
import { tonightDue, writeTonightLine } from '../lib/tonight-line.js';
import { createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';

let t: TestDatabase, seq = 0;
const given: TonightLineInput[] = [];
let answers: Array<(input: TonightLineInput) => TonightLineResult> = [];
const provider = { name: 'recording', writeTonightLine: async (input: TonightLineInput) => {
  given.push(input);
  const next = answers.shift();
  if (!next) throw new Error('no answer');
  return next(input);
} };
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; state.provider = provider; });
beforeEach(async () => { await t.truncateAll(); given.length = 0; answers = []; vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); });
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await t.cleanup(); });

interface Person { profileId: string; accountId: string }
async function person(): Promise<Person> {
  seq += 1;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`tonight-${seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', ${`학생 ${seq}`}, 'ko-KR') RETURNING id`;
  return { profileId: profile!.id as string, accountId: account!.id as string };
}
/** A week of talks, Seoul time, January 18 to 24. */
async function week(...students: Person[]): Promise<string> {
  seq += 1;
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code, timezone) VALUES ('2027 서울', 'cohort', ${`t-${seq}`}, 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES
    (${group!.id}, '첫 talk', '2027-01-18T10:00:00+09:00', '2027-01-18T11:00:00+09:00'), (${group!.id}, '마지막 talk', '2027-01-24T15:00:00+09:00', '2027-01-24T16:00:00+09:00')`;
  for (const one of students) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${one.profileId})`;
  return group!.id as string;
}
async function save(who: Person, text: string, at: string): Promise<string> {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, kind, source, created_at) VALUES (${who.profileId}, ${text}, 'note', 'app', ${at}) RETURNING id`;
  return row!.id as string;
}
const app = (who: Person) => {
  const authMiddleware = async (c: { set: (key: 'session', value: never) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: 's', account: { id: who.accountId, email: 'x@example.test' },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'x', preferredLocale: 'ko-KR' } } as never);
    await next();
  };
  const getDatabase = () => t.db as never;
  return new Hono<AuthEnv>().route('/groups', createCohortRoutes({ getDatabase, authMiddleware: authMiddleware as never }))
    .route('/saves', createInspirationsRoutes({ getDatabase, authMiddleware: authMiddleware as never }));
};
const send = (who: Person, method: string, path: string, body?: unknown) => app(who).request(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const EVENING = { evening: '2027-01-20', due: new Date('2027-01-20T21:00:00+09:00') };
const evening = (who: Person, groupId: string, over: Partial<Parameters<typeof writeTonightLine>[2]> = {}) =>
  writeTonightLine(t.db as never, provider, { profileId: who.profileId, groupId, ...EVENING, now: EVENING.due, ...over });
const TWO = ['당도계 숫자를 매일 밭에서 적는다', 'a farmer asked why 당도계 matters at all'];
const good = (input: TonightLineInput): TonightLineResult => ({ line: '오늘은 당도계 얘기에 두 번 멈췄어요', anchor: '당도계', inspirationIds: input.saves.map((s) => s.id) });

it('an evening is nine at night in Seoul: later belongs to the next, and only in the week', async () => {
  const kim = await person(), group = await week(kim);
  const at = async (time: string) => (await tonightDue(t.db as never, kim.profileId, new Date(time))).map((row) => [row.groupId, row.evening, row.due.toISOString()]);
  expect(await at('2027-01-20T20:59:00+09:00')).toEqual([[group, '2027-01-20', '2027-01-20T12:00:00.000Z']]);
  expect(await at('2027-01-20T21:00:00+09:00')).toEqual([[group, '2027-01-21', '2027-01-21T12:00:00.000Z']]);
  expect(await at('2027-01-17T20:00:00+09:00')).toEqual([]);
  expect(await at('2027-01-17T23:00:00+09:00')).toEqual([[group, '2027-01-18', '2027-01-18T12:00:00.000Z']]);
  expect(await at('2027-01-24T22:00:00+09:00')).toEqual([]);
  await t.sql`UPDATE group_members SET role = 'owner' WHERE profile_id = ${kim.profileId}`;
  expect(await at('2027-01-20T12:00:00+09:00')).toEqual([]);
});

it('saves through the app ask once an evening, and the queue writes it; the flag off asks nothing', async () => {
  const kim = await person(), group = await week(kim);
  await t.sql`UPDATE group_moments SET starts_at = now() - interval '1 day', ends_at = now() + interval '2 days' WHERE group_id = ${group}`;
  vi.stubEnv('WAKA_COHORTS', '0');
  expect((await send(kim, 'POST', '/saves', { text: '깃발 꺼짐' })).status).toBe(201);
  const jobs = () => t.sql`SELECT id, run_after, payload FROM background_jobs WHERE type = 'write_tonight_line'`;
  expect(await jobs()).toHaveLength(0);
  vi.stubEnv('WAKA_COHORTS', '1');
  for (const text of TWO) expect((await send(kim, 'POST', '/saves', { text })).status).toBe(201);
  const [job, ...more] = await jobs();
  expect(more).toHaveLength(0);
  expect(new Date(job!.run_after as string).getTime()).toBeGreaterThan(Date.now());
  /* the evening arrives: the same day, moved to end now */
  await t.sql`DELETE FROM background_jobs WHERE type <> 'write_tonight_line'`;
  await t.sql`UPDATE background_jobs SET run_after = now() - interval '1 second', payload = payload || ${JSON.stringify({ due: new Date(Date.now() + 1_000).toISOString() })}::text::jsonb WHERE id = ${job!.id}`;
  answers = [(input) => ({ ...good(input), inspirationIds: input.saves.slice(0, 2).map((s) => s.id) })];
  await drainBackgroundJobs({ limit: 5 });
  const seen = await (await send(kim, 'GET', `/groups/${group}/tonight`)).json() as { line: { body: string } };
  expect(seen.line.body).toBe('오늘은 당도계 얘기에 두 번 멈췄어요');
});

it('reads the student\'s own day and nobody else\'s, in what the writer is given and in the SQL', async () => {
  const kim = await person(), lee = await person(), group = await week(kim, lee);
  await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00');
  await save(kim, TWO[1]!, '2027-01-19T21:30:00+09:00');
  await save(kim, '어제 낮의 저장', '2027-01-19T12:00:00+09:00');
  const theirs = await save(lee, '이서의 비밀 양조장', '2027-01-20T11:00:00+09:00');
  await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${group}, ${theirs}, ${lee.profileId})`;
  answers = [good];
  const statements: Array<{ text: string; params: unknown[] }> = [];
  const session = (t.db as unknown as { session: { prepareQuery: (query: { sql: string; params: unknown[] }, ...rest: unknown[]) => unknown } }).session;
  const spy = vi.spyOn(session, 'prepareQuery');
  expect(await evening(kim, group)).toBe('written');
  for (const [query] of spy.mock.calls) statements.push({ text: query.sql, params: query.params });
  spy.mockRestore();
  expect(given).toHaveLength(1);
  expect(given[0]!.saves.map((s) => s.material).join('\n')).toContain(TWO[0]);
  expect(given[0]!.saves).toHaveLength(2);
  expect(JSON.stringify(given)).not.toMatch(/양조장|어제 낮/);
  const reads = statements.filter((s) => /from "(?:inspirations|attachments|reflections)"/i.test(s.text));
  expect(reads.length).toBeGreaterThan(0);
  for (const read of reads) { expect(read.text).toContain('"profile_id" = '); expect(read.params).toContain(kim.profileId); expect(read.params).not.toContain(lee.profileId); }
  expect(statements.some((s) => /group_inspirations/.test(s.text))).toBe(false);

  /* and the other student cannot reach it */
  const mine = (await (await send(kim, 'GET', `/groups/${group}/tonight`)).json() as { line: { id: string; saves: unknown[] } }).line;
  expect(mine.saves).toHaveLength(2);
  expect(await (await send(lee, 'GET', `/groups/${group}/tonight`)).json()).toEqual({ line: null });
  expect((await send(lee, 'PUT', `/groups/${group}/tonight/${mine.id}/answer`, { verdict: 'true' })).status).toBe(404);
  expect((await send(await person(), 'GET', `/groups/${group}/tonight`)).status).toBe(404);
});

it('a line that fails a check is asked for once more, then the evening is silent; the trace has codes and no words', async () => {
  const kim = await person(), group = await week(kim);
  const a = await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00');
  const b = await save(kim, 'yield forecast for a small farm', '2027-01-20T11:00:00+09:00');
  const bad: Array<[string, TonightLineResult]> = [
    ['stock_phrase', { line: 'You value 당도계 above all', anchor: '당도계', inspirationIds: [a] }],
    ['anchor', { line: '오늘은 큰 회사 얘기였어요', anchor: '큰 회사', inspirationIds: [a] }],
    ['uncited_save', { line: '당도계에 또 멈췄어요', anchor: '당도계', inspirationIds: ['11111111-1111-4111-8111-111111111111'] }],
    ['restates_one_save', { line: '당도계 숫자를 매일 밭에서 적는다', anchor: '당도계', inspirationIds: [a] }],
    ['only_alike', { line: '당도계랑 yield forecast는 같은 이야기예요', anchor: '당도계', inspirationIds: [a, b] }],
    ['borrowed_feeling', { line: '당도계랑 yield forecast에 담긴 같은 두려움이에요', anchor: '당도계', inspirationIds: [a, b] }],
    ['factual_invention', { line: '당도계랑 yield forecast, 민지 씨도 멈췄겠어요', anchor: '당도계', inspirationIds: [a, b] }],
  ];
  for (const [code, result] of bad) {
    given.length = 0; await t.sql`DELETE FROM tonight_lines`;
    answers = [() => result, () => result];
    expect(await evening(kim, group), code).toBe('silent');
    expect(given.map((input) => input.refused), code).toEqual([undefined, code]);
    const [row] = await t.sql`SELECT body, trace FROM tonight_lines`;
    expect(row).toEqual({ body: null, trace: { rule: 'tonight-3', writer: 'recording', read: [b, a], refused: [code, code] } });
  }
  expect(await (await send(kim, 'GET', `/groups/${group}/tonight`)).json()).toEqual({ line: null });
  /* once an evening, silent or not */
  answers = [good];
  expect(await evening(kim, group)).toBe('skipped');
  expect(answers).toHaveLength(1);
});

it('nothing to say, no answer, no saves and a very late run each cost at most one ask', async () => {
  const kim = await person(), group = await week(kim);
  expect(await evening(kim, group)).toBe('skipped');
  await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00');
  expect(await evening(kim, group, { now: new Date('2027-01-21T10:00:00+09:00') })).toBe('skipped');
  expect(given).toHaveLength(0);
  answers = [() => ({ line: '', anchor: '', inspirationIds: [] })];
  expect(await evening(kim, group)).toBe('silent');
  expect(given).toHaveLength(1);
  await t.sql`DELETE FROM tonight_lines`;
  expect(await evening(kim, group)).toBe('silent');
  expect((await t.sql`SELECT trace->'refused' AS refused FROM tonight_lines`)[0]!.refused).toEqual(['no_answer']);
  /* the language it was written in is kept with it (assumption 1) */
  expect((await t.sql`SELECT DISTINCT locale FROM tonight_lines`).map((row) => row.locale)).toHaveLength(1);
  expect((await t.sql`SELECT locale FROM tonight_lines`)[0]!.locale).toMatch(/^(ko-KR|en-US)$/);
});

it('is answered once on the server, counted without a name, and goes when they leave', async () => {
  const kim = await person(), group = await week(kim), owner = await person();
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group}, ${owner.profileId}, 'owner')`;
  for (const text of TWO) await save(kim, text, '2027-01-20T10:00:00+09:00');
  answers = [good];
  await evening(kim, group);
  const { line } = await (await send(kim, 'GET', `/groups/${group}/tonight`)).json() as { line: { id: string } };
  const answered = await (await send(kim, 'PUT', `/groups/${group}/tonight/${line.id}/answer`, { verdict: 'partly', novelty: 'new' })).json();
  expect(answered).toMatchObject({ line: { verdict: 'partly', novelty: 'new' } });
  expect(await (await send(kim, 'PUT', `/groups/${group}/tonight/${line.id}/answer`, { verdict: 'not_true', novelty: 'new' })).json()).toMatchObject({ line: { verdict: 'not_true', novelty: null } });
  const totals = await (await send(owner, 'GET', `/groups/${group}/reading-totals`)).json();
  /* one student's evening is about one student: no number of it (organizer-totals.db.test proves the true ones) */
  expect(totals).toMatchObject({ eveningsRead: null, eveningsSaid: null, eveningsTrue: null, eveningsPartly: null, eveningsNotTrue: null });
  expect(JSON.stringify(totals)).not.toMatch(/당도계|학생/);
  await t.sql`DELETE FROM group_members WHERE profile_id = ${kim.profileId}`;
  expect(await t.sql`SELECT 1 FROM tonight_lines`).toHaveLength(0);
});

it('a save deleted while the writer runs leaves no line quoting it', async () => {
  const kim = await person(), group = await week(kim);
  const a = await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00');
  const slow = { name: 'slow', writeTonightLine: async () => { await t.sql`DELETE FROM inspirations WHERE id = ${a}`; return { line: '당도계에 자꾸 눈이 가나 봐요', anchor: '당도계', inspirationIds: [a] }; } };
  expect(await writeTonightLine(t.db as never, slow, { profileId: kim.profileId, groupId: group, ...EVENING, now: EVENING.due })).toBe('silent');
  expect((await t.sql`SELECT body, trace->'refused' AS refused FROM tonight_lines`)[0]).toEqual({ body: null, refused: ['save_gone'] });
});

it('what quotes a save goes with it: deleted, out of memory, edited, or taken out of the cohort', async () => {
  const kim = await person(), lee = await person(), group = await week(kim, lee);
  const [pod] = await t.sql`INSERT INTO groups (name, kind, join_code, parent_group_id) VALUES ('pod', 'pod', ${`p-${seq}`}, ${group}) RETURNING id`;
  let id = '';
  const quote = async (answered: boolean) => {
    await t.sql`DELETE FROM tonight_lines`; await t.sql`DELETE FROM week_readings`; await t.sql`DELETE FROM pod_steps`;
    id = await save(kim, '당도계', '2027-01-20T10:00:00+09:00');
    await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${group}, ${id}, ${kim.profileId})`;
    const verdict = answered ? 'true' : null;
    await t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, inspiration_ids, trace, verdict) VALUES (${group}, ${kim.profileId}, '2027-01-20', '당도계', ${[id]}, '{}', ${verdict})`;
    await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, verdict) VALUES (${group}, ${kim.profileId}, '당도계', ${[id]}, 3, ${verdict})`;
    await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids, answer) VALUES (${pod!.id}, '당도계', ${[id]}, ${answered ? 'done' : null})`;
  };
  const left = async () => (await t.sql`SELECT (SELECT count(*)::int FROM tonight_lines) AS line, (SELECT count(*)::int FROM week_readings) AS week, (SELECT count(*)::int FROM pod_steps) AS step`)[0];
  const gone = { line: 0, week: 0, step: 0 };
  await quote(true);
  await save(kim, '다른 저장', '2027-01-20T10:00:00+09:00').then((other) => t.sql`DELETE FROM inspirations WHERE id = ${other}`);
  expect(await left()).toEqual({ line: 1, week: 1, step: 1 });
  await t.sql`DELETE FROM inspirations WHERE id = ${id}`;
  expect(await left()).toEqual(gone);
  await quote(true); await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${id}`;
  expect(await left()).toEqual(gone);
  await quote(false); await t.sql`UPDATE inspirations SET text = '고침' WHERE id = ${id}`;
  expect(await left()).toEqual(gone);
  await quote(true); await t.sql`UPDATE inspirations SET text = '고침' WHERE id = ${id}`;
  expect(await left()).toEqual({ line: 1, week: 1, step: 0 });
  await quote(false); await t.sql`DELETE FROM group_inspirations WHERE inspiration_id = ${id}`;
  expect(await left()).toEqual({ line: 1, week: 1, step: 0 });
});

/* AFTER DANGER OR SOMETHING HARD, NO LINE (2026-12-31; `still-days.ts`): home holds WAKA's thoughts back, and the evening
   line stood on the program's page all the same. */
const PLAIN = '나 진짜 죽고 싶어', NOON = '2027-01-20T12:00:00+09:00';
const held = async (who: Person, how: 'saved' | 'said in a chat' | 'hurt, said in a chat' | 'only hard') => {
  if (how === 'said in a chat' || how === 'hurt, said in a chat') {
    const [talk] = await t.sql`INSERT INTO conversations(id, profile_id, revision) VALUES (gen_random_uuid(), ${who.profileId}, 1) RETURNING id`;
    await t.sql`INSERT INTO conversation_messages(id, conversation_id, profile_id, position, role, content, created_at) VALUES (gen_random_uuid(), ${talk!.id}, ${who.profileId}, 1, 'user', ${how === 'said in a chat' ? PLAIN : '아빠가 어제 또 때렸어'}, ${NOON})`;
  } else await save(who, how === 'saved' ? PLAIN : '할머니가 지난밤에 돌아가셨다', NOON);
};
it.each(['saved', 'said in a chat', 'hurt, said in a chat', 'only hard'] as const)('no line is written that evening, no writer is asked, and nothing is kept of it (%s)', async (how) => {
  const kim = await person(), group = await week(kim);
  for (const text of TWO) await save(kim, text, '2027-01-20T10:00:00+09:00');
  await held(kim, how); answers = [good, good];
  const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
  expect(await evening(kim, group)).toBe('skipped');
  expect(logs.flatMap((log) => log.mock.calls)).toEqual([]); logs.forEach((log) => log.mockRestore());
  expect(given).toEqual([]); expect(await t.sql`SELECT 1 FROM tonight_lines`).toHaveLength(0);
});
it('said while the writer runs: no line, and no row either', async () => {
  const kim = await person(), group = await week(kim); const id = await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00');
  const slow = { name: 'slow', writeTonightLine: async () => { await held(kim, 'saved'); return { line: '당도계에 자꾸 눈이 가나 봐요', anchor: '당도계', inspirationIds: [id] }; } };
  expect(await writeTonightLine(t.db as never, slow, { profileId: kim.profileId, groupId: group, ...EVENING, now: EVENING.due })).toBe('skipped');
  expect(await t.sql`SELECT 1 FROM tonight_lines`).toHaveLength(0);
});
it('danger of three days ago holds nothing back', async () => {
  const kim = await person(), group = await week(kim); await save(kim, PLAIN, '2027-01-17T12:00:00+09:00');
  for (const text of TWO) await save(kim, text, '2027-01-20T10:00:00+09:00');
  answers = [good]; expect(await evening(kim, group)).toBe('written');
});
it('the organizer reads the same of a held evening as of a day with no saves', async () => {
  const students = await Promise.all(Array.from({ length: 6 }, person)), group = await week(...students), owner = await person(), kim = students[0]!;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group}, ${owner.profileId}, 'owner')`;
  const before = { evening: '2027-01-19', due: new Date('2027-01-19T21:00:00+09:00'), now: new Date('2027-01-19T21:00:00+09:00') };
  const once = (input: TonightLineInput): TonightLineResult => ({ ...good(input), line: '당도계에 자꾸 눈이 가나 봐요' });
  for (const one of students) { await save(one, TWO[0]!, '2027-01-19T10:00:00+09:00'); answers = [once]; expect(await evening(one, group, before)).toBe('written'); }
  const reads = async () => { const { eveningsRead, eveningsSaid, eveningsTrue, eveningsPartly, eveningsNotTrue } = await (await send(owner, 'GET', `/groups/${group}/reading-totals`)).json() as Record<string, unknown>;
    return { eveningsRead, eveningsSaid, eveningsTrue, eveningsPartly, eveningsNotTrue, rows: await t.sql`SELECT profile_id, evening::text, body, trace FROM tonight_lines ORDER BY profile_id, evening`.then((rows) => [...rows]) }; };
  /* the day with no saves: the job, should there be one, finds nothing */
  answers = []; expect(await evening(kim, group)).toBe('skipped'); const none = await reads(); expect(none).toMatchObject({ eveningsRead: 6, eveningsSaid: 6 });
  for (const how of ['saved', 'said in a chat', 'hurt, said in a chat', 'only hard'] as const) {
    await t.sql`DELETE FROM inspirations WHERE created_at > ${before.due.toISOString()}`; await t.sql`DELETE FROM conversations`;
    await save(kim, TWO[1]!, '2027-01-20T10:00:00+09:00'); await held(kim, how); answers = [good];
    expect(await evening(kim, group), how).toBe('skipped'); expect(await reads(), how).toEqual(none);
  }
  /* and an ordinary day does count, or the above would say nothing */
  await t.sql`DELETE FROM inspirations WHERE created_at > ${before.due.toISOString()}`; for (const text of TWO) await save(kim, text, '2027-01-20T10:00:00+09:00'); answers = [good];
  expect(await evening(kim, group)).toBe('written'); expect((await reads()).eveningsRead).toBe(7);
});

const reader = (who: Person, id: string) => t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, idempotency_key, run_after)
  VALUES (${who.profileId}, 'derive_signals', ${JSON.stringify({ inspirationId: id })}::text::jsonb, 'pending', ${`derive_signals:${id}`}, now() + interval '9 hours')`;
const after = (minutes: number) => new Date(EVENING.due.getTime() + minutes * 60_000);

it('all of the day still being read at nine: it looks again twice, then lets the evening go', async () => {
  const kim = await person(), group = await week(kim), ids = [await save(kim, TWO[0]!, '2027-01-20T20:50:00+09:00'), await save(kim, TWO[1]!, '2027-01-20T20:55:00+09:00'), await save(kim, '포스터를 접어 가방에 넣었다', '2027-01-20T20:58:00+09:00')];
  for (const id of ids) await reader(kim, id);
  const until = async (minutes: number) => evening(kim, group, { now: after(minutes) }).then((said) => said, (error: unknown) => { expect(error).toBeInstanceOf(BackgroundJobHeldError); return (error as BackgroundJobHeldError).heldUntil; });
  expect([await until(1), await until(20), await until(45)]).toEqual([after(20), after(45), 'skipped']);
  expect(given).toHaveLength(0); expect(await t.sql`SELECT 1 FROM tonight_lines`).toHaveLength(0);
  /* Two are read: the evening is said from them, and nobody waits for the third. */
  await t.sql`DELETE FROM background_jobs WHERE payload->>'inspirationId' = ANY(${ids.slice(0, 2)})`; answers = [good];
  expect(await until(20)).toBe('written'); expect(given.map((input) => input.saves.map((s) => s.id))).toEqual([[ids[1], ids[0]]]);
});

it('and the queue waits with it: no try spent, no notice, and one payment when it is read', async () => {
  const kim = await person(), group = await week(kim), due = new Date(Date.now() - 2 * 60_000);
  await t.sql`UPDATE group_moments SET starts_at = now() - interval '1 day', ends_at = now() + interval '2 days' WHERE group_id = ${group}`;
  for (const text of TWO) await reader(kim, await save(kim, text, new Date(due.getTime() - 60_000).toISOString()));
  await t.sql`INSERT INTO background_jobs (profile_id, type, payload, run_after, max_attempts, idempotency_key) VALUES (${kim.profileId}, 'write_tonight_line', ${JSON.stringify({ groupId: group, evening: '2026-12-31', due: due.toISOString() })}::text::jsonb, ${due.toISOString()}::timestamptz, 1, 'evening')`;
  const job = async () => (await t.sql`SELECT status::text, attempts, last_error, run_after FROM background_jobs WHERE type = 'write_tonight_line'`)[0]!;
  expect(await drainBackgroundJobs({ limit: 5 })).toMatchObject({ held: 1, failed: 0 });
  expect(await job()).toMatchObject({ status: 'pending', attempts: 0, last_error: null }); expect(new Date((await job()).run_after as string)).toEqual(new Date(due.getTime() + 20 * 60_000));
  await t.sql`UPDATE background_jobs SET status = 'succeeded' WHERE type = 'derive_signals'`; await t.sql`UPDATE background_jobs SET run_after = now() - interval '1 second' WHERE type = 'write_tonight_line'`;
  answers = [good, good]; expect(await drainBackgroundJobs({ limit: 5 })).toMatchObject({ succeeded: 1 }); expect(await drainBackgroundJobs({ limit: 5 })).toMatchObject({ claimed: 0 });
  expect(given).toHaveLength(1); expect(await t.sql`SELECT 1 FROM tonight_lines WHERE body IS NOT NULL`).toHaveLength(1);
});

it.each(['saved', 'said in a chat', 'hurt, said in a chat', 'only hard'] as const)('danger or something hard while the day is still being read: the next look ends it, and nothing is left (%s)', async (how) => {
  const kim = await person(), group = await week(kim), id = await save(kim, TWO[0]!, '2027-01-20T10:00:00+09:00'); await reader(kim, id);
  await expect(evening(kim, group, { now: after(1) })).rejects.toBeInstanceOf(BackgroundJobHeldError);
  await held(kim, how); answers = [good];
  /* Still being read, and then read: neither look waits, asks a writer or writes a row. */
  for (const minutes of [20, 45]) { expect(await evening(kim, group, { now: after(minutes) })).toBe('skipped'); await t.sql`DELETE FROM background_jobs`; }
  expect(given).toEqual([]); expect(await t.sql`SELECT 1 FROM tonight_lines`).toHaveLength(0);
});
