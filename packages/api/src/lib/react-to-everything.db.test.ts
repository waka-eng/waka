/** A FACE AT WHATEVER WAKA SAYS THERE, AND WHAT IT DOES FOR EACH KIND (founder, 2026-12-30: "if something is
 * not a top of mind, still label this as like what type of thing it is and still let them react to it").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the wake of the background worker in `./queue.js`, which would call
 * out of the process. Real rows in a disposable local database, through the routes a page calls. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { feltSave } from '../../../web/src/lib/line-reactions.js';
import { createHunchRoutes } from '../routes/hunches.js';
import { createTopOfMindRoutes } from '../routes/top-of-mind.js';
import { eraseAccount } from './account-erasure.js';
import type { FeltElsewhere as ApiFelt } from './felt-near.js';
import type { AuthEnv } from './middleware.js';
import { loadHunchInput } from './hunches.js';
import { loadPersonAnswers, withSaveCorrections } from './person-answers.js';
import { saidNo } from './said-no.js';

vi.mock('./queue.js', async original => ({ ...await original<typeof import('./queue.js')>(), wakeCommittedBackgroundJobs: vi.fn() }));

let t: TestDatabase;
beforeAll(async () => { process.env.WAKA_ASKED_BEFORE = '1'; t = await createTestDatabase(); });
afterAll(async () => { delete process.env.WAKA_ASKED_BEFORE; await t?.cleanup(); });

const LINE = '저녁은 셋이 먹을 때 제일 길어요.', THOUGHT = '작은 상 하나면 자리가 오래 가요.', ASKED = '셋이 앉는 저녁이 그 답 같아요.', NIGHT = '오늘은 작은 자리만 골랐네요.', OWN = '작은 자리를 먼저 고른다.';
const today = () => new Date().toISOString().slice(0, 10);

/** One person who has each kind once. `reading`: whether there is one yet. */
async function person(reading = true) {
  const one = async (query: Promise<Record<string, unknown>[]>) => (await query)[0]!.id as string;
  const accountId = await one(t.sql`INSERT INTO accounts(email) VALUES (${`${randomUUID()}@example.test`}) RETURNING id`);
  const profileId = await one(t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${accountId},'human','Someone') RETURNING id`);
  const save = (text: string, days: number) => one(t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${new Date(Date.now() - days * 86_400_000).toISOString()}) RETURNING id`);
  const memo = await save('작은 상 하나.', 3), met = await save('셋이 앉는 저녁.', 9), alone = await save('강가를 걷다.', 12);
  const signal = await one(t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},'작은 방을 선호한다.') RETURNING id`);
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signal},${memo})`;
  const past = await one(t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,replaced_at) VALUES (${profileId},1,'superseded','initial',now()) RETURNING id`);
  const question = await one(t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${past},'question','누구랑 먹을 때 제일 길어져요?',0) RETURNING id`);
  if (reading) {
    const live = await one(t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profileId},2,'live','initial') RETURNING id`);
    const line = await one(t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${live},'pattern',${LINE},0) RETURNING id`);
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line},${signal},${profileId})`;
  }
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES (${profileId},${memo},${THOUGHT})`;
  await t.sql`INSERT INTO asked_before(profile_id,entry_id,top_of_mind_id,body_revision,inspiration_id,span,sentence,answered_at) VALUES (${profileId},${question},${past},1,${met},'셋이',${ASKED},now())`;
  const group = await one(t.sql`INSERT INTO groups(name,created_by_profile_id,join_code) VALUES ('Supper',${profileId},${randomUUID()}) RETURNING id`);
  await t.sql`INSERT INTO group_members(group_id,profile_id) VALUES (${group},${profileId}) ON CONFLICT DO NOTHING`;
  const night = await one(t.sql`INSERT INTO tonight_lines(group_id,profile_id,evening,body,inspiration_ids,trace) VALUES (${group},${profileId},${today()},${NIGHT},${[memo]}::uuid[],'{"rule":"x","writer":"x","read":[],"refused":[]}'::jsonb) RETURNING id`);
  const principle = await one(t.sql`INSERT INTO principles(profile_id,statement,type,state,origin,rank,locked_at,held_since) VALUES (${profileId},${OWN},'maxim','held','declared',0,now(),now()) RETURNING id`);
  const sessionId = await one(t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES (${profileId},${randomUUID().replaceAll('-', '').padEnd(64, '0')},now() + interval '1 day') RETURNING id`);
  const who = { accountId, profileId, sessionId, memo, met, alone, signal, question, night, principle };
  return { ...who, ...client(who) };
}
function client(who: { accountId: string; profileId: string; sessionId: string }, session: Record<string, unknown> = {}, type = 'human') {
  const app = new Hono<AuthEnv>(), deps = { getDatabase: () => t.db as never, authMiddleware: (async (c: never, next: () => Promise<void>) => {
    (c as { set: (key: string, value: unknown) => void }).set('session', { sessionId: who.sessionId, account: { id: who.accountId, email: 'fixture@example.test' }, profile: { id: who.profileId, accountId: who.accountId, type, name: 'Someone', preferredLocale: 'ko-KR' }, ...session });
    await next(); }) as never };
  app.route('/top-of-mind', createTopOfMindRoutes(deps)); app.route('/hunch', createHunchRoutes(deps as never));
  const send = (method: string, id: string, body: unknown, more = '') => app.request(`/top-of-mind/entries/${id}/reaction${more}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { give: async (id: string, line: string, kind: string) => (await send('PUT', id, { kind, line })).status, take: async (id: string, line: string) => (await send('DELETE', id, { line })).status,
    stood: (id: string) => send('POST', id, { day: today() }, '/day'), left: async (id: string) => { const answer = await send('POST', id, {}, '/left'); return answer.ok ? (await answer.json() as { left: boolean }).left : answer.status; },
    ask: async (path: string, method = 'GET') => await (await app.request(path, { method })).json() as Record<string, unknown>,
    felt: async (at: 'top-of-mind' | 'hunch' = 'top-of-mind') => { const body = await (await app.request(`/${at}`)).json() as Record<string, { felt?: ApiFelt }> & { felt?: ApiFelt }; return at === 'hunch' ? body.felt : body.topOfMind?.felt; } };
}
const near = (felt: ApiFelt | undefined) => (felt?.near ?? []).map(row => `${row.near} ${row.text}`);
const said = (felt: ApiFelt | undefined) => Object.fromEntries((felt?.told ?? []).map(row => [row.text, row.reaction.kind]));
const refused = async (profileId: string) => (await saidNo(t.db as never, profileId)).map(row => row.words);
const kindsOf = (me: Awaited<ReturnType<typeof person>>): Array<[string, string, string]> => [['thought', me.memo, THOUGHT], ['save', me.alone, feltSave(me.alone)], ['asked', me.question, ASKED], ['night', me.night, NIGHT]];
const state = async (id: string) => (await t.sql`SELECT state, held_since, locked_at, rank FROM principles WHERE id=${id}`)[0]!;

