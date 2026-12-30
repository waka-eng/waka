/**
 * THE WEEK'S READING (goal `the-week-comes-home`, plan F2; audit 2026-12-23
 * finding 4). A student with eight saves in the week and NO signal at all
 * asks for their reading and gets one: written from every week save, its
 * own words, never from signals; shown with the saves it rests on, all
 * theirs. Asking again before a new save spends nothing. Fewer than three
 * saves is no week yet. The answer is one per reading, on the server: True /
 * Partly / Not true, and knew / new only after True or Partly. The
 * organizer's totals count, among students with at least eight non-empty
 * saves, their latest reading's answer, and name nobody. Another student's
 * save never reaches the writer; another student's reading cannot be
 * answered; leaving removes the reading.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware` dependency, the flag through `available`, the
 * organizer allow-list through `mayOrganize`, and the queue through
 * `askWeekReading`, which runs the drain's writer in place with a recording
 * stub (no model is called, and the test reads exactly what the writer was
 * given). The route itself makes no model call: it answers too few or
 * current at once, and otherwise asks (202). One case queues the real job
 * on this database. The database and routes are real.
 * Words mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { HunchInput } from '../lib/model-provider.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { enqueueWeekReading } from '../lib/queue.js';
import { countWeekReadings, writeWeekReading } from '../lib/week-reading.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

/* What the drain's writer answered, job by job. */
const drained: string[] = [];

const given: HunchInput[] = [];
let silent = false;
const writer = {
  writeWeekReading: async (input: HunchInput) => {
    given.push(input);
    if (silent) throw new Error('the writer did not answer');
    return { hunch: input.preferredLocale === 'ko-KR' ? '이번 주 저장은 당도계와 수확량 예측을 향해 있어요. 맞아요?' : 'Your week leans toward yield forecasts. Am I close?',
      inspirationIds: input.saves.slice(0, 2).map((save) => save.id) };
  },
};
let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';

interface Person { profileId: string; accountId: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; type?: 'human' | 'agent'; locale?: 'en-US' | 'ko-KR'; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `cohort-${seq}@example.test`;
  const type = opts.type ?? 'human';
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`cohort-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    accountId: account!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: opts.locale ?? 'ko-KR' },
    },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { askWeekReading: async (profileId: string, groupId: string) => { drained.push(await writeWeekReading(t.db as never, writer, { profileId, groupId })); }, getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/groups', createCohortRoutes(deps));
  return app;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function save(person: Person, text: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${person.profileId}, ${text}) RETURNING id`;
  return row!.id as string;
}

/** Organizer makes a cohort with one moment; returns its id, code and moment. */
async function setUp() {
  const organizer = await seedPerson('Organizer', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: new Date(Date.now() - 3_600_000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString() },
  ] }));
  expect(scheduled.status).toBe(200);
  const { moments } = await scheduled.json() as { moments: { id: string }[] };
  return { organizer, cohort, momentId: moments[0]!.id };
}

async function join(person: Person, code: string) {
  return appFor(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION }));
}


beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; given.length = 0; drained.length = 0; silent = false; });

type Reading = { id: string; body: string; saves: Array<{ id: string; text: string; talk: string | null }>; verdict: string | null; novelty: string | null; newer: boolean };
const ask = async (person: Person, cohortId: string) => {
  const res = await appFor(person).request(`/api/groups/${cohortId}/week-reading`, json({}));
  return { status: res.status, body: await res.json() as { outcome: string; reading: Reading | null } };
};
const answer = (person: Person, cohortId: string, id: string, body: unknown) =>
  appFor(person).request(`/api/groups/${cohortId}/week-reading/${id}/answer`, put(body));

const WEEK = ['당도계 sugar meter 숫자', '수확량 예측 yield forecast', '귤밭 센서 sensor', '중간상 middlemen 가격', '농민 farmer 단순함', 'Founders talk 메모', '제주 Jeju 날씨', '예측 모델 simple enough'];

async function week() {
  const { organizer, cohort, momentId } = await setUp();
  const jimin = await seedPerson('지민 Jimin'); const ben = await seedPerson('Ben 벤', { locale: 'en-US' });
  for (const p of [jimin, ben]) expect((await join(p, cohort.joinCode)).status).toBe(200);
  await t.sql`UPDATE profiles SET preferred_locale = 'ko-KR' WHERE id = ${jimin.profileId}`;
  for (const words of WEEK) await save(jimin, words);
  /* Ben keeps a classmate's-only word, in the cohort: it must never reach Jimin's writer */
  const bens = await save(ben, 'Ben only: kiln 가마 배출량');
  await appFor(ben).request(`/api/inspirations/${bens}/groups/${cohort.id}`, put({ momentId }));
  return { organizer, cohort, jimin, ben };
}

