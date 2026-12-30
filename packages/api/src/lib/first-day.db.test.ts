/** A NEW PERSON'S FIRST DAY (2026-12-28): by their third inspiration WAKA has
 * said one thing worth hearing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `reactToSave` and
 * `writeHunch` (the outside calls; the answers here are written by hand, so
 * this proves what is shown and what is paid for, never what a live model
 * would write), the route's `authMiddleware` (a fixture owner), and the
 * question's one-in-ten holdout (pinned). The saves, the jobs, the drain, the
 * gates, the stored lines and the reaction route run on real disposable SQL.
 * All of it is within one sitting, as a first day is. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { buildHunchRequest, buildSaveReactionRequest, FIRST_DAY_LINES } from '../queue/gemini.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { readCurrentHunch, writeHunchForProfile } from './hunches.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type HunchInput, type ModelProvider, type SaveReactionInput, type SaveReactionResult } from './model-provider.js';
import { drainBackgroundJobs } from './queue.js';
import { setAskHoldoutForTests } from './save-ask-budget.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const react = vi.fn<(input: SaveReactionInput) => Promise<SaveReactionResult>>();
const guess = vi.fn<(input: HunchInput) => Promise<{ hunch: string; inspirationIds: string[] }>>();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => { await t.truncateAll(); react.mockReset(); guess.mockReset(); setAskHoldoutForTests(() => false); setDefaultModelProviderForTests({ reactToSave: react, writeHunch: guess } as unknown as ModelProvider); });
afterAll(async () => { setDefaultModelProviderForTests(null); setAskHoldoutForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

async function newcomer(locale: 'en-US' | 'ko-KR') {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`first-day-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Newcomer',${locale}) RETURNING id`;
  const profileId = profile.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id as string, email: 'first-day@example.test' },
      profile: { id: profileId, accountId: account.id as string, type: 'human', name: 'Newcomer', preferredLocale: locale } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  /** Saved, answered by the one call, and read back as home reads it. */
  const save = async (text: string, answer: (input: SaveReactionInput) => Pick<SaveReactionResult, 'line' | 'anchor' | 'connectsTo'>) => {
    /* The one call also says that it is nothing to leave alone (`tender.ts`), as it does of every ordinary one. */
    react.mockImplementation(async input => ({ tender: false, ...answer(input) }));
    const made = await app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() }, body: JSON.stringify({ text }) });
    expect(made.status).toBe(201);
    const id = ((await made.json()) as { inspiration: { id: string } }).inspiration.id;
    await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
    expect((await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) })).failed).toBe(0);
    const said = await (await app.request(`/api/inspirations/${id}/reaction`)).json() as { phase: string; thought?: string; link?: { save: { id: string }; why: string | null } | null };
    return { id, said };
  };
  const moment = async (id: string) => await (await app.request(`/api/inspirations/${id}/reaction`)).json() as { phase: string; comparing?: true };
  return { profileId, save, moment };
}

it('says a thought of its own on the first, over the first on the second, and across them on the third, all in one sitting', async () => {
  const p = await newcomer('ko-KR');
  const first = await p.save('조별과제 발표 내가 맡음', () => ({ line: '발표를 맡으면 뭘 뺄지도 정하게 되는지도 몰라요.', anchor: '발표', connectsTo: [] }));
  expect(first.said).toMatchObject({ phase: 'ready', thought: '발표를 맡으면 뭘 뺄지도 정하게 되는지도 몰라요.' });
  const second = await p.save('수영장에서 할머니가 처음 보는 애한테 발차기 알려줌', input => ({ line: '할머니처럼 발표도 한 사람한테 알려 주듯 하면 쉬울지도 몰라요.', anchor: '할머니', connectsTo: [input.recent[0]!.id] }));
  expect(second.said.link?.save.id, 'the first was not shown under the second').toBe(first.id);
  expect(second.said.link?.why).toContain('발표도');
  const third = await p.save('엄마가 전화로 오늘 뭐 먹었냐고만 물어봄', input => ({ line: '엄마한테 발표를 먼저 전화로 들려주면 어디가 어려운지 보일지도 몰라요.', anchor: '전화', connectsTo: [input.recent[1]!.id, input.recent[0]!.id] }));
  expect(third.said.link?.save.id).toBe(first.id);
  expect(react, 'a save cost more than its one call').toHaveBeenCalledTimes(3);
  /* The fourth is a sitting like any other: one sitting is one thought. */
  const fourth = await p.save('발표 자료 폰트 뭐 쓰지', input => ({ line: '발표 폰트보다 엄마한테 먼저 읽어 주는 게 나을지도 몰라요.', anchor: '폰트', connectsTo: [input.recent[0]!.id] }));
  expect(fourth.said.link?.why ?? null, 'past the first three, a save of the same sitting was shown as a connection').toBeNull();
});

