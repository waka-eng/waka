/**
 * LATER IS THE LAST, QUIET ANSWER IN THE BUBBLE'S FOOT (founder, 2026-12-27).
 *
 * REPLACES "Later is a line of its own" (design audit, 2026-12-06) and
 * "Later stays under the answers" (founder, 2026-11-29). Those kept a small
 * word a step below a dark slip. The sitting is now said in the creature's
 * bubble ("why not centered", "i also think this design can be prettier"),
 * and a bubble's foot holds every answer to what was just said, so Later
 * stands there as the third, quiet one. jsdom lays nothing out, so this
 * reads the sheet and the component.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads two source files.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const bare = (p: string) => readFileSync(resolve(here, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = bare("../src/styles/claims.css");
const slip = bare("../src/components/ClaimSlip.tsx");

it("keeps Later with the answers under WAKA, quiet and last, with no line of its own", () => {
  expect(css, "the separate Later line came back").not.toMatch(/\.jar-pick-later\s*\{/);
  const block = slip.match(/<BubbleActs className=\{opinionOpen[^}]*\}>([\s\S]*?)<\/BubbleActs>/);
  expect(block, "the optional thought and all reading answers share the same action row").not.toBeNull();
  const acts = block![1]!;
  const order = [...acts.matchAll(/data-answer="(yes|no|later)"/g)].map((m) => m[1]);
  expect(order).toEqual(["yes", "no", "later"]);
  expect(acts).toMatch(/className="jar-char-bubble-act jar-char-bubble-act--quiet jar-pick-act" data-toward=\{[^}]*\} data-answer="later"/);
});
