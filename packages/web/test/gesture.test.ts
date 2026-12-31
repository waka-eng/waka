/**
 * WHAT WAKA'S BODY DOES BACK (founder, 2026-12-30): one move for one thing the
 * person did, one at a time, joined without a jump, and at rest after.
 *
 * Founder, 2026-11-28, of fast taps: "Connect the motions, no matter what never
 * feel like it's resetting because I'm clicking fast."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The player is pure: time is
 * passed in. The last case answers for a page and a canvas that are not there.
 */
import { describe, expect, it, vi } from "vitest";

import { BodyPlayer, GESTURE_EASE_MS, ROLL_PRESSES, type BodyPose, type Gesture } from "../src/character/gesture";
import { catchTimes } from "../src/character/answers";
import { onWakaFeels, wakaFeels } from "../src/lib/waka-feels";

const PLACED: Array<keyof BodyPose> = ["dx", "lift", "rot", "sx", "sy", "skew", "lx", "ly", "rx", "ry", "smile", "wide", "arm", "rays", "dots", "moon", "dash", "sways", "heart", "cheek", "bulge"];
const FINITE: Gesture[] = ["catch", "keep", "gulp", "poke", "roll", "me", "moved", "oh", "try", "think", "later", "no"];
const at = (pose: BodyPose | null, name: keyof BodyPose) => pose?.[name] ?? (name === "sx" || name === "sy" ? 1 : 0);
/** The most anything moved between two frames of `ms`. */
function worst(player: BodyPlayer, from: number, to: number, ms: number): number {
  let most = 0, last = player.pose(from);
  for (let now = from + ms; now <= to; now += ms) { const pose = player.pose(now); for (const name of PLACED) most = Math.max(most, Math.abs(at(pose, name) - at(last, name))); last = pose; }
  return most;
}

describe("each move", () => {
  it.each(FINITE)("%s ends at rest, by itself, with no jump on the way", (kind) => {
    const player = new BodyPlayer();
    player.play(kind, 0, { x: 0.3 });
    expect(player.pose(100)).not.toBeNull();
    /* a jump is the same size however short the frame; motion shrinks with it */
    const other = new BodyPlayer(); other.play(kind, 0, { x: 0.3 });
    expect(worst(player, 0, 4000, 1)).toBeLessThan(Math.max(0.012, worst(other, 0, 4000, 8) * 0.5));
    expect(player.pose(5000)).toBeNull(); expect(player.active(5000)).toBe(false);
  });
});

describe("a press", () => {
  it("answers in the frame it is made, on the side it was made", () => {
    for (const x of [-0.4, 0.4]) {
      const player = new BodyPlayer(); player.poke(0, x, 0);
      const pose = player.pose(80)!;
      expect(Math.sign(pose.dent)).toBe(-Math.sign(x)); expect(Math.sign(pose.dx)).toBe(-Math.sign(x)); expect(pose.lid).toBeGreaterThan(0.9);
    }
  });
  it(`rolls over at ${ROLL_PRESSES} quick ones, and not at ${ROLL_PRESSES} slow ones`, () => {
    const quick = new BodyPlayer(), slow = new BodyPlayer();
    for (let i = 0; i < ROLL_PRESSES; i += 1) { quick.poke(i * 150, 0, 0); slow.poke(i * 700, 0, 0); }
    expect(quick.kind).toBe("roll"); expect(slow.kind).toBe("poke");
  });
  it("never jumps, however fast they come", () => {
    const fine = new BodyPlayer(), coarse = new BodyPlayer();
    const run = (player: BodyPlayer, ms: number) => { let most = 0, last = player.pose(0); for (let now = 0; now < 3000; now += ms) { if (now < 480 && now % 48 === 0) player.poke(now, now % 96 ? 0.4 : -0.4, 0); const pose = player.pose(now); for (const name of PLACED) most = Math.max(most, Math.abs(at(pose, name) - at(last, name))); last = pose; } return most; };
    expect(run(fine, 1)).toBeLessThan(run(coarse, 8) * 0.5);
  });
});

