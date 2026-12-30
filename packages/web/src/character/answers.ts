/**
 * WHAT WAKA DOES WITH WHAT IT IS GIVEN, TOLD AND SAID (`gesture.ts` has the
 * whole of it: which move answers what, and why). A file of its own because
 * home's first screen needs none of it; importing it teaches the body.
 */
import { clamp01, smoothstep } from "../lib/num";
import { CAUGHT_MS, SEAT, along, arc, back, brush, drop, for_, learn, wave, type BodyPose, type Ink, type Move, type Pen } from "./gesture";

/** A catch's own times, in ms from the press: when it is caught, when it is
    taken in, when WAKA says so. Whole the first few times, then a second. */
export function catchTimes(picture: boolean, short: boolean) {
  const caught = short ? 320 : CAUGHT_MS;
  const taken = caught + (short ? 260 : picture ? 1300 : 760);
  return { caught, taken, says: picture ? taken + 160 : caught + 240, ends: taken + 240 };
}
/** Where a caught thing is, above the middle, the moment it is caught. */
export const CAUGHT_AT = -0.88;
/** Words of pain are not jumped for: when they reach its hands, and where. */
export const KEPT = { caught: 760, says: 1000, at: 0.2 };

const chewing: Move["at"] = (t) => {
  const side = wave(t, 1.3), beat = wave(t, 2.6);
  return { cheek: side * 0.11, skew: side * 0.03, bulge: 0.03, bulgeY: 0.12, sx: 1 + beat * 0.02, sy: 1 - beat * 0.035, lid: 0.42 };
};

learn({
  roll: for_(1500, 600, (t, { x }) => {
    const way = x > 0 ? -1 : 1, over = along(t, [0, 0], [300, 1, back], [1080, 1], [1420, 0, back]);
    const laugh = wave(t, 5) * clamp01((t - 280) / 100) * clamp01((1060 - t) / 200);
    return { rot: way * (over * 0.98 + laugh * 0.07), dx: way * over * 0.08, lift: over * 0.03 - Math.abs(laugh) * 0.04, sx: 1 + laugh * 0.02, sy: 1 - laugh * 0.03, lid: t < 1200 ? 1 : 0 };
  }),
  catch: {
    ms: (way) => catchTimes(way.picture, way.short).ends,
    still: (way) => catchTimes(way.picture, way.short).taken - 40,
    at(t, { picture, short }) {
      const { caught: c, taken } = catchTimes(picture, short);
      const eat = clamp01((t - taken) / 240);
      const heldY = picture ? along(t, [c + 120, -0.7], [taken, -0.7], [taken + 230, 0.16, drop]) : along(t, [c + 130, -0.62], [c + 340, 0.24, back]) - eat * 0.12;
      const reach = t < taken ? smoothstep((t - (c - 280)) / 220) : 1 - smoothstep((t - taken - 100) / 140);
      const wide = picture ? 0.1 + 0.12 * eat : 0.2, high = heldY + (picture ? 0.13 : 0.02) - SEAT;
      const crouch = along(t, [c - 260, 0], [c - 130, 0.1], [c - 20, -0.09], [c + 120, -0.03], [c + 170, 0.12], [c + 330, -0.02], [c + 430, 0]);
      const look = arc((t - c - 330) / (taken - c - 330));
      return { lift: along(t, [c - 130, 0], [c, -0.26, (u) => 1 - (1 - u) ** 3], [c + 140, 0, drop]), sx: 1 + crouch, sy: 1 - crouch,
        lookY: along(t, [0, 0], [150, -1], [c + 160, -1], [c + 330, picture ? -0.9 : 0.5], [taken, picture ? -0.6 : 0.5], [taken + 240, 0]),
        rot: picture && !short ? wave(t - c - 330, 1.2) * 0.05 * look : 0,
        lx: wide * reach, rx: -wide * reach, ly: high * reach, ry: high * reach,
        front: picture ? clamp01((t - taken - 30) / 60) : clamp01((t - c - 120) / 80),
        held: t < c ? 0 : 1 - drop(eat), heldY, heldS: 1 - 0.75 * smoothstep(eat), heldR: picture && !short ? wave(t - c - 330, 1.2) * -0.06 * look : 0 };
    },
  },
  keep: for_(3000, 1500, (t) => {
    const near = smoothstep((t - 1500) / 800), hold = along(t, [380, 0], [KEPT.caught, 1], [2300, 1], [2900, 0]), down = along(t, [500, 0], [1000, 1], [2400, 1], [3000, 0]);
    return { held: t < KEPT.caught ? 0 : 1 - near, heldY: KEPT.at, heldS: 1 - 0.12 * near, lx: 0.2 * hold, rx: -0.2 * hold, ly: 0.02 * hold, ry: 0.02 * hold, front: hold, lid: 0.45 * down, lookY: 0.5 * down, sy: 1 - 0.02 * down };
  }),
  chew: { ms: () => Infinity, still: () => 190, at: chewing },
  gulp: for_(380, 190, (t) => {
    const u = clamp01(t / 360), g = arc(u);
    return { bulge: g * 0.09, bulgeY: -0.08 + 0.42 * u, sx: 1 - g * 0.05, sy: 1 + g * 0.05, lid: g * 0.95 };
  }),
  offer: { ms: () => Infinity, stays: 600, still: () => 400, at: (t) => {
    const u = smoothstep(t / 300);
    return { held: u, heldY: 0.24, lx: 0.2 * u, rx: -0.2 * u, ly: 0.02 * u, ry: 0.02 * u, front: u };
  } },
  shy: for_(2300, 700, (t) => {
    const c = along(t, [0, 0], [270, 1, back], [1960, 1], [2300, 0]), rock = wave(t - 230, 1.35) * clamp01((t - 230) / 200) * clamp01((1420 - t) / 300);
    const pat = wave(t - 230, 2.7) * 0.02 * clamp01((1420 - t) / 300), away = along(t, [1330, 0], [1500, 1], [1820, 1], [2060, 0]);
    /* The hands come down as the eyes open: a hand over an open eye hid its face at a heart (2026-12-30). */
    const up = 0.115 - 0.13 * along(t, [1180, 0], [1400, 1]);
    return { lx: 0.165 * c, rx: -0.165 * c, ly: (pat - up) * c, ry: (pat - up) * c, front: clamp01(c * 3), rot: rock * 0.13, skew: rock * 0.05, dx: rock * 0.04, lift: -Math.abs(rock) * 0.02,
      sx: 1 + c * 0.05, sy: 1 - c * 0.05, lid: t > 190 && t < 1310 ? 1 : 0, lookX: away * 0.7, lookY: away * 0.25 };
  }),
  hide: for_(2700, 1000, (t) => ({
    behind: along(t, [40, 0], [470, 0.72, back], [760, 0.72], [1000, 1, back], [1960, 1], [2130, 0.72], [2330, 0.72], [2620, 0, drop]),
    sx: 1 + along(t, [0, 0], [50, 0.08], [200, -0.06], [440, 0], [2540, 0], [2610, 0.1], [2700, 0]), sy: 1 - along(t, [0, 0], [50, 0.08], [200, -0.08], [440, 0], [2540, 0], [2610, 0.1], [2700, 0]),
    lookX: along(t, [1040, 0], [1180, -0.5], [1440, -0.5], [1620, 0.5], [1840, 0.5], [1960, 0]), lookY: along(t, [980, 0], [1120, 0.35], [1950, 0.35], [2130, 0]), lid: t > 1500 && t < 1590 ? 1 : 0,
  })),
  cower: for_(2100, 500, (t) => {
    const c = along(t, [0, 0], [260, 1, back], [1700, 1], [2100, 0]), peek = along(t, [900, 0], [1080, 1], [1560, 1], [1720, 0]);
    return { lx: 0.18 * c, rx: -0.18 * c, ly: (-0.27 + peek * 0.2) * c, ry: (-0.27 + peek * 0.13) * c, front: clamp01(c * 3), sx: 1 + c * 0.09, sy: 1 - c * 0.12, lookX: peek * 0.3 };
  }),
  nod: for_(420, 0, (t) => ({ lift: arc(t / 400) * 0.02, sx: 1 + arc(t / 400) * 0.02, sy: 1 - arc(t / 400) * 0.05, lid: arc((t - 60) / 260), lookY: arc(t / 400) * 0.5 })),
  lean: { ms: () => Infinity, stays: 600, still: () => 600, at: (t) => {
    const u = along(t, [0, 0], [520, 1, back]);
    return { rot: 0.17 * u, skew: 0.06 * u, dx: -0.06 * u, lookX: -0.62 * u, lookY: 0.2 * u, rx: 0.01 * u, ry: -0.36 * u };
  } },
});