describe('each kind home says', () => {
  it('takes a face, keeps it near under its own name when it moved them, and lets it go when taken back', async () => {
    const me = await person();
    for (const [kind, id, line] of kindsOf(me)) {
      expect(await me.give(id, line, 'moved'), kind).toBe(200);
      const felt = await me.felt();
      expect(near(felt), kind).toEqual([`${kind} ${line}`]);
      expect(said(felt), kind).toEqual({ [line]: 'moved' });
      expect(await (await me.stood(id)).json(), kind).toEqual({ kept: true });
      expect(await me.take(id, line), kind).toBe(200);
      expect(await me.felt(), kind).toBeUndefined();
    }
  });
  it('comes with what it rests on, and a memo as the memo it is', async () => {
    const me = await person();
    for (const [, id, line] of kindsOf(me)) await me.give(id, line, 'moved');
    const rows = Object.fromEntries((await me.felt())!.near.map(row => [row.near, row]));
    expect(rows.thought!.saves.map(row => row.id)).toEqual([me.memo]);
    expect(rows.asked!.saves.map(row => row.id)).toEqual([me.met]);
    expect(rows.night).toMatchObject({ from: today() });
    expect(rows.save!.saves).toMatchObject([{ id: me.alone, words: '강가를 걷다.' }]);
  });
  it('comes with the guess while there is no reading', async () => {
    const me = await person(false);
    await me.give(me.memo, THOUGHT, 'moved');
    expect(near(await me.felt('hunch'))).toEqual([`thought ${THOUGHT}`]);
  });
  it('is nothing at words that are not there now', async () => {
    const me = await person();
    expect(await me.give(me.memo, '다른 말.', 'me')).toBe(409);
    expect(await me.give(randomUUID(), THOUGHT, 'me')).toBe(404);
    expect(await me.give(me.alone, feltSave(me.memo), 'me')).toBe(404);
  });
});

