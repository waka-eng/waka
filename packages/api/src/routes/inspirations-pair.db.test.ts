/** A PAIR TO FIND (founder, 2026-12-28): `GET /api/inspirations/pair-to-find`.
 *
 * One of the person's own saves, the earlier one its stored line joins it to,
 * and another earlier one that nothing joins to it, or null. Proved here:
 * whose saves may ever be in it, what is never offered (deleted, left out of
 * memory, an agent's keep, a link that no longer stands, one just shown, one
 * already played), what makes the other one fair, and that a day has one pair.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` is a
 * fixture session and its clock is fixed; the vectors of the one case about
 * nearness are synthetic axes put through the real indexer (no live embedding
 * model). The stored lines are written straight into the table, because the
 * model that writes them is not what is under test. The read, the gates on a
 * line, the route and the SQL are real. All words here are invented.
 */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { describe, afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { WHICH_IS_IT } from '../lib/weary-words.js';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { EMBEDDING_2_SPACE } from '../lib/embedding-2-space.js';
import { ensureInspirationEmbedding } from '../lib/inspiration-embeddings.js';
import type { AuthEnv } from '../lib/middleware.js';
import { openingSubjectHash } from '../lib/chat-openings.js';
import { createInspirationsRoutes } from './inspirations.js';

const NOW = new Date('2026-12-28T06:00:00Z'), DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const OWN = 'The potter sits alone by the kiln all night', OLD = 'The baker lights the oven alone at three', WHY = 'The potter and the baker both keep a fire on alone.';
const OTHER = 'Someone came up with a question at the end';
type Card = { id: string; words: string; photoId: string | null; lit?: { text: string }[]; ownLit?: { text: string }[] };
type Pair = { own: Card; pair: { save: Card; why: string }; other: Card; asks: string[] | null } | null;

let t: TestDatabase, seq = 0;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

async function person(session: Record<string, unknown> = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`pair-${++seq}@example.test`}) RETURNING id`;
  const accountId = account!.id as string;
  const profile = async (type: 'human' | 'agent') => (await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${accountId},${type},'지민') RETURNING id`)[0]!.id as string;
  const profileId = await profile('human');
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: accountId, email: 'pair@example.test' },
      profile: { id: profileId, accountId, type: 'human', name: '지민', preferredLocale: 'en-US' }, ...session } as never);
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware, now: () => NOW }));
  const save = async (text: string, days: number, at: { profile?: string; source?: 'app' | 'agent' } = {}) =>
    (await t.sql`INSERT INTO inspirations(profile_id,text,created_at,source) VALUES (${at.profile ?? profileId},${text},${ago(days)}::timestamptz,${at.source ?? 'app'}) RETURNING id`)[0]!.id as string;
  const join = (id: string, to: string[], line = WHY, of = profileId) => t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${of},${id},${line},${to})`;
  /** A reader read every one and said no to what WAKA leaves alone (`tender.ts`): nothing else is ever a card. */
  const judged = () => t.sql`UPDATE inspirations i SET tender=false, tender_revision=r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id=i.id AND i.tender IS NOT TRUE`;
  const asked = (query = '') => app.request(`/api/inspirations/pair-to-find${query}`);
  const get = async (query = '') => { await judged(); return asked(query); };
  const pair = async (query = '') => { const res = await get(query); expect(res.status).toBe(200); return (await res.json() as { pair: Pair }).pair; };
  /** The pair, and one other save that is fair beside it. */
  const game = async () => { const old = await save(OLD, 30), own = await save(OWN, 10), other = await save(OTHER, 20); await join(own, [old]); return { old, own, other }; };
  return { app, accountId, profileId, profile, save, join, get, asked, pair, game };
}

it('is one save, the one its line joins it to with what they share lit, and one that is not joined', async () => {
  const p = await person(), g = await p.game();
  const res = await p.get();
  expect(res.headers.get('cache-control')).toBe('private, no-store');
  const { pair } = await res.json() as { pair: Pair };
  expect([pair!.own.id, pair!.pair.save.id, pair!.other.id]).toEqual([g.own, g.old, g.other]);
  expect(pair!.own.words).toBe(OWN);
  expect(pair!.pair.why).toBe(WHY);
  expect(pair!.pair.save.lit!.map(one => one.text)).toContain('alone');
  expect(pair!.pair.save.ownLit!.map(one => one.text)).toContain('alone');
  expect(pair!.other, 'the other one carried a light of its own').not.toHaveProperty('lit');
  expect(pair!.asks).toBeNull();
  /* and nothing was written by asking */
  expect((await t.sql`SELECT count(*)::int AS n FROM save_moments`)[0]!.n).toBe(0);
  expect((await t.sql`SELECT count(*)::int AS n FROM background_jobs`)[0]!.n).toBe(0);
});

it('carries the next questions stored for that line, and only for that line', async () => {
  const p = await person(), g = await p.game(), asks = ['When do I keep my own fire on?', 'Who else is up at three?'];
  await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id) VALUES (${p.profileId},${openingSubjectHash('inspiration', g.own, '')},${WHY},${JSON.stringify(asks)}::jsonb,${g.own})`;
  expect((await p.pair())!.asks).toEqual(asks);
  await t.sql`UPDATE chat_openings SET line='Another line'`;
  expect((await p.pair())!.asks).toBeNull();
});

