/** AT A DESK THE WAY BACK STANDS BESIDE THE TITLE, ON EVERY PAGE (founder,
 * 2026-12-28: "back button placement 좀 이상하지 않아?").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the stylesheet. Where
 * the button lands was looked at in a browser at 1000x700, 1440x900 and 390x844. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles/claims.css", import.meta.url), "utf8");

it("puts one way back at the top, in one place on every page, in any window wider than a tablet's", () => {
  const at = css.indexOf("AT A DESK THE WAY BACK STANDS BESIDE THE TITLE");
  const desk = css.slice(css.indexOf("@media (min-width: 900px)", at));
  expect(at).toBeGreaterThan(0);
  for (const place of [".waka-surface-foot > .waka-bar-line > .waka-back", "> .chat-back-now", ".waka-home-bar-back"]) expect(desk).toContain(place);
  expect(desk).toMatch(/position: fixed;[^}]*top: var\(--sp-16\);[^}]*left: var\(--back-edge\);/);
  /* The place is worked out once, and no page says otherwise. */
  expect(css.match(/--back-edge:/g)).toHaveLength(1);
  expect(css).not.toContain("--back-column");
  /* In a window with no room beside the saves list, the list gives the room up. */
  expect(desk).toMatch(/\.waka-days-card \{ --back-gutter: [^;]+; --days-gutter: max\(var\(--back-gutter\)/);
});
