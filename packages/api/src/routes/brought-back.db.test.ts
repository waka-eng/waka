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
import { and, eq } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { readdirSync, readFileSync } from 'node:fs';
import { join as path } from 'node:path';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { inspirations } from '../db/index.js';
import { mayComeBack } from '../lib/brought-back.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createBroughtBackRoutes } from './brought-back.js';
import { createCohortRoutes } from './cohorts.js';

let t: TestDatabase, seq = 0, now = new Date(), programs = true, anybody = false;
/* The program: 25 to 29 January 2027 in Seoul, the last talk ending at six in the evening. */
const seoul = (day: string, time = '12:00') => new Date(`${day}T${time}:00+09:00`);
const HOME = seoul('2027-01-30', '05:00');
const after = (days: number, hours = 6) => new Date(HOME.getTime() + days * 86_400_000 + hours * 3_600_000);
const WISH = '우리 동네에서도 이런 저녁을 열어 보고 싶다. 네 명이면 되지 않을까';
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
  return new Hono<AuthEnv>().route('/api/brought-back', createBroughtBackRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, now: () => now, programs: () => programs, ...(anybody ? { anybody: true as const } : {}) }));
}
/** What they pressed on the last evening. */
const pick = async (who: Person, id: string) => { now = seoul('2027-01-29', '20:00'); expect(await answer(who, 'evening', id, 'picked')).toBe(200); };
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
beforeEach(() => { programs = true; anybody = false; now = new Date(); });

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
    await save(who, '저녁마다 외로워서 잠이 안 온다고 적어 둔다', at);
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
    now = after(0); expect(await stands(who)).toMatchObject({ kind: 'week', program: '겨울 프로그램', reading: null });
    await read(groupId, who, [wish], 'true'); expect(await stands(who)).toBeNull();
    await t.sql`DELETE FROM week_readings WHERE profile_id = ${who.profileId}`; await t.sql`DELETE FROM inspirations WHERE id = ${garage}`;
    expect(await stands(who)).toBeNull();
  });
  /* Each of these leaves three saves and no week in them: what is counted is what there is to read, not the saves. */
  it('three saves are not a week when one is left alone, says nothing, says another over again or came before the week', async () => {
    const other = await student();
    now = after(0); expect(await stands(other.who)).toMatchObject({ kind: 'week', reading: null });
    const cases: Array<[string, (of: Awaited<ReturnType<typeof student>>) => Promise<unknown>]> = [
      ['tender', ({ garage }) => t.sql`UPDATE inspirations SET tender = true WHERE id = ${garage}`],
      ['taken out of WAKA', ({ garage }) => t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${garage}`],
      ['nothing to read', ({ garage }) => t.sql`UPDATE inspirations SET text = '' WHERE id = ${garage}`],
      ['the same words', ({ garage }) => t.sql`UPDATE inspirations SET text = ${WISH} WHERE id = ${garage}`],
      ['hard, by its words', ({ garage }) => t.sql`UPDATE inspirations SET text = '할머니 장례식에서 못 한 말이 있었다' WHERE id = ${garage}`],
      ['before the week', ({ garage }) => t.sql`UPDATE inspirations SET created_at = ${seoul('2027-01-24', '09:59').toISOString()} WHERE id = ${garage}`],
      ['its talk taken off', ({ groupId }) => t.sql`UPDATE group_moments SET removed_at = now() WHERE group_id = ${groupId} AND starts_at < ${seoul('2027-01-28').toISOString()}`],
    ];
    for (const [why, change] of cases) {
      const one = await student(); await change(one);
      now = after(0); expect(await stands(one.who), why).toBeNull();
    }
    const edge = await student(); await t.sql`UPDATE inspirations SET created_at = ${seoul('2027-01-24', '10:00').toISOString()} WHERE id = ${edge.garage}`;
    expect(await stands(edge.who)).toMatchObject({ kind: 'week', reading: null });
  });
  it('a reading that rests on one left alone is not said, and the week can be asked for again only while there is one', async () => {
    const { who, groupId, wish, garage } = await student();
    now = after(0); await read(groupId, who, [wish]);
    await t.sql`UPDATE inspirations SET tender = true WHERE id = ${wish}`;
    expect(await stands(who)).toBeNull();
    await save(who, '골목 끝 빵집은 문 닫기 전에 불을 하나씩 끈다', seoul('2027-01-28')); expect(garage).not.toBe(wish);
    expect(await stands(who)).toMatchObject({ kind: 'week', reading: null });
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
  it('somebody who picked nothing is brought nothing of theirs, then or three weeks on', async () => {
    const { who, wish } = await student();
    now = seoul('2027-01-29', '20:00'); await answer(who, 'evening', wish, 'passed');
    for (const day of [5, 12, 21, 40, 61, 100]) { now = after(day); expect(await stands(who), `day ${day}`).toBeNull(); }
    expect((await send(who, 'shown', { kind: 'quiet', id: wish })).status).toBe(404);
    expect(await answer(who, 'stayed', wish, 'still')).toBe(404);
  });
  it('waits while they are saving, and is not said again once it was answered', async () => {
    const { who, wish } = await student(); await pick(who, wish);
    await save(who, '학교 앞 문구점이 문을 닫는다고 써 붙였다', after(4));
    now = after(6); expect(await stands(who)).toBeNull();
    now = after(9); expect(await stands(who)).toMatchObject({ kind: 'quiet', items: [{ id: wish }] });
    expect(await answer(who, 'quiet', wish, 'sent')).toBe(200);
    expect(await stands(who)).toBeNull();
  });
});

describe('which wants stayed', () => {
  it('three weeks on, the one they picked that evening and nothing else of the week, and not before', async () => {
    const { who, wish } = await student(); await pick(who, wish);
    now = after(20.5); expect((await stands(who))?.kind).toBe('quiet');
    now = after(21); expect(await stands(who)).toMatchObject({ kind: 'stayed', items: [{ id: wish, answer: null }] });
    now = after(59); expect((await stands(who))?.kind).toBe('stayed');
    now = after(61); expect(await stands(who), 'the program has no question left, and nobody else is asked one').toBeNull();
  });
  it('one press, changed and taken back the same visit and not later', async () => {
    const { who, wish, garage } = await student(); await pick(who, wish); now = after(21);
    expect(await answer(who, 'stayed', garage, 'did'), 'one they never picked').toBe(404);
    expect(await answer(who, 'stayed', wish, 'did')).toBe(200); expect(await stands(who)).toBeNull();
    expect(await answer(who, 'stayed', wish, 'gone_quiet')).toBe(200);
    expect(await answer(who, 'stayed', wish, null)).toBe(200);
    expect((await stands(who))!.items).toMatchObject([{ id: wish, answer: null }]);
    expect(await answer(who, 'stayed', wish, 'still')).toBe(200);
    now = after(23); expect(await answer(who, 'stayed', wish, 'gone_quiet'), 'changed two days later').toBe(409);
    expect(await stands(who)).toBeNull();
  });
  it('one that gave them nothing to do comes back plainly in the first of those days, is never counted as asked, and not once they have felt it', async () => {
    const { who, garage } = await student(), felt = await student(); await pick(who, garage); await pick(felt.who, felt.garage);
    now = after(21); expect(await stands(who)).toMatchObject({ kind: 'stayed', items: [{ id: garage }] });
    now = after(27); expect((await stands(who))?.kind).toBe('stayed'); now = after(29); expect(await stands(who), 'nothing was marked, and it does not stand for five weeks').toBeNull();
    now = after(21); expect((await stands(felt.who))?.kind).toBe('stayed');
    await t.sql`INSERT INTO line_reactions(profile_id, save_id, body_revision, kind, said_to) VALUES (${felt.who.profileId}, ${felt.garage}, 1, 'no', 'memory')`;
    expect(await stands(felt.who)).toBeNull();
  });
  it('seen and left, it stands for a week and is not asked again; somebody who opens WAKA on day fifty is asked then', async () => {
    const { who, wish } = await student(), late = await student(); await pick(who, wish); await pick(late.who, late.wish);
    now = after(21); await send(who, 'shown', { kind: 'stayed', id: wish });
    now = after(27); expect((await stands(who))?.kind).toBe('stayed');
    now = after(29); expect(await stands(who)).toBeNull();
    now = after(50); expect((await stands(late.who))?.kind).toBe('stayed');
  });
  it('one that may not come back any more is left out, and nothing is said about it', async () => {
    const { who, wish } = await student(); await pick(who, wish);
    await t.sql`UPDATE inspirations SET text = '할머니 장례식에서 못 한 말이 있었으면 좋겠다고 생각했다' WHERE id = ${wish}`;
    for (const day of [5, 21]) { now = after(day); expect(await stands(who)).toBeNull(); }
  });
  /* As the readers keep it (`keepTender`): of the material as it is now, whatever its words. */
  const judged = (id: string, yes: boolean) => t.sql`UPDATE inspirations i SET tender = ${yes}, tender_revision = r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id = i.id AND i.id = ${id}`;
  it('the evening leaves out one judged tender, and asks the word lists only of what was never judged', async () => {
    const { who, wish } = await student(), hard = await save(who, '할머니 장례식에서 못 한 말이 있었으면 좋겠다고 생각했다', seoul('2027-01-27'));
    now = seoul('2027-01-29', '20:00'); const ids = async () => (await stands(who))!.items.map(item => item.id);
    expect(await ids()).toContain(wish); expect(await ids(), 'the lists, while nobody judged it').not.toContain(hard);
    await judged(wish, true); expect(await ids()).not.toContain(wish);
    await judged(hard, false); expect(await ids()).toContain(hard);
    await t.sql`UPDATE inspirations SET text = '할머니 장례식에서 울었으면 좋겠다고 생각했다' WHERE id = ${hard}`;
    expect(await ids(), 'its words changed, so the no is of something else').not.toContain(hard);
  });
  it('one judged tender after they picked it: the quiet days and the three weeks say nothing', async () => {
    const { who, wish } = await student(); await pick(who, wish);
    for (const day of [5, 21]) {
      now = after(day); expect(await stands(who)).toMatchObject({ items: [{ id: wish }] });
      await judged(wish, true); expect(await stands(who)).toBeNull();
      expect((await send(who, 'shown', { kind: day === 5 ? 'quiet' : 'stayed', id: wish })).status).toBe(404);
      await judged(wish, false);
    }
  });
  it('gone quiet: still saved and still read, brought up by nothing, until something newer touches it', async () => {
    const { who, wish } = await student(); await pick(who, wish); now = after(35);
    const may = async () => (await t.db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, who.profileId), mayComeBack(who.profileId)))).map(row => row.id);
    expect(await may()).toContain(wish);
    expect(await answer(who, 'stayed', wish, 'gone_quiet')).toBe(200);
    expect(await may()).not.toContain(wish);
    expect(await t.sql`SELECT text, memory_excluded_at FROM inspirations WHERE id = ${wish}`).toMatchObject([{ text: WISH, memory_excluded_at: null }]);
    const newer = await save(who, '문구점 아저씨가 저녁마다 의자를 내놓는다', after(36));
    expect(await may(), 'a newer one that has nothing to do with it').not.toContain(wish);
    await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, connects_to) VALUES (${who.profileId}, ${newer}, '둘 다 저녁에 의자를 내놓는 얘기네요.', ${[wish]})`;
    expect(await may()).toContain(wish);
  });
});

