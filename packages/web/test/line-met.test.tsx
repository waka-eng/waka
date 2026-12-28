// @vitest-environment jsdom
/**
 * THE LINE WAS SEEN, AND THE LINE WAS OPENED (docs/what-lands.md).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, so what is sent can be read
 * and made to fail; no server is under test here (the route has its own test
 * on a real database). The hook and home's bubble are the real ones, the
 * clock is vitest's, and the storage is jsdom's own.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ReadingBubbleText } from '../src/components/ReadingBubbleText';
import { loadTopOfMind } from '../src/lib/data';
import { LINE_MET_MS, useLineMet } from '../src/lib/line-met';

const LINE = { id: 'e1', body: 'You save rooms after everyone has left.' };
function Bubble({ scope = 'p1' as string | null, line = LINE, looking = true }) {
  const opened = useLineMet(scope, line, looking);
  return <div className="jar-char-bubble"><div className="jar-char-bubble-body">
    <ReadingBubbleText text={line.body} locale="en-US" row={{ label: 'See where this came from', run: opened }} /></div></div>;
}

let host: HTMLDivElement, root: Root, sent: ReturnType<typeof vi.fn>;
const show = (props: Parameters<typeof Bubble>[0] = {}) => act(async () => root.render(<Bubble {...props} />));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const acts = () => sent.mock.calls.map(([url, init]) => [String(url).split('/entries/')[1], JSON.parse((init as RequestInit).body as string)]);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); vi.useFakeTimers();
  sent = vi.fn(async () => new Response('{"kept":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', sent);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('says a line was seen once it has stood in front of them, once a wording, and never sends the words', async () => {
  await show();
  await pass(LINE_MET_MS - 1);
  expect(sent).not.toHaveBeenCalled();
  await pass(1);
  expect(acts()).toEqual([['e1/met', { act: 'seen' }]]);
  /* the same words under a new entry id are the same line */
  await show({ line: { ...LINE, id: 'e2' } }); await pass(LINE_MET_MS * 2);
  expect(sent).toHaveBeenCalledOnce();
  await show({ line: { id: 'e3', body: 'Who sets your number?' } }); await pass(LINE_MET_MS);
  expect(acts().at(-1)).toEqual(['e3/met', { act: 'seen' }]);
  expect(JSON.stringify(sent.mock.calls)).not.toContain('number');
  expect(JSON.stringify({ ...localStorage })).not.toContain('number');
});

it('says nothing of a line nobody could see, or one that is not theirs', async () => {
  await show({ looking: false }); await pass(LINE_MET_MS * 2);
  await show({ scope: null }); await pass(LINE_MET_MS * 2);
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await show(); await pass(LINE_MET_MS * 2);
  expect(sent).not.toHaveBeenCalled();
  visibility.mockReturnValue('visible');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await pass(LINE_MET_MS);
  expect(sent).toHaveBeenCalledOnce();
  visibility.mockRestore();
});

it('says a line was opened when it is, and a failure is dropped and tried again on another visit', async () => {
  sent.mockRejectedValue(new Error('offline'));
  await show();
  const words = () => host.querySelector<HTMLElement>('.jar-char-bubble-reading')!;
  await act(async () => words().click());
  expect(acts()).toEqual([['e1/met', { act: 'opened' }]]);
  await act(async () => words().click());
  expect(acts()).toHaveLength(2);
  expect(localStorage.length).toBe(0);
});

it('sends nothing unless the reading itself says the server keeps it', async () => {
  const reading = { id: 'r1', version: 1, reason: 'initial', createdAt: '2026-12-28T00:00:00Z', entries: [] };
  const read = async (extra: object) => {
    sent.mockResolvedValueOnce(new Response(JSON.stringify({ topOfMind: { ...reading, ...extra } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    return (await loadTopOfMind())!.lineReports;
  };
  expect(await read({})).toBe(false);
  expect(await read({ lineReports: true })).toBe(true);
  /* that home's own line, pressed, says it was opened: `home-line-held.test.tsx` */
  /* home hands the hook no scope without it, and no scope sends nothing (above) */
  const home = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/pages/Home.tsx'), 'utf8');
  expect(home).toMatch(/useLineMet\(offline \|\| standingAsAgent \|\| !topOfMind\?\.lineReports \? null :/);
});

it('reads a line they put right as their words, with the line crossed out beside them', async () => {
  const entry = { id: 'e1', type: 'pattern', body: 'You keep saving ways out.', createdAt: '2026-12-28T00:00:00Z' };
  const read = async (extra: object) => {
    sent.mockResolvedValueOnce(new Response(JSON.stringify({ topOfMind: { id: 'r1', version: 1, reason: 'initial', createdAt: '2026-12-28T00:00:00Z', entries: [{ ...entry, ...extra }] } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    return (await loadTopOfMind())!.entries[0]!;
  };
  expect(await read({ closer: ' Room to grow. ' })).toMatchObject({ body: 'Room to grow.', old: entry.body });
  expect(await read({})).not.toHaveProperty('old');
});
