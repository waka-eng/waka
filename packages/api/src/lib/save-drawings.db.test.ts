/** AN OPENED INSPIRATION, DRAWN ONCE (founder, 2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `drawSave` (the
 * one outside call: a recorded fake, never a live model) and the route's
 * `authMiddleware` (a fixture owner). The rows, the triggers, the queue, the
 * gates, the routes, the daily limit, the export and the chat opening run on
 * real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import type { AuthEnv } from './middleware.js';
import { getPictureModelProvider, setDefaultModelProviderForTests, type ModelProvider, type RawDrawing, type SaveDrawingInput, type SaveDrawingResult } from './model-provider.js';
import { assembleProfileExport } from './profile-export.js';
import { drainBackgroundJobs } from './queue.js';
import { loadSaveDrawingInput, SAVE_DRAWINGS_PER_DAY, writeSaveDrawing } from './save-drawings.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const draw = vi.fn<(input: SaveDrawingInput) => Promise<SaveDrawingResult>>();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => { await t.truncateAll(); draw.mockReset(); vi.unstubAllEnvs(); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); setDefaultModelProviderForTests({ drawSave: draw } as unknown as ModelProvider); });
afterAll(async () => { vi.unstubAllEnvs(); setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

const SAVE = 'My grandfather never wrote recipes down. He said the pot tells you.', EARLIER = 'followed the sourdough recipe to the gram and it still failed';
const LINE = 'You trust a plan more than your own hands', PRINCIPLE = 'cook with your hands before a recipe';
async function person(type: 'human' | 'agent' = 'human', session: Record<string, unknown> = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`draw-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},${type},'Owner','en-US') RETURNING id`;
  const profileId = profile.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: account.id as string, email: 'draw@example.test' },
    profile: { id: profileId, accountId: account.id as string, type, name: 'Owner', preferredLocale: 'en-US' }, ...session } as never); await next(); };
  const app = new Hono<AuthEnv>(); app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const call = async (method: string, path: string) => { const answer = await app.request(`/api/inspirations/${path}`, { method }); return { status: answer.status, body: await answer.json() as { phase?: string; seen?: boolean; drawing?: { first: boolean; sentence: string; from: Array<{ kind: string; id: string; opens: boolean }> } } }; };
  const save = async (text: string, at = '2026-12-20T00:00:00Z') => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`)[0]!.id as string;
  const principle = async (statement: string, how: { locked?: boolean; yes?: boolean } = {}) => { const [row] = await t.sql`INSERT INTO principles(profile_id,statement,rank,origin,locked_at,held_since,created_at) VALUES (${profileId},${statement},${++sequence},${how.locked ? 'declared' : 'minted'},${how.locked ? '2026-12-27T00:00:00Z' : null}::timestamptz,${how.yes ? '2026-12-27T00:00:00Z' : null}::timestamptz,'2026-12-27T00:00:00Z') RETURNING id`; return row!.id as string; };
  const line = async (body: string) => { const [top] = await t.sql`INSERT INTO top_of_minds(profile_id,status) VALUES (${profileId},'live') RETURNING id`; return (await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,locked_at,pinned_at) VALUES (${top!.id},'pattern',${body},0,now(),now()) RETURNING id`)[0]!.id as string; };
  return { profileId, call, save, principle, line };
}
type Person = Awaited<ReturnType<typeof person>>;
/** An earlier save its stored line joins it to: supplied without vectors. */
const join = (p: Person, id: string, earlier: string) => t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${id},'The pot and the recipe disagree.',ARRAY[${earlier}]::uuid[])`;
const run = () => drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
/** Draws the save with whatever of theirs it was given, each by its number. */
const answer = (input: SaveDrawingInput, kinds: string[] = ['inspiration', 'line', 'principle']): SaveDrawingResult => {
  const n = (kind: string) => kinds.includes(kind) ? input.known.find(row => row.kind === kind)?.n : undefined;
  const things: RawDrawing['things'] = [{ id: 'c', words: 'the pot tells you' }], links: RawDrawing['links'] = [];
  const add = (kind: string, id: string, words: string, there: string, how: 'pulls' | 'holds_up') => { const at = n(kind); if (at) { things.push({ id, words, n: at, because: { here: 'never wrote recipes down', there, fits: 5 } }); links.push(how === 'pulls' ? { a: 'c', how, b: id } : { a: id, how, b: 'c' }); } };
  add('line', 'a', 'trust a plan more than hands', 'trust a plan', 'pulls'); add('inspiration', 'b', 'recipe to the gram, still failed', 'recipe to the gram', 'holds_up'); add('principle', 'd', 'hands before a recipe', 'before a recipe', 'holds_up');
  if (!links.length) { things.push({ id: 'e', words: 'recipes never written down' }); links.push({ a: 'e', how: 'leads', b: 'c' }); }
  return { drawing: { arrange: n('line') ? 'weighing' : 'meeting', things, links, lit: 'c', sentence: 'The recipe was never written, so maybe the pot was the teacher.', question: 'How did people cook well before recipes?' } };
};

it('is drawn when it is first opened, once, and stands from then on', async () => {
  const p = await person(), id = await p.save(SAVE), earlier = await p.save(EARLIER, '2026-11-01T00:00:00Z'); await join(p, id, earlier); await p.line(LINE); await p.principle(PRINCIPLE, { locked: true });
  draw.mockImplementation(async input => answer(input));
  expect((await p.call('GET', `${id}/drawing`)).body).toEqual({ phase: 'none' });
  expect(await t.sql`SELECT 1 FROM background_jobs`).toHaveLength(0);
  expect((await p.call('POST', `${id}/drawing`)).body).toEqual({ phase: 'drawing' });
  expect((await p.call('POST', `${id}/drawing`)).body).toEqual({ phase: 'drawing' });
  await run();
  expect(draw).toHaveBeenCalledTimes(1);
  expect(draw.mock.calls[0]![0].known.map(row => [row.kind, row.words])).toEqual([['inspiration', EARLIER], ['line', LINE], ['principle', PRINCIPLE]]);
  const ready = (await p.call('GET', `${id}/drawing`)).body;
  expect(ready).toMatchObject({ phase: 'ready', drawing: { first: true, from: [{ kind: 'line', opens: true }, { kind: 'inspiration', id: earlier, opens: true }, { kind: 'principle', opens: true }] } });
  expect((await p.call('POST', `${id}/drawing/seen`)).body).toEqual({ seen: true });
  expect((await p.call('POST', `${id}/drawing`)).body.drawing!.first).toBe(false);
  await run(); expect(draw).toHaveBeenCalledTimes(1);
  const exported = await assembleProfileExport(t.db as never, p.profileId) as unknown as { saveDrawings: Array<{ sentence: string }> };
  expect(exported.saveDrawings.map(row => row.sentence)).toEqual([ready.drawing!.sentence]);
});

it('keeps that there is none, or that nothing passed, and never pays for it again', async () => {
  const p = await person(), none = await p.save('milk, tofu, softener, a light bulb'), bad = await p.save(SAVE);
  draw.mockResolvedValueOnce({ drawing: null });
  await p.call('POST', `${none}/drawing`); await run(); await p.call('POST', `${none}/drawing`); await run();
  expect(draw).toHaveBeenCalledTimes(1);
  draw.mockImplementation(async input => { const said = answer(input); said.drawing!.sentence = 'You should trust the pot over a recipe.'; return said; });
  await p.call('POST', `${bad}/drawing`); await run();
  expect(draw).toHaveBeenCalledTimes(3); expect(draw.mock.calls[2]![0].refused).toBe('prescribes');
  expect((await p.call('POST', `${bad}/drawing`)).body).toEqual({ phase: 'none' });
  expect(await t.sql`SELECT outcome, sentence, spec FROM save_drawings ORDER BY outcome`).toEqual([{ outcome: 'none', sentence: null, spec: null }, { outcome: 'refused', sentence: null, spec: null }]);
});

it('goes when it, or an inspiration it shows, is changed, answered, left out of memory or deleted', async () => {
  const p = await person();
  const acts: Array<[string, (own: string, earlier: string) => Promise<unknown>]> = [
    ['its own words change', own => t.sql`UPDATE inspirations SET text='other words' WHERE id=${own}`],
    ['it leaves memory', own => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${own}`],
    ['an answer is added to it', own => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p.profileId},${own},'Q','A')`],
    ['it is deleted', own => t.sql`DELETE FROM inspirations WHERE id=${own}`],
    ['the shown one changes', (_, earlier) => t.sql`UPDATE inspirations SET text='other words' WHERE id=${earlier}`],
    ['the shown one leaves memory', (_, earlier) => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${earlier}`],
    ['the shown one is deleted', (_, earlier) => t.sql`DELETE FROM inspirations WHERE id=${earlier}`]];
  for (const [why, act] of acts) {
    const own = await p.save(SAVE), earlier = await p.save(EARLIER, '2026-11-01T00:00:00Z'); await join(p, own, earlier);
    expect(await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own }), why).toBe('drawn');
    await t.sql`UPDATE inspirations SET text=text WHERE id=${own}`;
    expect(await t.sql`SELECT 1 FROM save_drawings WHERE inspiration_id=${own}`, why).toHaveLength(1);
    await act(own, earlier);
    expect(await t.sql`SELECT 1 FROM save_drawings WHERE inspiration_id=${own}`, why).toHaveLength(0);
  }
});

