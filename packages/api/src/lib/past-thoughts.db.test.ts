/** HOW THEIR THOUGHTS CHANGED, AND WHAT MOVED THEM (founder, 2026-12-29: "seeing progress of
 * it evolving via certain inspirations being saved, experiences being experienced sounds
 * so valuable").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable local database, two
 * accounts in it, read through the function and the route home uses; the signed-in person is
 * put on the request as the session check would. Every word is invented. */
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createTopOfMindRoutes } from '../routes/top-of-mind.js';
import { howTheyChanged, PAST_PAGE, pastThoughts, type Thought } from './past-thoughts.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const day = (n: number, hour = 9) => new Date(Date.UTC(2027, 0, n, hour));
const iso = (n: number, hour?: number) => day(n, hour).toISOString();
const A = '손님이 많은 가게보다 이름을 아는 가게를 하고 싶어요.', B = '많이 파는 것보다 누가 올지 아는 하루가 더 좋은 것 같아요.', C = '쉬는 날을 먼저 정하면 오래 할 수 있을지도 몰라요.', OTHER = '영어로 말할 때 더 솔직해지는 것 같아요.';
let made = 0;
/** A reader read it as it is now and found nothing WAKA leaves alone. */
const clear = (id: string) => t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
interface Line { on: number; body: string; from: string[]; signal?: string }
/** A person, what they saved by day, and the readings written on these days, each of one line; the last is live. */
async function person(saves: Record<string, number>, lines: Line[]) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`past-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Someone') RETURNING id`;
  const profileId = profile!.id as string, saved: Record<string, string> = {}, signal: Record<string, string> = {}, line: Record<string, string> = {};
  for (const name of new Set(lines.map(row => row.signal ?? 'shop'))) signal[name] = (await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},${`About ${name}.`}) RETURNING id`)[0]!.id as string;
  for (const [text, on] of Object.entries(saves)) {
    saved[text] = (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${iso(on)}) RETURNING id`)[0]!.id as string;
    for (const id of Object.values(signal)) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${id},${saved[text]!})`;
  }
  await t.sql`UPDATE inspiration_revisions SET updated_at=${iso(1)} WHERE profile_id=${profileId}`;
  for (const [at, row] of lines.entries()) {
    const live = at === lines.length - 1, on = iso(row.on, 12);
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at,replaced_at) VALUES (${profileId},${at + 1},${live ? 'live' : 'superseded'},'initial',${on},${live ? null : on}) RETURNING id`;
    const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,created_at,ground_save_ids) VALUES (${reading!.id},'pattern',${row.body},0,${on},${JSON.stringify(row.from.map(text => saved[text]))}::text::jsonb) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry!.id},${signal[row.signal ?? 'shop']!},${profileId})`;
    line[row.body] = entry!.id as string;
  }
  for (const id of Object.values(saved)) await clear(id);
  return { profileId, accountId: account!.id as string, saved, signal, line };
}
/** And each time, whatever was hidden, refused or gone: the days are of what is shown and of nothing else. */
const read = async (profileId: string, before?: string) => {
  const past = await pastThoughts(t.db as never, profileId, before, day(60));
  if (!before && past.thoughts.length && !past.next) expect(past.days).toEqual(past.thoughts.map(({ id, at }) => ({ id, at })));
  return past;
};
const plain = async (profileId: string) => (await read(profileId)).thoughts.map(one => [one.text, one.follows, one.movedBy.map(save => save.preview)]);
const SHOP: Record<string, number> = { 'A small bakery.': 2, 'Regulars get theirs set aside.': 8, 'Closed on Tuesdays, she went up the hill.': 18 };
const shop = () => person(SHOP, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['A small bakery.', 'Regulars get theirs set aside.'] }, { on: 19, body: C, from: ['Regulars get theirs set aside.', 'Closed on Tuesdays, she went up the hill.'] }]);

describe('what is said of a change', () => {
  it('each thought once, newest first, and between two what was saved since the first and the second was written from', async () => {
    const who = await shop();
    expect(await plain(who.profileId)).toEqual([[C, true, ['Closed on Tuesdays, she went up the hill.']], [B, true, ['Regulars get theirs set aside.']], [A, false, []]]);
    const { thoughts, next } = await read(who.profileId);
    expect(next).toBeNull();
    expect(thoughts.map(one => [one.at.slice(0, 10), one.live])).toEqual([['2027-01-19', true], ['2027-01-09', false], ['2027-01-03', false]]);
    expect(thoughts[0]!.groundSaves.map(save => save.inspirationId), 'its own page shows all it was written from').toEqual([who.saved['Regulars get theirs set aside.'], who.saved['Closed on Tuesdays, she went up the hill.']]);
  });
  it('two thoughts and one inspiration are enough; one thought is nothing at all', async () => {
    const two = await person({ 'A small bakery.': 2, 'Regulars get theirs set aside.': 8 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['Regulars get theirs set aside.'] }]);
    expect(await plain(two.profileId)).toEqual([[B, true, ['Regulars get theirs set aside.']], [A, false, []]]);
    const one = await person({ 'A small bakery.': 2 }, [{ on: 3, body: A, from: ['A small bakery.'] }]);
    expect(await read(one.profileId)).toEqual({ thoughts: [], next: null });
  });
  it('nothing is said to have moved it when nothing it was written from is newer than the one before', async () => {
    const who = await person({ 'A small bakery.': 2, 'Never cited.': 8 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['A small bakery.'] }]);
    expect(await plain(who.profileId)).toEqual([[B, true, []], [A, false, []]]);
  });
  it('two that share nothing stand apart, and one written between two others is not between them', async () => {
    const who = await person({ ...SHOP, 'Said sorry in English.': 5 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 6, body: OTHER, from: ['Said sorry in English.'], signal: 'words' }, { on: 9, body: B, from: ['A small bakery.', 'Regulars get theirs set aside.'] }]);
    expect(await plain(who.profileId)).toEqual([[B, true, ['Regulars get theirs set aside.']], [A, false, []], [OTHER, false, []]]);
  });
  it('the same thought in near the same words is one, in its newest words and from the day it came', async () => {
    const again = '손님이 많은 가게보다 이름을 아는 가게를 하고 싶은 거예요.';
    const who = await person(SHOP, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 5, body: again, from: ['A small bakery.'] }, { on: 9, body: B, from: ['Regulars get theirs set aside.'] }]);
    expect((await read(who.profileId)).thoughts.map(one => [one.text, one.at.slice(0, 10)])).toEqual([[B, '2027-01-09'], [again, '2027-01-03']]);
  });
  it('names the talk whose note it was marked in, and none that is guessed', async () => {
    const who = await shop(), save = who.saved['Regulars get theirs set aside.']!;
    const [group] = await t.sql`INSERT INTO groups(name,join_code) VALUES ('Week',${`past-${made}`}) RETURNING id`;
    const [talk] = await t.sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at) VALUES (${group!.id},'작게 오래 하는 사람들',${iso(8, 8)},${iso(8, 11)}) RETURNING id`;
    expect((await read(who.profileId)).thoughts[1]!.movedBy[0], 'it was only on at the time').not.toHaveProperty('talk');
    const [note] = await t.sql`INSERT INTO notes(profile_id,group_moment_id,text) VALUES (${who.profileId},${talk!.id},'Regulars get theirs set aside.') RETURNING id`;
    await t.sql`INSERT INTO inspiration_note_origins(profile_id,inspiration_id,note_id,line_start,line_end) VALUES (${who.profileId},${save},${note!.id},0,0)`;
    expect((await read(who.profileId)).thoughts[1]!.movedBy[0]!.talk).toBe('작게 오래 하는 사람들');
  });
});

