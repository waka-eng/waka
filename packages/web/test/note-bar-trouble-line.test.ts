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

/* 2026-12-28, at 1000x760: an older, stronger rule gave the sentence's line
   back to the tools, and a wait sat among them. Both rules carry the row's
   class twice so they win at every width. */
it("holds the sentence's own line and the wait's place at every width", () => {
  const css = readFileSync(join(__dirname, '../src/styles/claims.css'), 'utf8');
  const row = String.raw`\.waka-note-bar-row\.waka-note-bar-row > \.waka-note-bar-state`;
  expect(css).toMatch(new RegExp(row + String.raw`:has\(\[data-said\]\) \{ order: -1; flex: 1 0 100%`));
  expect(css).toMatch(new RegExp(row + String.raw`:has\(\.chat-thinking-dots\) \{ order: 1; flex: 0 0 auto; margin-inline: auto`));
});

/* 2026-12-29, in a real WebKit at 390: "0:12" was cut to "0" while recording,
   on any phone without dictation. The file tool, disabled then, gives the clock its place. */
it('leaves the recording clock room on a phone', () => {
  const css = readFileSync(join(__dirname, '../src/styles/claims.css'), 'utf8');
  expect(css).toMatch(/@media \(max-width: 440px\) \{\s*\.jar-seek\.jar-inspiration-composer \.waka-note-bar:has\(\.waka-dock-cancel\) \.waka-compose-file\.waka-compose-file \{ display: none; \}/);
});
