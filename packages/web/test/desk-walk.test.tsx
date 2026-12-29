/**
 * THE DESK'S OWN WALK (2026-12-29; docs/six-laws.md, Laws 3 and 5): a photo is
 * its own card, and a public page is a page.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The stylesheet is read as text;
 * what it draws was looked at in a browser at 1000x800, 1440x900, 800x600 and 390.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const source = (file: string) => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src', file), 'utf8');
const css = source('styles/claims.css').replace(/\/\*[\s\S]*?\*\//g, '');

it('lets a photo with no words be its own card, side by side, from 641px up', () => {
  const at = css.indexOf('.waka-days-saves { flex-flow: row wrap; }');
  expect(css.slice(0, at).trimEnd().endsWith('@media (min-width: 641px) {')).toBe(true);
  expect(css.slice(at, at + 900)).toMatch(/li:has\(> \.waka-days-save--picture\):not\(:has\(\.waka-days-words\)\) \{ flex: 0 0 auto; \}/);
});

it('does not draw a public page as the small Public word it shares a name with', () => {
  const at = css.indexOf('.onb.waka-public {');
  expect(css.slice(0, at).trimEnd().endsWith('@media (min-width: 640px) {')).toBe(true);
  expect(css.slice(at, at + 200)).toMatch(/justify-self: stretch;[^}]*margin-block: 0;/);
});
