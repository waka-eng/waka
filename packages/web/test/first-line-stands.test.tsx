// @vitest-environment jsdom
/**
 * A LINE STAYS LONG ENOUGH TO BE ENJOYED (founder, 2026-12-29: "i really liked these but
 * they're gone already omg why switched so fast?"). Every way the first line could go
 * before it was three days in front of them, and the ways it still may.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing but `fetch`, in the last test, because what it
 * asks is the address home reads. The rest mounts the hooks home uses around plain readings;
 * the clock is vitest's and the storage is jsdom's own `localStorage`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchTopOfMind } from '../src/lib/api/top-of-mind';
import type { Entry } from '../src/lib/data';
import { lineMark } from '../src/lib/line-mark';
import { useHeldReading } from '../src/lib/held-lead';
import { standingId, useLineRead } from '../src/lib/lines-read';

const ME = '00000000-0000-4000-8000-000000000001';
type Row = Partial<Entry> & { id: string; body: string };
const reading = (...rows: Row[]) => rows.map((row, sortOrder) => ({ citedSignals: [], groundSaves: [], pinned: false, ...row, sortOrder }) as unknown as Entry);
const LIKED = { id: 'e1', body: 'You cook best when somebody is late.' }, NEXT = { id: 'e2', body: 'The market opens before you are ready to choose.' };
const ASK = { id: 'q1', body: 'Who would you ring first?' };
/** The line as the server goes on sending it once a newer reading has its own. */
const was = (row: Row) => ({ entryId: row.id, text: row.body, groundSaves: [] });

