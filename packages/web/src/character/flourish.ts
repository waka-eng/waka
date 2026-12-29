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
import { clamp01, smoothstep } from "../lib/num";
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
      /* crouch, leap high, flip over backwards, land. The crouch springs
         back by the leap (it was cut off at its deepest, a one-frame snap
         from a 10% squash to none). */
      const crouch = u < 0.15 ? arc(u / 0.15) * 0.1 : 0;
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
      /* drifts up slowly, holds, and sinks back like a balloon let go. The
         hold is a smoothstep of the arc, flat at the top and still at both
         ends: it was `pow(arc, 0.6)`, whose slope is infinite at 0 and 1, so
         the balloon dropped its last 6px in one frame and hit the ground
         (founder, 2026-11-28: "super abrupt and not natural"). */
      return pose({ lift: -smoothstep(arc(u)) * size * 0.3, rot: Math.sin(u * Math.PI * 2) * 0.06 });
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
 * So a move is a LAYER, and a tap adds one on top of whatever is in flight.
 * Nothing in flight is cut or faded: every move is drawn to begin and end at
 * rest, so each layer simply plays to its own end and the body is their sum.
 * A leap that is interrupted keeps landing at its own pace; a turn that is
 * interrupted keeps turning, and ends on its whole turn, which looks like
 * rest. However fast the taps come, the frame after one is the frame before
 * it plus a move that starts from nothing.
 *
 * TURNS AGREE. Two whole turns the opposite way round (a twirl over a
 * backflip) would sum to a body that slows, stops and turns back. So a turn
 * added while another is live goes the live one's way: a backflip over a
 * twirl becomes a front flip.
 *
 * AT MOST `FLOURISH_LAYERS` AT ONCE. A tap past that is kept (one, however
 * many arrive) and begins as soon as the oldest has finished: the oldest is
 * never cut short to make room.
 *
 * SETTLING. When moves must stop (reduced motion switched on, the creature
 * about to walk), `settle` eases whatever pose the body is in back to rest
 * over `FLOURISH_SETTLE_MS`: never a jump to rest in one frame. A turn
 * settles the short way to its nearest whole turn: a twirl just begun eases
 * back its few degrees, one mostly done finishes forward, and no settle ever
 * turns the body more than half way round.
 *
 * Every creature that plays these uses this: the world's (`simulation.ts`)
 * and a page's (`Companion`). A hand-off that plays one (the crossing) should
 * hold a `FlourishPlayer`, call `play(now)` where it picks a move, read
 * `pose(now, size)` each frame (null is rest) and draw it the world's way, or
 * on an element with `poseTransform`.
 */
export const FLOURISH_LAYERS = 3;
export const FLOURISH_SETTLE_MS = 240;

const TURN = Math.PI * 2;
/** The moves that turn the body all the way round, and which way (+1 is the twirl's way). */
const WHOLE_TURN: Partial<Record<Flourish, 1 | -1>> = { twirl: 1, backflip: -1 };

/* Stacked leaps stay inside the creature's box: past `LIFT_SOFT` of the body
   the rise eases toward `LIFT_CEIL`, smoothly, never against a wall. One move
   alone never reaches the knee (the backflip, highest, is 0.4). */
const LIFT_SOFT = 0.4;
const LIFT_CEIL = 0.5;
function softLift(lift: number, size: number): number {
  const knee = LIFT_SOFT * size;
  if (-lift <= knee) return lift;
  const span = (LIFT_CEIL - LIFT_SOFT) * size;
  return -(knee + span * Math.tanh((-lift - knee) / span));
}

/** `spin`: +1, or −1 for a move mirrored so its turn goes the live turn's way. */
interface Layer { kind: Flourish; at: number; spin: 1 | -1 }

export class FlourishPlayer {
  private layers: Layer[] = [];
  private waiting = false;
  private settling: { from: FlourishPose; at: number } | null = null;
  /** The move played last, so the next is never the same. */
  last: Flourish | null = null;

  /* Chance is asked at each pick, not captured here, so the one in force
     then (a seeded one in a test) is the one used. */
  constructor(private readonly random: () => number = () => Math.random()) {}

