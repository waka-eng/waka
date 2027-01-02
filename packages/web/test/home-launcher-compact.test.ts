/**
 * The founder's Jan 1 mobile screenshot showed a visually heavy launcher.
 * Keep the home-only compact tokens on the ordinary launcher, not its page
 * or picture counterpart. The browser fixture measures the actual buttons.
 * WHAT THIS MOCKS, AND WHY: nothing; reads the shipping styles and messages.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';

const css = readFileSync(resolve(__dirname, '../src/styles/claims.css'), 'utf8');
const home = '.waka-home-bar:not(.waka-home-bar--page):not(.waka-picture-bar)';
it('has compact independent home geometry and preserves the thumb target', () => {
  expect(css).toContain(home + ' { --bar-height: var(--sp-48); }');
  expect(css).toContain(home + ' .waka-home-bar-door { height: var(--sp-44); }');
  expect(css).toMatch(/\.waka-home-bar-glyph \{[^}]*min-width: var\(--sp-44\)/);
});
it('acknowledges a completed sitting in a single distinct, short phrase', () => {
  for (const locale of [en, ko]) {
    for (const line of [locale.worldSittingYes, locale.worldSittingNo]) {
      expect(line).toMatch(/^[^.!?]+[.!?]$/u);
      expect(line.length).toBeLessThanOrEqual(20);
    }
    expect(locale.worldSittingYes).not.toBe(locale.worldSittingNo);
  }
});

it('keeps the reaction glyphs small and the actual buttons at least 44px', () => {
  const reactions = readFileSync(resolve(__dirname, '../src/styles/under-waka.css'), 'utf8');
  const face = readFileSync(resolve(__dirname, '../src/components/Face.tsx'), 'utf8');
  expect(reactions).toMatch(/\.waka-face \{[^}]*width: var\(--sp-26\); height: var\(--sp-26\)/);
  expect(reactions).toMatch(/\.waka-feel-one, \.waka-felt \{[^}]*min-height: var\(--sp-44\)/);
  expect(reactions).toMatch(/\.waka-felt > \.waka-face \{[^}]*width: var\(--sp-18\); height: var\(--sp-18\)/);
  expect(face).not.toContain('<linearGradient');
});