it('goes when a principle it shows is rewritten, disputed or deleted, and is not shown once the yes is gone', async () => {
  const p = await person();
  for (const act of [(id: string) => t.sql`UPDATE principles SET statement='another rule' WHERE id=${id}`, (id: string) => t.sql`UPDATE principles SET state='contested' WHERE id=${id}`, (id: string) => t.sql`DELETE FROM principles WHERE id=${id}`]) {
    const own = await p.save(SAVE), rule = await p.principle(PRINCIPLE, { locked: true });
    expect(await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own })).toBe('drawn');
    await act(rule); expect(await t.sql`SELECT 1 FROM save_drawings WHERE inspiration_id=${own}`).toHaveLength(0);
    await t.sql`DELETE FROM principles`;
  }
  const own = await p.save(SAVE), rule = await p.principle(PRINCIPLE, { locked: true });
  await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own });
  await t.sql`UPDATE principles SET origin='minted', locked_at=NULL WHERE id=${rule}`;
  expect((await p.call('GET', `${own}/drawing`)).body).toEqual({ phase: 'none' });
  expect((await p.call('POST', `${own}/drawing`)).body).toEqual({ phase: 'drawing' });
});

it('offers a principle only once they have said yes to it', async () => {
  const p = await person(), own = await p.save(SAVE);
  await p.principle('a sentence only WAKA wrote'); const held = await p.principle('held since it was made', { yes: true });
  const offered = async () => (await loadSaveDrawingInput(t.db as never, p.profileId, own))!.input.known.map(row => row.words);
  expect(await offered()).toEqual([]);
  await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${p.profileId},'principle',${held},'true')`;
  await t.sql`UPDATE principles SET locked_at=now() WHERE id=${held}`;
  expect(await offered()).toEqual(['held since it was made']);
});

it('keeps a top-of-mind line in the words it was drawn with, and opens it only while home still says it', async () => {
  const p = await person(), own = await p.save(SAVE), line = await p.line(LINE);
  await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own });
  const opens = async () => (await p.call('GET', `${own}/drawing`)).body.drawing!.from[0];
  expect(await opens()).toEqual({ thing: 'a', kind: 'line', id: line, opens: true });
  await t.sql`UPDATE top_of_mind_entries SET body='Something else entirely now' WHERE id=${line}`;
  expect(await opens()).toMatchObject({ opens: false });
  await t.sql`DELETE FROM top_of_mind_entries WHERE id=${line}`; expect(await opens()).toMatchObject({ opens: false });
});

it('is not shown once they refuse a line in it, or what the line was written from is gone', async () => {
  for (const [why, act] of [
    ['dismissed', (line: string) => t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${line}`],
    ['not quite', (line: string, _under: string, who: string) => t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${who},'top_of_mind_entry',${line},'partly')`],
    ['its ground left memory', (_line: string, under: string) => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${under}`],
    ['its ground was deleted', (_line: string, under: string) => t.sql`DELETE FROM inspirations WHERE id=${under}`],
  ] as Array<[string, (line: string, under: string, who: string) => Promise<unknown>]>) {
    const p = await person(), own = await p.save(SAVE), under = await p.save('a plan for every hour', '2026-11-02T00:00:00Z'), line = await p.line(LINE);
    await t.sql`UPDATE top_of_mind_entries SET ground_save_ids=jsonb_build_array(${under}::text) WHERE id=${line}`;
    expect(await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input, ['line']) }, { profileId: p.profileId, inspirationId: own }), why).toBe('drawn');
    const before = (await p.call('GET', `${own}/drawing`)).body; expect(before.phase, why).toBe('ready'); expect(Object.keys(before.drawing!.from[0]!)).not.toContain('under');
    await act(line, under, p.profileId);
    expect((await p.call('GET', `${own}/drawing`)).body, why).toEqual({ phase: 'none' });
  }
});