describe('anybody, in no program, who has saved nothing for a month', () => {
  const alone = async () => { const who = await person(); now = after(0); return { who, wish: await save(who, WISH, after(-40)), garage: await save(who, GARAGE, after(-45)) }; };
  const pressed = async (who: Person, id: string, days = -39) => { const groupId = await program(await person()); await join(groupId, who);
    await t.sql`INSERT INTO brought_back (profile_id, group_id, inspiration_id, kind, answer, shown_at, answered_at) VALUES (${who.profileId}, ${groupId}, ${id}, 'evening', 'picked', ${after(days).toISOString()}, ${after(days).toISOString()})`; };
  it('is asked about nothing as it ships, whatever they saved or pressed', async () => {
    const { who, wish } = await alone(); await pressed(who, wish); programs = false;
    expect(await stands(who)).toBeNull();
    expect((await send(who, 'shown', { kind: 'alone', id: wish })).status).toBe(404);
    expect(await answer(who, 'alone', wish, 'still')).toBe(404);
  });
  it('were it on: only one they pressed themselves, that day, once', async () => {
    const { who, wish } = await alone(); programs = false; anybody = true;
    expect(await stands(who), 'nothing they pressed').toBeNull();
    await pressed(who, wish);
    expect(await stands(who)).toMatchObject({ kind: 'alone', groupId: null, items: [{ id: wish }] });
    expect(await answer(who, 'alone', wish, 'still')).toBe(200);
    expect(await stands(who)).toBeNull();
    now = after(31); expect(await stands(who), 'the same one asked twice').toBeNull();
  });
  it('were it on: nothing for somebody who saved this month, or never', async () => {
    const { who, wish } = await alone(); programs = false; anybody = true; await pressed(who, wish); await save(who, '좋아하는 의자를 하나 샀다 앉아 보니 좋다', after(-10));
    expect(await stands(who)).toBeNull(); expect(await stands(await person())).toBeNull();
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
  it('no door an organizer or a classmate has says a word of it: not the answer, the inspiration or its words', async () => {
    const { who, owner, groupId, wish } = await student(), classmate = await person();
    await join(groupId, classmate);
    await pick(who, wish); now = after(21);
    const said = (await stands(who))!.items; expect(said).toHaveLength(1);
    expect(await answer(who, 'stayed', wish, 'gone_quiet')).toBe(200);
    const [row] = await t.sql`SELECT id FROM brought_back WHERE profile_id = ${who.profileId} AND answer = 'gone_quiet'`;
    const [moment] = await t.sql`SELECT id FROM group_moments WHERE group_id = ${groupId} LIMIT 1`;
    let doors = 0;
    for (const reader of [owner, classmate]) {
      const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', reader.session); await next(); };
      const routes = createCohortRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, available: () => true, mayOrganize: () => true });
      const app = new Hono<AuthEnv>().route('/api/groups', routes);
      const paths = [...new Set(routes.routes.filter(route => route.method === 'GET' && !route.path.includes('*')).map(route => route.path))];
      expect(paths.length).toBeGreaterThan(12);
      for (const at of paths) {
        const res = await app.request(`/api/groups${at.replace(/:(?:groupId|id)/u, groupId).replace(':momentId', moment!.id).replace(/:\w+/gu, groupId)}`), body = await res.text();
        if (res.status === 200) doors += 1;
        for (const word of [row!.id, ...said.flatMap(one => [one.id, one.words]), 'gone_quiet', 'goneQuiet', 'brought']) expect(body, `${at} says ${word}`).not.toContain(word);
      }
    }
    expect(doors, 'every door was shut, so nothing was read').toBeGreaterThan(10);
  });
  it('only these files read the table, and all but the counting one by one person\'s id', () => {
    const root = path(import.meta.dirname, '..'), reads: string[] = [];
    /* The queue has a mark of the same name in a job, in quotes: that is not this table. */
    const walk = (dir: string) => { for (const file of readdirSync(dir, { withFileTypes: true })) {
      const at = path(dir, file.name);
      if (file.isDirectory()) walk(at);
      else if (/\.ts$/u.test(file.name) && !/\.test\.ts$/u.test(file.name) && /\bbrought_back\b|(?<!')\bbroughtBack\b/u.test(readFileSync(at, 'utf8'))) reads.push(at.slice(root.length + 1));
    } };
    walk(root);
    expect(reads.sort()).toEqual(['db/schema-brought-back.ts', 'lib/brought-back.ts', 'lib/profile-export.ts', 'lib/program-month-on.ts']);
    /* every statement on it in the rules' own file names the person */
    const own = readFileSync(path(root, 'lib/brought-back.ts'), 'utf8');
    for (const found of own.matchAll(/(?:from|update)\(broughtBack\)|FROM brought_back/gu)) expect(own.slice(found.index, found.index + 420), own.slice(found.index, found.index + 80)).toMatch(/profileId, profileId\)|\.where\(mine\)|profile_id = \$\{profileId\}/u);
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
