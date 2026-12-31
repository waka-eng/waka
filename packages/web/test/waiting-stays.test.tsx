// @vitest-environment jsdom
/** THE CREATURE THAT WAITS DOES NOT GO OUT AND COME BACK (2026-12-29). The way
 * into home is drawn by three waiting screens in turn, all the same picture. On
 * a slow phone the hand-overs showed: one drew its creature after its empty box
 * was painted, and one route drew nothing at all while home's file came.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The canvas is
 * `helpers/canvas-stub`'s, because jsdom has none. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { beforeAll, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { LoadingHome } from '../src/components/LoadingHome';

beforeAll(() => { installCanvasStub(); setViewport(390, 844); });
it('its creature is drawn in the commit that puts it there, before anything is painted', () => {
  const pens = vi.spyOn(HTMLCanvasElement.prototype, 'getContext'), host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  let body: Element | null = null, drawn = false;
  /* What stands around it hears of the commit last, and still before the paint. */
  const Around = () => { useLayoutEffect(() => { body = host.querySelector('.waka-companion-body'); drawn = pens.mock.contexts.some((one) => one === body); }, []); return <LoadingHome />; };
  flushSync(() => root.render(<Around />)); expect(body).not.toBeNull(); expect(drawn).toBe(true);
  root.unmount(); pens.mockRestore();
});
it('every page that comes later is waited for with that screen, home above all', () => {
  const main = readFileSync(resolve(__dirname, '../src/main.tsx'), 'utf8');
  expect(main.match(/<Suspense fallback=\{<LoadingHome \/>\}>\s*<HomePage \/>/g)).toHaveLength(2);
  const empty = main.split('\n').filter((line) => line.includes('fallback={null}')); expect(empty.every((line) => line.includes('MobileChecks') || line.includes('<AiAsk />')), 'neither of the two is a page').toBe(true);
});