it("never gives the writer another person's things, and another person's id gives nothing", async () => {
  const p = await person(), other = await person(), own = await p.save(SAVE), theirs = await other.save(EARLIER, '2026-11-01T00:00:00Z');
  await other.line(LINE); await other.principle(PRINCIPLE, { locked: true });
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${own},'The pot.',ARRAY[${theirs}]::uuid[])`;
  expect((await loadSaveDrawingInput(t.db as never, p.profileId, own))!.input.known).toEqual([]);
  expect(await loadSaveDrawingInput(t.db as never, p.profileId, theirs)).toBeNull();
  await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own });
  for (const method of ['GET', 'POST']) expect((await other.call(method, `${own}/drawing`)).status).toBe(404);
  expect((await other.call('POST', `${own}/drawing/seen`)).body).toEqual({ seen: false });
  expect((await p.call('GET', `${own}/drawing`)).body.drawing!.first).toBe(true);
  expect(await t.sql`SELECT 1 FROM background_jobs`).toHaveLength(0);
});

it('draws nothing for an agent, a keeper key, a guest, an inspiration that is not the person’s own act, or with the flag off', async () => {
  const agent = await person('agent'), key = await person('human', { keyScoped: true }), guest = await person('human', { guest: true }), p = await person();
  for (const one of [agent, key, guest]) expect((await one.call('POST', `${await one.save(SAVE)}/drawing`)).body).toEqual({ phase: 'none' });
  const made = await p.save(SAVE); await t.sql`UPDATE inspirations SET source='agent' WHERE id=${made}`;
  expect((await p.call('POST', `${made}/drawing`)).body).toEqual({ phase: 'none' });
  vi.stubEnv('WAKA_PICTURES', '0'); expect((await p.call('POST', `${await p.save(SAVE)}/drawing`)).body).toEqual({ phase: 'none' });
  expect(await t.sql`SELECT 1 FROM background_jobs`).toHaveLength(0);
});

it('stops at the day’s limit, counted from what was begun, and a failed call leaves it to the next opening', async () => {
  const p = await person(), first = await p.save(SAVE);
  draw.mockRejectedValue(new Error('down')); await p.call('POST', `${first}/drawing`); await run();
  expect(await t.sql`SELECT 1 FROM save_drawings`).toHaveLength(0);
  const [job] = await t.sql`SELECT job.id, profile.account_id FROM background_jobs job JOIN profiles profile ON profile.id=job.profile_id`;
  await t.sql`INSERT INTO background_job_runs(account_id,job_id,attempt,started_at) SELECT ${job!.account_id},${job!.id},1,now() - interval '2 hours' FROM generate_series(1,${SAVE_DRAWINGS_PER_DAY - 2})`;
  expect((await p.call('POST', `${first}/drawing`)).body).toEqual({ phase: 'drawing' });
  await run(); const calls = draw.mock.calls.length;
  expect((await p.call('POST', `${first}/drawing`)).body).toEqual({ phase: 'none' }); await run();
  expect(draw.mock.calls.length).toBe(calls);
});

it('does not store a drawing of words that changed while it was being drawn', async () => {
  const p = await person(), own = await p.save(SAVE);
  expect(await writeSaveDrawing(t.db as never, { drawSave: async input => { await t.sql`UPDATE inspirations SET text='changed meanwhile' WHERE id=${own}`; return answer(input); } }, { profileId: p.profileId, inspirationId: own })).toBe('skipped');
  expect(await t.sql`SELECT 1 FROM save_drawings`).toHaveLength(0);
});

it('opens a chat on the inspiration with the drawing’s sentence, and on the inspiration alone once it is gone', async () => {
  const p = await person(), own = await p.save(SAVE);
  await writeSaveDrawing(t.db as never, { drawSave: async input => answer(input) }, { profileId: p.profileId, inspirationId: own });
  const binding = await prepareConversationOpening(t.db as never, p.profileId, { locale: 'en-US', text: SAVE, source: { kind: 'inspiration', id: own, drawing: true } });
  expect(await resolveConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, ask: 'The recipe was never written, so maybe the pot was the teacher.' });
  await t.sql`DELETE FROM save_drawings`;
  const after = await resolveConversationOpening(t.db as never, p.profileId, binding); expect(after).toMatchObject({ available: true }); expect(after).not.toHaveProperty('ask');
});

it('goes to the provider the rest goes to, unless its own is named', async () => {
  expect(await getPictureModelProvider()).toMatchObject({ drawSave: draw });
  vi.stubEnv('WAKA_GENERATION_PROVIDER', 'openai'); vi.stubEnv('WAKA_PICTURE_PROVIDER', 'nobody'); await expect(getPictureModelProvider()).rejects.toThrow('Unknown picture provider');
});
