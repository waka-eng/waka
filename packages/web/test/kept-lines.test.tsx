// @vitest-environment jsdom
/**
 * A LINE STANDS ONLY WHILE WHAT IT RESTS ON DOES (review, 2026-12-28): it was
 * taken down for a deleted save and for nothing else, so one about a save since
 * left out or edited, or about a second save it cited, went on standing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s `fetchSaveReaction` alone, the
 * server's answer about a save. The list is the shipped one, in a page of nothing.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fetchSaveReaction, type SaveReaction } from '../src/lib/api';
import { momentSays } from '../src/lib/kept-bubble';
import { useKeptLines } from '../src/lib/kept-lines';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchSaveReaction: vi.fn() }));
const thinks = (thought: string): SaveReaction => ({ phase: 'ready', outcome: null, link: null, thought, ask: null });
const save = (id: string, owner = 'me') => ({ owner, id, text: id, own: id, attachments: [] });
let root: Root, kept: ReturnType<typeof useKeptLines>;
function List({ owner = 'me' }: { owner?: string }) { kept = useKeptLines({ owner, profileId: 'p', online: true, saying: () => true }); return null; }
const wait = () => act(async () => { await new Promise(done => setTimeout(done, 20)); });
const said = () => kept.standing.map(row => momentSays(row.moment!));
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.mocked(fetchSaveReaction).mockReset().mockImplementation(async id => thinks(`Of ${id}.`));
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<List />));
  await act(async () => kept.put(save('a'))); await wait();
  expect(said()).toEqual(['Of a.']);
});
afterEach(async () => { await act(async () => root.unmount()); });

it.each<[string, () => void, string[]]>([
  ['says the same', () => {}, ['Of a.']],
  ['says something else', () => vi.mocked(fetchSaveReaction).mockResolvedValue(thinks('Another.')), []],
  ['says nothing, as for a save left out', () => vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none' }), []],
  ['is writing it again', () => vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'pending' }), []],
  ['no longer has it', () => vi.mocked(fetchSaveReaction).mockRejectedValue({ status: 404 }), []],
  ['cannot be reached', () => vi.mocked(fetchSaveReaction).mockRejectedValue({ status: 0 }), ['Of a.']],
])('a save the line may rest on changed, and the server %s', async (_, server, left) => {
  server();
  await act(async () => kept.changed('a save it also cited')); await wait();
  expect(said()).toEqual(left);
});

it('a deleted save takes its own line at once, and another one\'s is asked about', async () => {
  await act(async () => kept.join(save('b'))); await wait();
  expect(said()).toEqual(['Of a.', 'Of b.']);
  vi.mocked(fetchSaveReaction).mockImplementation(() => new Promise(() => {}));
  await act(async () => kept.changed('a', true));
  expect(said()).toEqual(['Of b.']);
  expect(vi.mocked(fetchSaveReaction).mock.calls.at(-1)?.[0]).toBe('b');
});

it('says one thing once, and one person\'s lines to that person only', async () => {
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null });
  await act(async () => { kept.put(save('c')); kept.join(save('d')); }); await wait(); await wait();
  expect(kept.lines).toHaveLength(2); expect(said()).toEqual(['first']);
  await act(async () => root.render(<List owner="someone else" />));
  expect(kept.lines).toEqual([]); expect(said()).toEqual([]);
});

it('one the server says is for later ends the wait at once, at "Saved" and nothing else', async () => {
  vi.mocked(fetchSaveReaction).mockClear().mockResolvedValue({ phase: 'pending', later: true });
  await act(async () => kept.put(save('e'))); await wait();
  expect(kept.looking, 'the lights went on over something nobody is writing').toBeNull();
  expect(kept.newest).toMatchObject({ id: 'e', done: true, moment: null }); expect(said()).toEqual([]);
  expect(vi.mocked(fetchSaveReaction)).toHaveBeenCalledTimes(1);
});

/* Said of every save in a row, "nothing like this yet" was a refrain (2026-12-29). */
it('says that nothing is like it once in a run, and again after something was', async () => {
  const none: SaveReaction = { phase: 'none', outcome: 'first_of_kind', link: null };
  const one = async (id: string, answer: SaveReaction) => {
    vi.mocked(fetchSaveReaction).mockResolvedValue(answer);
    await act(async () => kept.put(save(id))); await wait();
    await act(async () => kept.seen(id, '2026-12-29'));
    return said();
  };
  expect(await one('c', none)).toEqual(['first']);
  expect(await one('d', none), 'it said it of the next one too').toEqual([]);
  expect(kept.lines[0]!.done, 'it went on looking').toBe(true);
  expect(await one('e', thinks('Of e.'))).toEqual(['Of e.']);
  expect(await one('f', none)).toEqual(['first']);
  /* One nobody read is not told: the next still says it. */
  vi.mocked(fetchSaveReaction).mockResolvedValue(thinks('Of g.')); await act(async () => kept.put(save('g'))); await wait(); await act(async () => kept.seen('g', '2026-12-29'));
  vi.mocked(fetchSaveReaction).mockResolvedValue(none); await act(async () => kept.put(save('h'))); await wait();
  await act(async () => kept.put(save('i'))); await wait();
  expect(said()).toEqual(['first']);
});
