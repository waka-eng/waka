/** THE FIRST SCREEN BY ITSELF (2026-12-29, `first-hello.tsx`, `lib/front-door.ts`):
 * it says what the app would, in letters that came with it, and gives way to the
 * app only when the app has drawn what was pressed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch`, which never answers, so nobody is signed in
 * while the page after the hello is read. Nothing of WAKA's own; `helpers/whole-words` only puts
 * every word in where the page after the hello is read, and `hello-only` is the build's own
 * reader of a sheet, used here as it is. jsdom stands in for the
 * browser; it loads no fonts, so the letters are checked against the ranges the
 * sheet names. */
// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { couldMean } from '../hello-only';
import en from '../src/lib/i18n/messages/en-US.json';
import hello from '../src/lib/i18n/messages/hello.json';
import { TRAVEL_MS } from '../src/components/onboarding/CreatureStage';
import ko from '../src/lib/i18n/messages/ko-KR.json';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const sheet = readFileSync(resolve(__dirname, '../src/styles/first-face.css'), 'utf8');
const lettersOf = (file: string) => new Set([...new RegExp(`/${file}\\.woff2[^}]*unicode-range: ([^;]+);`).exec(sheet)![1]!.matchAll(/U\+([0-9A-F]+)/g)].map(([, hex]) => String.fromCodePoint(parseInt(hex!, 16))));
const first = lettersOf('first-face'), next = lettersOf('next-face');
const lacking = (text: string, ...held: Set<string>[]) => [...new Set(text)].filter((letter) => letter >= ' ' && !held.some((one) => one.has(letter)));

beforeEach(() => { vi.resetModules(); document.body.innerHTML = '<div id="root"></div>'; localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });
const drawn = async (element: JSX.Element) => {
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host); await act(async () => root.render(element));
  return { host, done: () => act(async () => root.unmount()) };
};

it('its sentences are the catalogues\' own', () => {
  for (const [mine, whole] of [[hello['en-US'], en], [hello['ko-KR'], ko]] as const) {
    for (const [key, line] of Object.entries(mine)) expect(line, `${key}: run scripts/cut-hello.py`).toBe((whole as Record<string, string>)[key]);
  }
});

for (const [locale, whole] of [['en-US', en], ['ko-KR', ko]] as const) {
  it(`says nothing it was not given, in letters it has (${locale})`, async () => {
    const { Hello } = await import('../src/first-hello');
    const { messageCatalogs, writeStoredLocale } = await import('../src/lib/i18n');
    expect(Object.keys(messageCatalogs[locale])).toHaveLength(Object.keys(hello[locale]).length); // the hello's own, not the app's
    writeStoredLocale(locale);
    const { host, done } = await drawn(<Hello onWay={() => undefined} />);
    expect(host.textContent).toContain(whole.onboardingPileTitle);
    expect(host.innerHTML).not.toContain('undefined');
    expect(lacking(host.textContent!, first), 'letters the hello lacks: run scripts/cut-hello.py').toEqual([]);
    await done();
  });
  it(`the page its press opens has its letters too (${locale})`, async () => {
    await import('./helpers/whole-words');
    const { RememberScreen } = await import('../src/components/onboarding/EntryScreens');
    const { AuthProvider } = await import('../src/lib/auth-context');
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const { host, done } = await drawn(<MemoryRouter><AuthProvider><RememberScreen locale={locale} onBack={() => undefined} /></AuthProvider></MemoryRouter>);
    expect(host.textContent).toContain(whole.onboardingRememberAsk);
    expect(lacking(host.textContent!, first, next), 'letters the page after the hello lacks: name its sentence in NEXT and run scripts/cut-hello.py').toEqual([]);
    await done(); vi.unstubAllGlobals();
  });
}
/* The hello's file holds the weights it is said in and no thinner or heavier one: another would be drawn as the
   nearest of these, and change when the whole typeface comes. */