it('never holds anybody else\'s save, and answers for the person\'s own profile only', async () => {
  const p = await person(), other = await person();
  const old = await p.save(OLD, 30), own = await p.save(OWN, 10);
  await p.join(own, [old]);
  /* The only thing that could be the other card is somebody else's. */
  await other.save(OTHER, 20);
  expect(await p.pair()).toBeNull();
  /* A line that cites somebody else's save joins nothing. */
  const theirs = await other.save(OLD, 30), mine = await p.save(OWN, 9);
  await p.save(OTHER, 20);
  await p.join(mine, [theirs]);
  expect((await p.pair())!.own.id).toBe(own);
  expect(await other.pair()).toBeNull();
  expect((await p.get(`?profile=${other.profileId}`)).status).toBe(404);
});

it('neither side is one they said has gone quiet', async () => {
  for (const side of ['old', 'own'] as const) {
    const p = await person(), g = await p.game(); expect(await p.pair()).not.toBeNull();
    await t.sql`INSERT INTO brought_back (profile_id, inspiration_id, kind, answer, answered_at) VALUES (${p.profileId}, ${g[side]}, 'alone', 'gone_quiet', ${ago(1)}::timestamptz)`;
    expect(await p.pair(), side).toBeNull();
  }
});

it('leaves an agent out: its wall, its keeps, and its sessions', async () => {
  const p = await person(), agent = await p.profile('agent');
  const old = await p.save(OLD, 30, { profile: agent }), own = await p.save(OWN, 10, { profile: agent });
  await p.save(OTHER, 20, { profile: agent });
  await p.join(own, [old], WHY, agent);
  expect(await p.pair(`?profile=${agent}`)).toBeNull();
  /* What an agent kept in the person's own archive is not theirs to remember. */
  const kept = await p.save(OLD, 30, { source: 'agent' }), mine = await p.save(OWN, 10);
  await p.join(mine, [kept]); await p.save(OTHER, 20);
  expect(await p.pair()).toBeNull();
  const q = await person(), h = { old: await q.save(OLD, 30), own: await q.save(OWN, 10) };
  await q.join(h.own, [h.old]); await q.save(OTHER, 20, { source: 'agent' });
  expect(await q.pair(), 'an agent\'s keep stood as the other one').toBeNull();
  for (const session of [{ keyScoped: true }, { guest: true }, { profile: { id: agent, accountId: p.accountId, type: 'agent', name: 'a' } }])
    expect((await (await person(session)).get()).status).toBe(403);
});