let host: HTMLDivElement, root: Root, said: { first: string; behind: string[] };
function Home({ entries, asked }: { entries: Entry[]; asked?: boolean }) {
  const { first, behind } = useHeldReading(entries, { away: false, moving: false, asked, scope: ME });
  useLineRead(ME, first?.body ?? null, true, first?.id);
  said = { first: first?.body ?? '', behind: behind.map(row => row.body) };
  return null;
}
/** Home is opened at this time, on this reading, and looked at for a moment. */
const open = async (day: number, hour: number, entries: Entry[], asked = false) => {
  vi.setSystemTime(new Date(2026, 5, day, hour));
  await act(async () => root.render(null)); await act(async () => root.render(<Home entries={entries} asked={asked} />));
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  return said.first;
};
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); vi.useFakeTimers(); host = document.createElement('div'); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('a reading that lands minutes after it was first read stands one dot behind, and has its days after', async () => {
  const newer = reading({ ...NEXT, also: [was(LIKED)] }, ASK);
  expect(await open(1, 20, reading(LIKED, ASK))).toBe(LIKED.body);
  expect(await open(1, 21, newer), 'gone the same evening').toBe(LIKED.body);
  expect(said.behind[0], 'nothing new to find').toBe(NEXT.body);
  for (const day of [2, 3]) expect(await open(day, 8, newer), `gone on day ${day}`).toBe(LIKED.body);
  for (const day of [4, 5, 6]) expect(await open(day, 8, newer), `day ${day}`).toBe(NEXT.body);
});
it('a reading written every day never hurries it, and the newest is there each day', async () => {
  const lines = ['Trains are where you decide.', 'You answer letters standing up.', 'Rain makes you ring people.'];
  await open(1, 8, reading(LIKED));
  for (const [at, body] of lines.entries()) {
    const past = lines.slice(0, at).reverse().map((text, one) => ({ entryId: `n${at - 1 - one}`, text, groundSaves: [] }));
    const first = await open(at + 2, 8, reading({ id: `n${at}`, body, also: [was(LIKED), ...past] }));
    if (at < 2) { expect(first).toBe(LIKED.body); expect(said.behind[0]).toBe(body); } else expect(first, 'what comes after it is the newest').toBe(body);
  }
});
it('three days are days of opening WAKA, however far apart', async () => {
  const newer = reading({ ...NEXT, also: [was(LIKED)] });
  await open(1, 8, reading(LIKED));
  for (const day of [9, 20]) expect(await open(day, 8, newer)).toBe(LIKED.body);
  expect(await open(28, 8, newer)).toBe(NEXT.body);
});
it('an evening that goes past midnight is one evening, on the last day too', async () => {
  const both = reading(LIKED, NEXT);
  for (const [day, hour] of [[1, 22], [2, 22], [3, 22], [4, 1]] as const) expect(await open(day, hour, both), `${day}, ${hour}:00`).toBe(LIKED.body);
  expect(await open(4, 9, both)).toBe(NEXT.body);
});
it('the same thought in a new reading\'s words neither takes its place nor stands behind it', async () => {
  const reworded = { id: 'e9', body: 'You cook best when somebody comes late.' };
  await open(1, 8, reading(LIKED));
  expect(await open(2, 8, reading({ ...reworded, also: [was(LIKED)] }, ASK))).toBe(LIKED.body);
  expect(said.behind).toEqual([ASK.body]);
});
it('carried into a new reading under another id it is the same line', async () => {
  await open(1, 8, reading(LIKED));
  expect(await open(2, 8, reading(NEXT, { ...LIKED, id: 'e7' }))).toBe(LIKED.body);
  expect(standingId(ME)).toBe('e7');
});
it('put right or edited, it is their line and has its days again', async () => {
  const mine = 'I cook best for the one who is late.';
  for (const day of [1, 2, 3]) await open(day, 8, reading(LIKED, NEXT));
  const edited = reading({ ...LIKED, body: mine, old: LIKED.body }, NEXT);
  for (const [day, hour] of [[3, 9], [4, 8], [5, 8]] as const) expect(await open(day, hour, edited)).toBe(mine);
  expect(await open(6, 8, edited)).toBe(NEXT.body);
});
it('it goes at once when they ask to have it read again, when they pin another, and when it is no longer sent', async () => {
  await open(1, 8, reading(LIKED));
  expect(await open(1, 9, reading({ ...NEXT, also: [was(LIKED)] }), true)).toBe(NEXT.body);
  expect(await open(2, 8, reading({ ...NEXT, also: [was(LIKED)] })), 'the one they asked for did not stay').toBe(NEXT.body);
  localStorage.clear(); await open(1, 8, reading(LIKED));
  expect(await open(1, 9, reading({ ...NEXT, pinned: true, also: [was(LIKED)] }))).toBe(NEXT.body);
  localStorage.clear(); await open(1, 8, reading(LIKED));
  expect(await open(1, 9, reading(NEXT)), 'a no, or a save under it that is gone').toBe(NEXT.body);
});
it('home names it when it reads, and a server from before that is asked as before', async () => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { asked.push(String(url)); return String(url).includes('stands') ? new Response('{"error":"Invalid top of mind query"}', { status: 400 }) : new Response('{"topOfMind":null}', { status: 200 }); }));
  expect(await fetchTopOfMind({ profile: ME, stands: LIKED.id })).toBeNull();
  expect(asked.map(url => url.split('?')[1])).toEqual([`profile=${ME}&stands=e1`, `profile=${ME}`]);
});
/* Found by walking twelve quiet days (2026-12-30): day 3's line on day 12, over a reading of what was saved on day 8. */
it('a reading of something saved since goes first, whatever days it was opened on, and never on the first day itself', async () => {
  const on = (day: number, hour = 12) => ({ groundSaves: [{ inspirationId: `s${day}`, preview: '', quote: null, attachments: [], savedAt: new Date(2026, 5, day, hour).toISOString() }] });
  const liked = { ...LIKED, ...on(1, 9) }, again = { ...was(LIKED), ...on(1, 9) };
  expect(await open(1, 20, reading(liked, ASK))).toBe(LIKED.body);
  expect(await open(1, 22, reading({ ...NEXT, ...on(1, 21), also: [again] })), 'switched the same evening').toBe(LIKED.body);
  expect(await open(9, 8, reading({ ...NEXT, ...on(8), also: [again] })), 'an old line over what they saved since').toBe(NEXT.body);
  expect(await open(10, 8, reading({ ...NEXT, ...on(8), also: [again] })), 'and it has its own days').toBe(NEXT.body);
  localStorage.clear(); await open(9, 8, reading(liked));
  expect(await open(10, 8, reading(liked, { ...NEXT, ...on(8) })), 'two lines of one reading: neither is newer').toBe(LIKED.body);
});
/* The same walk: a pattern from day 3 opened day 12 under "top of mind", the reading of the day before behind it; and
   the sentence "Is this you?" had asked on days 5 and 8 came back as a plain dot. */
const pattern = (id: string, text: string) => ({ signalId: id, text, groundSaves: [] });
const TWICE = 'You find the good part in what went wrong.';
it('a bare pattern does not go first while the reading has lines of its own to say', async () => {
  const own = reading(LIKED, NEXT, { ...ASK, states: pattern('p1', TWICE) });
  for (const day of [1, 2, 3, 4, 5, 6, 7, 8, 9]) expect(await open(day, 8, own), `day ${day}`).not.toBe(TWICE);
});
it('what "Is this you?" asked is not said again as a plain line, first or behind', async () => {
  const one = reading(LIKED, { ...ASK, states: pattern('p1', TWICE) });
  for (const day of [1, 2, 3]) await open(day, 8, one);
  expect(await open(4, 8, one), 'the one thing left to say').toBe(TWICE);
  localStorage.clear(); localStorage.setItem(`waka:pattern-asked:${ME}`, JSON.stringify([[lineMark(TWICE), ['2026-05-30']]]));
  for (const day of [1, 2, 3, 4, 5]) { expect(await open(day, 8, one), `day ${day}`).toBe(LIKED.body); expect(said.behind).not.toContain(TWICE); }
});