describe('a no', () => {
  it('to a sentence of WAKA’s is a sentence it does not say again; taken back, it may', async () => {
    const me = await person();
    for (const [kind, id, line] of kindsOf(me).filter(row => row[0] !== 'save')) {
      await me.give(id, line, 'no');
      expect(await refused(me.profileId), kind).toContain(line);
      await me.take(id, line);
      expect(await refused(me.profileId), kind).not.toContain(line);
    }
  });
  it('to a memo of theirs is home’s alone: nothing else about the memo changes', async () => {
    const me = await person(), before = await t.sql`SELECT * FROM inspirations WHERE id=${me.alone}`;
    await me.give(me.alone, feltSave(me.alone), 'no');
    expect(said(await me.felt())).toEqual({ [feltSave(me.alone)]: 'no' });
    expect(await refused(me.profileId)).toEqual([]);
    expect(await t.sql`SELECT * FROM inspirations WHERE id=${me.alone}`).toEqual(before);
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`).toHaveLength(0);
  });
});

describe('a principle of theirs', () => {
  it('stays theirs until they have left it, and is exactly as it was when the no is taken back', async () => {
    const me = await person(), was = await state(me.principle);
    await me.give(me.principle, OWN, 'no');
    expect(await state(me.principle), 'acted on under their eyes').toEqual(was);
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`).toHaveLength(0);
    await me.take(me.principle, OWN);
    expect(await me.left(me.principle), 'a no that is gone was acted on').toBe(false);
    expect(await state(me.principle)).toEqual(was);

    await me.give(me.principle, OWN, 'no');
    expect(await me.left(me.principle)).toBe(true);
    expect((await state(me.principle)).state).toBe('contested');
    expect(await me.left(me.principle), 'twice').toBe(false);
    await me.take(me.principle, OWN);
    expect(await state(me.principle)).toEqual(was);
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`, 'their no is still on file').toHaveLength(0);
  });
  it('another face after the no puts it back too, and none of them files anything', async () => {
    const me = await person(), was = await state(me.principle);
    await me.give(me.principle, OWN, 'no'); await me.left(me.principle);
    await me.give(me.principle, OWN, 'me');
    expect(await state(me.principle)).toEqual(was);
    expect(said(await me.felt())).toEqual({ [OWN]: 'me' });
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`).toHaveLength(0);
  });
});

describe('that is me', () => {
  it('is read by the next writer, and files no verdict an organizer would count', async () => {
    const me = await person();
    for (const [, id, line] of kindsOf(me)) await me.give(id, line, 'me');
    const now = new Date(), answers = await withSaveCorrections(t.db as never, me.profileId, await loadPersonAnswers(t.db as never, me.profileId, now), now);
    expect([...answers.agreed ?? []].sort()).toEqual([THOUGHT, ASKED, NIGHT].sort());
    expect((await loadHunchInput(t.db as never, me.profileId))?.agreed).toHaveLength(3);
    expect((await t.sql`SELECT verdict, answered_at FROM tonight_lines WHERE id=${me.night}`)[0]).toEqual({ verdict: null, answered_at: null });
    /* The thought's yes is a yes to the pattern under it, as the early guess's is. */
    expect(await t.sql`SELECT target_type, target_id, value FROM feedback WHERE profile_id=${me.profileId}`).toMatchObject([{ target_type: 'signal', target_id: me.signal, value: 'true' }]);
  });
});