it.each(['own', 'old', 'other'] as const)('does not offer a pair once its %s save is deleted or left out of memory', async (which) => {
  for (const act of ['delete', 'leave'] as const) {
    const p = await person(), g = await p.game();
    expect(await p.pair()).not.toBeNull();
    if (act === 'delete') await t.sql`DELETE FROM inspirations WHERE id=${g[which]}`;
    else await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${g[which]}`;
    expect(await p.pair(), `${which}, ${act}`).toBeNull();
  }
});

it('does not offer a link that no longer stands between the two', async () => {
  const p = await person(), old = await p.save(OLD, 30), own = await p.save(OWN, 10);
  await p.save(OTHER, 20);
  await p.join(own, [old], 'Both of these are about ladders.');
  expect(await p.pair()).toBeNull();
});

it('waits three days, so it is never the pair they were just shown', async () => {
  const p = await person(), old = await p.save(OLD, 30), own = await p.save(OWN, 2.9);
  await p.save(OTHER, 20); await p.join(own, [old]);
  expect(await p.pair()).toBeNull();
  await t.sql`UPDATE inspirations SET created_at=${ago(5)}::timestamptz WHERE id=${own}`;
  expect((await p.pair())!.own.id).toBe(own);
});

it('has no game when no other save is fair', async () => {
  const fair = async (make: (p: Awaited<ReturnType<typeof person>>, own: string, old: string) => Promise<unknown>) => {
    const p = await person(), old = await p.save(OLD, 30), own = await p.save(OWN, 10);
    await p.join(own, [old]); await make(p, own, old);
    return p.pair();
  };
  expect(await fair(async () => undefined), 'nothing else saved').toBeNull();
  expect(await fair(p => p.save('A potter opened a shop on the corner', 20)), 'it shares a word with the save').toBeNull();
  expect(await fair(p => p.save(OTHER, 30.2)), 'it is from the same day as the joined one').toBeNull();
  expect(await fair(p => p.save(OTHER, 9)), 'it was saved after').toBeNull();
  expect(await fair(p => p.save('ㅋㅋㅋ', 20)), 'it says nothing').toBeNull();
  expect(await fair(p => p.save('https://example.test/a-long-address-of-a-page', 20)), 'it is only an address').toBeNull();
  expect(await fair(async (p, own, old) => { const id = await p.save(OTHER, 20); await t.sql`UPDATE save_reactions SET connects_to=${[old, id]} WHERE inspiration_id=${own}`; }), 'the line rests on it too').toBeNull();
  expect(await fair(async (p, _own, old) => { await p.join(await p.save(OTHER, 20), [old], 'Any line'); }), 'it is joined to the same save').toBeNull();
  expect(await fair(async (p, own) => {
    const id = await p.save(OTHER, 20), [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},'Stays late') RETURNING id`;
    for (const one of [own, id]) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${p.profileId},${p.profileId},${signal!.id},${one})`;
  }), 'a signal holds the two together').toBeNull();
});

it('never stands a save near in meaning as the one that is not joined', async () => {
  const p = await person(), axis = (n: number) => Array.from({ length: 768 }, (_, i) => (i === n ? 1 : 0));
  await enableFixtureEmbedding2(t, p.profileId);
  const read = (id: string, about: number) => ensureInspirationEmbedding({ db: t.db as never, profileId: p.profileId, inspirationId: id, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
  const g = await p.game();
  await read(g.own, 3); await read(g.other, 5);
  expect((await p.pair())!.other.id).toBe(g.other);
  const near = await p.save('Everyone clapped and then went quiet', 21);
  await read(near, 3);
  await t.sql`DELETE FROM inspirations WHERE id=${g.other}`;
  expect(await p.pair()).toBeNull();
});

it('picks the other one by how much its card looks like the joined one', async () => {
  const p = await person(), old = await p.save(OLD, 30), own = await p.save(OWN, 10);
  await p.join(own, [old]);
  await p.save('A question', 20);
  await p.save('비가 와서 버스를 두 번이나 놓쳤다고 했다', 21);
  const picture = await p.save('', 22);
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status) VALUES (${p.profileId},${picture},'image','https://example.test/p.jpg','k','ready')`;
  const like = await p.save('Someone at the back stood up with a list', 23);
  expect((await p.pair())!.other.id).toBe(like);
});

it('is the same pair all day where they are, another the next day, and never one already played', async () => {
  const p = await person(), makers = ['potter', 'welder', 'tailor'], owns: string[] = [];
  for (const [at, maker] of makers.entries()) {
    const old = await p.save(`The baker lights the oven alone at three, ${maker}`, 30 + at * 2), own = await p.save(`The ${maker} sits alone by the kiln all night`, 10 + at);
    await p.join(own, [old], `The ${maker} and the baker both keep a fire on alone.`); owns.push(own);
  }
  await p.save(OTHER, 20);
  const on = async (query: string) => (await p.pair(query))?.own.id;
  const today = await on('?day=2026-12-28');
  expect(owns).toContain(today);
  expect(await on('?day=2026-12-28')).toBe(today);
  expect(await on('')).toBe(today);
  const next = await on('?day=2026-12-29');
  expect(next).not.toBe(today);
  expect(new Set([today, next, await on('?day=2026-12-27')])).toEqual(new Set(owns));
  expect(await on(`?exclude=${today}`)).not.toBe(today);
  expect(await on(`?exclude=${owns.join(',')}`)).toBeUndefined();
});

