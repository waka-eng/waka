// @vitest-environment jsdom
/**
 * THE WHOLE-FLOW WALK (2026-12-26). The day's pieces were pictured together
 * for the first time, and the same thing was found drawn several ways
 * (`docs/six-laws.md`, Laws 4 to 7). These hold what was made one:
 *
 *   waiting       three lights, drawn in one place, and no word under the
 *                 loading creature
 *   the creature  home's size on the loading screen, so it does not shrink
 *                 when home arrives
 *   cannot load   the one skeleton: one solid act, the rest quiet words
 *   a save card   one set of tokens, worn wherever a save stands as a card
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `LoadingHome` renders with
 * jsdom's canvas, which draws nothing; the stylesheets are read as text.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { LoadingHome } from '../src/components/LoadingHome';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const sheet = (name: string) => readFileSync(resolve(__dirname, `../src/styles/${name}.css`), 'utf8');
const source = (path: string) => readFileSync(resolve(__dirname, '../src', path), 'utf8');

async function shown(node: JSX.Element): Promise<{ host: HTMLElement; done: () => Promise<void> }> {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => root.render(node));
  return { host, done: async () => { await act(async () => root.unmount()); host.remove(); } };
}

it('waits with three lights and no word, at the size the creature has on home', async () => {
  const { host, done } = await shown(<LoadingHome />);
  expect(host.querySelectorAll('.chat-thinking-dots i')).toHaveLength(3);
  expect(host.textContent?.trim(), 'a word is printed while home loads').toBe('');
  expect(host.querySelector('[role="status"]')?.getAttribute('aria-label'), 'the wait has no name for a screen reader').toBeTruthy();
  /* Both read the one present size now (`character/sizes.ts`, the second
     walk, 2026-12-26); the two regexes this compared matched nothing once
     neither file held a numeral, and two nothings are equal. */
  expect(source('canvas/simulation.ts'), 'home no longer draws the present size').toContain('const CHAR_SIZE = CREATURE_PRESENT;');
  expect(source('components/LoadingHome.tsx'), 'the loading creature is not the size home draws it').toContain('const CREATURE = CREATURE_PRESENT;');
  await done();
});

it('says a failed load on the one skeleton: one solid act, the other way quiet', async () => {
  const { host, done } = await shown(<LoadingHome problem={{ message: 'Couldn’t load your home.', detail: null,
    actions: [{ label: 'Try again', onClick: () => undefined }, { label: 'Sign out', onClick: () => undefined }] }} />);
  expect(host.querySelector('.onb-entry h1')?.textContent).toBe('Couldn’t load your home.');
  expect([...host.querySelectorAll('.onb-peb')].map((b) => b.textContent)).toEqual(['Try again']);
  expect([...host.querySelectorAll('.onb-quiet')].map((b) => b.textContent)).toEqual(['Sign out']);
  await done();
});

it('draws the three lights in one sheet only', () => {
  const drawn = ['chat', 'claims', 'home', 'chrome', 'global', 'onboarding', 'material']
    .filter((name) => /\.chat-thinking-dots i\s*\{[^}]*(width|animation)/.test(sheet(name)));
  expect(drawn).toEqual(['claims']);
});

it('gives every save card its corners, padding and fill from the same tokens', () => {
  const system = sheet('system');
  for (const token of ['--save-card-r:', '--save-card-pad:', '--save-card-fill:']) expect(system).toContain(token);
  const rule = (css: string, selector: string) => { const at = css.indexOf(selector); expect(at, `no rule for ${selector}`).toBeGreaterThan(-1); return css.slice(at, css.indexOf('}', at)); };
  const claims = sheet('claims'), chat = sheet('chat');
  const cards = [
    rule(claims, '.waka-list-row.waka-thread-row {'),                         // on the saves sheet and in the past chats (ONE ROW, 2026-12-26)
    rule(claims, '.waka-became .waka-linked-save {'), // an opened save
    rule(chat, '.chat-page[data-paper] .chat-save-card {'),                   // in a chat
  ];
  /* After a save, and under any opened line: the card on the night, its own fill (`LineSave`, 2026-12-28). */
  expect(rule(claims, '.waka-line-save {')).toContain('border-radius: var(--save-card-r)');
  /* The bubble's own card went (founder, 2026-12-28): what a line came from is its page. */
  expect(claims, 'a save card is in the bubble again').not.toMatch(/\.jar-char-bubble-close-to(?![\w-])|\.waka-ground-save/);
  expect(claims, 'the bubble has a second save card again').not.toContain('.jar-char-bubble .waka-linked-save');
  for (const card of cards) {
    expect(card).toContain('border-radius: var(--save-card-r)');
    expect(card).toContain('background: var(--save-card-fill)');
  }
});
