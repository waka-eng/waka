/**
 * WHAT WAKA DOES WITH WHAT IT IS GIVEN, TOLD AND SAID (`gesture.ts` has the
 * whole of it: which move answers what, and why). A file of its own because
 * home's first screen needs none of it; importing it teaches the body.
 */
import { clamp01, smoothstep, radius } from "../lib/num";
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

/** Down a little first, there past its place and back to it, and home at the end of `ms`. */
const comes = (t: number, ms: number) => along(t, [0, 0], [70, -0.05], [340, 1, back], [ms - 330, 1], [ms, 0]);
/** On in a tenth of a second and off in two. */
const during = (t: number, from: number, to: number) => clamp01((t - from) / 110) * clamp01((to - t) / 200);
/** Shut by `lid`, and bent as they close. */
const eyes = (smile: number, lid: number): Partial<BodyPose> => ({ lid, smile: smile * clamp01(lid * 2) });
const HOLDS = (c: number): Partial<BodyPose> => ({ lx: 0.2 * c, rx: -0.2 * c, ly: 0.03 * c, ry: 0.03 * c, front: clamp01(c * 3) });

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
  /* ═══ THE SEVEN ANSWERS (founder, 2026-12-31: "depending on the reaction user selects, the character should react
     similarily"). Each comes to the pose of the face they pressed (`components/Face`) in a third of a second, is alive in it,
     and goes home by itself. A no is as welcome as a yes: it shakes its head with its eyes shut, and is not hurt. */
  me: for_(1450, 700, (t) => {
    const c = comes(t, 1450), hello = wave(t - 330, 2.3) * during(t, 330, 1130);
    return { rot: -0.1 * c + hello * 0.02, lift: -0.03 * arc((t - 60) / 300), rx: (0.11 + hello * 0.045) * c, ry: -0.5 * c, arm: smoothstep(c * 2), ...eyes(1, during(t, 90, 1330)) };
  }),
  moved: for_(1600, 700, (t) => {
    const c = comes(t, 1600), rock = wave(t - 300, 1.25) * during(t, 300, 1350);
    return { ...HOLDS(c), heart: smoothstep(c * 1.6), rot: rock * 0.08, dx: rock * 0.02, sx: 1 + 0.04 * c, sy: 1 - 0.03 * c, ...eyes(1, during(t, 90, 1470)) };
  }),
  oh: for_(1300, 420, (t) => {
    const c = comes(t, 1300), crouch = along(t, [0, 0], [90, 0.13], [200, -0.1], [420, -0.08], [500, 0.12], [640, -0.03], [760, 0]);
    return { lift: -0.07 * arc((t - 90) / 410), sx: 1 + crouch, sy: 1 - crouch, wide: 0.75 * c, lookY: -0.12 * c, lx: -0.06 * c, rx: 0.06 * c, ly: -0.15 * c, ry: -0.15 * c, rays: during(t, 130, 980) };
  }),
  try: for_(1400, 640, (t) => {
    const c = comes(t, 1400), run = wave(t - 260, 2.6) * during(t, 260, 1150);
    return { rot: 0.07 * c, skew: 0.2 * c, dx: 0.03 * c, lift: -0.035 * Math.abs(run), lookX: 0.22 * c, wide: 0.2 * c, lx: 0.02 * c, ly: (-0.06 + run * 0.07) * c, rx: 0.05 * c, ry: (-0.02 - run * 0.07) * c, dash: during(t, 180, 1180) };
  }),
  think: for_(1700, 900, (t) => {
    const c = comes(t, 1700), sway = wave(t - 300, 0.7) * during(t, 300, 1450);
    return { rot: -0.13 * c + sway * 0.03, sx: 1 + 0.09 * c, sy: 1 + 0.03 * c, wide: 0.3 * c, lookX: 0.4 * c, lookY: -0.85 * c, rx: -0.3 * c, ry: 0.03 * c, front: clamp01(c * 3), dots: during(t, 260, 1450) };
  }),
  later: for_(1800, 1000, (t) => {
    const down = along(t, [0, 0], [330, 0.55], [560, 0.45], [900, 1], [1460, 1], [1800, 0]);
    return { sx: 1 + 0.1 * down, sy: 1 - 0.14 * down, lx: -0.04 * down, rx: 0.04 * down, lookY: 0.4 * down, ...eyes(-1, along(t, [0, 0], [200, 0.55], [400, 0.4], [640, 1], [1520, 1], [1700, 0])), moon: during(t, 300, 1560) };
  }),
  no: for_(1450, 420, (t) => {
    const c = comes(t, 1450), shake = wave(t - 200, 1.9) * during(t, 200, 1180);
    return { lookX: (shake * 0.62 - 0.1) * c, rot: shake * 0.04, rx: (-0.05 - shake * 0.05) * c, ry: -0.09 * c, front: clamp01(c * 3), ...eyes(-1, during(t, 60, 1330)), sways: during(t, 200, 1180) };
  }),
  lean: { ms: () => Infinity, stays: 600, still: () => 600, at: (t) => {
    const u = along(t, [0, 0], [520, 1, back]);
    return { rot: 0.17 * u, skew: 0.06 * u, dx: -0.06 * u, lookX: -0.62 * u, lookY: 0.2 * u, rx: 0.01 * u, ry: -0.36 * u };
  } },
}, { smile: 0, wide: 0, arm: 0, rays: 0, dots: 0, moon: 0, dash: 0, sways: 0, heart: 0 });