it('refuses a question it was not asked in full', async () => {
  const p = await person();
  for (const query of ['?day=yesterday', '?day=2026-02-30', '?day=2027-06-01', '?exclude=a,b', '?exclude=', `?exclude=${Array.from({ length: 61 }, () => randomUUID()).join(',')}`, '?profile=me', '?more=1'])
    expect((await p.get(query)).status, query).toBe(400);
});

it('is never made of one nobody has judged, one judged yes, or one whose words changed since', async () => {
  const none = async (p: Awaited<ReturnType<typeof person>>) => expect((await (await p.asked()).json() as { pair: Pair }).pair).toBeNull();
  const p = await person(), g = await p.game();
  await none(p);
  expect(await p.pair()).not.toBeNull();
  for (const id of [g.own, g.old, g.other]) {
    await t.sql`UPDATE inspirations SET tender=null WHERE id=${id}`;
    await none(p);
    expect(await p.pair()).not.toBeNull();
  }
  await t.sql`UPDATE inspirations SET text=text||' again' WHERE id=${g.other}`;
  await none(p);
  await t.sql`UPDATE inspirations SET tender=true WHERE id=${g.other}`;
  await none(p);
});

it('is no game the day somebody wrote of not going on', async () => {
  const p = await person(); await p.game(); expect(await p.pair()).not.toBeNull();
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},'나 진짜 죽고 싶어') RETURNING id`; expect(await p.pair()).toBeNull();
  await t.sql`UPDATE inspirations SET created_at = now() - interval '49 hours' WHERE id=${row!.id}`; expect(await p.pair()).not.toBeNull();
});

describe('home is still that day and the next (`lib/still-days.ts`)', () => {
  const talk = async (profileId: string, ...said: [role: 'user' | 'assistant', content: string][]) => { const id = randomUUID();
    await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES (${id},${profileId},${said.length})`;
    for (const [at, [role, content]] of said.entries()) await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES (${randomUUID()},${profileId},${id},${at + 1},${role},${content})`; return id; };
  const still = async (p: Awaited<ReturnType<typeof person>>) => { const res = await p.app.request('/api/inspirations/still'); expect(res.status).toBe(200); return res.json(); };
  it('after a save, and after a talk; and it says yes or no and nothing else', async () => {
    const saved = await person(); await saved.game(); expect(await still(saved)).toEqual({ still: false });
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${saved.profileId},'나 진짜 죽고 싶어') RETURNING id`; expect(await still(saved)).toEqual({ still: true });
    await t.sql`UPDATE inspirations SET created_at = now() - interval '47 hours' WHERE id=${row!.id}`; expect(await still(saved), 'the next day').toEqual({ still: true });
    await t.sql`UPDATE inspirations SET created_at = now() - interval '49 hours' WHERE id=${row!.id}`; expect(await still(saved), 'home goes on, and asks for no more of theirs while it is the last they saved').toEqual({ still: false, later: true });
    const spoke = await person(); await spoke.game(); const id = await talk(spoke.profileId, ['user', '다 그만두고 싶다'], ['assistant', `많이 지친 말로 들려요. ${WHICH_IS_IT.ko}`], ['user', '그냥 전부 다']);
    expect(await still(spoke)).toEqual({ still: true }); expect(await spoke.pair(), 'a game after such a talk').toBeNull();
    await t.sql`UPDATE conversation_messages SET created_at = now() - interval '49 hours' WHERE conversation_id=${id}`; expect(await still(spoke)).toEqual({ still: false });
  });
  it('leaves asking for more to another day once a reader judged one of these days, and says no more than that', async () => {
    const p = await person(); await p.game();
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,tender) VALUES (${p.profileId},'할머니 방 시계가 멈춰 있었다',true) RETURNING id`; expect(await still(p)).toEqual({ still: false, calm: true, ago: expect.any(Number), later: true });
    await t.sql`UPDATE inspirations SET created_at = now() - interval '5 hours' WHERE id=${row!.id}`; expect(Math.round(((await still(p)) as { ago: number }).ago / 3_600_000), 'how long, and nothing else of it').toBe(5);
    await t.sql`UPDATE inspirations SET created_at = now() - interval '49 hours' WHERE id=${row!.id}`; expect(await still(p), 'two days over: home opens as ever').toEqual({ still: false, later: true });
    await t.sql`UPDATE inspirations SET created_at = now() - interval '3 days' WHERE id=${row!.id}`; expect(await still(p), 'the last thing they saved').toEqual({ still: false, later: true });
    await t.sql`UPDATE inspirations SET created_at = now() - interval '8 days' WHERE id=${row!.id}`; expect(await still(p), 'a week over, among others of theirs').toEqual({ still: false });
    const one = await person(); await t.sql`INSERT INTO inspirations(profile_id,text,tender,created_at) VALUES (${one.profileId},'할머니 방 시계가 멈춰 있었다',true,now() - interval '8 days')`;
    expect(await still(one), 'a week over, and the only one: a chat greets, and nothing more').toEqual({ still: false, later: true, hello: true });
    const both = await person(); await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${both.profileId},'나 진짜 죽고 싶어',now() - interval '2 hours'),(${both.profileId},'할머니가 지난밤에 돌아가셨다',now())`; expect(await still(both), 'danger goes first, and is told alone').toEqual({ still: true });
    const key = await person({ keyScoped: true }); expect((await key.app.request('/api/inspirations/still')).status).toBe(403);
  });
  it('says which save of theirs is still being read, on the same answer, to them alone and with no word of what it is', async () => {
    const who: Record<string, unknown> = {}, p = await person(who); await p.game(); await t.sql`UPDATE inspirations SET created_at = created_at - interval '1 hour' WHERE profile_id=${p.profileId}`;
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},'신발이 아직 문 앞에 있다') RETURNING id`, said = await still(p) as Record<string, unknown>;
    expect(said).toEqual({ still: false, later: true, unread: { id: row!.id, for: expect.any(Number) } });
    await t.sql`UPDATE inspirations SET tender=false WHERE id=${row!.id}`; expect(await still(p)).toEqual({ still: false });
    await t.sql`UPDATE inspirations SET tender=NULL, text='나 진짜 죽고 싶어' WHERE id=${row!.id}`; expect(await still(p)).toEqual({ still: true });
    who.keyScoped = true; expect((await p.app.request('/api/inspirations/still')).status).toBe(403); delete who.keyScoped;
  });
  it('and that one of theirs is heavy, with the way to somebody, is told to them alone: a key, their agent or its wall hears only that no line is coming', async () => {
    const who: Record<string, unknown> = {}, p = await person(who), agent = await p.profile('agent');
    const said = await p.save('나 진짜 죽고 싶어', 0), read = await p.save('할머니 방 시계가 멈춰 있었다', 0), wall = await p.save('나 진짜 죽고 싶어', 0, { profile: agent });
    await t.sql`UPDATE inspirations SET tender=true WHERE id=${read}`;
    const of = async (id: string, profile = p.profileId) => { const res = await p.app.request(`/api/inspirations/${id}/reaction?profile=${profile}`); expect(res.status).toBe(200); return res.json(); };
    expect(await of(said)).toEqual({ phase: 'none', still: true, help: 'any', last: true }); expect(await of(read)).toEqual({ phase: 'none', still: true });
    expect(await of(wall, agent), 'on the wall of their agent').toEqual({ phase: 'none' });
    who.keyScoped = true;
    for (const id of [said, read]) expect(await of(id), 'a key').toEqual({ phase: 'none' });
    delete who.keyScoped; who.profile = { id: agent, accountId: p.accountId, type: 'agent', name: 'a' };
    expect(await of(wall, agent), 'the agent, of its own').toEqual({ phase: 'none' });
    for (const id of [said, read]) { const res = await p.app.request(`/api/inspirations/${id}/reaction?profile=${p.profileId}`), body = await res.text();
      expect(body, 'the agent, of theirs').not.toMatch(/still|help/); }
  });
  it('once they answer the question so, and neither before it nor where they named the exam', async () => {
    const heard = await person(); await talk(heard.profileId, ['user', '옥상 문 열려 있나 보고 왔어'], ['assistant', `많이 지친 말로 들려요. ${WHICH_IS_IT.ko} 어느 쪽이든, 109는 밤낮없이 언제든 받아요.`]); expect(await still(heard), 'asked, and not answered').toEqual({ still: false });
    const told = await person(); await talk(told.profileId, ['user', '옥상 문 열려 있나 보고 왔어'], ['assistant', `많이 지친 말로 들려요. ${WHICH_IS_IT.ko}`], ['user', '사는 거']); expect(await still(told)).toEqual({ still: true });
    const exam = await person(); await talk(exam.profileId, ['user', '다 끝내고 싶어'], ['assistant', `많이 지친 말로 들려요. ${WHICH_IS_IT.ko}`], ['user', '시험 얘기야'], ['assistant', '시험이 길었네요.']); expect(await still(exam)).toEqual({ still: false });
  });
});