describe('what it rests on', () => {
  it('judged painful: the face is kept and the line is not said; judged not, it is said again', async () => {
    const me = await person();
    for (const [, id, line] of kindsOf(me)) await me.give(id, line, 'moved');
    const judge = (tender: boolean | null) => t.sql`UPDATE inspirations SET tender=${tender} WHERE profile_id=${me.profileId}`;
    await judge(true);
    expect(near(await me.felt())).toEqual([]);
    expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${me.profileId}`, 'a face was deleted').toHaveLength(4);
    await judge(false);
    expect(near(await me.felt()).sort()).toEqual(kindsOf(me).map(([kind, , line]) => `${kind} ${line}`).sort());
  });
  it('judged painful since: a face can still be taken back, and none can be given', async () => {
    const me = await person();
    for (const [kind, id, line] of kindsOf(me)) expect(await me.give(id, line, 'moved'), kind).toBe(200);
    await t.sql`UPDATE inspirations SET tender=true WHERE profile_id=${me.profileId}`;
    for (const [kind, id, line] of kindsOf(me)) { expect([404, 409], `${kind}: given`).toContain(await me.give(id, line, 'no')); expect(await me.take(id, line), `${kind}: taken back`).toBe(200); }
    expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${me.profileId}`).toHaveLength(0);
    /* Nothing was given to it, and another cannot take back what is not theirs. */
    const other = await person(); await other.give(other.memo, THOUGHT, 'moved'); await me.take(other.memo, THOUGHT); expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${other.profileId}`).toHaveLength(1);
  });
  it('deleted: the face goes with the memo', async () => {
    const me = await person();
    for (const [, id, line] of kindsOf(me).slice(0, 3)) await me.give(id, line, 'moved');
    await t.sql`DELETE FROM inspirations WHERE id IN (${me.memo}, ${me.alone}, ${me.met})`;
    expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${me.profileId}`).toHaveLength(0);
  });
  it('written over with another thought: a face is not carried to the new words', async () => {
    const me = await person();
    await me.give(me.memo, THOUGHT, 'moved');
    await t.sql`UPDATE save_reactions SET line='다른 생각이에요.' WHERE inspiration_id=${me.memo}`;
    expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${me.profileId}`).toHaveLength(0);
  });
});

describe('whose it is', () => {
  it('is told to nobody else, and nobody else can press', async () => {
    const me = await person(), other = await person();
    for (const [, id, line] of kindsOf(me)) await me.give(id, line, 'moved');
    for (const [kind, id, line] of [...kindsOf(me), ['principle', me.principle, OWN] as const]) expect(await other.give(id, line, 'no'), kind).toBe(404);
    for (const door of [client(me, { keyScoped: true }), client(me, { guest: true }), client(me, {}, 'agent')]) {
      expect(await door.felt()).toBeUndefined(); expect(await door.felt('hunch')).toBeUndefined();
      expect(await door.give(me.memo, THOUGHT, 'no')).toBe(404); expect(await door.left(me.principle)).toBe(404);
    }
    expect(await other.left(me.principle)).toBe(false);
  });
  it('is still there when home checks the reading on its screen, and that is told to nobody else', async () => {
    const me = await person();
    const [live] = await t.sql`SELECT e.id, e.top_of_mind_id FROM top_of_mind_entries e JOIN top_of_minds v ON v.id=e.top_of_mind_id WHERE v.profile_id=${me.profileId} AND v.status='live'`;
    expect(await me.give(live!.id as string, LINE, 'moved')).toBe(200); expect(await me.give(me.memo, THOUGHT, 'moved')).toBe(200);
    const check = async (who: { ask: typeof me.ask }) => (await who.ask(`/top-of-mind/versions/${live!.top_of_mind_id}`)).topOfMind as { felt?: ApiFelt; entries: Array<{ body: string; reaction?: { kind: string } }> };
    const mine = await check(me); expect(mine.entries.map(row => [row.body, row.reaction?.kind])).toEqual([[LINE, 'moved']]); expect(near(mine.felt)).toEqual([`thought ${THOUGHT}`]);
    for (const door of [client(me, { keyScoped: true }), client(me, { guest: true }), client(me, {}, 'agent')]) { const theirs = await check(door); expect(theirs.entries).toHaveLength(1); expect(JSON.stringify(theirs)).not.toMatch(/reaction|"felt"/); }
  });
  it('at every guess that comes with the one said, and at the ones asked for after them, is told to nobody else', async () => {
    const me = await person(false), guesses = ['저녁은 짧게 끝내는 편이다.', '의자를 먼저 본다.', '강 옆에서 오래 걷는다.'], ids: string[] = [];
    for (const [at, body] of guesses.entries()) ids.push((await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids,status,created_at) VALUES (${me.profileId},${body},${[me.memo]}::uuid[],${at ? 'replaced' : 'pending'},${new Date(Date.now() - (at + 1) * 3_600_000).toISOString()}) RETURNING id`)[0]!.id as string);
    for (const [at, body] of guesses.entries()) expect(await me.give(ids[at]!, body, at ? 'me' : 'moved')).toBe(200);
    type Heard = { reaction?: { kind: string }; body: string; others: Array<{ body: string; reaction?: { kind: string } }> };
    const every = (hunch: Heard) => [hunch, ...hunch.others].map(row => `${row.body} ${row.reaction?.kind}`).sort();
    for (const [path, method] of [['/hunch', 'GET'], ['/hunch/another', 'POST']] as const) {
      /* Asked for another, WAKA offers what it said of a memo too. */
      expect(every((await me.ask(path, method)).hunch as Heard), path).toEqual([`${guesses[0]} moved`, `${guesses[1]} me`, `${guesses[2]} me`, ...(method === 'POST' ? [`${THOUGHT} undefined`] : [])].sort());
      for (const [who, door] of Object.entries({ 'a share key': client(me, { keyScoped: true }), 'a guest': client(me, { guest: true }), 'an agent key': client(me, {}, 'agent') })) {
        const answer = await door.ask(path, method), hunch = answer.hunch as Heard | undefined;
        expect(JSON.stringify(answer), `${who} ${path}`).not.toMatch(/reaction|"felt"/);
        if (method === 'GET') expect(hunch!.others, `${who}: nothing here to take it off`).toHaveLength(2);
        else expect(hunch ? hunch.others.length : typeof answer.error, `${who} ${path}`).toEqual(hunch ? 3 : 'string');
      }
    }
  });
  it('goes with the person', async () => {
    const me = await person();
    for (const [, id, line] of kindsOf(me)) await me.give(id, line, 'me');
    await eraseAccount(me.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    expect(await t.sql`SELECT 1 FROM line_reactions WHERE profile_id=${me.profileId}`).toHaveLength(0);
  });
});