  /** The way the live turns go: +1, −1, or 0 when nothing is turning. A
      settle still easing a turn home counts: it turns too. */
  private turning(now: number): number {
    for (const layer of this.layers) {
      const way = WHOLE_TURN[layer.kind];
      if (way) return way * layer.spin;
    }
    const settling = this.settling;
    if (settling && now - settling.at < FLOURISH_SETTLE_MS && Math.abs(settling.from.rot) > 1e-6) return -Math.sign(settling.from.rot);
    return 0;
  }

  private start(now: number, kind: Flourish = nextFlourish(this.last, this.random)): Flourish {
    this.last = kind;
    const live = this.turning(now);
    const way = WHOLE_TURN[kind];
    this.layers.push({ kind, at: now, spin: way && live && way !== live ? -1 : 1 });
    return kind;
  }

  /** Drops finished layers and starts a waiting tap if there is room. */
  private advance(now: number): void {
    this.layers = this.layers.filter(layer => now - layer.at < FLOURISH_MS[layer.kind]);
    if (this.settling && now - this.settling.at >= FLOURISH_SETTLE_MS) this.settling = null;
    if (this.waiting && this.layers.length < FLOURISH_LAYERS) {
      this.waiting = false;
      this.start(now);
    }
  }

  /** A tap: a new move over whatever is in flight. Returns which, or null
      when the layers are full and it waits for the oldest to finish. */
  play(now: number): Flourish | null {
    this.advance(now);
    if (this.layers.length >= FLOURISH_LAYERS) { this.waiting = true; return null; }
    return this.start(now);
  }

  /** This very move, now: an answer to what they pressed is that answer or nothing. */
  playThis(kind: Flourish, now: number): void {
    this.advance(now);
    if (this.layers.length < FLOURISH_LAYERS) this.start(now, kind);
  }

  /** Eases the body from wherever it is to rest, and drops every move; a
      turn takes the short way to its nearest whole turn. Idle, it does
      nothing (the player, and which move it played last, are kept). */
  settle(now: number, size: number): void {
    this.advance(now);
    if (!this.layers.length && !this.waiting) return;
    const from = this.pose(now, size) ?? REST;
    const turns = Math.round(from.rot / TURN);
    this.settling = { from: { ...from, rot: from.rot - turns * TURN }, at: now };
    this.layers = [];
    this.waiting = false;
  }

  /** True while anything still adds to the body. */
  active(now: number): boolean {
    this.advance(now);
    return this.layers.length > 0 || this.settling !== null || this.waiting;
  }

  /** The body's pose at `now`, or null at rest. */
  pose(now: number, size: number): FlourishPose | null {
    if (!this.active(now)) return null;
    const sum = { ...REST };
    for (const layer of this.layers) {
      const part = flourishPose(layer.kind, (now - layer.at) / FLOURISH_MS[layer.kind], size);
      sum.lift += part.lift;
      sum.dx += part.dx;
      sum.rot += part.rot * layer.spin;
      sum.sq += part.sq;
      sum.sx += part.sx - 1;
      sum.sy += part.sy - 1;
    }
    /* Only the moves are capped: what a settle eases from was capped already. */
    sum.lift = softLift(sum.lift, size);
    const settling = this.settling;
    if (settling) {
      const w = 1 - smoothstep(clamp01((now - settling.at) / FLOURISH_SETTLE_MS));
      sum.lift += settling.from.lift * w;
      sum.dx += settling.from.dx * w;
      sum.rot += settling.from.rot * w;
      sum.sq += settling.from.sq * w;
      sum.sx += (settling.from.sx - 1) * w;
      sum.sy += (settling.from.sy - 1) * w;
    }
    return sum;
  }
}

/** The pose as a CSS transform for an element centred on the body: the same
    order and pivot the world draws with (`simulation.ts` translates to the
    body's centre, turns, then draws it `bw × bh` about that centre). */
export function poseTransform(pose: FlourishPose): string {
  return `translate(${pose.dx}px, ${pose.lift}px) rotate(${pose.rot}rad) scale(${pose.sx * (1 + pose.sq)}, ${pose.sy * (1 - pose.sq)})`;
}
