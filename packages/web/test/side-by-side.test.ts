/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 *
 * No module is replaced. What stands side by side stands on one line, and what can be picked says so (2026-12-30): the shipped style sheets are read as text, since jsdom lays nothing out. What each
 * rule draws was looked at in a browser at 390x664 and 1728x993.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const sheet = (name: string) => readFileSync(resolve(__dirname, '../src/styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

it('has every face at one height, on a phone upright and on its side', () => {
  const heights = [...sheet('under-waka.css').matchAll(/([^{}]*\.waka-feel-one[^{}]*)\{[^}]*--y: (\d+)px/g)];
  expect(heights.length).toBeGreaterThan(1);
  for (const [, who] of heights) expect(who, 'one of them has a height of its own').not.toMatch(/data-at="/);
});

it('keeps what WAKA said over a button, but not where only one of the two has room', () => {
  const css = sheet('under-waka.css'), stays = css.match(/([^{}]*)\{ opacity: 1; \}/g)!.filter(rule => rule.includes('data-gone="read"'));
  expect(stays).toHaveLength(1);
  expect(stays[0]).toContain('.waka-feel[data-felt]'); expect(stays[0]).toContain(':not([data-larger] *)');
});

it('draws the same mark before a line of the film as before one of the card, and the same one lit', () => {
  const css = sheet('claims.css'), both = ':is(.waka-card--mine .waka-phrase-line, .waka-film-column .waka-film-line)';
  expect(css).toContain(`${both}::before {`);
  expect(css).toContain(`${both}[aria-pressed="true"]::before {`);
});

it('gives a talk of two the bar every other chat has', () => {
  expect(sheet('chat.css')).toContain(':is(.chat-page, .waka-people-foot) .chat-bar { grid-template-columns: minmax(0, 1fr); }');
});
