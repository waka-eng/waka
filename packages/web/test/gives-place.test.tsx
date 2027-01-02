// @vitest-environment jsdom
/**
 * NOTHING OPENS OR SPEAKS OVER WHAT CAN BE PRESSED (founder: "also overlapping buttons"; 2026-12-31).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The bar is home's own. jsdom lays nothing out, so where
 * things stand is given by hand, as it was measured in a browser at 390x664; the sheets are read as text.
 */
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HomeBar } from '../src/components/HomeBar';

type Notice = Parameters<typeof HomeBar>[0]['notice'];
const DID_NOT_GO = 'Couldn’t send. Your words are still here.';
let root: Root, way: HTMLElement, faces: HTMLElement;
/* The way on under the faces, the faces, and what the bar says. */
const AT = { way: [500, 544], face: [432, 482], said: [505, 560] };
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.useFakeTimers();
  Object.assign(AT, { way: [500, 544], face: [432, 482], said: [505, 560] });
  document.body.innerHTML = '<div class="waka-under"><div class="waka-under-acts"><span class="jar-char-bubble-acts"><button>My week</button></span></div><span class="waka-feel"><button class="waka-feel-one">Me</button></span></div><main></main>';
  way = document.querySelector('.jar-char-bubble-acts')!; faces = document.querySelector('.waka-feel')!;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const at = this.matches('.jar-char-bubble-acts') ? AT.way : this.matches('.waka-feel-one') ? AT.face : this.matches('.waka-home-bar-notice') ? AT.said : null;
    return (at ? { left: 60, right: 330, width: 270, top: at[0], bottom: at[1], height: at[1]! - at[0]! } : { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0 }) as DOMRect;
  });
  root = createRoot(document.querySelector('main')!);
});
afterEach(() => { act(() => root.unmount()); vi.restoreAllMocks(); vi.useRealTimers(); document.body.innerHTML = ''; });
const says = (notice?: Notice) => act(async () => root.render(<HomeBar locale="en-US" notice={notice} />));
const gave = (one: Element) => one.hasAttribute('data-gives-place');
const passes = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

it('while something is said over the bar, the button it would lie on gives its place, and then has it back', async () => {
  const bring = vi.fn(); await says(); expect(gave(way)).toBe(false);
  await says({ text: DID_NOT_GO, onOpen: bring });
  expect(gave(way), 'the sentence lay on the button').toBe(true); expect(gave(faces), 'what it does not touch went too').toBe(false);
  document.querySelector<HTMLButtonElement>('.waka-home-bar-notice-open')!.click(); expect(bring, 'its own act is not pressed').toHaveBeenCalledTimes(1);
  await says(); expect(gave(way), 'the button did not come back').toBe(false);
});
it('where there is room both stand', async () => { AT.way = [440, 484]; await says({ text: DID_NOT_GO }); await passes(); expect(gave(way)).toBe(false); });
it('looks again while it is said: another thought’s button, and WAKA stepping up', async () => {
  way.remove(); await says({ text: DID_NOT_GO });
  await act(async () => { document.querySelector('.waka-under-acts')!.append(way); await Promise.resolve(); }); expect(gave(way), 'a dot brought a button under the sentence').toBe(true);
  AT.way = [450, 494]; await passes(); expect(gave(way), 'it has room now, and stayed away').toBe(false);
});
it('the way to somebody never goes: it steps up, clear of what is said, and comes back', async () => {
  way.setAttribute('data-helps', ''); await says({ text: DID_NOT_GO }); expect(gave(way), 'it was hidden').toBe(false); expect(way.style.translate).toBe('0 -43px');
  AT.way = [457, 501]; await passes(); expect(way.style.translate, 'it went on up').toBe('0 -43px'); await says(); expect(way.style.translate).toBe('');
});
it('with larger text the faces give theirs too', async () => { AT.said = [471, 560]; await says({ text: DID_NOT_GO }); expect(gave(faces)).toBe(true); expect(gave(way)).toBe(true); });
it('a light has no words: it hides nothing', async () => { await says({ text: 'Sending', waiting: 'light' }); await passes(); expect(gave(way)).toBe(false); });

const sheet = (file: string) => readFileSync(resolve(process.cwd(), 'src/styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
it('what gives its place is neither seen nor pressed, and a light takes no press', () => {
  expect(sheet('under-waka.css')).toMatch(/\.waka-under\.waka-under \[data-gives-place\] \{ opacity: 0; visibility: hidden; \}/);
  expect(sheet('claims.css')).toMatch(/\.waka-home-bar-notice\[data-waiting="light"\] \{ bottom: 100%;[^}]*pointer-events: none; \}/);
});
it('with larger text on a short window what is said stays off the dots', () => {
  expect(sheet('under-waka.css')).toMatch(/@media \(max-height: 610px\) \{ :is\(\.waka-home-bar-notice, \.waka-home-bar-notice-open\)[^{]* \{ font-size: min\(var\(--t-ui\), 15px\); \} \}/);
});
it('an opened inspiration keeps the direct note bar clear of the reading’s action', () => {
  const opened = sheet('opened.css');
  // The old More menu and competing sticky action have both gone. Keep the
  // reading’s action in document flow and the note bar reachable at the foot.
  expect(opened).not.toMatch(/\.waka-became-says:not\(\.waka-became-helps\) > \.jar-char-bubble-acts \{[^}]*position: sticky/);
  expect(opened).toMatch(/\.waka-became-says:not\(\.waka-became-helps\) > \.jar-char-bubble-acts \{[^}]*flex: none;[^}]*margin-bottom: var\(--sp-10\)/);
  expect(sheet('claims.css')).toMatch(/\.waka-over--note \.waka-over-one > \.waka-note-row \{ position: sticky; bottom: var\(--bar-bottom\);[^}]*z-index: 3; \}/);
});