it('eight saves and no signal: the reading is written from every week save, and shown with its own saves', async () => {
  const { cohort, jimin } = await week();
  const [signals] = await t.sql`SELECT count(*)::int AS n FROM signals`;
  expect(signals!.n).toBe(0);
  const first = await ask(jimin, cohort.id);
  expect(first.status).toBe(202);
  expect(first.body.outcome).toBe('asked');
  expect(drained).toEqual(['written']);
  expect(given).toHaveLength(1);
  expect(given[0]!.saves).toHaveLength(8);
  expect(given[0]!.preferredLocale).toBe('ko-KR');
  const read = given[0]!.saves.map((s) => s.material ?? s.text).join(' ');
  for (const words of WEEK) expect(read).toContain(words.split(' ')[0]!);
  expect(read).not.toContain('kiln');
  const reading = first.body.reading!;
  expect(reading.body).toContain('당도계');
  expect(reading.saves.map((s) => s.text)).toEqual([WEEK[7], WEEK[6]]);
  /* asking again before a new save spends nothing */
  const again = await ask(jimin, cohort.id);
  expect(again.body.outcome).toBe('current');
  expect(given).toHaveLength(1);
  /* a new save: a newer reading can be asked for */
  await save(jimin, '새 저장 new one');
  expect((await (await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).json() as { reading: Reading }).reading.newer).toBe(true);
});