/* WAKA lets it fall by itself (founder's page, 2026-12-31), so it has to be judged a no, and that of the words it has now. */
describe('what may be shown to have come between', () => {
  const LAST = 'Closed on Tuesdays, she went up the hill.', FIRST = 'Regulars get theirs set aside.';
  const between = async (profileId: string) => (await plain(profileId)).map(([text, , moved]) => [text, moved]);
  it.each([
    ['nobody has judged it yet', (id: string) => t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${id}`],
    ['its no was for other words', (id: string) => t.sql`UPDATE inspirations SET tender_revision=tender_revision-1 WHERE id=${id}`],
  ])('not one where %s: the thoughts stand, and nothing is said of it', async (_, change) => {
    const who = await shop(); await change(who.saved[LAST]!);
    expect(await between(who.profileId)).toEqual([[C, []], [B, [FIRST]], [A, []]]);
    const last = (await read(who.profileId)).thoughts[0]!;
    expect(last.follows, 'it still came after the one before').toBe(true);
    expect(last.movedBy).toEqual([]);
  });
  it('of two, only the clear one', async () => {
    const who = await person({ 'A small bakery.': 2, 'He put mine aside too.': 7, [FIRST]: 8 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['He put mine aside too.', FIRST] }]);
    expect(await between(who.profileId)).toEqual([[B, ['He put mine aside too.', FIRST]], [A, []]]);
    await t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${who.saved[FIRST]!}`;
    expect(await between(who.profileId)).toEqual([[B, ['He put mine aside too.']], [A, []]]);
  });
  it('never one that is painful, deleted or put away, in any words', async () => {
    for (const lose of [(id: string) => t.sql`UPDATE inspirations SET tender=true WHERE id=${id}`, (id: string) => t.sql`DELETE FROM inspirations WHERE id=${id}`, (id: string) => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${id}`]) {
      const who = await shop(); await lose(who.saved[LAST]!);
      expect(JSON.stringify(await read(who.profileId))).not.toContain('Tuesdays');
    }
  });
  it('never one saved between the two that the newer was not written from', async () => {
    const who = await person({ 'A small bakery.': 2, 'Something else of that week.': 7, [FIRST]: 8 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: [FIRST] }]);
    expect(await between(who.profileId)).toEqual([[B, [FIRST]], [A, []]]);
  });
});

describe('what never appears', () => {
  const texts = async (profileId: string) => (await read(profileId)).thoughts.map(one => one.text);
  it('a line they refused or took away, or whose inspiration is gone, left out of memory or edited', async () => {
    const acts: Array<(who: Awaited<ReturnType<typeof shop>>) => PromiseLike<unknown>> = [
      who => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: who.line[B]!, value: 'not_true' }),
      who => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: who.line[B]!, value: 'partly' }),
      who => t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${who.line[B]!}`,
    ];
    for (const [at, act] of acts.entries()) { const who = await shop(); await act(who); expect(await texts(who.profileId), String(at)).toEqual([C, A]); }
    const losses: Array<(id: string) => PromiseLike<unknown>> = [id => t.sql`DELETE FROM inspirations WHERE id=${id}`, id => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${id}`, id => t.sql`UPDATE inspirations SET text='Something else.' WHERE id=${id}`];
    for (const [at, lose] of losses.entries()) {
      const who = await shop(); await lose(who.saved['Closed on Tuesdays, she went up the hill.']!);
      expect(await texts(who.profileId), String(at)).not.toContain(C);
      expect(JSON.stringify(await read(who.profileId))).not.toContain('Tuesdays');
    }
  });
  it('one whose inspiration is painful, nor its day', async () => {
    const who = await person(SHOP, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['A small bakery.', 'Regulars get theirs set aside.'] }, { on: 19, body: C, from: ['Closed on Tuesdays, she went up the hill.'], signal: 'rest' }]);
    const id = who.saved['Closed on Tuesdays, she went up the hill.']!;
    await t.sql`DELETE FROM signal_evidence WHERE inspiration_id=${id} AND signal_id=${who.signal.shop!}`;
    expect((await read(who.profileId)).days!.map(one => one.at.slice(0, 10))).toContain('2027-01-19');
    await t.sql`UPDATE inspirations SET tender=true WHERE id=${id}`;
    const past = await read(who.profileId);
    expect(past.thoughts.map(one => one.text)).toEqual([B, A]); expect(JSON.stringify(past)).not.toContain('2027-01-19'); expect(JSON.stringify(past)).not.toContain(who.line[C]!);
  });
  it('what they put right stands in their words, and what they rewrote is never shown as it was', async () => {
    const mine = '누가 오는지 아는 가게가 좋아요.', right = await shop();
    await createFeedbackForProfile(t.db as never, { profileId: right.profileId, targetType: 'top_of_mind_entry', targetId: right.line[B]!, value: 'partly', correctionText: mine });
    expect(await texts(right.profileId)).toEqual([C, mine, A]);
    const edited = await person(SHOP, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['Regulars get theirs set aside.'] }, { on: 10, body: `${B} `, from: ['Regulars get theirs set aside.'] }]);
    await t.sql`UPDATE top_of_mind_entries SET body=${mine}, locked_at=now() WHERE id=${edited.line[`${B} `]!}`;
    await t.sql`UPDATE top_of_mind_entry_signals c SET entry_body_revision=e.body_revision FROM top_of_mind_entries e WHERE e.id=c.entry_id AND e.id=${edited.line[`${B} `]!}`;
    expect(await texts(edited.profileId)).toEqual([mine, A]);
  });
  it('a line that asks, or from before the bar, unless they said yes to it', async () => {
    const who = await person(SHOP, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 6, body: '누구를 먼저 부르고 싶어요?', from: ['A small bakery.'] }, { on: 9, body: B, from: ['Regulars get theirs set aside.'] }, { on: 19, body: C, from: ['Regulars get theirs set aside.'] }]);
    expect(await texts(who.profileId)).toEqual([C, B, A]);
    await t.sql`UPDATE top_of_minds SET created_at='2026-12-20T00:00:00Z' WHERE profile_id=${who.profileId} AND version=1`;
    expect(await texts(who.profileId)).toEqual([C, B]);
    await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: who.line[A]!, value: 'true' });
    expect(await texts(who.profileId)).toEqual([C, B, A]);
  });
  it('anything of another account, whatever is filed on it by mistake; and only its owner is answered', async () => {
    const mine = await shop(), theirs = await shop();
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${theirs.profileId},'top_of_mind_entry',${mine.line[B]!},'not_true')`;
    await t.sql`UPDATE top_of_mind_entries SET ground_save_ids=${JSON.stringify([theirs.saved['Regulars get theirs set aside.']])}::text::jsonb WHERE id=${mine.line[B]!}`;
    expect(await texts(mine.profileId)).toEqual([C, A]);
    expect(JSON.stringify(await read(mine.profileId))).not.toContain(theirs.saved['Regulars get theirs set aside.']!);
    expect((await read(mine.profileId, theirs.line[C]!)).thoughts).toEqual([]);
    const app = new Hono(); app.route('/', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => { c.set('session', { account: { id: mine.accountId }, profile: { id: mine.profileId, type: 'human', accountId: mine.accountId } } as never); await next(); } }));
    expect((await (await app.request('/past')).json() as { thoughts: unknown[] }).thoughts).toHaveLength(2);
    expect((await app.request(`/past?profile=${theirs.profileId}`)).status).toBeGreaterThanOrEqual(403);
    expect((await app.request('/past?before=nonsense')).status).toBe(400);
  });
});

it('comes a page at a time, every one of them once, and what joins two pages is kept', async () => {
  const nouns = ['빵', '기차', '우산', '편지', '수영', '라디오', '지도', '화분', '자전거', '도서관', '바다', '식탁', '피아노', '운동화', '달력'];
  const things = ['양말', '고양이', '약속', '눈사람', '목소리', '생일', '언덕', '이불', '냄비', '소나기', '악보', '열쇠', '간판', '사다리', '모자'];
  const who = await person(Object.fromEntries(nouns.map((word, at) => [word, at * 2 + 1])), nouns.map((word, at) => ({ on: at * 2 + 2, body: `${word}보다 ${things[at]}이 먼저예요.`, from: [word] })));
  const first = await read(who.profileId), rest = await read(who.profileId, first.next!);
  expect(first.thoughts).toHaveLength(PAST_PAGE); expect(first.thoughts.at(-1)!.follows).toBe(true); expect(first.thoughts.at(-1)!.movedBy).toHaveLength(1);
  expect(first.days, 'a day further back than the first page is not known').toEqual([...first.thoughts, ...rest.thoughts].map(({ id, at }) => ({ id, at }))); expect(rest).not.toHaveProperty('days');
  expect(rest.next).toBeNull(); expect(new Set([...first.thoughts, ...rest.thoughts].map(one => one.id)).size).toBe(nouns.length);
});

it('is worked out from what is stored alone: a thought follows the nearest earlier one it shares something with, and one is followed once', () => {
  const thought = (id: string, on: number, saveIds: string[], signalIds: string[] = []): Thought => ({ id, text: { a: A, b: B, c: C, d: OTHER }[id]!, at: day(on), live: false, saveIds, signalIds });
  const said = howTheyChanged([thought('a', 1, ['s1']), thought('b', 2, ['s1', 's2']), thought('c', 3, ['s1', 's3']), thought('d', 4, ['s9'])], new Map([['s1', day(0)], ['s2', day(1, 20)], ['s3', day(2, 20)]]));
  expect(said.map(one => [one.thought.id, one.follows, one.movedBy])).toEqual([['d', false, []], ['c', true, ['s3']], ['b', true, ['s2']], ['a', false, []]]);
});

/* A picture made to be shown to others (`web/ThenNowShare`): as strict as a line held out to people. */
describe('what may be on a picture', () => {
  const may = async (id: string) => (await read(id)).thoughts.filter(one => one.mayShare).map(one => one.text), LAST = 'Closed on Tuesdays, she went up the hill.';
  it('each one all of whose saves were judged a no', async () => { expect(await may((await shop()).profileId)).toEqual([C, B, A]); });
  it.each([
    ['is not judged yet', (id: string) => t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${id}`],
    ['was judged for other words', (id: string) => t.sql`UPDATE inspirations SET tender_revision=tender_revision-1 WHERE id=${id}`],
  ])('not one where one of them %s; the page still has it', async (_, change) => {
    const who = await shop(); await t.sql`UPDATE top_of_mind_entries SET ground_save_ids=${JSON.stringify([who.saved['A small bakery.'], who.saved[LAST]])}::text::jsonb WHERE id=${who.line[C]!}`; await change(who.saved[LAST]!);
    expect((await read(who.profileId)).thoughts.map(one => one.text)).toContain(C); expect(await may(who.profileId)).toEqual([B, A]);
  });
  it('nor where our own lists call one painful, whatever the reader said', async () => {
    const HARD = 'my dog died this morning', who = await person({ 'A small bakery.': 2, 'Regulars get theirs set aside.': 8, [HARD]: 18 }, [{ on: 3, body: A, from: ['A small bakery.'] }, { on: 9, body: B, from: ['Regulars get theirs set aside.'] }, { on: 19, body: C, from: [HARD, 'A small bakery.'] }]);
    expect((await read(who.profileId)).thoughts.map(one => one.text)).toContain(C); expect(await may(who.profileId)).toEqual([B, A]);
  });
  it('one with none named goes by what is under what it cites, and where that is nothing it is not offered', async () => {
    const who = await shop(), none = () => t.sql`UPDATE top_of_mind_entries SET ground_save_ids='[]'::jsonb WHERE id=${who.line[C]!}`; await none();
    expect(await may(who.profileId)).toContain(C);
    await t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${who.saved['A small bakery.']!}`; expect(await may(who.profileId)).toEqual([]);
  });
});

/* What the saves under a thought share is one line about all of them (2026-12-30). */
describe('what they share', () => {
  const SHARED = '둘 다 아는 사람이 오는 가게예요.';
  const with2 = async () => { const who = await shop(); await t.sql`UPDATE top_of_mind_entries SET common=${SHARED} WHERE id IN (${who.line[C]!}, ${who.line[A]!})`; return who; };
  const past = async (id: string) => Object.fromEntries((await read(id)).thoughts.map(one => [one.text, one.inCommon]));
  const app = (who: { accountId: string; profileId: string }, more: Record<string, unknown> = {}) => { const one = new Hono(); one.route('/', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    const [signedIn] = await t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES (${who.profileId},${randomUUID().replaceAll('-', '').padEnd(64, '0')},now()+interval '1 day') RETURNING id`;
    c.set('session', { sessionId: signedIn!.id, account: { id: who.accountId, email: 'fixture@example.test' }, profile: { id: who.profileId, type: 'human', name: 'Someone', preferredLocale: 'ko-KR', accountId: who.accountId }, ...more } as never); await next(); } })); return one; };
  const home = async (who: { accountId: string; profileId: string }, more?: Record<string, unknown>) => ((await (await app(who, more).request('/')).json()) as { topOfMind: { entries: Array<Record<string, unknown>> } }).topOfMind.entries[0]!;

  it('is told beside the saves, on home and among the thoughts from before; one save shares nothing', async () => {
    const who = await with2();
    expect(await past(who.profileId)).toEqual({ [C]: SHARED, [B]: null, [A]: null });
    expect((await home(who)).inCommon).toBe(SHARED);
  });
  it('to nobody else: not to a key, nor to a guest', async () => {
    const who = await with2();
    for (const more of [{ keyScoped: true }, { guest: true }]) {
      expect(await home(who, more)).not.toHaveProperty('inCommon');
      expect(await (await app(who, more).request('/past')).text()).not.toMatch(/inCommon|mayShare/);
    }
  });
  it.each([['tender', 'tender = true'], ['put away', 'memory_excluded_at = now()']])('not once one of them is %s', async (_, change) => {
    const who = await with2();
    await t.sql.unsafe(`UPDATE inspirations SET ${change} WHERE id = '${who.saved['Regulars get theirs set aside.']!}'`);
    expect((await past(who.profileId))[C] ?? null).toBeNull();
    expect((await home(who))?.inCommon ?? null).toBeNull();
  });
  it('nor once one is deleted', async () => {
    const who = await with2();
    await t.sql`DELETE FROM inspirations WHERE id=${who.saved['Regulars get theirs set aside.']!}`;
    expect((await past(who.profileId))[C] ?? null).toBeNull();
    expect((await home(who))?.inCommon ?? null).toBeNull();
  });
});
