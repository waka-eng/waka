/**
 * ═══ A DIFFERENT MOVE FOR EVERY LINE ═════════════════════════════════════
 *
 * Founder, 2026-11-20, of the dots under the creature: "every time we move a
 * thought maybe the character should kind of like animate, jump up, spin,
 * like the animation should also be different every time", and then "go
 * super creative with all the ways that the character can react when you
 * click on it ... build even more variations." So a tap that steps to the
 * next line plays one of these, never the one it played last. Each is a pure
 * function of time through it, read by the world's loop.
 */
import { clamp01 } from "../lib/num";
import { hopLift } from "./hop";

export const FLOURISHES = [
  "hop", "twirl", "wiggle", "squish", "double", "backflip", "jelly",
  "pop", "nod", "shiver", "float", "stretch", "curious", "dance", "triple", "dizzy", "bow",
] as const;
export type Flourish = (typeof FLOURISHES)[number];

/** How long each move takes. */
export const FLOURISH_MS: Record<Flourish, number> = {
  hop: 560, twirl: 760, wiggle: 620, squish: 560, double: 720, backflip: 820, jelly: 760,
  pop: 460, nod: 640, shiver: 520, float: 1100, stretch: 900, curious: 1000, dance: 1100, triple: 780, dizzy: 1000, bow: 900,
};

/** What the move adds to the body at `t` (0…1): lift (negative is up), a
    sideways shift, a turn in radians, a squash (positive is wider) and a
    width and height scale. */
export interface FlourishPose { lift: number; dx: number; rot: number; sq: number; sx: number; sy: number }

const REST: FlourishPose = { lift: 0, dx: 0, rot: 0, sq: 0, sx: 1, sy: 1 };
const pose = (part: Partial<FlourishPose>): FlourishPose => ({ ...REST, ...part });
const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const arc = (u: number) => Math.sin(Math.PI * clamp01(u));

