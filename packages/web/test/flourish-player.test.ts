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
 * passed in, and chance is a generator handed to its constructor, so there is
 * no clock, DOM or module to stand in for.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  FLOURISH_LAYERS, FLOURISH_MS, FLOURISH_SETTLE_MS, FLOURISHES, FlourishPlayer, flourishPose, poseTransform,
  type Flourish, type FlourishPose,
} from "../src/character/flourish";

const SIZE = 96;
const LONGEST = Math.max(...Object.values(FLOURISH_MS));
const REST: FlourishPose = { lift: 0, dx: 0, rot: 0, sq: 0, sx: 1, sy: 1 };

/** Seeded, so a run is the same run every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** Chance that picks exactly `seq`, in order (no two the same running). */
function forcing(seq: Flourish[]): () => number {
  let i = 0;
  let last: Flourish | null = null;
  return () => {
    const want = seq[i++ % seq.length]!;
    const choices = FLOURISHES.filter((kind) => kind !== last);
    last = want;
    return (choices.indexOf(want) + 0.5) / choices.length;
  };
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

/** Frames of a player tapped at each of `taps` (ms), every `frame` ms, until well after the last move. */
function play(player: FlourishPlayer, taps: number[], frame: number): FlourishPose[] {
  const frames: FlourishPose[] = [];
  const queue = [...taps];
  const end = Math.max(...taps) + LONGEST * 3 + 200;
  for (let now = 0; now <= end; now += frame) {
    while (queue.length && queue[0]! <= now) player.play(queue.shift()!);
    frames.push(player.pose(now, SIZE) ?? REST);
  }
  return frames;
}

const worstStep = (frames: FlourishPose[]) => {
  let worst = 0;
  for (let i = 1; i < frames.length; i += 1) worst = Math.max(worst, jump(frames[i - 1]!, frames[i]!));
  return worst;
};

describe("FlourishPlayer", () => {
  it("never plays the same move twice running", () => {
    const player = new FlourishPlayer(seeded(7));
    let last: Flourish | null = null;
    for (let i = 0; i < 200; i += 1) {
      const kind = player.play(i * 400);
      if (!kind) continue;
      expect(kind).not.toBe(last);
      last = kind;
    }
  });

  it("is at rest before a tap and exactly at rest after the move ends", () => {
    const player = new FlourishPlayer(seeded(1));
    expect(player.pose(0, SIZE)).toBeNull();
    const kind = player.play(100)!;
    expect(player.pose(100 + FLOURISH_MS[kind] / 2, SIZE)).not.toBeNull();
    expect(player.pose(100 + FLOURISH_MS[kind], SIZE)).toBeNull();
    expect(player.active(100 + FLOURISH_MS[kind])).toBe(false);
  });

  it("keeps ten taps 50ms apart (and faster, and slower) continuous, and settles exactly to rest", () => {
    /* The fastest one move alone ever goes in a 60fps frame. */
    const natural = Math.max(...FLOURISHES.map((kind) => {
      let worst = 0;
      for (let at = 0; at < FLOURISH_MS[kind]; at += 1) {
        worst = Math.max(worst, jump(flourishPose(kind, at / FLOURISH_MS[kind], SIZE), flourishPose(kind, (at + 16) / FLOURISH_MS[kind], SIZE)));
      }
      return worst;
    }));
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const gap of [50, 20, 90, 140]) {
        const taps = Array.from({ length: 10 }, (_, i) => 200 + i * gap);
        /* CONTINUOUS MEANS IT SHRINKS WITH THE FRAME. A reset is the same
           size of jump at any frame rate; motion is about a quarter the
           size in a quarter the time (under half, allowing the float's
           soft start). */
        const at4 = play(new FlourishPlayer(seeded(seed)), taps, 4);
        const at1 = play(new FlourishPlayer(seeded(seed)), taps, 1);
        expect(worstStep(at1)).toBeLessThan(worstStep(at4) * 0.5);
        /* and at 60fps, no faster than the live moves going at once */
        const at16 = play(new FlourishPlayer(seeded(seed)), taps, 16);
        expect(worstStep(at16)).toBeLessThanOrEqual(natural * FLOURISH_LAYERS);
        for (const frames of [at16, at4, at1]) expect(frames.at(-1)).toEqual(REST);
      }
    }
  });

  it("lets an interrupted leap land at its own pace, never faster", () => {
    /* A hop, tapped at its peak with a move that does not lift (jelly). */
    const player = new FlourishPlayer(forcing(["hop", "jelly"]));
    player.play(0);
    const peak = FLOURISH_MS.hop * 0.4;
    for (let now = 0; now < FLOURISH_MS.hop; now += 8) {
      if (now >= peak && player.last === "hop") player.play(now);
      const alone = flourishPose("hop", now / FLOURISH_MS.hop, SIZE).lift;
      expect(player.pose(now, SIZE)?.lift ?? 0).toBeCloseTo(alone, 9);
    }
  });

  it("never turns back when turns overlap, however fast the taps", () => {
    for (const gap of [40, 90, 200, 400]) {
      const player = new FlourishPlayer(forcing(["twirl", "backflip"]));
      const taps = Array.from({ length: 8 }, (_, i) => i * gap);
      let prev: number | null = null;
      let way = 0;
      const queue = [...taps];
      for (let now = 0; now < taps.at(-1)! + LONGEST * 3; now += 4) {
        while (queue.length && queue[0]! <= now) player.play(queue.shift()!);
        const rot = player.pose(now, SIZE)?.rot ?? 0;
        if (prev !== null) {
          /* a whole turn ending reads 2π → 0, the same body: compare mod a turn */
          const step = Math.atan2(Math.sin(rot - prev), Math.cos(rot - prev));
          if (Math.abs(step) > 1e-6) {
            if (way === 0) way = Math.sign(step);
            expect(Math.sign(step)).toBe(way);
          }
        }
        prev = rot;
      }
      expect(way).not.toBe(0);
    }
  });

  it(`holds at most ${FLOURISH_LAYERS} moves; one more waits for the oldest to finish, uncut`, () => {
    const player = new FlourishPlayer(forcing(["float", "dance", "stretch", "hop"]));
    expect(player.play(0)).toBe("float");
    expect(player.play(10)).toBe("dance");
    expect(player.play(20)).toBe("stretch");
    expect(player.play(30)).toBeNull();
    expect(player.play(40)).toBeNull();
    /* the oldest plays to its own end: the waiting one begins only then */
    const alone = (now: number) =>
      flourishPose("float", now / FLOURISH_MS.float, SIZE).lift + flourishPose("dance", (now - 10) / FLOURISH_MS.dance, SIZE).lift +
      flourishPose("stretch", (now - 20) / FLOURISH_MS.stretch, SIZE).lift;
    expect(player.pose(FLOURISH_MS.stretch, SIZE)!.lift).toBeCloseTo(alone(FLOURISH_MS.stretch), 9);
    expect(player.last).toBe("stretch");
    player.pose(FLOURISH_MS.float + 1, SIZE);
    expect(player.last).toBe("hop");
  });

  it("settles from wherever it is, smoothly, never to rest in one frame", () => {
    const at = FLOURISH_MS.backflip * 0.5;
    const frames = (step: number) => {
      const player = new FlourishPlayer(forcing(["backflip"]));
      player.play(0);
      const out: FlourishPose[] = [player.pose(at, SIZE)!];
      player.settle(at, SIZE);
      for (let now = at; now < at + FLOURISH_SETTLE_MS + 32; now += step) out.push(player.pose(now, SIZE) ?? REST);
      return { out, player };
    };
    const { out, player } = frames(16);
    /* the frame of the settle is the frame before it */
    expect(jump(out[0]!, out[1]!)).toBeLessThan(1e-9);
    expect(out.at(-1)).toEqual(REST);
    expect(player.pose(at + FLOURISH_SETTLE_MS + 32, SIZE)).toBeNull();
    /* eased, not dropped: the steps shrink with the frame */
    expect(worstStep(frames(4).out)).toBeLessThan(worstStep(out) * 0.3);
  });

  it("settles a turn the short way to its nearest whole turn, never more than half way round", () => {
    for (const kind of ["twirl", "backflip"] as const) {
      for (const at of [0.05, 0.5, 0.95]) {
        const player = new FlourishPlayer(forcing([kind]));
        player.play(0);
        const now = FLOURISH_MS[kind] * at;
        const start = player.pose(now, SIZE)!.rot;
        player.settle(now, SIZE);
        /* follow the turn frame by frame, unwrapped, and add up how far it goes */
        let travelled = 0;
        let prev = start;
        for (let t = now + 4; t <= now + FLOURISH_SETTLE_MS + 8; t += 4) {
          const rot = player.pose(t, SIZE)?.rot ?? 0;
          travelled += Math.atan2(Math.sin(rot - prev), Math.cos(rot - prev));
          prev = rot;
        }
        expect(Math.abs(travelled)).toBeLessThanOrEqual(Math.PI + 1e-6);
        /* and it lands on a whole turn: rest */
        expect(Math.abs(Math.atan2(Math.sin(start + travelled), Math.cos(start + travelled)))).toBeLessThan(1e-6);
      }
    }
    /* a twirl just begun eases back; one mostly done finishes forward */
    const way = (at: number) => {
      const player = new FlourishPlayer(forcing(["twirl"]));
      player.play(0);
      const now = FLOURISH_MS.twirl * at;
      const r0 = player.pose(now, SIZE)!.rot;
      player.settle(now, SIZE);
      return Math.sign(Math.atan2(Math.sin(player.pose(now + 16, SIZE)!.rot - r0), Math.cos(player.pose(now + 16, SIZE)!.rot - r0)));
    };
    expect(way(0.05)).toBe(-1);
    expect(way(0.95)).toBe(1);
  });

  it("starts a turn during a settle the way the settle is turning", () => {
    /* a twirl most of the way round settles forward (+); a backflip begun
       then would turn the other way, so it is mirrored to agree */
    const player = new FlourishPlayer(forcing(["twirl", "backflip"]));
    player.play(0);
    const at = FLOURISH_MS.twirl * 0.9;
    player.settle(at, SIZE);
    expect(player.play(at + 8)).toBe("backflip");
    let prev = player.pose(at + 8, SIZE)!.rot;
    for (let t = at + 12; t < at + FLOURISH_SETTLE_MS; t += 4) {
      const rot = player.pose(t, SIZE)!.rot;
      expect(Math.atan2(Math.sin(rot - prev), Math.cos(rot - prev))).toBeGreaterThanOrEqual(-1e-9);
      prev = rot;
    }
  });

  it("does nothing when settled idle: the player keeps the move it played last", () => {
    const player = new FlourishPlayer(forcing(["hop", "twirl"]));
    player.play(0);
    player.settle(FLOURISH_MS.hop + 10, SIZE);
    expect(player.last).toBe("hop");
    expect(player.active(FLOURISH_MS.hop + 10)).toBe(false);
    expect(player.play(FLOURISH_MS.hop + 20)).toBe("twirl");
  });

  it("writes the pose the way the world draws it: moved, turned, then scaled about the body's centre", () => {
    expect(poseTransform({ lift: -10, dx: 4, rot: 0.5, sq: 0.1, sx: 1.2, sy: 0.9 }))
      .toBe(`translate(4px, -10px) rotate(0.5rad) scale(${1.2 * 1.1}, ${0.9 * 0.9})`);
  });

  it("is what the world's creature plays through, so the rule has one home", () => {
    const loop = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/canvas/simulation.ts"), "utf8");
    expect(loop).toContain("new FlourishPlayer()");
    expect(loop).toContain("companion.flourishes.play(performance.now())");
    expect(loop).toContain("companion.flourishes.settle(movesAt, companion.size)");
    /* one clock: every call to the player reads performance.now(), never a frame's timestamp */
    expect(loop).not.toMatch(/flourishes\.(?:play|pose|settle|active)\(now\b/);
    expect(loop).not.toMatch(/flourishAt|nextFlourish\(/);
  });
});
