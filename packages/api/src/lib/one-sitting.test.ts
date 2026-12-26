/**
 * "ONE SITTING" IS ONE NUMBER PER MEANING, NOT ONE PER FILE.
 *
 * The whole-journey walk (2026-12-26) found the same two windows written
 * down twice each, as unrelated literals:
 *   - the half hour inside which two saves are one moment: the link shown
 *     right after a save (`SAME_SITTING_MINUTES`) and the saves under a
 *     top-of-mind line (`GROUND_SAVES_SITTING_MS`);
 *   - the twelve hours that make a second occasion: the week card
 *     (`WEEK_RETURN_GAP_MS`) and the reading (`READING_SITTING_GAP_MS`).
 * Each pair now has one source. If someone needs them to differ, that is a
 * decision to write down here, not a literal to change in one file.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ASK } from "./save-ask-budget.js";
import { SAME_SITTING_MINUTES } from "./save-link.js";
import { GROUND_SAVES_SITTING_MS } from "./signal-derivation-thresholds.js";
import { READING_SITTING_GAP_MS } from "./top-of-mind-quality.js";
import { WEEK_RETURN_GAP_MS } from "./weekly-line.js";

const source = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

describe("one sitting", () => {
  it("is the same half hour for a link after a save and for the saves under a line", () => {
    expect(GROUND_SAVES_SITTING_MS).toBe(SAME_SITTING_MINUTES * 60_000);
    expect(GROUND_SAVES_SITTING_MS).toBe(ASK.burstMinutes * 60_000);
    expect(GROUND_SAVES_SITTING_MS).toBe(1_800_000);
    expect(source("./signal-derivation-thresholds.ts")).toMatch(/GROUND_SAVES_SITTING_MS = ASK\.burstMinutes \* 60_000;/u);
    expect(source("./save-link.ts")).toMatch(/SAME_SITTING_MINUTES = ASK\.burstMinutes;/u);
  });

  it("is the same twelve hours for the week card and for the reading", () => {
    expect(WEEK_RETURN_GAP_MS).toBe(READING_SITTING_GAP_MS);
    expect(WEEK_RETURN_GAP_MS).toBe(43_200_000);
    expect(source("./weekly-line.ts")).toMatch(/WEEK_RETURN_GAP_MS = READING_SITTING_GAP_MS;/u);
  });
});