describe("what it is given", () => {
  it("is chewed for exactly as long as it is read, from the moment it has it", () => {
    const player = new BodyPlayer(), { ends } = catchTimes(false, false);
    player.play("catch", 0); player.read(true, 300);
    expect(player.kind).toBe("catch");
    player.pose(ends + 1); expect(player.kind).toBe("chew");
    player.pose(60_000); expect(player.kind, "it stopped before the reading did").toBe("chew");
    player.read(false, 60_001); expect(player.kind).toBe("gulp");
    expect(player.pose(61_000)).toBeNull();
  });
  it("is only swallowed where nothing reads it, and never while it is held out", () => {
    const player = new BodyPlayer(); player.play("catch", 0); player.pose(catchTimes(false, false).ends + 1); expect(player.kind).toBe("gulp");
    const held = new BodyPlayer(); held.play("offer", 0); held.read(true, 10); held.read(false, 900);
    expect(held.kind).toBe("offer"); expect(held.pose(60_000)!.held).toBe(1); expect(held.resting(60_000), "it costs frames for good").toBe(true);
  });
});

it("under reduced motion it is one still pose, then rest", () => {
  const player = new BodyPlayer(); player.hold(true, 0);
  for (const kind of FINITE) {
    player.play(kind, 0);
    expect(player.pose(30), kind).toEqual(player.pose(200)); expect(player.pose(30), kind).not.toBeNull();
    player.settle(210); expect(player.pose(211)).toBeNull();
  }
});

it("stops from wherever it is, eased", () => {
  const player = new BodyPlayer(); player.play("moved", 0); const mid = player.pose(700)!;
  player.settle(700);
  expect(Math.abs(player.pose(701)!.lx - mid.lx)).toBeLessThan(0.01); expect(player.pose(700 + GESTURE_EASE_MS)).toBeNull();
});

it("one feeling is answered once, by the WAKA in front", () => {
  const home = vi.fn(), page = vi.fn(), leaveHome = onWakaFeels(home), leavePage = onWakaFeels(page);
  wakaFeels("no"); expect(page).toHaveBeenCalledWith("no"); expect(home).not.toHaveBeenCalled();
  leavePage(); wakaFeels("me"); expect(home).toHaveBeenCalledWith("me");
  leaveHome(); expect(() => wakaFeels("later")).not.toThrow();
});

/* 2026-12-30: it leans in while they talk, and is still while they are silent. */
it('leaning in, it is still until a word comes, dips once, and is still again', () => {
  const body = new BodyPlayer();
  body.play('lean', 0);
  const silent = body.pose(1_000);
  for (const at of [1_500, 4_000, 20_000]) expect(body.pose(at)).toEqual(silent);
  body.hear(20_000);
  expect(body.pose(20_200)).not.toEqual(silent);
  for (const at of [21_000, 25_000, 60_000]) expect(body.pose(at)).toEqual(silent);
});

/* Words of pain (2026-12-30): held, with nothing glad in it. */
it('keeps words of pain without a jump, a full cheek or a swallow, even while something is read', () => {
  const body = new BodyPlayer(); body.play('keep', 0);
  for (let at = 0; at < 4_000; at += 20) { const pose = body.pose(at); expect(pose?.lift ?? 0).toBeCloseTo(0, 5); expect(pose?.cheek ?? 0).toBe(0); expect(pose?.bulge ?? 0).toBe(0); }
  expect(body.kind).toBeNull();
});

it('stopped inside a press, it goes on from exactly where it was', () => {
  const body = new BodyPlayer(); body.play('moved', 0); body.pose(600); body.poke(601, 0.2, 0); const before = body.pose(620)!;
  body.settle(620); const after = body.pose(620)!;
  for (const name of PLACED) expect(at(after, name), name).toBeCloseTo(at(before, name), 6);
});
