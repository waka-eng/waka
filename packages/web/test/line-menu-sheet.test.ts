/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the stylesheets.
 *
 * On a phone every ⋯ opens the same sheet across the foot (`.jar-note-actions`
 * under `pointer: coarse`). A rule for one page's ⋯, written for every screen,
 * outweighed it: the menu of an opened line was a stub against the right edge
 * of a phone (found 2026-12-28). A page may place its menu only for a mouse.
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/claims.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The condition a rule stands under, by counting braces back from it. */
function under(at: number): string {
  let depth = 0;
  for (let i = at; i >= 0; i -= 1) {
    if (css[i] === '}') depth += 1;
    else if (css[i] === '{') {
      if (depth === 0) return css.slice(Math.max(css.lastIndexOf('}', i), css.lastIndexOf(';', i)) + 1, i).trim();
      depth -= 1;
    }
  }
  return '';
}

it('places the menu of an opened line only for a mouse, so a phone keeps the sheet', () => {
  const rules = [...css.matchAll(/\.waka-line-more[^{},]*\.jar-draft-menu[^{}]*\{/g)];
  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) expect(under(rule.index - 1)).toContain('(pointer: fine)');
});

/* The bar's own rule opens every ⋯ at the foot upward and from the left (NOTE-01). Above 900px this
   ⋯ stands at the top right, so the menu left the window (walked with a mouse at 1000x800, 2026-12-29). */
it('opens down from the top of a wide window, and stays inside its right edge at every width', () => {
  const rules = [...css.matchAll(/\.waka-line-more[^{},]*\.jar-draft-menu[^{}]*\{([^}]*)\}/g)].map(rule => ({ when: under(rule.index - 1), does: rule[1]! }));
  const wide = rules.find(rule => rule.when.includes('min-width: 900px')), narrow = rules.find(rule => rule.when.includes('max-width: 899px'));
  expect(wide?.does).toMatch(/top: calc\(100%.*bottom: auto/);
  expect(narrow?.does).toMatch(/top: auto; bottom: calc\(100%/);
  for (const rule of [wide, narrow]) expect(rule?.does).toContain('left: auto; right: 0');
});
