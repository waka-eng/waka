// @vitest-environment jsdom
/**
 * WAKA FOR SOMEBODY WHO DOES NOT SEE, PRESS OR MOVE AS MOST PEOPLE DO
 * (2026-12-29; docs/six-laws.md, Law 5). Each case is one thing that was found
 * broken, asked again: what home says is announced once when it changes, a page
 * has a place for the ear when it opens and closes, words are read in the
 * voice of their language, and text grows when a person asks for it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of WAKA's. A small page stands in
 * for home, so the region and the focus are asked by themselves, and time is
 * held; jsdom lays nothing out, so a bubble's heights are given and
 * `ResizeObserver`, which jsdom lacks, is an empty one. The stylesheets are read as text; how they look was walked in Chromium
 * at 390, 844 and 1000 wide and at 130, 150 and 200 percent.
 */
import { act, useRef } from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BubbleHeard, heardFrom } from '../src/components/BubbleHeard';
import { BreathWords } from '../src/components/BreathWords';
import { DialogSurface } from '../src/components/DialogSurface';
import { Said } from '../src/components/onboarding/Skeleton';
import { textLang } from '../src/lib/text-lang';
import { photoSpoken } from '../src/components/GroundSaves';
import { useSpaceForWords, underWaka } from '../src/lib/space-for-words';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });
const draw = (what: JSX.Element) => act(async () => root.render(what));
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function Home({ says, label, going, here = true }: { says: string; label?: string; going?: string; here?: boolean }): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  return <><div ref={place}>
    {going ? <div className="jar-char-bubble" {...{ inert: '' }}><span className="jar-char-bubble-reading">{going}</span></div> : null}
    <div className="jar-char-bubble" key={says}>{label ? <span className="jar-char-bubble-of">{label}</span> : null}<span className="jar-char-bubble-reading"><BreathWords text={says} /></span></div>
  </div><BubbleHeard within={place} here={here} /></>;
}
const region = () => host.querySelector<HTMLElement>('[data-heard]')!;

it('says each new thing home says, once, in a region that was there before the words', async () => {
  await draw(<Home says="저장했어요." />);
  const stands = region();
  expect(stands.getAttribute('role')).toBe('status');
  expect(stands.textContent, 'born holding its words, so no reader would say them').toBe('');
  await later(400);
  expect(stands.textContent).toBe('저장했어요.');
  const spoken: string[] = [];
  const watch = new MutationObserver(() => { if (stands.textContent) spoken.push(stands.textContent); /* emptied is not said */ });
  watch.observe(stands, { childList: true, characterData: true, subtree: true });
  await draw(<Home label="Top of Mind" says="You keep the quiet ones, and then come back to them." going="저장했어요." />);
  await later(400);
  expect(region(), 'the region was drawn again').toBe(stands);
  expect(stands.textContent, 'the bubble that is leaving was read, or the new one in pieces').toBe('Top of Mind\nYou keep the quiet ones, and then come back to them.');
  expect([...stands.children].map(line => line.getAttribute('lang'))).toEqual(['en', 'en']);
  await draw(<Home label="Top of Mind" says="You keep the quiet ones, and then come back to them." here={false} />);
  await draw(<Home label="Top of Mind" says="You keep the quiet ones, and then come back to them." />);
  await later(400);
  expect(spoken, 'coming back to home said the same line again').toHaveLength(1);
  await later(9_000);
  expect(stands.textContent, 'a second copy of the line was left to land on').toBe('');
  watch.disconnect();
});

