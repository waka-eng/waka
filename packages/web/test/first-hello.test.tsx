/** THE FIRST SCREEN BY ITSELF (2026-12-29, `first-hello.tsx`, `lib/front-door.ts`):
 * it says what the app would, in letters that came with it, and gives way to the
 * app only when the app has drawn what was pressed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch`, which never answers, so nobody is signed in
 * while the page after the hello is read. Nothing of WAKA's own. jsdom stands in for the
 * browser; it loads no fonts, so the letters are checked against the ranges the
 * sheet names. */
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../src/lib/i18n/messages/en-US.json';
import hello from '../src/lib/i18n/messages/hello.json';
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
    expect(host.textContent).toContain(whole.onboardingBegin);
    expect(host.innerHTML).not.toContain('undefined');
    expect(lacking(host.textContent!, first)).toEqual([]);
    await done();
  });
  it(`the page its press opens has its letters too (${locale})`, async () => {
    await import('../src/lib/i18n/whole');
    const { RememberScreen } = await import('../src/components/onboarding/EntryScreens');
    const { AuthProvider } = await import('../src/lib/auth-context');
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const { host, done } = await drawn(<MemoryRouter><AuthProvider><RememberScreen locale={locale} onBack={() => undefined} /></AuthProvider></MemoryRouter>);
    expect(host.textContent).toContain(whole.onboardingRememberAsk);
    expect(lacking(host.textContent!, first, next)).toEqual([]);
    await done(); vi.unstubAllGlobals();
  });
}
it('waits for the second file by a letter that is in it', async () => {
  expect(next.has((await import('../src/first-hello')).NEXT_LETTER)).toBe(true);
});

it('a press is kept, shown and not taken twice', async () => {
  const { Hello } = await import('../src/first-hello');
  const went: string[] = [], { host, done } = await drawn(<Hello onWay={(way) => went.push(way)} />);
  const begin = host.querySelector<HTMLButtonElement>('.onb-peb--lit')!;
  await act(async () => begin.click()); await act(async () => begin.click());
  expect(went).toEqual(['account']);
  expect(begin.getAttribute('aria-busy')).toBe('true');
  for (const button of host.querySelectorAll<HTMLButtonElement>('button.onb-peb, button.onb-quiet')) expect(button.disabled).toBe(true);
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
