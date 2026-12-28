/**
 * THE JANUARY WEEK, REHEARSED BY THIRTY MADE-UP STUDENTS (goal
 * `after-the-reset`, item 8).
 *
 * One cohort lives its whole week through the shipped routes: thirty students
 * join, keep things in and out of the cohort for five days, answer their
 * meetings, read their week, say yes to a pod and meet. One takes a save back,
 * one says no to a pod, one leaves and one erases their account.
 *
 * AFTER EVERY STAGE all of them, and the organizer, open every door that
 * reads. Each student holds words nobody else may ever be sent: a save kept
 * out of the cohort, and one taken back out. If any answer carries another
 * person's, or an address, or a yes its giver's match has not returned, the
 * walk stops there and names the door.
 *
 * AND IT SAYS WHO THE WEEK LEAVES OUT. A place that works for the student whose
 * interest is common and gives nothing to the one whose interest is not is not
 * working, so the last case holds what each of them was given.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware` dependency, and the flag and the organizer list
 * through `available` and `mayOrganize`, because they are environment. The two
 * writers are fakes given through the routes' own dependencies (no model is
 * reached, nothing is spent). Database, routes, pairing, pods and erasure are
 * real. It shows nothing about what a live model writes, or about load
 * (`tools/e2e/cohort-burst.ts`).
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { eraseAccount } from '../lib/account-erasure.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { HunchInput, PodStepInput } from '../lib/model-provider.js';
import { writePodSteps } from '../lib/pod-steps.js';
import { writeWeekReading } from '../lib/week-reading.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

const ORGANIZER = 'organizer@example.test';
/** Six interests of five students each, in the words each would use; the last five share theirs with nobody. */
const INTERESTS = [
  ['당도계 숫자를 밭에서 매일 적는다', 'The sensor in the orchard failed on day one', '농부가 센서보다 믿는 것', '수확량 예측이 틀린 날', '귤밭 센서 배터리'],
  ['새벽 빵집의 첫 손님', 'A bakery that sells out by nine', '빵집 줄이 생기는 시간', '동네 빵집의 외상 장부', 'The bakery kept a book of names'],
  ['청각장애 학생이 수업을 듣는 법', 'Captions that arrive too late in a lecture', '강의 자막이 틀리는 단어', '수어 통역이 없는 강의', 'Lecture captions for sign language users'],
  ['지하철 막차 이후의 도시', 'Night buses and who rides them', '심야 버스 노선이 바뀐 이유', '새벽 버스를 타는 청소 노동자', 'The night bus map nobody updates'],
  ['고장 난 가전을 고치는 할아버지', 'A repair shop that refuses to close', '수리 설명서가 없는 제품', '부품을 못 구해 버린 청소기', 'Repair cafes in small towns'],
  ['등대지기의 일지', 'Moss growing on concrete', '폐교에서 연 체스 대회', '화산재로 만든 유약', 'Letters from a radio amateur'],
] as const;
const SURNAMES = ['김', '이', '박', '최', '정'], CITIES = ['서울', '부산', 'Berlin', null] as const;

interface Student { n: number; name: string; email: string; profileId: string; accountId: string; interest: number; alone: boolean; hidden: string; takenBack: string; saves: string[]; gone: boolean }
let t: TestDatabase, cohort: { id: string; joinCode: string }, moments: Array<{ id: string }>, organizer: Student;
const students: Student[] = [];
const inside = () => students.filter((one) => !one.gone);

const weekWriter = { writeWeekReading: async (input: HunchInput) => ({ hunch: '이번 주 저장은 한 곳을 향해 있어요.', inspirationIds: input.saves.slice(0, 2).map((save) => save.id) }) };
const stepWriter = { writePodStep: async (input: PodStepInput) => ({ step: '이번 주에 같이 한 곳을 가 보세요.',
  inspirationIds: [...new Map(input.saves.map((save) => [save.member, save.id])).values()] }) };