it('says a line again when it was pressed for, and not when it only comes back', async () => {
  await draw(<Home says="one" />); await later(400);
  await draw(<Home says="two" />); await later(400);
  await later(5000);
  await draw(<Home says="one" />); await later(400);
  /* 'one' is not said again; and 'two', which is no longer up, does not stay behind it (2026-12-29) */
  expect(region().textContent).toBe('');
  await draw(<Home says="two" />); await later(400);
  await act(async () => { document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await draw(<Home says="one" />); await later(400);
  expect(region().textContent).toBe('one');
});

it('keeps nothing of a line that was put away', async () => {
  await draw(<Home says="Use another photo." />); await later(400);
  expect(region().textContent).toBe('Use another photo.');
  await draw(<Home says="You keep the quiet ones." />);
  expect(region().textContent, 'a line that is gone from the bubble was left to land on').toBe('');
  await later(400);
  expect(region().textContent).toBe('You keep the quiet ones.');
});

it('reads a save in its own voice and the question about it in another', async () => {
  await draw(<Home label="Third person this month to say it." says="이 메모, 지금도 중요해요?" />);
  await later(400);
  expect([...region().children].map(line => line.getAttribute('lang'))).toEqual(['en', 'ko']);
});

it('leaves out what is an alert already, and what is only drawn', () => {
  host.innerHTML = '<div class="jar-char-bubble"><span class="jar-char-bubble-reading">Saved.</span><span class="jar-char-bubble-reading" aria-hidden="true">...</span><span class="jar-char-bubble-reading" role="alert">Not saved.</span></div>';
  expect(heardFrom(host)).toBe('Saved.');
});

it('has no bubble on home that announces itself too', () => {
  const src = resolve(__dirname, '../src');
  const files = ['pages/Home.tsx', ...readdirSync(resolve(src, 'components')).filter(file => /^(PrincipleQuestion|PairToFind|IntroductionVisit|HomeScreenOffer|FirstAsk|ReadingBubbleText)\.tsx$/.test(file)).map(file => `components/${file}`)];
  expect(files).toHaveLength(7);
  for (const file of files) expect(readFileSync(resolve(src, file), 'utf8'), `${file}: heard twice`).not.toMatch(/jar-char-bubble-reading[^>]*role="status"/);
});

const press = (node: HTMLElement) => act(async () => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

it('puts the ear on what the creature says when a step before home is pressed, and only then', async () => {
  const Step = ({ at }: { at: string }) => <main><Said sayKey={at} line={at} /><button key={at}>go</button></main>;
  await later(60_000);
  await draw(<Step at="one" />);
  expect(document.activeElement, 'a page nobody pressed for took focus').toBe(document.body);
  const go = host.querySelector('button')!;
  go.focus();
  await press(go);
  await draw(<Step at="two" />);
  expect(document.activeElement).toBe(host.querySelector('h1'));
  expect(document.activeElement?.textContent).toBe('two');
});

it('gives focus back to the tap that opened a page, on a phone that focuses nothing it taps', async () => {
  const Page = ({ open }: { open: boolean }) => <><button className="opener">chat</button>{open ? <DialogSurface modal={false} aria-label="page" onClose={() => undefined}><input /></DialogSurface> : null}</>;
  await draw(<Page open={false} />);
  await press(host.querySelector<HTMLElement>('.opener')!);
  expect(document.activeElement).toBe(document.body);
  await draw(<Page open />);
  await draw(<Page open={false} />);
  expect(document.activeElement).toBe(host.querySelector('.opener'));
  expect(host.querySelector('.opener')!.hasAttribute('data-focus-quiet'), 'a phone would draw it').toBe(true);
});

it('names the language words are read in, and never guesses', () => {
  expect(textLang('The potter who keeps her cracked bowls')).toBe('en');
  expect(textLang('café, 12월')).toBe('ko');
  for (const unsure of ['12:40', '東京', 'これはペン', 'Привет', '', null]) expect(textLang(unsure), String(unsure)).toBeUndefined();
});

const system = readFileSync(resolve(__dirname, '../src/styles/system.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
it('sizes every step of its words by the reader\'s own text size', () => {
  const steps = [...system.matchAll(/(--t-(?!display)[a-z-]+|--bubble-text):\s*([^;]+);/g)];
  expect(steps.length).toBeGreaterThan(12);
  /* `max(16px, 1rem, ...)`: a floor is not a size */
  for (const [, name, value] of steps) expect(value!.replace(/max\(16px, /, 'max('), `${name} does not grow`).not.toMatch(/\dpx/);
});

/* The last pass (2026-12-29): the bubble's room, the notepad's bar, settings, saving. */
class Sizes { observe() {} unobserve() {} disconnect() {} }
function Asks({ way, tall, answers }: { way: (need: number | null, stay?: boolean) => 'clear'; tall: number; answers?: number }): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  useSpaceForWords(place, true, way);
  return <div ref={place}><div className="jar-char-bubble" key={tall}><span className="jar-char-bubble-body" ref={node => { if (node) Object.defineProperty(node, 'offsetHeight', { value: 200 }); }}>
    <span className="jar-char-bubble-reading" ref={node => { if (node) { Object.defineProperty(node, 'scrollHeight', { value: tall }); Object.defineProperty(node, 'clientHeight', { value: 50 }); } }}>words</span>
  </span></div>{answers ? <div className="waka-under-acts"><span className="jar-char-bubble-acts" ref={node => { if (node) Object.defineProperties(node, { offsetTop: { value: 96, configurable: true }, offsetHeight: { value: answers, configurable: true } }); }} /></div> : null}</div>;
}
it('gives the words room over WAKA only when text is larger, and does not go back up for a shorter line', async () => {
  vi.stubGlobal('ResizeObserver', Sizes);
  const way = vi.fn(() => 'clear' as const);
  try {
    await draw(<Asks way={way} tall={250} />); await later(50);
    expect(way, 'at the usual size WAKA moved').not.toHaveBeenCalled();
    document.documentElement.style.fontSize = '32px';
    await draw(<Asks way={way} tall={251} />); await later(50);
    expect(way).toHaveBeenLastCalledWith(409, true);
    await draw(<Asks way={way} tall={60} />); await later(50);
    expect(way, 'it went up and down with each dot').toHaveBeenLastCalledWith(409, true);
  } finally { document.documentElement.style.fontSize = ''; vi.unstubAllGlobals(); }
});
it('never puts WAKA so low that its answers lie under the save bar', async () => {
  vi.stubGlobal('ResizeObserver', Sizes);
  const way = vi.fn(() => 'clear' as const), foot = document.createElement('div');
  foot.innerHTML = '<div class="waka-home-bar"></div>'; document.body.append(foot);
  foot.querySelector('.waka-home-bar')!.getBoundingClientRect = () => ({ top: 572 }) as DOMRect;
  document.documentElement.style.fontSize = '32px';
  try { await draw(<Asks way={way} tall={250} answers={68} />); await later(50); /* the bar, less the answers' end (164), half of WAKA, 12 to it and 8 of night */ expect(way).toHaveBeenLastCalledWith(328, true); }
  finally { foot.remove(); document.documentElement.style.fontSize = ''; vi.unstubAllGlobals(); }
});
it('draws the words smaller where WAKA can stand no lower, so all of a question is there, and never below the usual size', async () => {
  vi.stubGlobal('ResizeObserver', Sizes);
  const foot = document.createElement('div'); foot.innerHTML = '<div class="waka-home-bar"></div>'; document.body.append(foot);
  let top = 572; foot.querySelector('.waka-home-bar')!.getBoundingClientRect = () => ({ top }) as DOMRect;
  document.documentElement.style.fontSize = '32px';
  const way = vi.fn(() => 'clear' as const);
  /* Its rows get shorter with its letters, as in a browser: 250 at the full size. */
  function Long(): JSX.Element {
    const place = useRef<HTMLDivElement>(null); useSpaceForWords(place, true, way);
    const fit = () => Number(place.current?.style.getPropertyValue('--words-fit') || 1);
    return <div ref={place} data-place=""><div className="jar-char-bubble"><span className="jar-char-bubble-body" ref={node => { if (node) Object.defineProperty(node, 'offsetHeight', { value: 200, configurable: true }); }}>
      <span className="jar-char-bubble-reading" ref={node => { if (node) Object.defineProperties(node, { scrollHeight: { get: () => 250 * fit(), configurable: true }, clientHeight: { value: 50, configurable: true } }); }}>words</span></span></div>
      <div className="waka-under-acts"><span className="jar-char-bubble-acts" ref={node => { if (node) Object.defineProperties(node, { offsetTop: { value: 96, configurable: true }, offsetHeight: { value: 68, configurable: true } }); }} /></div></div>;
  }
  const fit = () => Number(host.querySelector<HTMLElement>('[data-place]')!.style.getPropertyValue('--words-fit') || 1);
  try {
    await draw(<Long />); await later(1_000);
    expect(fit(), 'there was no room and the letters stayed as they were').toBeLessThan(1); expect(fit()).toBeGreaterThan(0.5);
    expect(150 + 250 * fit() + 8, 'a row was still cut').toBeLessThanOrEqual(328);
    top = 340; window.dispatchEvent(new Event('resize')); await later(1_000);
    expect(fit(), 'smaller than what everybody reads').toBe(0.5);
    top = 900; window.dispatchEvent(new Event('resize')); await later(1_000);
    expect(fit(), 'it stayed small where there is room').toBe(1);
  } finally { foot.remove(); document.documentElement.style.fontSize = ''; vi.unstubAllGlobals(); }
});

const sheet = (name: string) => readFileSync(resolve(__dirname, '../src/styles', name), 'utf8');
const source = (name: string) => readFileSync(resolve(__dirname, '../src', name), 'utf8');
it('never takes from the question where there is too little room', () => {
  expect(sheet('claims.css')).toMatch(/\.jar-pick \.jar-pick-said > \* \{ flex: none; \}/);
});
it('lets the notepad\'s bar take a second row where the page is zoomed, so Save is never over the edge', () => {
  const narrow = [...sheet('claims.css').matchAll(/@media \(max-width: 289px\) \{\n([\s\S]*?)\n\}/g)].map(one => one[1]).join('\n');
  expect(narrow).toMatch(/\.waka-note-bar-row\.waka-note-bar-row \{ flex-wrap: wrap;/);
  expect(narrow).toMatch(/\.waka-note-bar-tools \{ display: contents; \}/);
});
it('puts home out of reach under settings, and says that it is saving in one place', () => {
  const home = source('pages/Home.tsx');
  expect(home).toMatch(/const behind = backgroundHidden \|\| settingsUp \|\| picturing \? \{ inert: ''/);
  expect(home.match(/\{\.\.\.behind\}>/g)).toHaveLength(2);
  expect(home).toMatch(/inspirationSave\.phase !== 'idle' && inspirationSave\.phase !== 'saving' \? <AuthoredSaveNotice/);
});
it('calls a photo with no words by its day', () => {
  vi.setSystemTime(new Date(2026, 11, 29, 12));
  expect(photoSpoken('ko-KR', new Date(2026, 11, 28, 9).getTime())).toBe('12월 28일 사진');
  expect(photoSpoken('en-US', new Date(2026, 11, 28, 9).toISOString())).toBe('Photo from Dec 28');
  expect(photoSpoken('ko-KR', null)).toBe('사진');
});

/* Review, 2026-12-31, MEASURED at 390x664 with the text at 200%: a long sentence pushed WAKA down until the way to somebody stood half behind the bar. */
it('counts the way to somebody among what stands under WAKA', () => {
  const at = document.createElement('div'); at.innerHTML = '<span class="waka-here-way"><button></button></span>';
  Object.defineProperties(at.firstElementChild!, { offsetTop: { value: 144 }, offsetHeight: { value: 44 } }); document.body.append(at);
  try { expect(underWaka(at)).toBe(188); } finally { at.remove(); }
});
