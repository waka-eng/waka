/**
 * THE WALK HOME SETTLES INTO THE WORLD (founder, 2026-11-28: "After the
 * character comes from principal back to home It does the motion and then
 * when it goes to the normal state the transition is super abrupt and not
 * natural").
 *
 * Two hand overs carry the creature from one drawing to another: the walk's
 * canvas to the world's (home) and to the page's (Principles). Each must end
 * the move without a jolt, and the receiving drawing must start from the
 * pose the walk ended on, not from wherever its own idle had got to.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. The moves, the walk's beats
 * and the settle are pure functions of time; the world and the page are
 * read as source, as `walk.test.tsx` reads the crossing, because what is
 * asserted is which numbers the drawing multiplies by the settle.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { FLOURISHES, FLOURISH_MS, FlourishPlayer, flourishPose } from "../src/character/flourish";
import { SETTLE_IN_MS, WALK_MS, settleIn, walkBeat } from "../src/character/walk";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(HERE, "../src", path), "utf8");

const SIZE = 120;
const FRAME_MS = 1000 / 60;
const REST = { lift: 0, dx: 0, rot: 0, sq: 0, sx: 1, sy: 1 };
/* A turn by a whole circle is no turn: the twirl and the backflip end at 2π. */
const turnGap = (a: number, b: number) => {
  const d = (((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return Math.abs(d);
};

describe("every move comes to rest without a jolt", () => {
  it.each(FLOURISHES)("%s changes little in each of its last frames", (kind) => {
    const ms = FLOURISH_MS[kind];
    /* the last three frames, and the step from the last of them to rest */
    for (let f = 3; f >= 1; f -= 1) {
      const a = flourishPose(kind, 1 - (f * FRAME_MS) / ms, SIZE);
      const b = f === 1 ? REST : flourishPose(kind, 1 - ((f - 1) * FRAME_MS) / ms, SIZE);
      expect(Math.abs(a.lift - b.lift), `${kind} lift, frame -${f}`).toBeLessThanOrEqual(SIZE * 0.035);
      expect(Math.abs(a.dx - b.dx), `${kind} dx, frame -${f}`).toBeLessThanOrEqual(SIZE * 0.035);
      expect(turnGap(a.rot, b.rot), `${kind} rot, frame -${f}`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(a.sq - b.sq), `${kind} squash, frame -${f}`).toBeLessThanOrEqual(0.04);
      expect(Math.abs(a.sx - b.sx), `${kind} width, frame -${f}`).toBeLessThanOrEqual(0.04);
      expect(Math.abs(a.sy - b.sy), `${kind} height, frame -${f}`).toBeLessThanOrEqual(0.04);
    }
  });

  it("the float sinks back gently instead of dropping its last pixels in one frame", () => {
    const ms = FLOURISH_MS.float;
    const last = flourishPose("float", 1 - FRAME_MS / ms, SIZE);
    /* it was 5.8px at 120 (pow(arc, 0.6) has an infinite slope at the end) */
    expect(Math.abs(last.lift)).toBeLessThan(1);
    /* and it still floats: a third of a body up at the top */
    expect(flourishPose("float", 0.5, SIZE).lift).toBeLessThan(-SIZE * 0.29);
  });
});

describe("the walk's last frame is the world's rest pose", () => {
  it("turned back to face you, nothing lifted, leaned or mid-step", () => {
    for (const dir of [1, -1] as const) {
      for (const after of [0, 1, 400]) {
        const beat = walkBeat(WALK_MS + after, dir, SIZE);
        expect(Math.abs(beat.yaw)).toBe(0);
        expect(beat.bob).toBe(0);
        expect(beat.stride).toBe(0);
        expect(Math.abs(beat.lean)).toBe(0);
        expect(beat.land).toBe(0);
      }
    }
    for (const kind of FLOURISHES) expect(flourishPose(kind, 1, SIZE)).toEqual(REST);
  });

  it("plays its arrival move through the shared player, which hands back nothing once the move is done", () => {
    const crossing = read("components/CrossingCompanion.tsx");
    expect(crossing).toMatch(/new FlourishPlayer\(\)/);
    expect(crossing).toMatch(/moves\.play\(start \+ arriveAt\)/);
    expect(crossing).toMatch(/moves\.pose\(start \+ t, size\)/);
    /* drawn the world's way: about the body's centre, squash included */
    expect(crossing).toMatch(/\$\{poseTransform\(pose\)\} scale\(\$\{at\.size \/ size\}\)/);
    expect(crossing).not.toMatch(/pose\?\.sq/);
    /* the walk ends at `moveEnd`, where the player is already at rest */
    const player = new FlourishPlayer(() => 0.5);
    const kind = player.play(1000);
    expect(player.pose(1000 + FLOURISH_MS[kind], SIZE)).toBeNull();
  });

  it("arrives at that pose smoothly", () => {
    for (const dir of [1, -1] as const) {
      for (let f = 2; f >= 1; f -= 1) {
        const a = walkBeat(WALK_MS - f * FRAME_MS, dir, SIZE);
        const b = walkBeat(WALK_MS - (f - 1) * FRAME_MS, dir, SIZE);
        expect(Math.abs(a.yaw - b.yaw)).toBeLessThan(0.05);
        expect(Math.abs(a.lean - b.lean)).toBeLessThan(0.01);
        expect(Math.abs(a.bob - b.bob)).toBeLessThan(SIZE * 0.035);
      }
    }
  });
});

describe("the world takes the creature back at rest and lets its idle return", () => {
  it("is none of the idle at the hand over and all of it after SETTLE_IN_MS, without a jolt", () => {
    expect(settleIn(0)).toBe(0);
    expect(settleIn(-5)).toBe(0);
    expect(settleIn(SETTLE_IN_MS)).toBe(1);
    expect(settleIn(SETTLE_IN_MS * 3)).toBe(1);
    /* still at both ends: the first and last frames move it almost nothing */
    expect(settleIn(FRAME_MS)).toBeLessThan(0.01);
    expect(1 - settleIn(SETTLE_IN_MS - FRAME_MS)).toBeLessThan(0.01);
    let last = 0;
    for (let ms = 0; ms <= SETTLE_IN_MS; ms += FRAME_MS) {
      const now = settleIn(ms);
      expect(now).toBeGreaterThanOrEqual(last);
      /* no frame carries more than a tenth of the change */
      expect(now - last).toBeLessThan(0.1);
      last = now;
    }
    /* short enough to read as settling, long enough to be seen */
    expect(SETTLE_IN_MS).toBeGreaterThanOrEqual(250);
    expect(SETTLE_IN_MS).toBeLessThanOrEqual(400);
  });

  it("scales every idle term the world adds to the rest pose by the settle", () => {
    const sim = read("canvas/simulation.ts");
    expect(sim).toMatch(/settleIn\(performance\.now\(\) - companion\.settleAt\)/);
    /* the hover bob, which `creatureAt` does not report */
    expect(sim).toMatch(/Math\.sin\(companion\.bobPh\) \* 4 \* stir\.amp \* settle/);
    /* the breath's squash, the climb's stretch and the gather */
    expect(sim).toMatch(/companion\.ant\) \* settle \+/);
    /* the lean */
    expect(sim).toMatch(/thinkLean\) \* settle;/);
    /* the aura and what comes off it */
    expect(sim).toMatch(/lerp\(0\.1, 0\.55, lit\) \* \(0\.55 - i \* 0\.08\) \* strength/);
    expect(sim).toMatch(/paintAura\(charSX, cyC, settle\)/);
    expect(sim).toMatch(/upA\[i\] \* 0\.5 \* settle/);
    /* its own light: fully lit, the way the walk drew it, down to its tier */
    expect(sim).toMatch(/const shownLit = lerp\(1, bodyLit, settle\)/);
    expect(sim).toMatch(/lerp\(NUB_R_DIM, NUB_R_LIT, shownLit\)/);
    expect(sim).toMatch(/wear\.body\[BODY_TIERS - 1\]/);
    /* the gaze and the blink */
    expect(sim).toMatch(/const gazeX = companion\.eyeX \* settle/);
    expect(sim).toMatch(/const blinkNow = companion\.blink \* settle/);
    expect(sim).not.toMatch(/1 - companion\.blink\)/);
  });

  it("is asked for when the walk home ends, and only then", () => {
    const home = read("pages/Home.tsx");
    /* only for the walk being let go (by name), and only the walk home */
    expect(home).toMatch(/onCrossed=\{\(crossed\) => \{ if \(crossed && crossed === principlesCrossing && crossed\.going === 'out'\) simApiRef\.current\?\.settleIn\(\);/);
  });
});

describe("the page takes the creature over at rest too", () => {
  it("holds the waiting ground's breath while the walk is out, and brings its light up over the same settle", () => {
    const css = read("styles/claims.css");
    const held = css.match(/\.waka-page--crossing \[data-crossing-target\] \{[^}]*\}/)?.[0] ?? "";
    expect(held).toMatch(/animation: none/);
    expect(css).toMatch(/@property --waka-companion-reach \{[^}]*initial-value: 1;/);
    expect(css).toMatch(new RegExp(`\\.waka-page--crossed \\[data-crossing-target\\] \\.waka-companion \\{\\s*animation: waka-cross-light-in ${SETTLE_IN_MS}ms`));
    const overlay = read("components/PrinciplesOverlay.tsx");
    expect(overlay).toMatch(/!walking && walk\?\.going === "in" \? " waka-page--crossed"/);
  });
});

/* The start of each walk is the end of another drawing: the glow it wore
   must go down the same curve, never switch off in the frame the body goes. */
describe("the glow fades as a walk takes the body, both ways", () => {
  it("into Principles: the world keeps painting the glow alone and lets it go over the settle", () => {
    const sim = read("canvas/simulation.ts");
    expect(sim).toMatch(/settleOut: \(\) => \{\s*if \(view\.reduced\) return;\s*companion\.leaveAt = performance\.now\(\);/);
    expect(sim).toMatch(/const leaving = companion\.leaveAt > 0 \? settleIn\(performance\.now\(\) - companion\.leaveAt\) : 1;/);
    /* drawn only while the body is aside, at the spot the walk draws it */
    expect(sim).toMatch(/if \(asideRef\.current && leaving < 1 [^{]*\{\s*paintAura\([^;]*companion\.y \+ companion\.lift \+ companion\.asideNow, 1 - leaving\)/);
    /* one aura drawing for both, and a covered world keeps its frames until the glow is gone */
    expect(sim.match(/wear\.aura\[i\]/g)?.length).toBe(1);
    expect(sim).toMatch(/paintAura\(charSX, cyC, settle\)/);
    expect(sim).toMatch(/covered && resting\(\) && gesture\.snapAt <= 0 && companion\.leaveAt <= 0/);
    const home = read("pages/Home.tsx");
    expect(home).toMatch(/const walkingIn = principlesCrossing\?\.going === 'in';\s*useLayoutEffect\(\(\) => \{ if \(walkingIn\) simApiRef\.current\?\.settleOut\(\); \}, \[walkingIn\]\);/);
  });

  it("home from Principles: the page creature's body is hidden but its glow fades over the settle", () => {
    const css = read("styles/claims.css");
    expect(css).toMatch(/\.waka-page--crossing-out \[data-crossing-target\] \{\s*visibility: visible;/);
    expect(css).toMatch(/\.waka-page--crossing-out \[data-crossing-target\] \.waka-companion-body \{\s*visibility: hidden;/);
    expect(css).toMatch(new RegExp(`\\.waka-page--crossing-out \\[data-crossing-target\\] \\.waka-companion \\{\\s*animation: waka-cross-light-out ${SETTLE_IN_MS}ms`));
    expect(css).toMatch(/@keyframes waka-cross-light-out \{\s*to \{ --waka-companion-reach: 0; \}/);
  });
});