export function flourishPose(kind: Flourish, t: number, size: number): FlourishPose {
  const u = clamp01(t);
  if (u <= 0 || u >= 1) return REST;
  const fade = 1 - u;
  switch (kind) {
    case "hop": {
      /* one tall hop, landing with a little squash */
      const up = u < 0.8 ? arc(u / 0.8) : 0;
      const land = u >= 0.8 ? arc((u - 0.8) / 0.2) * 0.08 : 0;
      return pose({ lift: -up * size * 0.26, sq: land - up * 0.05 });
    }
    case "twirl":
      /* rises a little and turns once all the way round */
      return pose({ lift: -arc(u) * size * 0.12, rot: easeInOut(u) * Math.PI * 2 });
    case "wiggle":
      /* side to side, three times, dying away */
      return pose({ dx: Math.sin(u * Math.PI * 6) * size * 0.07 * fade, rot: Math.sin(u * Math.PI * 6) * 0.14 * fade });
    case "squish": {
      /* squashes down, then pops up tall and settles */
      const sq = u < 0.35 ? Math.sin((Math.PI * (u / 0.35)) / 2) * 0.16 : 0.16 * Math.cos(Math.PI * ((u - 0.35) / 0.65) * 1.5) * (1 - (u - 0.35) / 0.65);
      return pose({ lift: u > 0.35 ? -arc((u - 0.35) / 0.65) * size * 0.08 : 0, sq });
    }
    case "double":
      /* the keep's two happy bounces */
      return pose({ lift: hopLift(u, size) });
    case "backflip": {
      /* crouch, leap high, flip over backwards, land */
      const crouch = u < 0.15 ? arc(u / 0.3) * 0.1 : 0;
      const air = u >= 0.15 ? (u - 0.15) / 0.85 : 0;
      return pose({ lift: -arc(air) * size * 0.4, rot: -easeInOut(air) * Math.PI * 2, sq: crouch - arc(air) * 0.04 });
    }
    case "jelly": {
      /* wobbles wide and tall, settling */
      const w = Math.sin(u * Math.PI * 5) * 0.16 * fade;
      return pose({ sx: 1 + w, sy: 1 - w });
    }
    case "pop":
      /* swells up big for a beat and comes back */
      return pose({ sx: 1 + arc(u) * 0.22, sy: 1 + arc(u) * 0.22 });
    case "nod":
      /* dips twice, a yes */
      return pose({ lift: Math.abs(Math.sin(u * Math.PI * 2)) * size * 0.06, rot: Math.sin(u * Math.PI * 2) * 0.05 });
    case "shiver":
      /* a quick excited shiver */
      return pose({ dx: Math.sin(u * Math.PI * 16) * size * 0.025 * fade, sq: Math.sin(u * Math.PI * 16) * 0.02 * fade });
    case "float":
      /* drifts up slowly, holds, and sinks back like a balloon let go */
      return pose({ lift: -Math.pow(arc(u), 0.6) * size * 0.3, rot: Math.sin(u * Math.PI * 2) * 0.06 });
    case "stretch": {
      /* a long sleepy stretch up, then a relaxed squish */
      const up = u < 0.55 ? arc(u / 1.1) : arc(0.5) * (1 - (u - 0.55) / 0.45);
      const relax = u > 0.6 ? arc((u - 0.6) / 0.4) * 0.08 : 0;
      return pose({ sx: 1 - up * 0.14 + relax, sy: 1 + up * 0.22 - relax });
    }
    case "curious":
      /* tilts its head one way, then the other, wondering */
      return pose({ rot: Math.sin(u * Math.PI * 2) * 0.32 * arc(u), dx: Math.sin(u * Math.PI * 2) * size * 0.03 });
    case "dance": {
      /* sways left and right with a hop on each beat */
      const beat = Math.abs(Math.sin(u * Math.PI * 4));
      return pose({ dx: Math.sin(u * Math.PI * 2) * size * 0.12 * arc(u), rot: Math.sin(u * Math.PI * 2) * 0.18 * arc(u), lift: -beat * size * 0.07 });
    }
    case "triple": {
      /* three quick small hops */
      const b = Math.abs(Math.sin(u * Math.PI * 3));
      return pose({ lift: -b * size * 0.1 * (1 - u * 0.3), sq: -b * 0.03 });
    }
    case "dizzy":
      /* circles round on the spot, a little dizzy */
      return pose({ dx: Math.sin(u * Math.PI * 4) * size * 0.08 * arc(u), lift: -Math.cos(u * Math.PI * 4) * size * 0.04 * arc(u) + size * 0.04 * arc(u), rot: Math.sin(u * Math.PI * 4) * 0.12 * arc(u) });
    case "bow":
      /* a small bow forward, then back up */
      return pose({ rot: arc(u) * 0.4, lift: arc(u) * size * 0.06, dx: arc(u) * size * 0.04 });
  }
}

/** Any move but the last one played. */
export function nextFlourish(last: Flourish | null, random: () => number = Math.random): Flourish {
  const choices = FLOURISHES.filter(kind => kind !== last);
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!;
}

/**
 * ═══ CONNECTED MOVES: A TAP NEVER RESETS THE BODY ═══════════════════════
 *
 * Founder, 2026-11-28: "if I click on the thing multiple times and then I
 * stop it mid motion it's weird ... Connect the motions, no matter what never
 * feel like it's resetting because I'm clicking fast."
 *
 * So a move is a LAYER, and a tap adds one rather than replacing the one in
 * flight. The new layer starts at rest (every move is at rest at t = 0), and
 * the layers it supersedes keep playing their own motion, with their own
 * velocity, while their weight eases from 1 to 0 over `FLOURISH_BLEND_MS`.
 * The body is the sum, so the frame after a tap is the frame before it plus
 * almost nothing, however fast the taps come; and since every layer either
 * ends at rest or fades to nothing, the body always comes back to rest once
 * the taps stop.
 *
 * A fading layer is taken back by the whole turns it was through when the tap
 * came (a twirl past half way counts as one round already), so its fade never
 * unwinds a full turn in a blink; taking off a whole turn changes nothing
 * about how a body looks, so the hand-over at the tap is seamless. A layer
 * that runs out while it is still fading holds its last pose.
 *
 * Every creature that plays these uses this: the world's (`simulation.ts`)
 * and a page's (`Companion`). A hand-off that plays one on arrival (the
 * crossing) should hold a `FlourishPlayer`, call `play(now)` where it picks a
 * move, and read `pose(now, size)` each frame (null is rest).
 */
