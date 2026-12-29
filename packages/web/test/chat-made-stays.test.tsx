// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The real hook under the real
 * browser router. The one thing staged is the order: the chat that was just made
 * and home's late look at the address both land before React has drawn.
 *
 * A question pressed on an inspiration opened an empty chat, and the question was
 * gone (found by walking it, 2026-12-29: 3 of 5 openings). The chat had been made.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useViewNavigation } from '../src/lib/use-view-navigation';
import { EMPTY_VIEW } from '../src/lib/view-location';

const CHAT = '5d301cbf-f004-40df-813b-39ac17598f87', OTHER = '6e412dc0-0105-41e0-924c-4abd28609a98';
let host: HTMLDivElement, root: Root, nav: ReturnType<typeof useViewNavigation>;
function Probe() { nav = useViewNavigation('a:p1'); return null; }
const run = async (fn: () => void) => { await act(async () => { fn(); }); await act(async () => { await Promise.resolve(); }); };
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState(null, '', '/');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<BrowserRouter><Probe/></BrowserRouter>));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it('a chat that was just made is not put back to the empty one by what home saw a moment before', async () => {
  await run(() => nav.write({ ...EMPTY_VIEW, conversationId: 'new' }));
  const seen = nav.view!;
  await run(() => {
    nav.write({ ...EMPTY_VIEW, conversationId: CHAT }, { replace: true });
    nav.write(seen, { observed: true, replace: true, query: '' });
  });
  expect(window.location.pathname).toBe(`/chat/${CHAT}`);
  expect(nav.view?.conversationId).toBe(CHAT);
});

it('and what home sees is still written once the page asked for is drawn', async () => {
  await run(() => nav.write({ ...EMPTY_VIEW, conversationId: CHAT }));
  await run(() => nav.write({ ...EMPTY_VIEW, conversationId: OTHER }, { observed: true, replace: true, query: '' }));
  expect(window.location.pathname).toBe(`/chat/${OTHER}`);
});
