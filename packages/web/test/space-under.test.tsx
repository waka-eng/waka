// @vitest-environment jsdom
/**
 * WAKA steps up by what is missing under it, once, and a dot does not move it back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): no module. jsdom lays nothing out, so the sizes and
 * places of the elements are given by hand, as they were measured in a browser at 320x568.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useSpaceUnder } from '../src/lib/space-under';

let root: Root; const steps = vi.fn();
const sized = (node: Element, top: number, height: number) => { Object.defineProperties(node, { offsetTop: { value: top, configurable: true }, offsetHeight: { value: height, configurable: true } }); };
function Stand({ acts, least }: { acts: HTMLElement; least: number }) { useSpaceUnder(acts, least, steps); return null; }
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; steps.mockClear();
  document.body.innerHTML = '<div class="waka-under" style="--jar-char:100px"><div class="waka-under-acts"></div></div><div class="waka-home-bar-row"></div><main></main>';
  document.querySelector('.waka-under')!.getBoundingClientRect = () => ({ top: 316 - (steps.mock.calls.at(-1)?.[0] ?? 0) * 100 }) as DOMRect;
  document.querySelector('.waka-home-bar-row')!.getBoundingClientRect = () => ({ top: 482, height: 52 }) as DOMRect;
  root = createRoot(document.querySelector('main')!); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const settle = () => act(async () => { await new Promise(done => setTimeout(done, 1_000)); });
const put = (top: number) => { const acts = document.querySelector<HTMLElement>('.waka-under-acts')!; acts.innerHTML = top ? '<div class="jar-char-bubble-acts"></div>' : ''; if (top) sized(acts.firstElementChild!, top, 44); return acts; };

it('goes up by what is missing, stays there for the next thought, and what is asked anyway counts too', async () => {
  const acts = put(136); act(() => root.render(<Stand acts={acts} least={0} />)); await settle();
  expect(steps.mock.calls, 'MEASURED at 320x568: 22px short').toEqual([[0.22]]);
  put(96); await settle(); put(0); await settle(); expect(steps).toHaveBeenCalledTimes(1);
  act(() => root.render(<Stand acts={acts} least={0.55} />)); expect(steps).toHaveBeenLastCalledWith(0.55);
  act(() => root.render(<Stand acts={acts} least={0} />)); expect(steps).toHaveBeenLastCalledWith(0.22);
});
it('where there is room, nothing moves', async () => {
  const acts = put(96); act(() => root.render(<Stand acts={acts} least={0} />)); await settle(); expect(steps).not.toHaveBeenCalled();
});
it('with larger text WAKA stays: the way on waits while the faces are out, where it would lie on the bar', async () => {
  document.documentElement.style.fontSize = '32px';
  try {
    const acts = put(152); acts.insertAdjacentHTML('afterend', '<span class="waka-feel"></span>'); act(() => root.render(<Stand acts={acts} least={0} />)); await settle();
    const under = acts.parentElement!; expect(steps).not.toHaveBeenCalled(); expect(under.hasAttribute('data-way-waits')).toBe(true);
    under.querySelector('.waka-feel')!.setAttribute('data-felt', 'me'); put(92); await settle(); expect(under.hasAttribute('data-way-waits'), 'it took its first place again').toBe(true);
    under.querySelector('.waka-feel')!.removeAttribute('data-felt'); put(80); await settle(); expect(under.hasAttribute('data-way-waits')).toBe(false);
  } finally { document.documentElement.style.fontSize = ''; }
});