export const FLOURISH_BLEND_MS = 180;

const TURN = Math.PI * 2;
const smoothstep = (u: number) => u * u * (3 - 2 * u);
/** Just short of the end, where a move's pose is still its own (at 1 it is REST). */
const HELD_T = 1 - 1e-6;

/* Stacked leaps stay inside the aura's box: past `LIFT_SOFT` of the body the
   rise eases toward `LIFT_CEIL`, smoothly, never against a wall. One move
   alone never reaches the knee (the backflip, highest, is 0.4). */
const LIFT_SOFT = 0.4;
const LIFT_CEIL = 0.5;
function softLift(lift: number, size: number): number {
  const knee = LIFT_SOFT * size;
  if (-lift <= knee) return lift;
  const span = (LIFT_CEIL - LIFT_SOFT) * size;
  return -(knee + span * Math.tanh((-lift - knee) / span));
}

/** `turns`: the whole turns a fading layer was through when it began to fade, taken off it. */
interface Layer { kind: Flourish; at: number; fadeAt: number | null; turns: number }

export class FlourishPlayer {
  private layers: Layer[] = [];
  /** The move played last, so the next is never the same. */
  last: Flourish | null = null;

  constructor(private readonly random: () => number = Math.random) {}

  /** A tap: a new move layered over whatever is in flight. Returns which. */
  play(now: number): Flourish {
    this.active(now);
    const kind = nextFlourish(this.last, this.random);
    this.last = kind;
    for (const layer of this.layers) {
      if (layer.fadeAt !== null) continue;
      layer.fadeAt = now;
      const rot = flourishPose(layer.kind, Math.min(HELD_T, (now - layer.at) / FLOURISH_MS[layer.kind]), 1).rot;
      layer.turns = TURN * Math.round(rot / TURN);
    }
    this.layers.push({ kind, at: now, fadeAt: null, turns: 0 });
    return kind;
  }

  /** Back to rest at once (reduced motion switched on, the press taken away). */
  stop(): void { this.layers = []; }

  /** True while any move still adds to the body. Drops what is done. */
  active(now: number): boolean {
    this.layers = this.layers.filter(layer =>
      layer.fadeAt === null ? now - layer.at < FLOURISH_MS[layer.kind] : now - layer.fadeAt < FLOURISH_BLEND_MS);
    return this.layers.length > 0;
  }

  /** The body's pose at `now`, or null at rest. */
  pose(now: number, size: number): FlourishPose | null {
    if (!this.active(now)) return null;
    const sum = { ...REST };
    for (const layer of this.layers) {
      const t = (now - layer.at) / FLOURISH_MS[layer.kind];
      let w = 1;
      let part: FlourishPose;
      if (layer.fadeAt === null) {
        part = flourishPose(layer.kind, t, size);
      } else {
        w = 1 - smoothstep(clamp01((now - layer.fadeAt) / FLOURISH_BLEND_MS));
        part = flourishPose(layer.kind, Math.min(HELD_T, t), size);
        part = { ...part, rot: part.rot - layer.turns };
      }
      sum.lift += part.lift * w;
      sum.dx += part.dx * w;
      sum.rot += part.rot * w;
      sum.sq += part.sq * w;
      sum.sx += (part.sx - 1) * w;
      sum.sy += (part.sy - 1) * w;
    }
    sum.lift = softLift(sum.lift, size);
    return sum;
  }
}