it('holds a first-day meeting to the words of both: a line that names nothing of the first is not shown over it', async () => {
  const p = await newcomer('en-US');
  await p.save('Booked the campus radio slot', () => ({ line: 'Maybe the radio slot is a reason to pick one song and mean it.', anchor: 'radio slot', connectsTo: [] }));
  const second = await p.save('Bus driver waves at every other bus', input => ({ line: 'Maybe the bus driver is keeping a promise nobody asked for.', anchor: 'bus driver', connectsTo: [input.recent[0]!.id] }));
  expect(second.said.link?.why ?? null).toBeNull();
  expect(second.said.thought).toBe('Maybe the bus driver is keeping a promise nobody asked for.');
});

it('lets the one thought stand as the guess with one inspiration, for no model call, and tells the next guess what was said', async () => {
  const p = await newcomer('en-US');
  const line = 'Maybe the radio slot is a reason to pick one song and mean it.';
  const first = await p.save('Booked the campus radio slot', () => ({ line, anchor: 'radio slot', connectsTo: [] }));
  expect(await writeHunchForProfile(t.db as never, { writeHunch: guess }, { profileId: p.profileId })).toBe('written');
  expect(guess, 'a second thought was bought about the same few words').not.toHaveBeenCalled();
  expect(await readCurrentHunch(t.db as never, p.profileId)).toMatchObject({ body: line, inspirationIds: [first.id] });
  await p.save('Bus driver waves at every other bus', () => ({ line: 'Maybe the bus driver is keeping a promise nobody asked for.', anchor: 'bus driver', connectsTo: [] }));
  guess.mockImplementation(async input => ({ hunch: 'Maybe the radio song should be for the bus driver.', inspirationIds: input.saves.map(save => save.id) }));
  await writeHunchForProfile(t.db as never, { writeHunch: guess }, { profileId: p.profileId });
  expect(guess).toHaveBeenCalledTimes(1);
  expect(guess.mock.calls[0]![0].said).toEqual(['Maybe the bus driver is keeping a promise nobody asked for.', line]);
  const asked = JSON.stringify(buildHunchRequest(guess.mock.calls[0]![0]));
  expect(asked).toContain('already said 1'); expect(asked).toContain(line);
});

it('writes the guess as before when no thought of its own stands', async () => {
  const p = await newcomer('en-US');
  guess.mockImplementation(async input => ({ hunch: 'Maybe the radio slot is for one listener.', inspirationIds: [input.saves[0]!.id] }));
  await p.save('Booked the campus radio slot', () => ({ line: 'Nice find.', anchor: 'radio slot', connectsTo: [] }));
  await writeHunchForProfile(t.db as never, { writeHunch: guess }, { profileId: p.profileId });
  expect(guess).toHaveBeenCalledTimes(1);
});

it('tells the writer what the first, second and third ask of it, and nothing after', () => {
  const asked = (earlierCount: number) => JSON.stringify(buildSaveReactionRequest({ preferredLocale: 'ko-KR', save: { id: 'a', savedOn: '2026-12-28', material: 'their words: 발표' }, recent: [], earlierCount }).contents);
  for (const [at, line] of FIRST_DAY_LINES.entries()) expect(asked(at)).toContain(line);
  expect(FIRST_DAY_LINES.some(line => asked(3).includes(line))).toBe(false);
});

it('while the second and the third are thought about, says that they are looked at with the ones before; the first and the fourth are not', async () => {
  const p = await newcomer('ko-KR'), other = await newcomer('ko-KR'), waits: unknown[] = [];
  const nothing = () => ({ line: '', anchor: '', connectsTo: [] });
  await other.save('남의 메모', nothing);
  const ids: string[] = [];
  for (const text of ['국은 눈을 감고 간을 본다', '기타는 불을 끄고 조율한다', '버스 창가에 앉아 있었다', '우산을 그냥 빌려줬다']) {
    const { id } = await p.save(text, nothing);
    await t.sql`DELETE FROM save_reactions WHERE inspiration_id=${id}`;
    await t.sql`UPDATE background_jobs SET status='pending' WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;
    waits.push(await p.moment(id)); ids.push(id);
  }
  expect(waits.map(row => (row as { comparing?: true }).comparing ?? false)).toEqual([false, true, true, false]);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${ids[0]!}`;
  expect(await p.moment(ids[1]!), 'the one before it is left out: there is nothing to look at').not.toHaveProperty('comparing');
});
