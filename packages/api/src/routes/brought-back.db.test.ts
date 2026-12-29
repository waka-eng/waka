/**
 * One of their own, brought back: what is chosen and when, on a scripted clock, what a
 * press keeps and takes back, and that nobody but the student can read any of it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the session, so a
 * student, a classmate, the organizer, an agent and a stranger can each be asked;
 * `humanSessionsOnly` is the real one. The clock and the `WAKA_COHORTS` switch are
 * injected, because the rules are about days and the switch is environment. The database
 * is real, every migration applied, so its own constraints refuse what they refuse.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createBroughtBackRoutes } from './brought-back.js';

let t: TestDatabase, seq = 0, now = new Date(), programs = true;
/* The program: 25 to 29 January 2027 in Seoul, the last talk ending at six in the evening. */
const seoul = (day: string, time = '12:00') => new Date(`${day}T${time}:00+09:00`);
const HOME = seoul('2027-01-30', '05:00');
const after = (days: number, hours = 6) => new Date(HOME.getTime() + days * 86_400_000 + hours * 3_600_000);
const WISH = '우리 동네에도 이런 저녁이 있으면 좋겠다. 네 명이면 되지 않을까';
const GARAGE = '차고 문을 열어 놓고 지나가는 사람한테 만들던 걸 보여 준다고 했다';
const PAPER = '호텔 방에서 밤새 종이로 앱 화면을 그렸다. 오랜만에 시간 가는 줄 몰랐다';

