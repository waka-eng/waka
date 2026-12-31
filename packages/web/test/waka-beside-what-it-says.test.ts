/** ON A PHONE ON ITS SIDE WAKA STANDS BESIDE WHAT IT SAYS (2026-12-28).
 *
 * The canvas moves WAKA and the stylesheet moves the bubble, each on its own
 * reading of the window. If the two ever disagree, WAKA is drawn under its words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the two sources. How
 * it looks was seen in a browser at 844x390 and 932x430. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

it('moves WAKA and its bubble in the same windows', () => {
  const [, high, wide] = read('../src/canvas/simulation.ts').match(/companion\.beside = view\.h <= (\d+) && view\.w >= (\d+)/) ?? [];
  expect(high, 'the canvas no longer says when WAKA stands beside').toBeTruthy();
  const css = read('../src/styles/claims.css'), uses = css.lastIndexOf('var(--jar-char-x');
  expect(uses).toBeGreaterThan(0);
  const media = css.slice(css.lastIndexOf('@media', uses)).split('{')[0]!.trim();
  expect(media).toBe(`@media (max-height: ${high}px) and (min-width: ${wide}px)`);
});

/* Review, 2026-12-31, MEASURED at 844x390: danger heard late, the faces went, a sentence of six lines took their room,
   moved, and lay on the button to somebody. */
it('ends the bubble over whatever stands under it: faces, answers, or the way to somebody', () => {
  const css = read('../src/styles/claims.css'), rules = css.match(/\.jar-mouth:has\([^{]*\.jar-char-bubble[^{]*\{/g) ?? [];
  expect(rules.length).toBeGreaterThan(1);
  for (const rule of rules) expect(rule).toContain('.waka-feel, .waka-under-acts > .jar-char-bubble-acts, .waka-here-way)');
});