function app(who: Student): Hono<AuthEnv> {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: who.profileId, account: { id: who.accountId, email: who.email },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: who.name, preferredLocale: 'ko-KR' } } as never);
    await next();
  };
  const deps = { getDatabase: () => t.db as never, authMiddleware, available: () => true, mayOrganize: (email: string) => email === ORGANIZER,
    askWeekReading: (profileId: string, groupId: string) => writeWeekReading(t.db as never, weekWriter as never, { profileId, groupId }),
    askPodSteps: (_who: string, groupId: string) => writePodSteps(t.db as never, stepWriter as never, groupId) };
  return new Hono<AuthEnv>().route('/api/inspirations', createCohortPlacementRoutes(deps)).route('/api/groups', createCohortRoutes(deps));
}
async function ask<T = Record<string, never>>(who: Student, method: string, path: string, body?: unknown, want: number | null = null): Promise<T> {
  const res = await app(who).request(path, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const said = await res.text();
  if (want === null ? res.status >= 400 : res.status !== want) throw new Error(`${method} ${path} for ${who.name}: ${res.status} ${said.slice(0, 300)}`);
  return (said ? JSON.parse(said) : {}) as T;
}
const at = (path: string) => `/api/groups/${cohort.id}${path}`;

async function seed(n: number, name: string, email = `student-${n}@example.test`): Promise<Student> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', ${name}, 'ko-KR') RETURNING id`;
  const interest = Math.floor(n / 5);
  return { n, name, email, profileId: profile!.id as string, accountId: account!.id as string, interest, alone: interest === 5,
    hidden: `숨긴말${n}호`, takenBack: `되돌린말${n}호`, saves: [], gone: false };
}
async function keep(who: Student, text: string, moment: number | null) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${text}) RETURNING id`;
  const id = row!.id as string;
  if (moment !== null) await ask(who, 'PUT', `/api/inspirations/${id}/groups/${cohort.id}`, { momentId: moments[moment]!.id });
  return id;
}

/** Every door that reads, for everyone still inside: whose words came out? */
async function everyoneLooks(stage: string) {
  const everyone = [...students, organizer];
  for (const who of [...inside(), organizer]) {
    const doors = ['/moments', '/people', '/field', ...moments.map((moment) => `/field?moment=${moment.id}`), ...moments.map((moment) => `/moments/${moment.id}/after`),
      '/pod', '/week-reading', '/week-reading/offer', '/tonight', '/meetings', '/roster', '/reading-totals', '/outcomes', '/meeting-totals', '/pod-proposals'].map(at);
    for (const path of ['/api/groups', ...doors, ...who.saves.map((id) => `/api/inspirations/${id}/who-else`)]) {
      const res = await app(who).request(path), said = await res.text();
      expect(res.status, `${stage}: ${path} broke for ${who.name}: ${said.slice(0, 200)}`).toBeLessThan(500);
      if (/roster|totals|outcomes|proposals/.test(path)) expect(res.status, `${stage}: ${path} for ${who.name}`).toBe(who === organizer ? 200 : 404);
      for (const other of everyone) if (other !== who) for (const word of [other.hidden, other.takenBack, other.email])
        expect(said.includes(word), `${stage}: ${path} sent ${who.name} something of ${other.name}'s`).toBe(false);
      for (const left of students.filter((one) => one.gone)) expect(said.includes(left.name), `${stage}: ${path} still names ${left.name}`).toBe(false);
    }
  }
}
type Meeting = { id: string; name?: string; mine?: string | null } & Record<string, unknown>;
const meetingsOf = async (who: Student) => (await ask<{ meetings: Meeting[] }>(who, 'GET', at('/meetings'))).meetings;

beforeAll(async () => {
  t = await createTestDatabase(); await t.truncateAll();
  organizer = await seed(-5, '운영자', ORGANIZER);
  for (let n = 0; n < 30; n += 1) students.push(await seed(n, `${SURNAMES[n % 5]}학생${String.fromCharCode(0xac00 + n * 28)}`));
}, 60_000);
afterAll(async () => { await t?.cleanup(); });

it('thirty students join, and keep things for five days in and out of the cohort', async () => {
  cohort = (await ask<{ cohort: typeof cohort }>(organizer, 'POST', '/api/groups', { name: '2027 서울', timezone: 'Asia/Seoul' }, 201)).cohort;
  const day = 86_400_000, start = Date.now() - 4 * day;
  moments = (await ask<{ moments: typeof moments }>(organizer, 'PUT', at('/moments'), { moments: Array.from({ length: 5 }, (_, n) => ({ title: `${n + 1}일차 talk`, speaker: `연사 ${n + 1}`,
    startsAt: new Date(start + n * day - 3_600_000).toISOString(), endsAt: new Date(start + n * day + 3_600_000).toISOString() })) })).moments;
  for (const who of students) await ask(who, 'POST', '/api/groups/join', { code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'ko-KR' });
  await everyoneLooks('joined');
  for (const who of students) {
    const own = INTERESTS[who.interest]!;
    /* one alone keeps only their own; the others keep two of what their five keep */
    const texts = who.alone ? [own[who.n % 5]!, `${own[who.n % 5]!} 다시 읽음`] : [own[who.n % 5]!, own[(who.n + 1) % 5]!];
    for (const [k, text] of texts.entries()) who.saves.push(await keep(who, text, (who.n + k) % 5));
    await keep(who, `${who.hidden} 혼자 볼 것`, null);
    const back = await keep(who, `${who.takenBack} 잘못 넣음`, who.n % 5);
    await ask(who, 'DELETE', `/api/inspirations/${back}/groups/${cohort.id}`);
  }
  await everyoneLooks('kept');
}, 180_000);

