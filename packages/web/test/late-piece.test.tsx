// @vitest-environment jsdom
/** A PAGE OF HOME WHOSE FILE COMES LATER (2026-12-29, `LatePiece`,
 * `home-pieces`). In hand, it is drawn in the press's own render. On its way,
 * the press still opens something. Never came, it is `SurfaceBoundary`'s to
 * answer for, never a blank and never the browser's own error page.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `components/PrinciplesOverlay`, once, as a
 * file that never comes. Everywhere else the file is a stand-in promise the
 * test keeps or breaks; `window.location` carries a spy `reload`,
 * and `navigator.onLine` is set, because jsdom has no network to lose.
 * `requestIdleCallback` and `cancelIdleCallback` are the test's own for one
 * question, what is asked for before the phone is idle: jsdom has neither. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, type JSX } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { latePiece } from '../src/components/LatePiece';

type Page = (props: { word: string; onBack: () => void }) => JSX.Element;
const Real: Page = ({ word, onBack }) => <section><h1>{word}</h1><button onClick={onBack}>out</button></section>;
const GONE = new TypeError('Failed to fetch dynamically imported module: https://waka.example/assets/SavesOverlay-old.js');
const trueLocation = window.location;
let host: HTMLDivElement, root: Root, reload: ReturnType<typeof vi.fn>, back: ReturnType<typeof vi.fn>, keep: (page: Page) => void, lose: (reason: unknown) => void;
const load = vi.fn(() => new Promise<Page>((yes, no) => { keep = yes; lose = no; }));
const piece = () => latePiece(load, { name: 'the list', leave: (p) => p.onBack });
const online = (is: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(is);
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sessionStorage.clear(); load.mockClear(); reload = vi.fn(); back = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { ...trueLocation, pathname: '/', search: '', hash: '', reload } });
  vi.spyOn(console, 'error').mockImplementation(() => undefined); vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); Object.defineProperty(window, 'location', { configurable: true, writable: true, value: trueLocation }); });

it('a loaded piece that throws during render is contained by SurfaceBoundary and leaves siblings mounted', async () => {
  const Boom: Page = () => { throw new Error('boom inside overlay'); };
  const List = latePiece(async () => Boom, { name: 'the list', leave: (p) => p.onBack });
  await List.bring();
  act(() => root.render(<>
    <div data-testid="world-sibling">still standing</div>
    <List word="here" onBack={back} />
  </>));
  expect(host.querySelector('[data-testid="world-sibling"]')?.textContent).toBe('still standing');
  expect(host.querySelector('[role="alert"]')?.textContent).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
  act(() => host.querySelector<HTMLButtonElement>('button')!.click());
  expect(back).toHaveBeenCalledTimes(1);
});

it('once here, it is drawn in the same render as the press, with nothing before it', async () => {
  const List = piece(); const coming = List.bring(); keep(Real); await coming;
  const seen: string[] = []; const watch = new MutationObserver(() => seen.push(host.innerHTML)); watch.observe(host, { childList: true, subtree: true });
  act(() => root.render(<List word="here" onBack={back} />)); // no waiting: a synchronous act
  expect(host.innerHTML).toBe('<section><h1>here</h1><button>out</button></section>');
  await act(async () => undefined); watch.disconnect();
  expect(seen.every((html) => !html.includes('chat-thinking-dots'))).toBe(true); expect(load).toHaveBeenCalledTimes(1);
});
it('pressed before it came, the press opens the page: the lights, and its own way out', async () => {
  const List = piece(); act(() => root.render(<List word="here" onBack={back} />));
  expect(host.querySelector('.waka-page .chat-thinking-dots')?.getAttribute('role')).toBe('status');
  act(() => host.querySelector<HTMLButtonElement>('button')!.click()); expect(back).toHaveBeenCalledTimes(1);
  await act(async () => keep(Real)); expect(host.querySelector('h1')?.textContent).toBe('here'); expect(host.querySelector('.chat-thinking-dots')).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
});
it('a deploy took its file away: the page is reloaded once, as any page is', async () => {
  const List = piece(); online(true); act(() => root.render(<List word="here" onBack={back} />));
  await act(async () => lose(GONE)); expect(reload).toHaveBeenCalledTimes(1);
});
it('brought quietly and gone, nothing happens until it is pressed', async () => {
  const List = piece(); online(true); const quiet = List.bring(); lose(GONE); await expect(quiet).rejects.toBe(GONE);
  expect(reload).not.toHaveBeenCalled();
  act(() => root.render(<List word="here" onBack={back} />)); expect(load).toHaveBeenCalledTimes(2); // asked again
  await act(async () => keep(Real)); expect(host.querySelector('h1')).not.toBeNull();
});
it('with no network it says so and stays, its way out is home as it stands, and the network’s return brings it', async () => {
  const List = piece(); online(false); act(() => root.render(<List word="here" onBack={back} />));
  await act(async () => lose(GONE));
  expect(reload).not.toHaveBeenCalled(); expect(host.querySelector('[role="alert"]')?.textContent).toBeTruthy();
  act(() => host.querySelector<HTMLButtonElement>('.waka-late button')!.click()); expect(back).toHaveBeenCalledTimes(1);
  online(true); await act(async () => window.dispatchEvent(new Event('online'))); expect(reload).toHaveBeenCalledTimes(1);
});
it('Try again with no network asks for the file, and never leaves for the browser’s own error page', async () => {
  const List = piece(); online(false); act(() => root.render(<List word="here" onBack={back} />)); await act(async () => lose(GONE));
  const again = () => act(() => host.querySelector<HTMLButtonElement>('[role="alert"] ~ button, .login-link')!.click());
  again(); expect(host.querySelector('.chat-thinking-dots')).not.toBeNull(); expect(load).toHaveBeenCalledTimes(2);
  await act(async () => lose(GONE)); expect(host.querySelector('[role="alert"]')).not.toBeNull();
  again(); await act(async () => keep(Real)); expect(host.querySelector('h1')?.textContent).toBe('here'); expect(reload).not.toHaveBeenCalled();
});
it('Principles that never came does not hold home for a walk nobody will draw', async () => {
  vi.resetModules(); vi.doMock('../src/components/PrinciplesOverlay', () => { throw GONE; });
  try {
    const { PrinciplesOverlay } = await import('../src/components/home-pieces'), over = vi.fn(), draw = (going: 'in' | 'out') => {
      const crossing = { going, home: null };
      act(() => root.render(<PrinciplesOverlay locale="en-US" profileId="p" title="Principles" onClose={back} onOpen={() => {}} crossing={crossing} onCrossed={over} />)); return crossing; };
    online(false); draw('in'); await act(async () => undefined); expect(over).not.toHaveBeenCalled(); // it may still walk in
    const out = draw('out'); expect(over).toHaveBeenCalledWith(out);
  } finally { vi.doUnmock('../src/components/PrinciplesOverlay'); vi.resetModules(); }
});

const read = (file: string) => readFileSync(resolve(__dirname, '../src', file), 'utf8');
it('no page home opens is part of the file home is', () => {
  const pieces = read('components/home-pieces.ts'), names = [...pieces.matchAll(/export const (\w+) = latePiece\(\(\) => import\('\.\/(\w+)'\)/g)].map((m) => m[1]!);
  expect(names).toEqual(expect.arrayContaining(['InspirationComposer', 'ConversationPanel', 'SavesOverlay', 'LinePage', 'PrinciplesOverlay', 'ConversationsOverlay', 'SettingsPanel', 'ShareSheet', 'PairShare', 'ThenNowShare', 'PrincipleShare', 'InspirationAttachments']));
  /* every one is brought after home stands, not only when pressed */
  const brought = /const PIECES = \[([^\]]+)\]/.exec(pieces)![1]!.split(',').map((name) => name.trim());
  expect([...brought].sort()).toEqual([...names].sort());
  /* whatever home's own files import for good, none is a page: a type is no code */
  const seen = new Set<string>(), queue = ['pages/Home.tsx'];
  while (queue.length) {
    const file = queue.pop()!; if (seen.has(file)) continue; seen.add(file);
    for (const [, , from] of read(file).matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)from\s+['"](\.[^'"]+)['"]/gm)) {
      const base = new URL(from!, `file:///${file}`).pathname.slice(1);
      const found = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((one) => { try { read(one); return true; } catch { return false; } });
      if (found && /\.tsx?$/.test(found)) queue.push(found);
    }
  }
  expect(seen.size).toBeGreaterThan(100);
  expect(names.filter((name) => seen.has(`components/${name}.tsx`))).toEqual([]);
});
it('one lost with the network is asked for when it is back; one a deploy took is not asked for over and over', async () => {
  const { bringAll } = await import('../src/components/home-pieces');
  const List = piece(), here = latePiece(async () => Real, { name: 'another' });
  online(false); let all = bringAll([here, List]); lose(GONE); await all;
  await act(async () => window.dispatchEvent(new Event('online'))); expect(load).toHaveBeenCalledTimes(2);
  online(true); await act(async () => lose(GONE));
  await act(async () => window.dispatchEvent(new Event('online'))); expect(load).toHaveBeenCalledTimes(2);
  all = bringAll([List]); keep(Real); await all; expect(load).toHaveBeenCalledTimes(3);
});
it('the save page is asked for as soon as home stands, the rest once the phone has a moment', async () => {
  const pieces = await import('../src/components/home-pieces');
  const save = vi.spyOn(pieces.InspirationComposer, 'bring').mockResolvedValue(), list = vi.spyOn(pieces.SavesOverlay, 'bring').mockResolvedValue();
  let quiet: () => void = () => undefined; const idle = vi.fn((run: () => void) => { quiet = run; return 1; });
  vi.stubGlobal('requestIdleCallback', idle); vi.stubGlobal('cancelIdleCallback', () => undefined);
  pieces.fetchLatePiecesWhenQuiet(); expect(save).toHaveBeenCalledTimes(1); expect(list).not.toHaveBeenCalled();
  quiet(); expect(list).toHaveBeenCalledTimes(1); vi.unstubAllGlobals();
});
