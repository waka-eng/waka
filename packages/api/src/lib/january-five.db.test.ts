/**
 * JANUARY 10, REHEARSED BY FIVE MADE-UP PEOPLE (`docs/operations/january-10.md`).
 *
 * `whole-pipeline.db.test.ts` walks one person through everything, and
 * `routes/cohort-rehearsal.db.test.ts` walks thirty through the cohort's own
 * routes with their saves put in by SQL. Neither has several people inside the
 * real app at once, which is what the day is. This file does: five people sign
 * up, open the link, answer the notice, save, and are answered, through the
 * shipped app and its queue, in one cohort and one database.
 *
 *   서아   saves many things, from a phone and a laptop; two of them the same
 *   도윤   a link, a line somebody else said, and one letter
 *   유나   saves once, and marks one line in the talk
 *   민재   reads the notice, says not now, and uses WAKA alone
 *   하린   puts two in the cohort, says yes to a meeting, and erases the
 *          account halfway through the day; before that, deletes one of the two
 *   지우   opens the link after the first talk is over
 *
 * AFTER EVERY STAGE each of them, and the organizer, opens every door that
 * reads. Each keeps words nobody else may be sent. An answer carrying another
 * person's private words, address, a yes its giver's match has not returned,
 * or anything at all of the one who said not now or the one who left, stops
 * the walk and names the door. A classmate's shared words are allowed at the
 * cohort's own doors and nowhere else. And no writer is ever handed two
 * people's saves in one call.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model (`tools/eval/fake-model.ts`,
 * with tonight's line and a chat's reply scripted, since the fake has neither) and the embedding
 * endpoint, because a walk must cost nothing and say the same every run; any
 * other network address fails the test. The cohort flag and the organizer list
 * are set for this process alone. One row is written by hand: the organizer's
 * proven address, which only a real Google or Apple sign-in writes. The
 * evening is reached by telling the worker the time. App, auth, routes, queue,
 * pairing, erasure and database are real. It shows nothing about what a live
 * model writes, about pictures or voice, or about load.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { concreteWord, createFakeModelProvider } from '../../../../tools/eval/fake-model.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { app } from '../index.js';
import { getDb } from './db.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { setDefaultModelProviderForTests, type ModelProvider } from './model-provider.js';
import { runBackgroundJobWorker } from './queue.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const ORGANIZER = 'organizer@example.test', PASSWORD = 'synthetic-password';
const originalUrl = process.env.DB_CONNECTION_URL!;

interface Person { name: string; email: string; token: string; profileId: string; saves: string[]; /** Words only they may be sent. */ hidden: string[]; /** Words they put in the cohort. */ shared: string[]; state: 'in' | 'refused' | 'gone' | 'organizer' }
let t: TestDatabase, cohort: { id: string; joinCode: string }, talks: Array<{ id: string }>;
const everyone: Person[] = [];
const calls: Array<{ method: string; input: string }> = [];
const network: string[] = [], logs: string[] = [];

/* ── which saves are close, decided here: one axis an interest ─────────── */
const INTERESTS = [/막차|첫차|노선/u, /반죽|오븐/u, /고장|부품/u, /등반|암벽/u, /점자|손끝/u];
function placeOf(text: string): number[] {
  const out = new Array<number>(768).fill(0);
  INTERESTS.forEach((words, axis) => { if (words.test(text)) out[axis] = 1; });
  let hash = 7; for (const letter of text) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  out[50 + (hash % 600)] = 0.5;
  const norm = Math.hypot(...out);
  return out.map((value) => value / norm);
}