it('two rounds of meetings: a yes shows to nobody until it is returned', async () => {
  await ask(organizer, 'POST', at('/meetings'), {}, 201);
  const [first] = students, before = new Map<number, string>();
  for (const who of students) before.set(who.n, JSON.stringify(await meetingsOf(who)));
  const mine = (await meetingsOf(first!))[0];
  expect(mine, 'the first student was suggested nobody').toBeDefined();
  await ask(first!, 'PUT', at(`/meetings/${mine!.id}/answer`), { answer: 'keep_talking' });
  for (const who of students.slice(1)) expect(JSON.stringify(await meetingsOf(who)), `${who.name} could tell that somebody had said yes`).toBe(before.get(who.n));
  for (const who of students.slice(1)) for (const meeting of await meetingsOf(who)) await ask(who, 'PUT', at(`/meetings/${meeting.id}/answer`), { answer: who.n % 4 === 3 ? 'not_now' : 'keep_talking' });
  await ask(organizer, 'POST', at('/meetings'), {}, 201);
  await everyoneLooks('met');
}, 120_000);

it('each reads their own week, and it rests on their own saves', async () => {
  for (const who of students) {
    await ask(who, 'POST', at('/week-reading'), {});
    const { reading } = await ask<{ reading: { id: string; saves: Array<{ text: string }> } | null }>(who, 'GET', at('/week-reading'));
    expect(reading, `${who.name} has no week to read`).not.toBeNull();
    await ask(who, 'PUT', at(`/week-reading/${reading!.id}/answer`), { verdict: who.n % 3 ? 'true' : 'partly', novelty: 'new' });
  }
  await everyoneLooks('read');
}, 120_000);

it('pods from those who said yes; one says no, one leaves, one is erased, and none of them is left in any answer', async () => {
  const no = students[7]!, leaver = students[12]!, erased = students[18]!;
  for (const who of students) if (who !== no) await ask(who, 'PUT', at('/pod-yes'), { city: CITIES[who.n % 4] });
  type Proposals = { proposals: Array<{ id: string; status: string; members: Array<{ profileId: string }> }> };
  const proposed = await ask<Proposals>(organizer, 'POST', at('/pod-proposals'), {}, 201);
  const waiting = proposed.proposals.filter((one) => one.status === 'proposed');
  expect(waiting.flatMap((one) => one.members.map((member) => member.profileId))).not.toContain(no.profileId);
  await everyoneLooks('proposed');
  for (const one of waiting) await ask(organizer, 'POST', at(`/pod-proposals/${one.id}/decision`), { approve: true });
  await ask(organizer, 'POST', at('/pod-steps'), {});
  await everyoneLooks('in pods');
  await ask(leaver, 'POST', at('/leave'), {}); leaver.gone = true;
  await eraseAccount(erased.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined }); erased.gone = true;
  await everyoneLooks('two are gone');
}, 180_000);

it('and nobody inside was left with nothing', async () => {
  const given = [];
  for (const who of inside()) {
    const elses = (await Promise.all(who.saves.map((id) => ask<{ people: unknown[] }>(who, 'GET', `/api/inspirations/${id}/who-else`)))).flatMap((row) => row.people);
    const { pod } = await ask<{ pod: { step?: unknown; members?: unknown[] } | null }>(who, 'GET', at('/pod'));
    given.push({ n: who.n, name: who.name, alone: who.alone, whoElse: elses.length, meetings: (await meetingsOf(who)).length, pod: Boolean(pod), step: Boolean(pod?.step) });
  }
  for (const one of given) {
    expect(one.meetings, `${one.name} was suggested nobody all week`).toBeGreaterThan(0);
    if (one.n === 7) continue;
    expect(one.pod, `${one.name} said yes to a pod and is in none`).toBe(true);
    /* two of them left; the ones who stayed still have something to do together */
    expect(one.step, `${one.name}'s pod has nothing to do together`).toBe(true);
  }
  expect(given.find((one) => one.n === 7)!.pod).toBe(false);
  if (process.env.REHEARSAL_TABLE) console.table(given);
}, 60_000);
