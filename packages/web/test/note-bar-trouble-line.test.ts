/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing is mocked: it reads the stylesheet.
 *
 * A SAVE THAT FAILED SAYS SO ON ITS OWN LINE (2026-12-28). On a phone the
 * sentence and Try again stood between the tools and Save, one word wide and
 * eight lines tall. Later that day the same for a sentence with no act: an
 * opened save's was cut to two syllables beside Save. jsdom has no layout, so the rule itself is held.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('gives a sentence the whole first line of the bar', () => {
  const css = readFileSync(join(__dirname, '../src/styles/claims.css'), 'utf8');
  const line = /\.waka-note-bar-row > \.waka-note-bar-state:has\(\[data-said\]\) \{([^}]*)\}/.exec(css)?.[1];
  expect(line).toContain('order: -1');
  expect(line).toContain('flex: 1 0 100%');
  expect(css).toMatch(/\.waka-note-bar-row:has\(> \.waka-note-bar-state \[data-said\]\) \{ display: flex; flex-wrap: wrap; \}/);
});

/* THE SAVE HAS ONE BUTTON (2026-12-28): "Saving…" stood beside a dim Save,
   and "Try again" over a Save nothing could press. */
it('marks every trouble as a sentence, and leaves the trying again to the bar\'s button', () => {
  const read = (path: string) => readFileSync(join(__dirname, '../src', path), 'utf8');
  expect(read('components/NoteTools.tsx').match(/waka-dock-state" role="alert"(?! data-said="")/g)).toBeNull();
  expect(read('pages/Home.tsx')).toMatch(/const noteBarSave = preparingInspiration \|\| inspirationSave\.busy \? null/);
});