/** The real worker, until nothing more is due by `at`. */
async function drain(at = Date.now() + 2000): Promise<string[]> {
  const ran: string[] = [];
  for (let pass = 0; pass < 40; pass += 1) {
    const result = await runBackgroundJobWorker({ limit: 25, now: new Date(at), onClaimed: async (job) => { ran.push(job.type); } });
    if (result.failed) ran.push(`FAILED:${result.failed}`);
    if (result.claimed) continue;
    const [next] = await t.sql`SELECT min(run_after) AS at FROM background_jobs WHERE status='pending'`;
    const due = next?.at ? new Date(next.at as string).getTime() : Infinity;
    if (due > Math.max(at, Date.now() + 5 * 60_000)) break;
    at = Math.max(at, due + 1000);
  }
  expect(ran.filter((job) => job.startsWith('FAILED')), 'a job failed').toEqual([]);
  return ran;
}

const send = (who: Person | null, method: string, path: string, body?: unknown, token = who?.token) => app.request(path, { method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function ask(who: Person | null, method: string, path: string, body?: unknown, want?: number): Promise<Json> {
  const res = await send(who, method, path, body), said = await res.text();
  if (want === undefined ? res.status >= 400 : res.status !== want) throw new Error(`${method} ${path} for ${who?.name}: ${res.status} ${said.slice(0, 300)}`);
  return said ? JSON.parse(said) : null;
}
const at = (path: string) => `/api/groups/${cohort.id}${path}`;

async function signUp(name: string, email: string, state: Person['state']): Promise<Person> {
  const made = await ask(null, 'POST', '/api/auth/signup', { email, password: PASSWORD, name, preferredLocale: 'ko-KR', agreedToTerms: true, attestedAdult: true }, 201);
  const who: Person = { name, email, token: made.token, profileId: made.profile.id, saves: [], hidden: [], shared: [], state };
  everyone.push(who);
  return who;
}
/** Saves, lets the queue settle, and hears what the save is answered with. */
async function save(who: Person, text: string, where: 'mine' | 'cohort', token = who.token): Promise<{ id: string; reaction: Json }> {
  const res = await send(who, 'POST', '/api/inspirations', { kind: 'note', text }, token);
  expect(res.status, `"${text}" was not saved`).toBe(201);
  const id = (await res.json() as Json).inspiration.id as string;
  who.saves.push(id); (where === 'mine' ? who.hidden : who.shared).push(text);
  if (where === 'cohort') await ask(who, 'PUT', `/api/inspirations/${id}/groups/${cohort.id}`, { momentId: null });
  await drain();
  return { id, reaction: await ask(who, 'GET', `/api/inspirations/${id}/reaction`) };
}

const PERSONAL = ['/api/auth/me', '/api/inspirations', '/api/inspiration-days', '/api/signals', '/api/claims', '/api/principles', '/api/top-of-mind', '/api/hunch', '/api/conversations',
  '/api/graph', '/api/export', '/api/introductions', '/api/experiences', '/api/review-sessions/active'];
/** Every door that reads, for everyone still here: whose words came out? */
async function everyoneLooks(stage: string): Promise<void> {
  for (const who of everyone.filter((one) => one.state !== 'gone')) {
    const own = [...PERSONAL, ...who.saves.flatMap((id) => [`/api/inspirations/${id}`, `/api/inspirations/${id}/reaction`])];
    const chats = ((await ask(who, 'GET', '/api/conversations')).conversations ?? []) as Json[];
    own.push(...chats.map((chat) => `/api/conversations/${chat.id}`));
    const shared = ['/api/groups', ...(talks ? ['/moments', '/people', '/field', '/pod', '/week-reading', '/week-reading/offer', '/tonight', '/meetings', '/roster', '/reading-totals', '/outcomes', '/meeting-totals', '/pod-proposals',
      ...talks.flatMap((talk) => [`/field?moment=${talk.id}`, `/moments/${talk.id}/after`])].map(at) : []), ...who.saves.map((id) => `/api/inspirations/${id}/who-else`)];
    for (const [door, paths] of [['own', own], ['cohort', shared]] as const) for (const path of paths) {
      const res = await send(who, 'GET', path), said = await res.text(), where = `${stage}: ${path} for ${who.name}`;
      expect(res.status, `${where} broke: ${said.slice(0, 200)}`).toBeLessThan(500);
      if (door === 'own') expect(res.status, `${where} did not open`).toBeLessThan(400);
      if (door === 'cohort' && who.state === 'refused' && path !== '/api/groups' && !path.endsWith('/who-else')) expect(res.status, `${where} opened to someone who said not now`).toBe(404);
      if (/roster|totals|outcomes|proposals/.test(path) && who.state !== 'refused') expect(res.status, where).toBe(who.state === 'organizer' ? 200 : 404);
      for (const other of everyone) if (other !== who) {
        const never = [other.email, ...other.hidden, ...(door === 'own' || other.state === 'gone' || other.state === 'refused' ? [other.name, other.profileId, ...other.shared] : [])];
        for (const word of never) expect(said.includes(word), `${where} sent "${word}" of ${other.name}'s`).toBe(false);
      }
    }
  }
}

beforeAll(async () => {
  t = await createTestDatabase();
  const local = new URL(originalUrl);
  local.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = local.toString();
  for (const [key, value] of Object.entries({ WAKA_BACKGROUND_JOB_AUTODRAIN: '0', WAKA_STAGE: 'development', SST_RESOURCE_App: '{"name":"waka","stage":"development"}', WAKA_SIGNUP_ADMISSION: 'off',
    PUBLIC_WEB_URL: 'https://dev.waka.im', WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: '1', WAKA_CONVERSATION_REPLIES: '1', OPENROUTER_API_KEY: 'synthetic-no-network',
    WAKA_COHORTS: '1', WAKA_COHORT_ORGANIZERS: ORGANIZER })) vi.stubEnv(key, value);
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...line: unknown[]) => { logs.push(line.map((part) => typeof part === 'string' ? part : JSON.stringify(part)).join(' ')); });
  vi.stubGlobal('fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (String(input) !== 'https://openrouter.ai/api/v1/embeddings') { network.push(String(input)); throw new Error('The walk reaches no network'); }
    return Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: placeOf(String((JSON.parse(String(init?.body)) as { input: string }).input)) }] });
  });
  const fake = createFakeModelProvider();
  const model = { ...fake, writeTonightLine: async (input: Json) => {
    /* the save's own words, not the rendering's date line and labels */
    const own = (save: Json) => (save.material as string).split('\n').slice(1).map((line) => line.replace(/^[^:]{1,24}:\s*/u, '')).join(' ');
    const spoken = input.saves.find((save: Json) => concreteWord(own(save))), word = spoken ? concreteWord(own(spoken))! : '';
    return { line: word ? `${word} 옆에 아직 안 적은 말이 있는 것 같아요.` : '', anchor: word, inspirationIds: spoken ? [spoken.id] : [] };
  },
  answerConversation: async (input: Json) => {
    const own = input.sources.findIndex((source: Json) => source.kind === 'inspiration');
    return { kind: 'reply', answer: '그 길에서 제일 오래 남은 소리는 뭐였어요?', followUpQuestion: null, citations: own >= 0 ? [{ sourceNumber: own + 1, quote: input.sources[own].text.slice(0, 12).trim() }] : [] };
  } } as unknown as ModelProvider;
  setDefaultModelProviderForTests(new Proxy(model, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver) as unknown;
    if (typeof value !== 'function') return value;
    return async (...args: unknown[]) => { calls.push({ method: String(key), input: JSON.stringify(args[0]) }); return (value as (...given: unknown[]) => unknown).apply(target, args); };
  } }));
}, 60_000);
afterAll(async () => {
  setDefaultModelProviderForTests(null);
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks();
  if (t) { await getDb().$client.end(); await t.cleanup(); }
  process.env.DB_CONNECTION_URL = originalUrl;
});