interface Person { profileId: string; session: AuthenticatedSession }
async function person(type: 'human' | 'agent' = 'human'): Promise<Person> {
  seq += 1;
  const email = `back-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${email}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${type}, ${`학생 ${seq}`}) RETURNING id`;
  return { profileId: profile!.id, session: { sessionId: profile!.id, account: { id: account!.id, email }, profile: { id: profile!.id, accountId: account!.id, type, name: `학생 ${seq}`, preferredLocale: 'ko-KR' } } };
}
async function program(owner: Person, talks: Array<[Date, Date]> = [[seoul('2027-01-25', '10:00'), seoul('2027-01-25', '11:00')], [seoul('2027-01-29', '17:00'), seoul('2027-01-29', '18:00')]]): Promise<string> {
  seq += 1;
  const [group] = await t.sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone) VALUES ('겨울 프로그램', ${`BACK${seq}`}, ${owner.profileId}, 'cohort', 'Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${group!.id}, ${owner.profileId}, 'owner')`;
  for (const [from, to] of talks) await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${group!.id}, '강연', ${from.toISOString()}, ${to.toISOString()})`;
  return group!.id;
}
const join = (groupId: string, who: Person) => t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${who.profileId}, 'member')`;
async function save(who: Person, text: string, at: Date, more: { prompt?: string; via?: string; excluded?: boolean } = {}): Promise<string> {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, kind, source, prompt, arrived_via, memory_excluded_at, created_at)
    VALUES (${who.profileId}, ${text}, 'note', 'app', ${more.prompt ?? null}, ${more.via ?? null}, ${more.excluded ? at.toISOString() : null}, ${at.toISOString()}) RETURNING id`;
  return row!.id;
}
function appFor(who: Person | null) {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { if (!who) return c.json({ error: 'Authentication required' }, 401); c.set('session', who.session); await next(); };
  return new Hono<AuthEnv>().route('/api/brought-back', createBroughtBackRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, now: () => now, programs: () => programs }));
}
/** Midnight in Seoul of the day it is. */
const today = () => { const there = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10); return seoul(there, '00:00').toISOString(); };
const stands = async (who: Person) => (await (await appFor(who).request(`/api/brought-back?today=${encodeURIComponent(today())}`)).json() as { back: { kind: string; items: Array<{ id: string; words: string; answer: string | null }> } | null }).back;
const send = (who: Person | null, path: 'shown' | 'answer', body: object) => appFor(who).request(`/api/brought-back/${path}`, { method: path === 'shown' ? 'POST' : 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ today: today(), ...body }) });
const answer = async (who: Person | null, kind: string, id: string, said: string | null) => (await send(who, 'answer', { kind, id, answer: said })).status;
const rowsOf = (who: Person) => t.sql`SELECT kind, answer, inspiration_id FROM brought_back WHERE profile_id = ${who.profileId} ORDER BY shown_at, kind`;

async function student(): Promise<{ who: Person; owner: Person; groupId: string; wish: string; garage: string; paper: string }> {
  const owner = await person(), who = await person(), groupId = await program(owner);
  await join(groupId, who);
  const garage = await save(who, GARAGE, seoul('2027-01-25')), wish = await save(who, WISH, seoul('2027-01-28')), paper = await save(who, PAPER, seoul('2027-01-28', '23:40'));
  return { who, owner, groupId, wish, garage, paper };
}

beforeAll(async () => { t = await createTestDatabase(); }, 240_000);
afterAll(async () => { await t?.cleanup(); });
beforeEach(() => { programs = true; now = new Date(); });

describe('the last evening', () => {
  it('brings one of their own from the end of the last talk, a wish first, and not before it', async () => {
    const { who, wish } = await student();
    now = seoul('2027-01-29', '17:30'); expect(await stands(who)).toBeNull();
    now = seoul('2027-01-29', '18:05');
    const back = await stands(who);
    expect(back).toMatchObject({ kind: 'evening' });
    expect(back!.items[0]).toMatchObject({ id: wish, words: WISH });
    now = seoul('2027-01-30', '05:01'); expect((await stands(who))?.kind).toBe('week');
  });
  it('a talk taken off the schedule has no say in when the program ended', async () => {
    const { who, groupId } = await student();
    await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at, removed_at) VALUES (${groupId}, '빠진 강연', ${seoul('2027-02-20', '10:00').toISOString()}, ${seoul('2027-02-20', '11:00').toISOString()}, now())`;
    now = seoul('2027-01-29', '18:05');
    expect((await stands(who))?.kind).toBe('evening');
  });
  it('what they picked stays picked when the last talk is taken off and the end moves back', async () => {
    const { who, groupId, garage } = await student();
    now = seoul('2027-01-29', '20:00'); expect(await answer(who, 'evening', garage, 'picked')).toBe(200);
    await t.sql`UPDATE group_moments SET removed_at = now() WHERE group_id = ${groupId} AND starts_at > ${seoul('2027-01-28').toISOString()}`;
    expect(await rowsOf(who)).toMatchObject([{ kind: 'evening', answer: 'picked', inspiration_id: garage }]);
    /* home is now the 26th: five days on, it is still the one that comes back */
    now = seoul('2027-02-03'); expect(await stands(who)).toMatchObject({ kind: 'quiet', items: [{ id: garage }] });
  });
  it('a talk that ends after midnight is still that evening', async () => {
    const owner = await person(), who = await person(), groupId = await program(owner, [[seoul('2027-01-29', '22:00'), seoul('2027-01-30', '00:30')]]);
    await join(groupId, who); await save(who, WISH, seoul('2027-01-29', '23:00'));
    now = seoul('2027-01-30', '01:00'); expect((await stands(who))?.kind).toBe('evening');
    now = seoul('2027-01-30', '05:01'); expect(await stands(who)).toBeNull();
  });
  it('another is offered when one is passed, one pick ends it, and the pick can be taken back', async () => {
    const { who, wish, garage } = await student();
    now = seoul('2027-01-29', '20:00');
    expect(await answer(who, 'evening', wish, 'passed')).toBe(200);
    expect((await stands(who))!.items.map(item => item.id)).not.toContain(wish);
    expect(await answer(who, 'evening', garage, 'picked')).toBe(200);
    expect(await stands(who)).toBeNull();
    expect(await answer(who, 'evening', garage, null)).toBe(200);
    expect((await stands(who))!.items[0]!.id).toBe(garage);
  });
  it('never what is not theirs to be reminded of', async () => {
    const owner = await person(), who = await person(), groupId = await program(owner), at = seoul('2027-01-26');
    await join(groupId, who);
    await save(who, 'https://example.test/a-long-article-about-garages', at);
    await save(who, '할머니 장례식에서 못 한 말이 있었으면 좋겠다고 생각했다', at);
    await save(who, '나는 네 명이 모이는 저녁을 만들고 싶어요', at, { prompt: '뭘 하고 싶어요?' });
    await save(who, '친구가 보내 준 글을 그대로 저장한 것이다', at, { via: 'share' });
    await save(who, '이건 WAKA에서 빼 달라고 한 것이다 정말로', at, { excluded: true });
    await save(who, '좋다', at);
    await save(await person(), WISH, at);
    now = seoul('2027-01-29', '20:00');
    expect(await stands(who)).toBeNull();
  });
});

