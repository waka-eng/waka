/**
 * THE SIX THINGS WAKA DOES WHEN ASKED FOR ITS SECRET (2026-12-30): held until
 * it is told to come back, because the phone is turned to a friend after the
 * thing has happened.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The player is pure: time is
 * passed in. `Math.random` is spied on in the one case about the choice.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { BodyPlayer, featureScale, FOOT, SHAPE_EASE_MS, type BodyPose, type Shape } from "../src/character/gesture";
import { anyShape, LOOKS_MS, TURNS_MS } from "../src/character/shapes";
import "../src/character/answers";

const ALL: Shape[] = ["melt", "grow", "headstand", "stretch", "shrink", "peek"];
const THERE = LOOKS_MS + TURNS_MS + 1;
/* A phone, a small phone and one lying down, in bodies of 120. */
const SCREENS = [[390, 664, 330], [320, 568, 290], [844, 390, 220]].map(([w, h, y]) => ({ wide: w! / 120, tall: h! / 120, above: y! / 120 }));
const NAMES: Array<keyof BodyPose> = ["dx", "lift", "rot", "sx", "sy", "lid", "whole"];
afterEach(() => { vi.restoreAllMocks(); });

function worst(kind: Shape, ms: number): number {
  const player = new BodyPlayer(); player.play(kind, 0, SCREENS[0]);
  let most = 0, last = player.pose(0)!;
  for (let now = ms; now <= THERE + 200; now += ms) { const pose = player.pose(now)!; for (const name of NAMES) most = Math.max(most, Math.abs(pose[name] - last[name])); last = pose; }
  return most;
}

describe.each(ALL)("%s", (kind) => {
  it("is held until it is told to come back, costs no frames meanwhile, and then comes back eased", () => {
    const player = new BodyPlayer(); player.play(kind, 0, SCREENS[0]); player.pose(THERE + 200);
    const held = player.pose(THERE + 500)!;
    expect(player.pose(3_600_000)).toEqual(held); expect(player.shaped).toBe(true);
    expect(player.resting(LOOKS_MS), "it stops half way").toBe(false); expect(player.resting(THERE + 500), "it costs frames for good").toBe(true);
    player.settle(4_000_000);
    expect(Math.abs(player.pose(4_000_001)!.sy - held.sy)).toBeLessThan(0.05);
    expect(player.pose(4_000_000 + SHAPE_EASE_MS)).toBeNull();
  });
  it("gets there with no jump", () => { expect(worst(kind, 1)).toBeLessThan(Math.max(0.02, worst(kind, 8) * 0.5)); });
  it("is not ended by a press on it, and gives way to something it is given", () => {
    const player = new BodyPlayer(); player.play(kind, 0, SCREENS[0]); player.pose(THERE);
    player.poke(THERE + 10, 0.2, 0); expect(player.kind).toBe(kind);
    player.play("catch", THERE + 20); expect(player.kind).toBe("catch"); expect(player.shaped).toBe(false);
  });
  it("under reduced motion simply stands so", () => {
    const player = new BodyPlayer(); player.hold(true, 0); player.play(kind, 0, SCREENS[0]);
    const first = player.pose(1); expect(first).toEqual(player.pose(9_000)); expect(first!.whole).toBe(1);
    player.settle(9_001); expect(player.pose(9_002)).toBeNull();
  });
});

it.each(SCREENS)("is right for the screen it is on ($wide by $tall bodies)", (screen) => {
  const pose = (kind: Shape) => { const player = new BodyPlayer(); player.play(kind, 0, screen); player.pose(1); return player.pose(THERE + 500)!; };
  const top = (p: BodyPose) => screen.above + FOOT - p.sy * (FOOT + 0.36);
  /* the big one is cut by nothing over its head, and both its eyes are on the screen */
  expect(top(pose("grow"))).toBeGreaterThan(-0.01); expect(0.17 * pose("grow").sx).toBeLessThan(screen.wide / 2);
  expect(top(pose("stretch"))).toBeGreaterThan(0); expect(pose("melt").sx).toBeLessThan(screen.wide);
  /* wherever it stands, on a phone lying down too, it goes to the edge and one eye at least looks out from it */
  const beside = new BodyPlayer(); beside.play("peek", 0, { ...screen, right: 5 }); beside.pose(1); expect(beside.pose(THERE + 500)!.dx).toBeCloseTo(4.95, 3);
  expect(pose("peek").dx).toBeLessThan(screen.wide / 2); expect(pose("peek").dx + 0.5 * 1.7).toBeGreaterThan(screen.wide / 2);
});

it("its eyes and hands are as large as it has become, and as they were in every other move", () => {
  const player = new BodyPlayer(); player.play("shrink", 0); expect(featureScale(player.pose(THERE))).toBeCloseTo(0.26, 2);
  const caught = new BodyPlayer(); caught.play("catch", 0); expect(featureScale(caught.pose(200))).toBe(1); expect(featureScale(null)).toBe(1);
});

it("which one is chance, and never the last one again", () => {
  for (const last of ALL) for (let i = 0; i < 6; i += 1) { vi.spyOn(Math, "random").mockReturnValue(i / 6 + 0.01); expect(anyShape(last)).not.toBe(last); }
  expect(new Set(ALL.map((_, i) => { vi.spyOn(Math, "random").mockReturnValue(i / 6 + 0.01); return anyShape(); })).size).toBe(6);
});