/** A hand in front of the body: rounder than a nub at its edge, with a soft
    shadow, or it is lost on a body of its own colour. One picture for all. */
let hand: HTMLCanvasElement | null = null;
/** A hand in front: `raster`'s at full light, a little rounder. In its own numbers, because naming that file here would cut
    it out of the one the first screen loads whole (`HELLO_BUDGET`); `waka-becomes-it.test.tsx` holds the two together. */
export const NEAR = { r: 0.112, lit: [214, 209, 197] as Ink, dim: [166, 163, 156] as Ink };
const HAND_PX = 96, HAND_R = 34;
function paintHand(g: Pen, x: number, y: number, rests: number, size: number, p: BodyPose): void {
  if (p.arm) paintArm(g, x, y, size, p.arm);
  if (!p.front) return;
  const seen = p.front, r = rests + (NEAR.r * size - rests) * seen, { lit, dim } = NEAR;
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
const LIGHT = "#fbf4e6", SOFT = "rgba(52, 42, 28, 0.55)", INK = "#2b2822";
/** Round-ended lines, in units of the body. */
function strokes(g: Pen, size: number, wide: number, ...lines: number[][]): void {
  g.lineCap = "round"; g.lineWidth = wide * size;
  g.beginPath();
  for (const [ax, ay, bx, by] of lines) { g.moveTo(ax! * size, ay! * size); g.lineTo(bx! * size, by! * size); }
  g.stroke();
}
/** The heart, about its middle, in units of its own half width. */
function heartPath(g: Pen): void {
  g.beginPath(); g.moveTo(0, 0.82);
  g.bezierCurveTo(-0.65, 0.38, -1, 0.03, -1, -0.4); g.bezierCurveTo(-1, -0.98, -0.27, -1.1, 0, -0.65);
  g.bezierCurveTo(0.27, -1.1, 1, -0.98, 1, -0.4); g.bezierCurveTo(1, 0.03, 0.65, 0.38, 0, 0.82);
  g.closePath();
}
/** The small light beside each answer, where it is beside its face; none is as high as the bubble over it (MEASURED at
    390x664: that begins 0.6 of a body over its middle, and stands in front). */
function paintSigns(g: Pen, size: number, p: BodyPose): void {
  const { rays = 0, dash = 0, sways = 0, dots = 0, moon = 0, heart = 0 } = p;
  if (!(rays || dash || sways || dots || moon || heart)) return;
  const was = g.globalAlpha;
  g.save(); g.fillStyle = g.strokeStyle = LIGHT;
  if (rays > 0.01) { g.globalAlpha = was * rays; const from = 0.42 + 0.03 * rays, to = from + 0.085 * rays; strokes(g, size, 0.05, ...[-0.72, 0, 0.72].map(a => [Math.sin(a) * from, -Math.cos(a) * from, Math.sin(a) * to, -Math.cos(a) * to])); }
  if (dash > 0.01) { g.globalAlpha = was * dash; strokes(g, size, 0.05, ...[[-0.6, -0.24], [-0.68, -0.05], [-0.7, 0.36]].map(([x, y]) => [x! - 0.17 * dash, y!, x!, y!])); }
  if (sways > 0.01) { g.globalAlpha = was * sways; g.lineCap = "round"; g.lineWidth = 0.05 * size; for (const side of [-1, 1]) { g.beginPath(); g.arc(0, -0.06 * size, radius(0.56 * size), side < 0 ? Math.PI - 0.1 : -0.42, side < 0 ? Math.PI + 0.42 : 0.1); g.stroke(); } }
  if (dots > 0.01) for (const [x, y, r, late] of [[0.51, -0.25, 0.05, 0], [0.67, -0.35, 0.078, 0.4]] as const) { const u = smoothstep(clamp01((dots - late) / (1 - late))); g.globalAlpha = was * u; g.beginPath(); g.arc(x * size, y * size, radius(r * size * u), 0, Math.PI * 2); g.fill(); }
  if (moon > 0.01) { const r = radius(0.17 * size); g.globalAlpha = was * moon; g.translate(0.5 * size, (-0.32 - 0.05 * moon) * size); g.beginPath(); g.arc(0, 0, r, 0.3, 4.63); g.arc(r * 0.62, -r * 0.5, r * 0.86, -2.53, 1.17, true); g.closePath(); g.fill(); }
  if (heart > 0.01) { g.globalAlpha = was * heart; g.translate(0, 0.2 * size); g.scale(0.17 * size * heart, 0.17 * size * heart); g.shadowColor = SOFT; g.shadowBlur = 7; heartPath(g); g.fill(); }
  g.restore();
}
/** An arm to a raised hand, behind the body. It swells from the body to the hand, which is its end: one soft
    thing, and no ball on a stick. */
function paintArm(g: Pen, x: number, y: number, size: number, seen: number): void {
  const ax = Math.sign(x) * 0.25 * size, ay = 0.02 * size;
  if (y > ay) return;
  const thin = 0.075 * size, round = radius(NEAR.r * size), at = Math.atan2(y - ay, x - ax), u = Math.sin(at), v = -Math.cos(at), end = at + Math.PI / 2, was = g.globalAlpha, as = g.fillStyle;
  const ink = g.createLinearGradient(ax, ay, x, y);
  ink.addColorStop(0, "#c9c1b1"); ink.addColorStop(1, "#e4dccd");
  g.globalAlpha = was * seen; g.fillStyle = ink;
  g.beginPath(); g.moveTo(ax + u * thin, ay + v * thin); g.lineTo(x + u * round, y + v * round);
  g.arc(x, y, round, end - Math.PI, end); g.lineTo(ax - u * thin, ay - v * thin); g.closePath(); g.fill();
  g.globalAlpha = was; g.fillStyle = as;
}
function paintLid(g: Pen, x: number, y: number, size: number, facing: number, p: BodyPose): boolean {
  if (!p.smile || p.lid <= 0.6 || facing < 0.3) return false;
  const wide = 0.125 * size * Math.max(facing, 0.4), rise = p.smile * wide * 0.62;
  g.strokeStyle = INK; g.lineCap = "round"; g.lineWidth = wide * 0.27;
  g.beginPath(); g.moveTo(x - wide / 2, y + rise * 0.42); g.quadraticCurveTo(x, y - rise * 0.78, x + wide / 2, y + rise * 0.42); g.stroke();
  return true;
}
/** What it holds, where the pose says, `size` being the body's; and what is beside it. */
function paintHeld(g: Pen, thing: HTMLCanvasElement | null, size: number, p: BodyPose): void {
  paintSigns(g, size, p);
  if (!thing || p.held <= 0.01) return;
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
brush.lid = paintLid;