it('says nothing in a weight its letters were not cut with', async () => {
  const [from, to] = /HELLO_WEIGHTS = \((\d+), (\d+)\)/.exec(readFileSync(resolve(__dirname, '../scripts/cut-hello.py'), 'utf8'))!.slice(1).map(Number) as [number, number];
  /* Two files of one name are joined only where they say one range: apart, the first is never drawn. */
  expect(new Set(sheet.match(/font-weight: [^;]+;/g)).size).toBe(1);
  const { Hello } = await import('../src/first-hello');
  const { host, done } = await drawn(<Hello missed onWay={() => undefined} />);
  const worn = new Set([...document.querySelectorAll('[class]')].flatMap((node) => [...node.classList])), asked: string[] = [];
  const styles = resolve(__dirname, '../src/styles');
  for (const file of readdirSync(styles).filter((one) => one.endsWith('.css') && !/^font|^first/.test(one)))
    for (const [, heads, weight] of readFileSync(resolve(styles, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{[^{}]*font-weight:\s*(\d+)/g))
      if (Number(weight) < from || Number(weight) > to) for (const head of heads!.split(',')) if (/\.[\w-]/.test(head) && couldMean(head, (name) => worn.has(name))) asked.push(`${file} ${head.trim()} ${weight}`);
  expect([from, to]).toEqual([400, 500]); expect(worn.size).toBeGreaterThan(10); expect(host.textContent).not.toBe('');
  expect(asked).toEqual([]);
  await done();
});
it('waits for the second file by a letter that is in it', async () => {
  expect(next.has((await import('../src/first-hello')).NEXT_LETTER)).toBe(true);
});

it('a press is kept, shown and not taken twice', async () => {
  const { Hello } = await import('../src/first-hello');
  const went: string[] = [], { host, done } = await drawn(<Hello onWay={(way) => went.push(way)} />);
  const begin = host.querySelector<HTMLButtonElement>('.onb-peb--lit')!;
  /* the four steps, Start twice; it goes on once WAKA stands where the next page has it */
  for (let i = 0; i < 5; i += 1) await act(async () => begin.click());
  await act(async () => { await new Promise((then) => setTimeout(then, TRAVEL_MS + 50)); });
  expect(went).toEqual(['account']);
  expect(begin.getAttribute('aria-busy')).toBe('true');
  expect(begin.textContent).toBe(en.onboardingStart); // still says what it is, and the lights stand in it
  expect(begin.querySelectorAll('.chat-thinking-dots i')).toHaveLength(3);
  expect(host.querySelectorAll('.chat-thinking-dots')).toHaveLength(1);
  for (const button of host.querySelectorAll<HTMLButtonElement>('button.onb-peb, button.onb-quiet')) expect(button.disabled).toBe(true);
  await done();
});

it('says when what was pressed cannot be had, and tries the same way again', async () => {
  const { Hello } = await import('../src/first-hello');
  const went: string[] = [], { host, done } = await drawn(<Hello onWay={async (way) => { went.push(way); return false; }} />);
  await act(async () => host.querySelector<HTMLButtonElement>('.onb-quiet')!.click());
  await act(async () => { await new Promise((then) => setTimeout(then, TRAVEL_MS + 50)); });
  expect(host.querySelector('[role="alert"]')!.textContent).toBe(en.notReached);
  const act_ = host.querySelector<HTMLButtonElement>('.onb-peb--lit')!;
  expect(act_.textContent).toBe(en.worldRetry); expect(act_.disabled).toBe(false);
  await act(async () => act_.click());
  expect(went).toEqual(['sign-in', 'sign-in']);
  await done();
});
it('a press brought over a reload is pressed once, and is forgotten after', async () => {
  const { carried, Hello } = await import('../src/first-hello');
  sessionStorage.setItem('waka.hello.pressed', `account|${Date.now()}`);
  const going = carried();
  expect(going).toBe('account'); expect(carried()).toBeNull();
  sessionStorage.setItem('waka.hello.pressed', `account|${Date.now() - 120_000}`);
  expect(carried()).toBeNull();
  const went: string[] = [], { host, done } = await drawn(<Hello going={going} onWay={(way) => { went.push(way); }} />);
  expect(went).toEqual(['account']);
  expect(host.querySelector('.onb-peb--lit')!.getAttribute('aria-busy')).toBe('true');
  await done();
});

it('stands over an app that cannot be reached, until the app has drawn what was pressed', async () => {
  vi.useFakeTimers();
  const door = await import('../src/lib/front-door'), app = document.getElementById('root')!, ended = vi.fn();
  const press = await import('../src/lib/press-origin');
  door.standInFront(); door.whenGone(ended);
  expect(app.inert).toBe(true); expect(app.hasAttribute('data-behind')).toBe(true);
  door.goThrough('account');
  expect(document.getElementById('hello')).not.toBeNull(); // pressed, and the app is not here yet
  vi.advanceTimersByTime(5_000);
  expect(press.pressedLately()).toBe(false);
  door.letIn();
  expect(press.pressedLately()).toBe(true); // so what is new is read aloud, however long the app took
  expect(document.getElementById('hello')).toBeNull();
  expect(app.inert).toBe(false); expect(app.hasAttribute('data-behind')).toBe(false);
  vi.runAllTimers(); door.letIn(); vi.runAllTimers();
  expect(ended).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
it('is no part of an app that opened without it', async () => {
  const door = await import('../src/lib/front-door');
  door.letIn();
  expect(door.helloStands()).toBe(false);
  expect(document.getElementById('root')!.inert).toBeFalsy();
});
