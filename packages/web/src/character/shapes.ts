/**
 * ═══ SIX THINGS WAKA CAN DO WITH ITS WHOLE BODY (2026-12-30) ══════════════
 *
 * The secret (`components/SecretStage.tsx`): asked for, it looks round to see
 * that nobody is watching, then does one of these AND STAYS SO until it is told
 * to come back. A phone is turned to a friend after the thing has happened, so
 * a shape that ended by itself would leave nothing to show.
 *
 * The same body as everywhere: these are poses of it (`gesture.ts`), and no
 * second drawing. A file of its own because nobody needs it before they press;
 * importing it teaches the body.
 */
import { along, back, FOOT, learn, wave, type BodyPose, type BodyPlayer, type Move, type Shape, type Way } from "./gesture";
import { clamp01, smoothstep } from "../lib/num";

/** Looking round: left, right, left again, then eyes shut. */
export const LOOKS_MS = 2300;
/** Then the shape itself. */
export const TURNS_MS = 900;
/** And the way back, from something that may be five times its size. */
export const SHAPE_EASE_MS = 480;
/** How high the body reaches above its middle, of its size: `FOOT` below it. */
const CROWN = 0.36, TALL = FOOT + CROWN;
/** Where there is nobody to say how large the screen is: a phone, held upright. */
const PHONE = { wide: 3.1, tall: 5.3, above: 3 };

const looking = (t: number): Partial<BodyPose> => {
  const head = along(t, [0, 0], [320, -1], [780, -1], [1040, 1], [1500, 1], [1700, -0.5], [1900, -0.5], [2080, 0]);
  const crouch = along(t, [2060, 0], [LOOKS_MS - 40, 0.12], [LOOKS_MS, 0.12]);
  return { lookX: head * 0.75, rot: head * 0.1, sx: 1 + crouch * 0.7, sy: 1 - crouch, lid: along(t, [2060, 0], [2120, 1]) };
};
/** From the crouch it ends the looking in, to `end`. */
const into = (end: (way: Way) => Partial<BodyPose>): Move => ({
  ms: () => Infinity, stays: LOOKS_MS + TURNS_MS, eases: SHAPE_EASE_MS, still: () => LOOKS_MS + TURNS_MS + 1,
  at(t, way) {
    if (t < LOOKS_MS) return looking(t);
    const u = clamp01((t - LOOKS_MS) / TURNS_MS), go = back(u), from: Partial<BodyPose> = { sx: 1.084, sy: 0.88, lid: 1 }, to: Partial<BodyPose> = { ...end(way), whole: 1 }, pose: Partial<BodyPose> = {};
    for (const name of new Set([...Object.keys(from), ...Object.keys(to)]) as Set<keyof BodyPose>) {
      const rest = name === "sx" || name === "sy" ? 1 : 0, a = from[name] ?? rest, b = to[name] ?? rest;
      pose[name] = a + (b - a) * (name === "lid" ? smoothstep(u * 2.5) : name === "whole" ? smoothstep(u) : go);
    }
    /* it is a body: it wobbles once as it gets there */
    const wobble = wave(t - LOOKS_MS, 2.4) * 0.03 * u * (1 - u) * 4;
    pose.sx! *= 1 + wobble; pose.sy! = Math.max(0.05, pose.sy! * (1 - wobble));
    return pose;
  },
});

const SHAPES: Record<Shape, Move> = {
  /* flat on the floor, looking up */
  melt: into(({ wide = PHONE.wide }) => ({ sx: Math.min(2.1, wide * 0.7), sy: 0.3, lookY: -0.15 })),
  /* past both edges, still looking at you */
  grow: into(({ wide = PHONE.wide, above = PHONE.above }) => {
    const sy = Math.min(wide * 1.42, (above + FOOT) * 0.94 / TALL);
    return { sx: Math.max(sy * 0.86, Math.min(wide * 1.32, sy * 1.25)), sy };
  }),
  headstand: into(() => ({ rot: Math.PI, lift: 0.05, sx: 1.12, sy: 1.02 })),
  stretch: into(({ above = PHONE.above }) => ({ sx: 0.52, sy: Math.max(1.3, Math.min(3.1, (above + FOOT) * 0.8 / TALL)), lookY: -0.35 })),
  shrink: into(() => ({ sx: 0.26, sy: 0.26 })),
  /* most of it is behind the edge of the screen */
  peek: into(({ wide = PHONE.wide, right = wide / 2 }) => ({ dx: right - 0.05, rot: -0.3, sx: 1.7, sy: 1.7, lookX: -0.75 })),
};
learn(SHAPES);

/** A page's own body takes a shape, sized from where it stands, or comes back from one. */
export function shapePage(kind: Shape | null, moves: BodyPlayer, box: DOMRect | undefined, size: number): void {
  const now = performance.now();
  if (kind) moves.play(kind, now, box ? { wide: window.innerWidth / size, tall: window.innerHeight / size, above: (box.top + box.height / 2) / size, right: (window.innerWidth - box.left - box.width / 2) / size } : {});
  else if (moves.shaped) moves.settle(now);
}

/** One of them, by chance, and not the one it did last. */
export function anyShape(not: Shape | null = null): Shape {
  const from = (Object.keys(SHAPES) as Shape[]).filter(one => one !== not);
  return from[Math.floor(Math.random() * from.length)]!;
}
