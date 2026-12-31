// @vitest-environment jsdom
/**
 * SAVES | SAVE | TALK (navigation redesign, 2026-12-06). The handle and its
 * "{n} inspirations" over the bar became the round Saves at the bar's left,
 * the twin of Talk at its right, so the pill stands on the creature's centre
 * line. At none the circle keeps its place unseen and unpressable (founder,
 * 2026-11-10: "dont show it if 0"), so the pill never slides off centre.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `HomeBar` is rendered alone,
 * with the Saves door handed in the way Home hands it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { HomeBar } from '../src/components/HomeBar';
import type { SupportedLocale } from '../src/lib/locales';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const save = { onWrite: () => undefined, onPhotos: () => undefined, onSay: () => undefined, canSay: true };

async function draw(locale: SupportedLocale, onOpen?: () => void): Promise<HTMLElement> {
  await act(async () => root.render(<HomeBar locale={locale} save={save} onChat={() => undefined} pull={onOpen ? { onOpen } : undefined} />));
  return host.querySelector<HTMLElement>('.waka-home-bar-row')!;
}

it('stands Saves, the pill and Talk in that order, and says no numeral', async () => {
  const row = await draw('en-US', () => undefined);
  expect([...row.children].map(child => child.getAttribute('aria-label') ?? child.textContent)).toEqual(['Inspirations', 'Save', 'Chat']);
  /* The two outer places are drawn, a bulb and a chat, as the founder asked (2026-12-31); the word is their name and is not written. */
  for (const place of ['saves', 'chat']) {
    const press = host.querySelector(`.waka-home-bar-${place}`)!;
    expect(press.querySelector('svg')?.getAttribute('data-home-action-icon'), place).toBe(place);
    expect(press.textContent, `${place} is drawn and written both`).toBe('');
    expect(press.querySelector('[data-says]')?.getAttribute('data-says'), `${place} says nothing to a pointer`).toBe(press.getAttribute('aria-label'));
  }
  expect(host.querySelectorAll('.waka-home-bar-pill .waka-home-bar-glyph svg')).toHaveLength(2);
  expect(host.querySelector('.waka-home-bar-pill .waka-home-bar-field')?.textContent?.trim()).toBe('Save');
  expect(host.textContent, 'a numeral reached the bar').not.toMatch(/\d/);
  expect(host.querySelector('.waka-home-bar-pull'), 'the old handle is still drawn').toBeNull();
});

it('names Saves in Korean', async () => {
  await draw('ko-KR', () => undefined);
  expect(host.querySelector('.waka-home-bar-saves')?.getAttribute('aria-label')).toBe('내 영감'); expect(host.querySelector('.waka-home-bar-chat')?.getAttribute('aria-label')).toBe('대화');
});

it('opens Saves once per press', async () => {
  let opened = 0;
  await draw('en-US', () => { opened += 1; });
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!.click());
  expect(opened).toBe(1);
});

it('takes the circle out of the row at none, unseen and unpressable', async () => {
  await draw('en-US');
  const saves = host.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!;
  expect(saves).not.toBeNull();
  expect(saves.hasAttribute('data-none')).toBe(true);
  expect(saves.disabled).toBe(true);
  expect(saves.getAttribute('aria-hidden')).toBe('true');
});
