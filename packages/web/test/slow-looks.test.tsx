// @vitest-environment jsdom
/**
 * A THOUGHT WRITTEN AFTER THE FIRST MINUTE IS HEARD IN THE SAME VISIT (2026-12-31, `lib/slow-looks`):
 * six more looks inside five minutes, one on coming back to the page, and what comes is a dot
 * behind that moves nothing. None where nothing should be looked for, and none for nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s `fetchSaveReaction` alone, the server's answer
 * about a save; the clock; and `document.visibilityState`, a phone put in a pocket. The list and
 * the looks are the shipped ones, in a page of nothing.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fetchSaveReaction, type SaveReaction } from '../src/lib/api';
import { momentSays } from '../src/lib/kept-bubble';
import { useKeptLines } from '../src/lib/kept-lines';
import { onSlowBeat, SLOW_LOOKS_MS } from '../src/lib/slow-looks';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchSaveReaction: vi.fn() }));
const thinks = (thought: string): SaveReaction => ({ phase: 'ready', outcome: null, link: null, thought, ask: null }), pending: SaveReaction = { phase: 'pending' };
const save = (id: string, own = id) => ({ owner: 'me', id, text: own, own, attachments: [] });
const looks = vi.mocked(fetchSaveReaction);
let root: Root, kept: ReturnType<typeof useKeptLines>, seen: DocumentVisibilityState, screen: string | null, start: number, times: Array<[string, number]>, answers: Record<string, SaveReaction>;
function List({ owner = 'me', quiet = false, silent = false, online = true }: { owner?: string; quiet?: boolean; silent?: boolean; online?: boolean }) { kept = useKeptLines({ owner, profileId: owner, online, quiet, silent, saying: () => true, reads: () => screen }); return null; }
const at = (seconds: number) => act(async () => { await vi.advanceTimersByTimeAsync(start + seconds * 1000 - Date.now()); });
const show = (state: DocumentVisibilityState) => act(async () => { seen = state; document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
const said = () => kept.standing.map(row => momentSays(row.moment!));
/** The looks after the first minute, in seconds. */
const late = () => times.filter(([, when]) => when > 62).map(([, when]) => when);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  start = Date.now(); times = []; answers = {}; seen = 'visible'; screen = null;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen);
  looks.mockReset().mockImplementation(async id => { times.push([id, (Date.now() - start) / 1000]); return answers[id] ?? pending; });
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<List />));
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.restoreAllMocks(); });

it('six looks after the first minute, each uneven, and then no more', async () => {
  await act(async () => kept.put(save('a'))); await at(1000);
  expect(late()).toHaveLength(6);
  late().forEach((when, n) => { const meant = SLOW_LOOKS_MS[n]! / 1000; expect(when).toBeGreaterThanOrEqual(meant * 0.95 - 0.01); expect(when).toBeLessThanOrEqual(meant * 1.05 + 0.01); });
  expect(late().some((when, n) => when * 1000 !== SLOW_LOOKS_MS[n]), 'a hall would look in the same second').toBe(true);
  expect(said()).toEqual([]);
});

it('written at minute three, it is one more dot behind; "Saved" and what stood are where they were; and it looks no more', async () => {
  answers.b = thinks('Of b.'); await act(async () => kept.put(save('b'))); await at(5); expect(said()).toEqual(['Of b.']);
  await act(async () => kept.put(save('a'))); await at(150); const before = kept.newest, stood = kept.standing[0];
  expect(before).toMatchObject({ id: 'a', moment: null });
  answers.a = thinks('Of a.'); await at(240);
  expect(kept.newest, 'the "Saved" on the screen changed under them').toEqual({ ...before, after: undefined, under: true });
  expect(kept.standing.map(row => [row.id, row.after])).toEqual([['a', true], ['b', true]]); expect(kept.standing[1]).toBe(stood);
  const asked = times.length; await at(1000); expect(times).toHaveLength(asked);
  await act(async () => kept.pressedOn('b')); expect(kept.newest).toBeNull(); expect(said()).toEqual(['Of a.', 'Of b.']);
});

it('a pocketed phone comes back at minute three: nothing was asked in there, and it hears at once, by one look', async () => {
  await act(async () => kept.put(save('a'))); await at(80); const asked = times.length;
  await show('hidden'); answers.a = thinks('Of a.'); await at(180); expect(times).toHaveLength(asked);
  await show('visible'); expect(times).toHaveLength(asked + 1); expect(said()).toEqual(['Of a.']);
  await show('hidden'); await show('visible'); await at(1000); expect(times).toHaveLength(asked + 1);
});
it('pocketed in the first minute, with its clock stopped: coming back asks at once there too', async () => {
  await act(async () => kept.put(save('a'))); await at(30); const asked = times.length;
  await show('hidden'); vi.setSystemTime(start + 180_000); answers.a = thinks('Of a.'); expect(times).toHaveLength(asked);
  await show('visible'); expect(times).toHaveLength(asked + 1); await act(async () => { await vi.advanceTimersByTimeAsync(1_700); }); expect(said()).toEqual(['Of a.']);
});
it('back with nothing written yet, the later looks go on; back and forth is one coming back; back after five minutes asks nothing', async () => {
  await act(async () => kept.put(save('a'))); await at(80); const asked = times.length;
  await show('hidden'); await at(180); await show('visible'); await show('hidden'); await show('visible'); expect(times).toHaveLength(asked + 1);
  await at(290); expect(times).toHaveLength(asked + 3);
  await show('hidden'); await at(310); await show('visible'); expect(times).toHaveLength(asked + 3);
});