it('each save goes to the writer, and comes back under the line, with the talk it was saved in; the last answer goes too', async () => {
  const { organizer, cohort, momentId } = await setUp();
  const jimin = await seedPerson('지민 Jimin');
  await join(jimin, cohort.joinCode);
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const { moments } = await (await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { id: momentId, title: '첫 talk: Founders', startsAt: at(-1), endsAt: at(1) },
    { title: 'Morning talk 아침', startsAt: at(-6), endsAt: at(-5) },
  ] }))).json() as { moments: Array<{ id: string; title: string }> };
  const morning = moments.find((one) => one.title.startsWith('Morning'))!.id;
  const kept = async (words: string, hours: number) => { const id = await save(jimin, words); await t.sql`UPDATE inspirations SET created_at = ${at(hours)} WHERE id = ${id}`; return id; };
  await kept('아침에 들은 말 on the clock', -5.5);
  await kept('버스에서 on the bus', -3);
  /* saved now, but put under the morning's talk: their choice wins over the clock */
  const placed = await kept('나중에 적은 것 written later', -0.5);
  expect((await appFor(jimin).request(`/api/inspirations/${placed}/groups/${cohort.id}`, put({ momentId: morning }))).status).toBe(200);
  const [photo] = await t.sql`INSERT INTO inspirations (profile_id, text, kind) VALUES (${jimin.profileId}, '', 'image') RETURNING id`;
  await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, content_type, enrichment_status, enrichment_text) VALUES (${jimin.profileId}, ${photo!.id}, 'image', 'https://files.example/p.jpg', 'image/jpeg', 'ready', 'a hand-drawn map 손지도')`;

  const { reading } = (await ask(jimin, cohort.id)).body;
  expect(given[0]!.saves.map((one) => one.talk)).toEqual(['첫 talk: Founders', 'Morning talk 아침', null, 'Morning talk 아침']);
  expect(given[0]!.earlier).toEqual([]);
  /* a photo is shown by what was read off it, never as an empty line */
  expect(reading!.saves.map((one) => [one.text, one.talk])).toEqual([[expect.stringContaining('손지도'), '첫 talk: Founders'], ['나중에 적은 것 written later', 'Morning talk 아침']]);

  await answer(jimin, cohort.id, reading!.id, { verdict: 'not_true' });
  await save(jimin, '새 저장 a new one');
  await ask(jimin, cohort.id);
  expect(given[1]!.earlier).toEqual([{ body: reading!.body, answer: 'not_true' }]);
});

it('what was read after the reading counts, what cannot be read does not, and the press never lies', async () => {
  const { cohort, jimin } = await week();
  /* a photo of a slide, not read yet when they ask */
  const [photo] = await t.sql`INSERT INTO inspirations (profile_id, text, kind) VALUES (${jimin.profileId}, '', 'image') RETURNING id`;
  await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, content_type, enrichment_status) VALUES (${jimin.profileId}, ${photo!.id}, 'image', 'https://files.example/p.jpg', 'image/jpeg', 'pending')`;
  await ask(jimin, cohort.id);
  const newer = async () => (await (await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).json() as { reading: Reading }).reading.newer;
  /* unread, or left out of memory: no newer reading is offered, and none is written */
  const hidden = await save(jimin, '비밀 left out');
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${hidden}`;
  expect(await newer()).toBe(false);
  expect((await ask(jimin, cohort.id)).body.outcome).toBe('current');
  expect(given).toHaveLength(1);
  /* the photo is read: the press comes back, and does what it says */
  await t.sql`UPDATE attachments SET enrichment_status = 'ready', enrichment_text = 'Words: 손지도 a hand-drawn map', enrichment_updated_at = now() WHERE inspiration_id = ${photo!.id}`;
  expect(await newer()).toBe(true);
  expect((await ask(jimin, cohort.id)).body.outcome).toBe('asked');
  expect(given).toHaveLength(2);
  expect(given[1]!.saves.some((one) => one.material?.includes('손지도'))).toBe(true);
  expect(await newer()).toBe(false);
});

it('a save kept while the writer works is newer than the reading', async () => {
  const { cohort, jimin } = await week();
  const slow = { writeWeekReading: async (input: HunchInput) => { await save(jimin, '쓰는 동안 kept meanwhile'); return writer.writeWeekReading(input); } };
  expect(await writeWeekReading(t.db as never, slow, { profileId: jimin.profileId, groupId: cohort.id })).toBe('written');
  expect(given[0]!.saves).toHaveLength(8);
  expect((await (await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).json() as { reading: Reading }).reading.newer).toBe(true);
  expect((await ask(jimin, cohort.id)).body.outcome).toBe('asked');
  expect(given[1]!.saves).toHaveLength(9);
});

it('fewer than three week saves is no week yet', async () => {
  const { cohort } = await setUp();
  const one = await seedPerson('혼자 Solo');
  await join(one, cohort.joinCode);
  await save(one, '하나'); await save(one, 'two');
  expect((await ask(one, cohort.id)).body).toEqual({ outcome: 'too_few', reading: null });
  expect(given).toHaveLength(0);
});

it('the same words saved twice are read once: they take one place, and are not a week by themselves', async () => {
  const { cohort } = await setUp();
  const one = await seedPerson('서아 Seoa');
  await join(one, cohort.joinCode);
  await save(one, '첫차 기사님은 손님 얼굴을 외운다'); await save(one, 'the last bus'); await save(one, '첫차 기사님은  손님 얼굴을 외운다.');
  expect((await ask(one, cohort.id)).body.outcome).toBe('too_few');
  await save(one, '정류장 의자');
  const { reading } = (await ask(one, cohort.id)).body;
  expect(given[0]!.saves.map((row) => row.text)).toEqual(['정류장 의자', '첫차 기사님은  손님 얼굴을 외운다.', 'the last bus']);
  expect(new Set(reading!.saves.map((row) => row.text)).size).toBe(reading!.saves.length);
});

it('one answer per reading, on the server; knew / new only after True or Partly; nobody else can answer it', async () => {
  const { organizer, cohort, jimin, ben } = await week();
  const { reading } = (await ask(jimin, cohort.id)).body;
  await save(jimin, '새 저장 after the reading');
  /* a photo whose reading came back empty: kept, not read */
  const [photo] = await t.sql`INSERT INTO inspirations (profile_id, text, kind) VALUES (${ben.profileId}, '', 'image') RETURNING id`;
  await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, content_type, enrichment_status) VALUES (${ben.profileId}, ${photo!.id}, 'image', 'https://files.example/p.jpg', 'image/jpeg', 'unavailable')`;
  expect((await answer(ben, cohort.id, reading!.id, { verdict: 'true' })).status).toBe(404);
  expect((await answer(jimin, cohort.id, reading!.id, { verdict: 'maybe' })).status).toBe(400);
  expect((await answer(jimin, cohort.id, reading!.id, { verdict: 'not_true', novelty: 'new' })).status).toBe(200);
  let mine = (await (await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).json() as { reading: Reading }).reading;
  expect([mine.verdict, mine.novelty]).toEqual(['not_true', null]);
  /* a second device answering again replaces it: still one answer */
  expect((await answer(jimin, cohort.id, reading!.id, { verdict: 'partly', novelty: 'new' })).status).toBe(200);
  mine = (await (await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).json() as { reading: Reading }).reading;
  expect([mine.verdict, mine.novelty]).toEqual(['partly', 'new']);
  const totals = await (await appFor(organizer).request(`/api/groups/${cohort.id}/reading-totals`)).json();
  /* Jimin kept eight; Ben one: only Jimin counts */
  /* 8 + 1 typed saves, Ben's 1, and a photo nobody could read: 11 saves, 10 read */
  expect(await countWeekReadings(t.db as never, cohort.id)).toMatchObject({ minSaves: 8, students: 2, saves: 11, readSaves: 10, days: 1, keepers: 1, read: 1, answered: 1, true: 0, partly: 1, notTrue: 0, knew: 0, new: 1 });
  /* two students: no figure of theirs is told to the organizer (organizer-totals.db.test) */
  expect(totals).toEqual({ minSaves: 8, students: 2, days: 1, ...Object.fromEntries(['saves', 'readSaves', 'keepers', 'read', 'answered', 'true', 'partly', 'notTrue', 'knew', 'new'].map((name) => [name, null])),
    eveningsRead: null, eveningsSaid: null, eveningsTrue: null, eveningsPartly: null, eveningsNotTrue: null });
  expect(JSON.stringify(totals)).not.toContain('Jimin');
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/reading-totals`)).status).toBe(404);
});

it('the organizer has no week to read; leaving removes the reading; the flag closes it', async () => {
  const { organizer, cohort, jimin } = await week();
  expect((await ask(organizer, cohort.id)).status).toBe(409);
  await ask(jimin, cohort.id);
  flagOn = false;
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/week-reading`)).status).toBe(404);
  flagOn = true;
  expect((await appFor(jimin).request(`/api/groups/${cohort.id}/leave`, json({}))).status).toBe(200);
  const [left] = await t.sql`SELECT count(*)::int AS n FROM week_readings`;
  expect(left!.n).toBe(0);
});

