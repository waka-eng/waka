/**
 * MOVES CONNECT: HOWEVER FAST THE TAPS, THE BODY NEVER RESETS.
 *
 * Founder, 2026-11-28: "if I click on the thing multiple times and then I
 * stop it mid motion it's weird ... Connect the motions, no matter what never
 * feel like it's resetting because I'm clicking fast."
 *
 * `FlourishPlayer` is the one place that rule lives; the world
 * (`simulation.ts`) and a page's creature (`Companion`) both play through it.
 * What is measured is the body's pose, frame to frame, under taps.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The player is pure: time is
 * passed in, and chance is a seeded generator handed to its constructor, so
 * there is no clock, DOM or module to stand in for.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { FLOURISH_BLEND_MS, FLOURISH_MS, FLOURISHES, FlourishPlayer, flourishPose, type Flourish, type FlourishPose } from "../src/character/flourish";

const SIZE = 96;
const FRAME = 1000 / 60;
const LONGEST = Math.max(...Object.values(FLOURISH_MS));

/** Seeded, so a run is the same run every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** How far a body moved between two frames, in px (a turn counted at the body's edge, mod a whole turn). */
function jump(a: FlourishPose, b: FlourishPose): number {
  const turn = Math.abs(Math.atan2(Math.sin(b.rot - a.rot), Math.cos(b.rot - a.rot)));
  return Math.max(
    Math.abs(b.lift - a.lift),
    Math.abs(b.dx - a.dx),
    turn * SIZE / 2,
    Math.abs(b.sx * (1 + b.sq) - a.sx * (1 + a.sq)) * SIZE,
    Math.abs(b.sy * (1 - b.sq) - a.sy * (1 - a.sq)) * SIZE,
  );
}

const REST: FlourishPose = { lift: 0, dx: 0, rot: 0, sq: 0, sx: 1, sy: 1 };

/** The fastest any single move ever goes, frame to frame: the bound a chain is held to. */
const NATURAL = Math.max(...FLOURISHES.map((kind) => {
  let worst = 0;
  for (let at = 0; at < FLOURISH_MS[kind] + FRAME; at += FRAME) {
    worst = Math.max(worst, jump(flourishPose(kind, at / FLOURISH_MS[kind], SIZE), flourishPose(kind, (at + FRAME) / FLOURISH_MS[kind], SIZE)));
  }
  return worst;
}));

/** Frames of a body tapped at each of `taps` (ms), run until well after the last move. */
function play(taps: number[], seed: number): FlourishPose[] {
  const player = new FlourishPlayer(seeded(seed));
  const frames: FlourishPose[] = [];
  const queue = [...taps];
  const end = Math.max(...taps) + LONGEST + 200;
  for (let now = 0; now <= end; now += FRAME) {
    while (queue.length && queue[0]! <= now) player.play(queue.shift()!);
    frames.push(player.pose(now, SIZE) ?? REST);
  }
  return frames;
}

describe("FlourishPlayer", () => {
  it("never plays the same move twice running", () => {
    const player = new FlourishPlayer(seeded(7));
    let last: Flourish | null = null;
    for (let i = 0; i < 200; i += 1) {
      const kind = player.play(i * 50);
      expect(kind).not.toBe(last);
      last = kind;
    }
  });

  it("is at rest before a tap and exactly at rest after the move ends", () => {
    const player = new FlourishPlayer(seeded(1));
    expect(player.pose(0, SIZE)).toBeNull();
    const kind = player.play(100);
    expect(player.pose(100 + FLOURISH_MS[kind] / 2, SIZE)).not.toBeNull();
    expect(player.pose(100 + FLOURISH_MS[kind], SIZE)).toBeNull();
    expect(player.active(100 + FLOURISH_MS[kind])).toBe(false);
  });

  it("keeps ten taps 50ms apart (and faster, and slower) continuous frame to frame, and settles to rest", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      for (const gap of [50, 20, 90, 140]) {
        const frames = play(Array.from({ length: 10 }, (_, i) => 200 + i * gap), seed);
        let worst = 0;
        for (let i = 1; i < frames.length; i += 1) worst = Math.max(worst, jump(frames[i - 1]!, frames[i]!));
        /* Layers add, so a chain may run a little faster than one move alone;
           a reset would be a jump of most of a leap in one frame. */
        expect(worst).toBeLessThan(NATURAL * 1.5);
        expect(frames.at(-1)).toEqual(REST);
      }
    }
  });

  it("would fail that bound if a tap restarted the move from rest (the bug it fixes)", () => {
    /* A backflip cut at its peak by a fresh move from zero. */
    const peak = flourishPose("backflip", 0.55, SIZE);
    expect(jump(peak, REST)).toBeGreaterThan(NATURAL * 1.5);
  });

  it("hands a cut-short turn over without a jump, and finishes it forward", () => {
    const player = new FlourishPlayer(() => FLOURISHES.indexOf("twirl") / FLOURISHES.length + 1e-9);
    expect(player.play(0)).toBe("twirl");
    const before = player.pose(FLOURISH_MS.twirl * 0.5 - FRAME, SIZE)!;
    player.play(FLOURISH_MS.twirl * 0.5 - FRAME);
    const after = player.pose(FLOURISH_MS.twirl * 0.5, SIZE)!;
    expect(jump(before, after)).toBeLessThan(NATURAL * 1.5);
    expect(player.pose(FLOURISH_MS.twirl * 0.5 + FLOURISH_BLEND_MS + LONGEST, SIZE)).toBeNull();
  });

  it("stops at once", () => {
    const player = new FlourishPlayer(seeded(3));
    player.play(0);
    player.stop();
    expect(player.pose(10, SIZE)).toBeNull();
  });

  it("is what the world's creature plays through, so the rule has one home", () => {
    const loop = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/canvas/simulation.ts"), "utf8");
    expect(loop).toContain("new FlourishPlayer()");
    expect(loop).toContain("companion.flourishes.play(performance.now())");
    expect(loop).not.toMatch(/flourishAt|nextFlourish\(/);
  });
});