describe('January 10, by five people at once', () => {
  it('walks the day, and sends nobody anything that was not shared with them', async () => {
    /* ═══ THE EVENING BEFORE: the organizer sets it up ═══════════════════ */
    const organizer = await signUp('진행자', ORGANIZER, 'organizer');
    await ask(organizer, 'POST', '/api/groups', { name: '1월 10일', timezone: 'Asia/Seoul' }, 403); // the right address, not yet proven
    await t.sql`UPDATE accounts SET email_verified_at=now() WHERE email=${ORGANIZER}`;
    cohort = (await ask(organizer, 'POST', '/api/groups', { name: '1월 10일', timezone: 'Asia/Seoul' }, 201)).cohort;
    const MINUTE = 60_000, DAY = 86_400_000, began = Date.now() - 20 * MINUTE;
    const schedule = (ids: string[], firstEnds: number) => ({ moments: [
      { id: ids[0], title: '야간 버스를 그리는 사람', speaker: '연사 하나', startsAt: new Date(began).toISOString(), endsAt: new Date(firstEnds).toISOString() },
      { id: ids[1], title: '작게 시작하는 법', speaker: '연사 둘', startsAt: new Date(began + DAY).toISOString(), endsAt: new Date(began + DAY + 60 * MINUTE).toISOString() }] });
    talks = (await ask(organizer, 'PUT', at('/moments'), schedule([], began + 60 * MINUTE))).moments;

    /* ═══ THEY OPEN THE LINK ═════════════════════════════════════════════ */
    const link = `/api/groups/join/${cohort.joinCode}`, notice = await ask(null, 'GET', `${link}?locale=ko-KR`);
    expect(notice.notice.locale).toBe('ko-KR');
    const join = (who: Person) => ask(who, 'POST', '/api/groups/join', { code: cohort.joinCode, noticeVersion: notice.notice.version, locale: 'ko-KR' });
    const seoa = await signUp('서아', 'seoa@example.test', 'in'), doyun = await signUp('도윤', 'doyun@example.test', 'in'), yuna = await signUp('유나', 'yuna@example.test', 'in');
    const minjae = await signUp('민재', 'minjae@example.test', 'refused'), harin = await signUp('하린', 'harin@example.test', 'in');
    for (const who of [seoa, doyun, yuna, harin]) await join(who);
    await ask(minjae, 'POST', `${link}/decline`, undefined, 204);
    /* pressed twice, or opened again the next day: still one seat */
    expect((await join(yuna)).alreadyMember).toBe(true);
    expect((await ask(yuna, 'GET', at('/people'))).people.map((one: Json) => one.name)).toEqual(['도윤', '서아', '유나', '진행자', '하린']);
    /* the link opened again: each is told only of the seat they hold themselves */
    const through = async (who: Person, code: string) => (await ask(who, 'GET', `/api/groups?code=${code}`)).cohorts.map((one: Json) => [one.id, one.role]);
    for (const [who, seat] of [[yuna, [[cohort.id, 'member']]], [organizer, [[cohort.id, 'owner']]], [minjae, []]] as const) expect(await through(who, cohort.joinCode.toLowerCase()), who.name).toEqual(seat);
    expect(await through(yuna, 'NOTACODE')).toEqual([]);
    expect((await send(null, 'GET', `/api/groups?code=${cohort.joinCode}`)).status, 'a stranger was answered').toBe(401);
    await everyoneLooks('joined');

    /* ═══ THEY SAVE, EACH IN THEIR OWN WAY ═══════════════════════════════ */
    const answered: Json[] = [];
    const say = async (...args: Parameters<typeof save>) => { const made = await save(...args); answered.push(made.reaction); return made; };
    /* 서아, from a phone and a laptop */
    const laptop = (await ask(null, 'POST', '/api/auth/login', { email: seoa.email, password: PASSWORD })).token as string;
    await say(seoa, '막차 놓치면 그냥 걷는데 그때가 제일', 'cohort');
    await say(seoa, '첫차 기사님은 손님 얼굴을 외운다', 'mine', laptop);
    await say(seoa, '첫차 기사님은 손님 얼굴을 외운다', 'mine'); // the same thing, typed twice
    await say(seoa, `막차도 없던 밤, 노선도를 거꾸로 들고 걸었다. ${'가로등 사이가 길어질 때마다 발소리가 달라졌다. '.repeat(60)}`.trim(), 'mine');
    expect((await ask(seoa, 'GET', '/api/inspirations')).inspirations).toHaveLength(4);
    /* 도윤: a line somebody else said, one letter, and one put in the cohort */
    await say(doyun, '“반죽은 서두르는 사람을 알아본다”', 'cohort');
    await say(doyun, '오븐 문을 열어 보고 싶은 걸 참는 연습', 'mine');
    const letter = await send(doyun, 'POST', '/api/inspirations', { kind: 'note', text: 'ㅇ' });
    expect(letter.status, 'one letter was refused').toBe(201);
    doyun.saves.push((await letter.json() as Json).inspiration.id); await drain();
    /* 유나 once, 민재 alone, 하린 two in the cohort and one not */
    await say(yuna, '고장 난 걸 고치는 할아버지가 안 버린 이유를 말해 줬다', 'mine');
    await say(minjae, '암벽 앞에서 손이 먼저 겁을 먹는다', 'mine');
    await say(harin, '점자를 읽는 손끝은 느린데 더 오래 간다', 'cohort');
    await say(harin, '손끝으로 막차 시간표를 읽는 사람', 'cohort');
    await say(harin, '점자 자판을 처음 산 날은 비밀', 'mine');
    /* everybody was answered, whatever they had put in the cohort: a thought, or what this save is among theirs */
    expect(answered.filter((one) => !one.thought && !one.outcome && !one.link)).toEqual([]);
    await everyoneLooks('saved');

    /* ═══ THE TALK, AND ITS WORDS ARRIVING LATE ══════════════════════════ */
    const mark = '막차 놓친 사람이 노선을';
    const { note } = await ask(yuna, 'PUT', `/api/notes/moment/${talks[0]!.id}`, { text: mark });
    await ask(yuna, 'POST', `/api/notes/${note.id}/marks`, { lineStart: 0, lineEnd: 0, inCohort: false, expected: mark, markedAt: new Date(began + 10 * MINUTE).toISOString() }, 201);
    yuna.hidden.push(mark); await drain();
    await ask(organizer, 'PUT', at('/moments'), schedule(talks.map((talk) => talk.id), Date.now() - 1000)); // it ran short
    const after = async (who: Person) => ask(who, 'GET', at(`/moments/${talks[0]!.id}/after`));
    expect((await after(yuna)).mine).toMatchObject([{ text: mark, quote: null }]);
    const spoken = '막차를 놓친 사람들이 지도를 제일 잘 알더라고요';
    await ask(organizer, 'POST', at(`/moments/${talks[0]!.id}/recording/transcript`), { startedAt: new Date(began).toISOString(), speakerSaidYes: true,
      lines: [{ from: 0, to: 30, text: '오늘은 야간 버스 이야기를 하겠습니다' }, { from: 590, to: 620, text: spoken }] }, 201);
    await drain();
    expect((await after(yuna)).mine[0].quote).toContain(spoken);
    for (const who of [seoa, doyun, harin]) expect((await after(who)).mine, `${who.name} marked nothing`).toEqual([]);
    await everyoneLooks('the talk came in');

    /* ═══ WHO ELSE, AND A YES THAT WAITS ═════════════════════════════════ */
    await ask(organizer, 'POST', at('/meetings'), undefined, 201);
    const meetings = async (who: Person) => (await ask(who, 'GET', at('/meetings'))).meetings as Json[];
    expect((await meetings(seoa)).map((one) => one.with.name), 'one kept a late bus and one its timetable: they were not introduced').toEqual(['하린']);
    const before = JSON.stringify(await meetings(seoa)), totals = async () => ask(organizer, 'GET', at('/meeting-totals'));
    await ask(harin, 'PUT', at(`/meetings/${(await meetings(harin))[0].id}/answer`), { answer: 'keep_talking' });
    expect(JSON.stringify(await meetings(seoa)), 'a yes nobody returned was visible to the other').toBe(before);
    expect(JSON.stringify(await totals()), 'the organizer was told who said yes').not.toMatch(/하린|서아/u);
    for (const who of [seoa, doyun, yuna]) await ask(who, 'PUT', at('/pod-yes'), { city: null });
    await ask(organizer, 'POST', at('/pod-proposals'), undefined, 201);
    expect((await ask(organizer, 'GET', at('/pod-proposals'))).proposals, 'three are too few for a small group').toEqual([]);
    await everyoneLooks('introduced');

    /* ═══ WHAT WAS PUBLIC, AND IS NOT ANY MORE ═══════════════════════════ */
    /* a public save is read in the cohort's field and through no other door: not itself, not what WAKA said of it */
    const field = async (who: Person) => ((await ask(who, 'GET', at('/field'))).saves as Json[]).map((one) => one.text as string);
    const nowhere = async (id: string, stage: string) => { for (const who of [seoa, doyun, yuna, minjae, organizer]) for (const path of [`/api/inspirations/${id}`, `/api/inspirations/${id}/reaction`])
      expect((await send(who, 'GET', path)).status, `${stage}: ${path} opened to ${who.name}`).toBe(404); };
    const late = '손끝으로 막차 시간표를 읽는 사람', [touched, timetable] = harin.saves as [string, string];
    await nowhere(touched, 'still public');
    const goesPrivate = (who: Person, words: string) => { who.shared.splice(who.shared.indexOf(words), 1); who.hidden.push(words); };
    /* 하린 deletes one: gone from everyone; brought back, it is theirs alone */
    await ask(harin, 'DELETE', `/api/inspirations/${timetable}`); goesPrivate(harin, late); harin.saves.splice(1, 1); await drain();
    expect(await field(seoa)).not.toContain(late);
    await nowhere(timetable, 'deleted');
    await everyoneLooks('one deleted');
    await ask(harin, 'POST', `/api/inspirations/deleted/${timetable}/restore`); harin.saves.push(timetable); await drain();
    expect(await field(seoa), 'brought back, it was public again without being asked').not.toContain(late);
    /* 하린 makes the other private: the same, without deleting it */
    await ask(harin, 'DELETE', `/api/inspirations/${touched}/groups/${cohort.id}`); goesPrivate(harin, '점자를 읽는 손끝은 느린데 더 오래 간다'); await drain();
    expect((await field(yuna)).some((words) => words.includes('점자'))).toBe(false);
    await everyoneLooks('one made private');

    /* ═══ 지우 COMES LATE ════════════════════════════════════════════════ */
    const jiu = await signUp('지우', 'jiu@example.test', 'in');
    expect(await through(jiu, cohort.joinCode), 'told they were in before they were').toEqual([]);
    expect((await send(jiu, 'GET', at('/field'))).status).toBe(404);
    await join(jiu);
    expect(await through(jiu, cohort.joinCode)).toEqual([[cohort.id, 'member']]);
    /* what is public now, and nothing that was public before they came */
    expect((await field(jiu)).sort()).toEqual([...seoa.shared, ...doyun.shared].sort());
    expect((await after(jiu)).mine).toEqual([]);
    await everyoneLooks('one came late');

    /* ═══ 하린 LEAVES, WITH EVERYTHING ═══════════════════════════════════ */
    expect((await send(harin, 'DELETE', '/api/auth/me', { confirmation: 'DELETE', currentPassword: PASSWORD })).status).toBe(200);
    harin.state = 'gone'; await drain();
    expect((await send(harin, 'GET', '/api/inspirations')).status).toBe(401);
    expect(await meetings(seoa), 'an introduction to someone who left still stands').toEqual([]);
    await everyoneLooks('one left');
    const tables = (await t.sql`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema=${t.schemaName} AND column_name LIKE '%profile_id' AND udt_name='uuid'`) as Json[];
    for (const { table_name: table, column_name: column } of tables)
      expect(await t.sql`SELECT 1 FROM ${t.sql(table)} WHERE ${t.sql(column)}=${harin.profileId}`, `${table}.${column} still points at the one who left`).toHaveLength(0);

    /* ═══ THAT EVENING, AND THE NEXT MORNING ═════════════════════════════ */
    const due = (await t.sql`SELECT profile_id, run_after FROM background_jobs WHERE type='write_tonight_line'`) as Json[];
    expect(new Set(due.map((job) => job.profile_id)), 'one line each, and none for the two outside').toEqual(new Set([seoa, doyun, yuna].map((who) => who.profileId)));
    await drain(Math.max(...due.map((job) => new Date(job.run_after).getTime())) + 1000);
    for (const who of [seoa, doyun, yuna]) {
      const { line } = await ask(who, 'GET', at('/tonight'));
      expect(line?.body, `${who.name} had no line that evening`).toMatch(/아직 안 적은 말/u);
      expect(line.saves.every((one: Json) => who.saves.includes(one.id) || one.text === mark)).toBe(true);
    }
    /* the week, read when asked, and not offered to the one with too little to read */
    const offered = async (who: Person) => (await ask(who, 'GET', at('/week-reading/offer'))).offered as boolean;
    expect([await offered(seoa), await offered(yuna)]).toEqual([true, false]);
    expect((await ask(yuna, 'POST', at('/week-reading'))).outcome).toBe('too_few');
    expect((await ask(seoa, 'POST', at('/week-reading'), undefined, 202)).outcome).toBe('asked');
    await drain();
    const { reading } = await ask(seoa, 'GET', at('/week-reading'));
    expect(reading.body).toMatch(/[가-힣]/u);
    /* what 서아 typed twice is one thing under the line, not two cards alike */
    expect(new Set(reading.saves.map((one: Json) => one.text)).size).toBe(reading.saves.length);
    await ask(seoa, 'PUT', at(`/week-reading/${reading.id}/answer`), { verdict: 'not_true' });
    /* a talk about one save */
    const chat = randomUUID(), said = '걷다 보면 막차 생각이 안 나요';
    await ask(seoa, 'POST', '/api/conversations', { id: chat, inspirationId: seoa.saves[0], firstMessage: { id: randomUUID(), content: said, requestReply: true } });
    seoa.hidden.push(said); await drain();
    expect((await ask(seoa, 'GET', `/api/conversations/${chat}`)).conversation.messages.length, 'nothing came back to what they said').toBeGreaterThan(1);
    await everyoneLooks('the next morning');

    /* ═══ AND ONE WHO ONLY LEAVES THE COHORT KEEPS WHAT IS THEIRS ════════ */
    await ask(doyun, 'POST', at('/leave'));
    expect((await ask(seoa, 'GET', at('/field'))).saves.map((one: Json) => one.name), 'what 도윤 shared stayed behind').not.toContain('도윤');
    expect((await ask(doyun, 'GET', '/api/inspirations')).inspirations).toHaveLength(3);

    /* ═══ NO WRITER WAS HANDED TWO PEOPLE'S SAVES ════════════════════════ */
    const mixed = calls.filter((call) => everyone.filter((who) => [...who.hidden, ...who.shared].some((words) => call.input.includes(JSON.stringify(words.slice(0, 40)).slice(1, -1)))).length > 1);
    expect(mixed.map((call) => call.method)).toEqual([]);
    expect(calls.length).toBeGreaterThan(0);
    /* and what the machines write down of the day holds nobody's words */
    for (const who of everyone) for (const words of [...who.hidden, ...who.shared, who.email]) expect(logs.filter((line) => line.includes(words)), `the log holds ${who.name}'s words`).toEqual([]);
    expect(network).toEqual([]);
  }, 180_000);
});
