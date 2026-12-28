/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing is mocked: it reads the stylesheet.
 *
 * A SAVE THAT FAILED SAYS SO ON ITS OWN LINE (2026-12-28). On a phone the
 * sentence and Try again stood between the tools and Save, one word wide and
 * eight lines tall. jsdom has no layout, so the rule itself is held.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('gives a state with an act the whole first line of the bar', () => {
  const css = readFileSync(join(__dirname, '../src/styles/claims.css'), 'utf8');
  const line = /\.waka-note-bar-row > \.waka-note-bar-state:has\(button\) \{([^}]*)\}/.exec(css)?.[1];
  expect(line).toContain('order: -1');
  expect(line).toContain('flex: 1 0 100%');
  expect(css).toMatch(/\.waka-note-bar-row:has\(> \.waka-note-bar-state button\) \{ display: flex; flex-wrap: wrap; \}/);
});