it('a writer that does not answer leaves no reading, and says so', async () => {
  const { cohort, jimin } = await week();
  silent = true;
  expect((await ask(jimin, cohort.id)).body).toEqual({ outcome: 'asked', reading: null });
  expect(drained.at(-1)).toBe('unavailable');
  const [rows] = await t.sql`SELECT count(*)::int AS n FROM week_readings`;
  expect(rows!.n).toBe(0);
});

it('asking queues one job per student and cohort; asking again while it waits joins it', async () => {
  const { cohort, jimin } = await week();
  await enqueueWeekReading(jimin.profileId, cohort.id, t.db as never);
  await enqueueWeekReading(jimin.profileId, cohort.id, t.db as never);
  const jobs = await t.sql`SELECT type::text, payload, status::text FROM background_jobs WHERE profile_id = ${jimin.profileId}`;
  expect(jobs.map((j) => [j.type, j.payload, j.status])).toEqual([['write_week_reading', { groupId: cohort.id }, 'pending']]);
  expect(given).toHaveLength(0);
});


it('the page can tell one still being written from one that ended with nothing to say, and only its own (2026-12-30)', async () => {
  const { cohort, jimin } = await week();
  const other = await seedPerson('이서'); await join(other, cohort.joinCode);
  const look = async (person: Person) => (await (await appFor(person).request(`/api/groups/${cohort.id}/week-reading`)).json()) as { reading: unknown; writing: boolean };
  const job = (status: string, ago = '0 minutes') => t.sql`UPDATE background_jobs SET status = ${status}::background_job_status, locked_at = now() - ${ago}::interval WHERE type = 'write_week_reading'`;
  expect(await look(jimin)).toEqual({ reading: null, writing: false });
  await enqueueWeekReading(jimin.profileId, cohort.id, t.db as never);
  expect((await look(jimin)).writing).toBe(true); expect((await look(other)).writing, 'told of somebody else').toBe(false);
  await job('running'); expect((await look(jimin)).writing).toBe(true);
  await job('running', '16 minutes'); expect((await look(jimin)).writing, 'its worker died').toBe(false);
  await job('succeeded'); expect(await look(jimin)).toEqual({ reading: null, writing: false });
  await enqueueWeekReading(jimin.profileId, cohort.id, t.db as never);
  expect((await look(jimin)).writing, 'asked again').toBe(true);
});

it('right after the third save, on the first day, a reading is offered; then about once a day, never save after save', async () => {
  const { organizer, cohort } = await setUp();
  const kim = await seedPerson('김지민');
  await join(kim, cohort.joinCode);
  const offered = async (person: Person) => ((await (await appFor(person).request(`/api/groups/${cohort.id}/week-reading/offer`)).json()) as { offered: boolean }).offered;
  await save(kim, '당도계 sugar meter'); await save(kim, '수확량 예측');
  expect(await offered(kim)).toBe(false);
  await save(kim, '귤밭 센서 sensor');
  expect(await offered(kim)).toBe(true);
  expect(given, 'an offer asks no model').toHaveLength(0);
  expect((await ask(kim, cohort.id)).body.outcome).toBe('asked');
  for (const text of ['중간상 가격', 'farmer 단순함', '제주 날씨']) await save(kim, text);
  expect(await offered(kim), 'the same afternoon').toBe(false);
  await t.sql`UPDATE week_readings SET written_at = now() - interval '13 hours'`;
  expect(await offered(kim), 'the next day, with three new').toBe(true);
  expect(await offered(organizer), 'the organizer has no week').toBe(false);
});