it('none on a quiet home, and none left waiting for when it no longer is one', async () => {
  await act(async () => root.render(<List quiet />)); await act(async () => kept.put(save('a'))); await at(400);
  await show('hidden'); await show('visible'); expect(late()).toEqual([]);
  await act(async () => root.render(<List />)); await at(1000); expect(late()).toEqual([]);
});
it('none after something hard, for what was saved before it and for what comes just after', async () => {
  await act(async () => kept.put(save('a'))); await at(65); expect(kept.looking).toBeNull(); const asked = times.length;
  answers.b = { phase: 'none', still: true };
  await act(async () => kept.put(save('b', '할머니 장례를 치르고 왔다.'))); await at(68); await act(async () => kept.put(save('c'))); await at(135); const first = times.filter(([id]) => id !== 'c').length;
  expect(first).toBe(asked + 1); const all = times.length;
  await at(1000); expect(times).toHaveLength(all); expect(said()).toEqual([]);
});
it('none once the server asks for quiet over one of them, though no list of ours knew its words', async () => {
  await act(async () => kept.put(save('a'))); await at(65); answers.b = { phase: 'none', still: true };
  await act(async () => kept.put(save('b'))); await at(67); const asked = times.length; await at(1000); expect(times).toHaveLength(asked);
});

it('a thought that comes once danger was heard is not said, whether the looking had stopped by then or not', async () => {
  await act(async () => kept.put(save('a'))); await at(65); answers.a = thinks('Of a.');
  await act(async () => root.render(<List silent />)); await at(90); expect(late().length).toBeGreaterThan(0); expect(said()).toEqual([]);
  await act(async () => root.render(<List />)); await at(1000); expect(said(), 'and is no dot later: it stands on its own page').toEqual([]);
});
it('one on its way as danger is heard is dropped as it lands', async () => {
  await act(async () => kept.put(save('a'))); await at(65); let land = (_: SaveReaction) => {}; looks.mockImplementation(() => new Promise(resolve => { land = resolve; }));
  await at(80); await act(async () => root.render(<List silent quiet />)); await act(async () => land(thinks('Of a.'))); expect(said()).toEqual([]);
});

it('stops once everything saved has its answer, and asks only about what has none', async () => {
  await act(async () => kept.put(save('a'))); await at(62); await act(async () => kept.put(save('b'))); await at(64);
  answers.b = { phase: 'none', outcome: null }; await at(122); times = []; await at(138); expect(times.map(([id]) => id)).toEqual(['a']);
  answers.a = thinks('Of a.'); await at(180); expect(said()).toEqual(['Of a.']); times = []; await at(1000); expect(times).toEqual([]);
});
it('ten saves in a row cost a look no more than three questions, about the newest, one after another', async () => {
  for (const id of 'abcdefghij') await act(async () => kept.put(save(id)));
  await at(65); let open = 0, most = 0; looks.mockImplementation(async id => { times.push([id, 0]); most = Math.max(most, open += 1); await new Promise(resolve => setTimeout(resolve, 50)); open -= 1; return pending; });
  times = []; await at(85); expect(times.map(([id]) => id)).toEqual(['j', 'i', 'h']); expect(most).toBe(1);
});
it('none for one the server says is for later, and none for one they deleted', async () => {
  answers.a = { phase: 'pending', later: true }; await act(async () => kept.put(save('a'))); await at(1000); expect(times).toHaveLength(1);
  start = Date.now(); times = []; await act(async () => kept.put(save('b'))); await at(65); await act(async () => kept.changed('b', true)); times = []; await at(1000); expect(times).toEqual([]);
});
it('none after they sign out', async () => {
  await act(async () => kept.put(save('a'))); await at(65); const asked = times.length;
  await act(async () => root.render(null)); await at(120); await show('hidden'); await show('visible'); await at(1000); expect(times).toHaveLength(asked);
});
it('none when somebody else signs in, and one on its way is not said to them', async () => {
  await act(async () => kept.put(save('a'))); await at(65); let land!: (answer: SaveReaction) => void;
  looks.mockImplementation(() => new Promise(resolve => { land = resolve; })); await at(80); expect(land).toBeTypeOf('function'); looks.mockClear();
  await act(async () => root.render(<List owner="somebody else" />)); await act(async () => land(thinks('Of a.'))); await at(1000);
  expect(looks).not.toHaveBeenCalled(); expect(kept.lines).toEqual([]);
  await act(async () => root.render(<List />)); expect(said()).toEqual([]);
});
it('with no network nothing is asked; with it back, the next look is', async () => {
  await act(async () => kept.put(save('a'))); await at(65); times = []; await act(async () => root.render(<List online={false} />)); await at(160); expect(times).toEqual([]);
  await act(async () => root.render(<List />)); await at(185); expect(times).toHaveLength(1);
});