describe('the first day back', () => {
  const read = (groupId: string, who: Person, ids: string[], verdict: string | null = null) => t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, verdict, answered_at) VALUES (${groupId}, ${who.profileId}, '요즘은 만드는 것보다 보여 주는 쪽이 궁금한가 봐요.', ${ids}, 3, ${verdict}, ${verdict ? now.toISOString() : null})`;
  it('says the week once, on the first day home is opened', async () => {
    const { who, groupId, wish } = await student();
    now = after(2); await read(groupId, who, [wish]);
    expect(await stands(who)).toMatchObject({ kind: 'week', items: [], reading: { body: '요즘은 만드는 것보다 보여 주는 쪽이 궁금한가 봐요.', verdict: null } });
    expect((await send(who, 'shown', { kind: 'week', id: null })).status).toBe(200);
    expect((await send(who, 'shown', { kind: 'week', id: null })).status).toBe(200);
    expect(await rowsOf(who)).toHaveLength(1);
    expect(await stands(who)).toMatchObject({ kind: 'week' });
    now = after(3); expect(await stands(who)).toBeNull();
  });
  it('one they answered already is not said again; with none written they can ask for it, if there is a week to read', async () => {
    const { who, groupId, wish, garage } = await student();
    now = after(0); expect(await stands(who)).toMatchObject({ kind: 'week', reading: null });
    await read(groupId, who, [wish], 'true'); expect(await stands(who)).toBeNull();
    await t.sql`DELETE FROM week_readings WHERE profile_id = ${who.profileId}`; await t.sql`DELETE FROM inspirations WHERE id = ${garage}`;
    expect(await stands(who)).toBeNull();
  });
});

describe('the first quiet days at home', () => {
  it('brings back the one they picked, once, after five days with nothing saved', async () => {
    const { who, wish, garage } = await student();
    now = seoul('2027-01-29', '20:00'); await answer(who, 'evening', garage, 'picked');
    now = after(4); expect(await stands(who)).toBeNull();
    now = after(5); expect(await stands(who)).toMatchObject({ kind: 'quiet', items: [{ id: garage }] });
    expect((await send(who, 'shown', { kind: 'quiet', id: wish })).status).toBe(404);
    expect((await send(who, 'shown', { kind: 'quiet', id: garage })).status).toBe(200);
    expect(await stands(who)).toMatchObject({ kind: 'quiet' });
    now = after(6); expect(await stands(who)).toBeNull();
    now = after(20); expect(await stands(who)).toBeNull();
  });
  it('waits while they are saving, and is not said again once it was answered', async () => {
    const { who, wish } = await student();
    await save(who, '학교 앞 문구점이 문을 닫는다고 써 붙였다', after(4));
    now = after(6); expect(await stands(who)).toBeNull();
    now = after(9); expect(await stands(who)).toMatchObject({ kind: 'quiet', items: [{ id: wish }] });
    expect(await answer(who, 'quiet', wish, 'sent')).toBe(200);
    expect(await stands(who)).toBeNull();
  });
});

describe('whose it is', () => {
  it('nothing of a program while programs are off, and nothing for an agent or a stranger', async () => {
    const { who } = await student();
    now = seoul('2027-01-29', '20:00'); programs = false;
    expect(await stands(who)).toBeNull();
    programs = true;
    expect((await appFor(null).request(`/api/brought-back?today=${today()}`)).status).toBe(401);
    expect((await appFor(await person('agent')).request(`/api/brought-back?today=${today()}`)).status).toBe(403);
  });
  it('a classmate and the organizer cannot answer, mark or read it, and the organizer is asked nothing', async () => {
    const { who, owner, groupId, wish } = await student(), classmate = await person();
    await join(groupId, classmate);
    now = seoul('2027-01-29', '20:00'); await answer(who, 'evening', wish, 'picked');
    for (const other of [owner, classmate]) {
      expect(await answer(other, 'evening', wish, null)).toBe(404);
      expect((await send(other, 'shown', { kind: 'evening', id: wish })).status).toBe(404);
      expect(JSON.stringify(await stands(other))).not.toContain(wish);
    }
    expect(await stands(owner)).toBeNull();
    expect(await rowsOf(who)).toMatchObject([{ kind: 'evening', answer: 'picked' }]);
  });
  it('goes with the inspiration, and with the seat', async () => {
    const { who, groupId, wish, garage } = await student();
    now = seoul('2027-01-29', '20:00'); await answer(who, 'evening', wish, 'passed'); await answer(who, 'evening', garage, 'picked');
    await t.sql`DELETE FROM inspirations WHERE id = ${garage}`;
    expect(await rowsOf(who)).toHaveLength(1);
    await t.sql`DELETE FROM group_members WHERE group_id = ${groupId} AND profile_id = ${who.profileId}`;
    expect(await rowsOf(who)).toHaveLength(0);
  });
});