/** A hand in front of the body: rounder than a nub at its edge, with a soft
    shadow, or it is lost on a body of its own colour. One picture for all. */
let hand: HTMLCanvasElement | null = null;
const HAND_PX = 96, HAND_R = 34;
function paintHand(g: Pen, x: number, y: number, r: number, seen: number, lit: Ink, dim: Ink): void {
  if (!hand) {
    hand = document.createElement("canvas");
    hand.width = hand.height = HAND_PX;
    const pen = hand.getContext("2d");
    if (pen) {
      const at = HAND_PX / 2, light: Ink = [247, 241, 228];
      /** From one ink to another, as paint. */
      const ink = (a: Ink, b: Ink, t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(",")})`;
      const round = pen.createRadialGradient(at - HAND_R * 0.3, at - HAND_R * 0.35, HAND_R * 0.1, at, at, HAND_R);
      round.addColorStop(0, ink(lit, light, 0.75));
      round.addColorStop(0.72, ink(lit, light, 0.1));
      round.addColorStop(1, ink(lit, dim, 0.62));
      pen.shadowColor = "rgba(52, 42, 28, 0.6)"; pen.shadowBlur = 16; pen.shadowOffsetY = 5;
      pen.fillStyle = round;
      pen.beginPath(); pen.arc(at, at, HAND_R, 0, Math.PI * 2); pen.fill();
    }
  }
  const box = (HAND_PX / HAND_R) * r, was = g.globalAlpha;
  g.globalAlpha = was * seen;
  g.drawImage(hand, x - box / 2, y - box / 2, box, box);
  g.globalAlpha = was;
}
/** What it holds, where the pose says, `size` being the body's. */
function paintHeld(g: Pen, thing: HTMLCanvasElement, size: number, p: BodyPose): void {
  if (p.held <= 0.01) return;
  const w = Number(thing.dataset.wide) * size * p.heldS, h = w * thing.height / thing.width;
  g.save();
  g.globalAlpha = Math.min(1, p.held);
  g.translate(0, p.heldY * size);
  g.rotate(p.heldR);
  g.drawImage(thing, -w / 2, -h / 2, w, h);
  g.restore();
}
brush.hand = paintHand;
brush.held = paintHeld;