it('never over the earlier save they are reading: what came for it is said there once they pressed on', async () => {
  const link = { save: { id: 'z', words: 'An older one.', wordsAre: 'own', savedAt: '2026-12-01T00:00:00Z', attachments: [] }, why: null } as unknown as NonNullable<Extract<SaveReaction, { phase: 'pending' }>['link']>;
  answers.a = { phase: 'pending', link }; await act(async () => kept.put(save('a'))); await at(65); expect(kept.standing[0]!.moment).toMatchObject({ kind: 'link' });
  screen = 'a'; answers.a = thinks('Of a.'); await at(90); expect(kept.standing[0]!.moment, 'it changed while they read it').toMatchObject({ kind: 'link' });
  await act(async () => kept.pressedOn('a')); expect(kept.standing[0]!.moment).toMatchObject({ kind: 'link' });
  await act(async () => kept.pressedOn(null)); expect(said()).toEqual(['Of a.']);
});

/* A real answer takes a moment, and the page draws in between (review, 2026-12-31): one that was heard began the looking again, and the next answer was thrown away. */
const taking = () => { looks.mockImplementation(async id => { times.push([id, (Date.now() - start) / 1000]); const said = answers[id] ?? pending; await new Promise(resolve => setTimeout(resolve, 300)); return said; }); };
const slowly = async (seconds: number) => { while (Date.now() < start + seconds * 1000) await act(async () => { await vi.advanceTimersByTimeAsync(100); }); };
it.each([['by the last look', false], ['while it was in a pocket', true]])('three written %s are all heard, each asked once', async (_when, pocket) => {
  taking(); for (const [n, id] of [...'abc'].entries()) { await act(async () => kept.put(save(id))); await slowly(n + 1); }
  if (pocket) { await slowly(70); await show('hidden'); }
  await slowly(255); for (const id of 'abc') answers[id] = thinks(`Of ${id}.`); times = [];
  if (pocket) await show('visible');
  await slowly(400); expect(said().sort()).toEqual(['Of a.', 'Of b.', 'Of c.']); expect(times.map(([id]) => id)).toEqual(['c', 'b', 'a']);
});
it('one the server asks for quiet over, first in a look: the others are not asked about', async () => {
  taking(); for (const [n, id] of [...'abc'].entries()) { await act(async () => kept.put(save(id))); await slowly(n + 1); }
  await slowly(68); answers.c = { phase: 'none', still: true }; answers.b = thinks('Of b.'); times = [];
  await slowly(400); expect(times.map(([id]) => id)).toEqual(['c']); expect(said()).toEqual([]);
});
it('a glance at another page uses up none of the first looks', async () => {
  taking(); await act(async () => kept.put(save('a'))); await slowly(8);
  for (let n = 0; n < 25; n += 1) { await show('hidden'); await show('visible'); await slowly((Date.now() - start) / 1000 + 0.4); }
  expect(kept.looking).not.toBeNull(); expect(times.length).toBeLessThan(20);
});

/* THE GUESS THAT RESTS ON THE SAVE (`pollHunch` in Home; its page is held in `hunch-bubble`). */
it('the same beat for the guess: six looks, none once it need not go on, and in a pocket one on coming back', async () => {
  let on = true, asks: number[] = [];
  const begin = async (seconds: number) => { on = true; asks = []; start = Date.now(); await at(seconds); return onSlowBeat(start, () => on, () => { asks.push((Date.now() - start) / 1000); }); };
  await begin(60); await at(1000); expect(asks).toHaveLength(6);
  asks.forEach((when, n) => { const meant = SLOW_LOOKS_MS[n]! / 1000; expect(when).toBeGreaterThanOrEqual(meant * 0.95 - 0.01); expect(when).toBeLessThanOrEqual(meant * 1.05 + 0.01); });
  await begin(60); await at(110); expect(asks).toHaveLength(2); on = false; await at(180); await show('hidden'); await show('visible'); await at(1000); expect(asks).toHaveLength(2);
  const third = await begin(60); await show('hidden'); await at(150); expect(asks).toEqual([]); await show('visible'); expect(asks).toEqual([150]); await show('hidden'); await show('visible'); expect(asks).toHaveLength(1); third();
  const stop = await begin(60); stop(); await show('hidden'); await show('visible'); await at(1000); expect(asks).toEqual([]);
});
