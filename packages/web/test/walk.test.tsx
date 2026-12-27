/**
 * THE WALK: the crossing between Now and Principles walks in place, on the
 * beats of `character/walk.ts`. (Onboarding's other person, who travelled on
 * the same beats, left with the four intro beats on 2026-12-26.)
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The beats are pure arithmetic.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { WALK_MS, WALK_STEPS_MS, WALK_TURN_MS, walkBeat } from "../src/character/walk";
const HERE = dirname(fileURLToPath(import.meta.url));

describe("walkBeat", () => {
  it("faces you, turns to the way it goes, steps across, and faces you again", () => {
    const start = walkBeat(0, -1, 100);
    expect(Math.abs(start.yaw)).toBe(0);
    expect(start.travel).toBe(0);
    expect(start.bob).toBe(0);
    const across = walkBeat(WALK_TURN_MS + WALK_STEPS_MS / 2, -1, 100);
    expect(across.yaw).toBeCloseTo(-Math.PI / 2);
    expect(across.travel).toBeCloseTo(0.5);
    expect(walkBeat(WALK_TURN_MS + WALK_STEPS_MS / 6, 1, 100).bob).toBeGreaterThan(0);
    const done = walkBeat(WALK_MS, -1, 100);
    expect(done.yaw).toBeCloseTo(0);
    expect(done.travel).toBe(1);
    expect(done.bob).toBe(0);
  });

  it("is the crossing's walk, not a copy of it", () => {
    const crossing = readFileSync(resolve(HERE, "../src/components/CrossingCompanion.tsx"), "utf8");
    expect(crossing).toMatch(/walkBeat\(/);
    expect(crossing).toMatch(/placeStep\(/);
    expect(crossing).not.toMatch(/size \* 0\.07|0\.07 \* walking|size \* 0\.45|\* 0\.05 : 0/);
  });
});
