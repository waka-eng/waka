/**
 * ═══ WHAT WAKA'S BODY DOES BACK (founder, 2026-12-30) ═════════════════════
 *
 * "정말 귀엽고 쓰기 재밌고 쉬운 프로덕트를 만들고 싶어." The walk that followed found
 * WAKA charming when it stood still and absent whenever it was GIVEN
 * something. So every move here answers one thing the person just did, and
 * nothing here starts by itself:
 *
 *   catch   something was saved: up on its toes, caught, looked at, taken in
 *   keep    it was words of pain: taken into its hands and held, and that is all
 *   chew    that thing is being read, for exactly as long as it is
 *   gulp    the reading is over
 *   offer   it was not saved: held out, back to the person
 *   poke    pressed: it gives way WHERE it was pressed, eyes shut
 *   roll    pressed five times quickly: over it goes
 *   me moved oh try think later no   what the person felt: WAKA becomes the face they pressed (`answers.ts`)
 *   lean    listening
 *   (a shape)  its secret, asked for: held until it is told to come back (`shapes.ts`)
 *
 * REPLACED: a yes, a no and a later for all seven answers (2026-12-31: "depending on the reaction user selects,
 * the character should react similarily"), with a no that hid behind its bubble; and before, seventeen tricks drawn by lot at every press, the hop after a
 * save, and a saved thing dissolving into the body.
 *
 * Each is a pure function of time, in fractions of the body's size, so any
 * creature of any size plays it. HANDS: a nub leaves its seat for the length
 * of one of these and goes back (a new thing for this body, agreed
 * 2026-12-30). One move at a time: the next takes over from wherever the
 * body is, eased, and so does stopping. Reduced motion holds one still pose.
 */
import { clamp01, smoothstep } from "../lib/num";

/** What a move adds to the body. Places and lengths are fractions of its size. */
export interface BodyPose {
  dx: number; lift: number; rot: number; sx: number; sy: number;
  /** Sideways lean from the feet: how far the top goes for one of height. */
  skew: number;
  /** 0 open … 1 shut. */
  lid: number;
  lookX: number; lookY: number;
  /** The hands, from where each rests (left, right), and 0…1 in front of the body. */
  lx: number; ly: number; rx: number; ry: number; front: number;
  /** One cheek full: − left, + right. Pressed in from a side at a height. A round going down. */
  cheek: number; dent: number; dentY: number; bulge: number; bulgeY: number;
  /** What it holds: how much of it is there, its height from the middle, its size and turn. */
  held: number; heldY: number; heldS: number; heldR: number;
  /* What only an answer does (`answers.ts` brings these, and at rest none is there).
     Shut, the eyes are a line; 1 bends it up, as in a smile, −1 down, asleep. And how much larger they are, wide open. */
  smile?: number; wide?: number;
  /** 0…1: a raised hand is on an arm. */
  arm?: number;
  /** 0…1 of each small light beside it, or, the heart, in its hands: the same as beside the face that was pressed. */
  rays?: number; dots?: number; moon?: number; dash?: number; sways?: number; heart?: number;
  /** 0…1: the eyes and the hands are as large as the body has become, and stay round (`featureScale`). */
  whole: number;
}
export type Gesture = "catch" | "keep" | "chew" | "gulp" | "offer" | "poke" | "roll" | Feeling | "lean" | Shape;
/** What it does with its whole body when it shows its secret. */
export type Shape = "melt" | "grow" | "headstand" | "stretch" | "shrink" | "peek";
/** What a person answered: the seven faces (`lib/line-answers`). One feeling, one move, whatever control they said it with. */
export type Feeling = "me" | "moved" | "oh" | "try" | "think" | "later" | "no";
/** Those that agree: they light it. */
export const GLAD: ReadonlySet<Feeling> = new Set<Feeling>(["me", "moved", "oh", "try"]);

const REST: BodyPose = { dx: 0, lift: 0, rot: 0, sx: 1, sy: 1, skew: 0, lid: 0, lookX: 0, lookY: 0, lx: 0, ly: 0, rx: 0, ry: 0, front: 0,
  cheek: 0, dent: 0, dentY: 0, bulge: 0, bulgeY: 0, held: 0, heldY: 0, heldS: 1, heldR: 0, whole: 0 };
let NAMES = Object.keys(REST) as Array<keyof BodyPose>;
/** The feet, below the middle: a squash is from the ground. */
export const FOOT = 0.404;
/** A hand's height at rest, below the middle (`NUB_Y`). */
export const SEAT = 0.24;

type Ease = (u: number) => number;
export const back: Ease = (u) => 1 + 2.9 * (u - 1) ** 3 + 1.9 * (u - 1) ** 2;
export const drop: Ease = (u) => u ** 2.4;
/** The value at `t` along `[ms, value, ease]`. */
export function along(t: number, ...keys: Array<[number, number, Ease?]>): number {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [a, from] = keys[i - 1]!, [b, to, ease = smoothstep] = keys[i]!;
    if (t <= b) return from + (to - from) * ease((t - a) / (b - a));
  }
  return keys[keys.length - 1]![1];
}
export const arc = (u: number) => Math.sin(Math.PI * clamp01(u));
export const wave = (t: number, perSecond: number) => Math.sin((t / 1000) * Math.PI * 2 * perSecond);

/** When a caught thing reaches it, in ms. */
export const CAUGHT_MS = 480;
export interface Way { picture: boolean; short: boolean; x: number; y: number;
  /** The screen, in bodies: how wide and tall it is, how much of it is above the body's middle, and how much to its right. */
  wide?: number; tall?: number; above?: number; right?: number }
export type Move = { ms: (way: Way) => number; still: (way: Way) => number; at: (t: number, way: Way) => Partial<BodyPose>;
  /** It is held: from this many ms on, nothing in it changes. */ stays?: number;
  /** It is a shape (`shapes.ts`): this long from it to the next thing, or to rest. */ eases?: number };
export const for_ = (ms: number, still: number, at: Move["at"]): Move => ({ ms: () => ms, still: () => still, at });

/** What it does without being taught: the answer to a touch, there from the first frame. */
const MOVES: Partial<Record<Gesture, Move>> = {
  poke: for_(620, 90, (t, { x, y }) => {
    /* in fast, then back past its rest and home */
    const give = t < 80 ? smoothstep(t / 80) : Math.exp(-(t - 80) / 130) * Math.cos((t - 80) / 78);
    const flat = (y < 0 ? 0.24 : -0.1) * Math.abs(y) * 2 * give;
    return { dx: -x * 0.2 * give, rot: -x * 0.3 * give, skew: -x * 0.2 * give, dent: x === 0 ? 0 : -Math.sign(x) * Math.min(0.26, Math.abs(x) * 0.62) * Math.max(0, give), dentY: Math.max(-0.2, Math.min(0.16, y)),
      sx: 1 + flat, sy: 1 - flat, lift: y > 0.15 ? -0.16 * arc(t / 340) : 0, lid: t < 360 ? 1 : 0, lookX: along(t, [330, 0], [400, x * 1.4], [500, x * 1.4], [620, 0]) };
  }),
};
export type Pen = CanvasRenderingContext2D;
export type Ink = readonly [number, number, number];
/** A hand in front of the body, and what it holds: drawn by `answers.ts`, which
    comes after home's first screen. Nothing raises a hand before that. */
export const brush: {
  /** `r`: its size at rest; `size` the body's. */
  hand: (g: Pen, x: number, y: number, r: number, size: number, p: BodyPose) => void;
  held: (g: Pen, thing: HTMLCanvasElement | null, size: number, p: BodyPose) => void;
  /** A shut eye with a bend in it, `facing` you 0…1. Whether it was one: a plain one is drawn by whoever asked. */
  lid: (g: Pen, x: number, y: number, size: number, facing: number, p: BodyPose) => boolean | void;
} = { hand() {}, held() {}, lid() {} };

/** The rest comes a moment after home stands (`answers.ts`): what it does with a
    save, a yes and a voice is never the first thing anybody asks of it. */
export function learn(moves: Partial<Record<Gesture, Move>>, parts?: Partial<BodyPose>): void { Object.assign(MOVES, moves); NAMES = Object.keys(Object.assign(REST, parts)) as typeof NAMES; }
/** Whether that move is here yet. */
export const knows = (kind: Gesture): boolean => Boolean(MOVES[kind]);
/** A word heard while leaning: a small dip on top of it. */
const HEARD_MS = 240;
/** How long the body takes from one move to the next, or to rest; a press gives way sooner. */
export const GESTURE_EASE_MS = 180;
const POKE_EASE_MS = 70;
/** Five presses inside this long roll it over. */
const ROLL_WITHIN_MS = 1700;
export const ROLL_PRESSES = 5;

export class BodyPlayer {
  private now_: { kind: Gesture; at: number; way: Way } | null = null;
  private from: BodyPose | null = null;
  private fromAt = 0;
  /** How long the joint being made now takes. */
  private over = GESTURE_EASE_MS;
  private pressed: number[] = [];
  private heard = -Infinity;
  /** What was caught is being read: it chews from the moment it has it. */
  private reading = false;
  private still = false;

  get kind(): Gesture | null { return this.now_?.kind ?? null; }
  /** Held in a shape, which no press ends, on it or elsewhere: only being told to come back, or something else to do. */
  get shaped(): boolean { return this.joint() !== GESTURE_EASE_MS; }
  private joint(): number { return (this.now_ && MOVES[this.now_.kind]!.eases) || GESTURE_EASE_MS; }

  play(kind: Gesture, now: number, way: Partial<Way> = {}): void {
    if (!MOVES[kind]) return;
    const over = kind === "poke" ? POKE_EASE_MS : this.joint();
    this.from = this.pose(now);
    this.fromAt = now;
    this.over = over;
    this.now_ = { kind, at: now, way: { picture: false, short: false, x: 0, y: -0.3, ...way } };
  }
  /** Pressed at (`x`, `y`) from its middle, in bodies. */
  poke(now: number, x: number, y: number): void {
    if (this.shaped) return;
    this.pressed = this.pressed.filter(at => now - at < ROLL_WITHIN_MS).concat(now);
    const over = this.pressed.length >= ROLL_PRESSES;
    if (over) this.pressed = [];
    this.play(over && MOVES.roll ? "roll" : "poke", now, { x, y });
  }
  /** What it was given is being read (`true`), or has been. */
  read(on: boolean, now: number): void {
    if (this.reading === on) return;
    this.reading = on;
    if (on && !this.now_) this.play("chew", now);
    else if (!on && this.now_?.kind === "chew") this.play("gulp", now);
  }
  /** Reduced motion: one still pose for each, with nothing on the way to it or
      from it. Asked for mid-move, the body eases home first. */
  hold(still: boolean, now: number): void { if (still && !this.still) this.settle(now); this.still = still; }
  hear(now: number): void { this.heard = now; }
  /** Eases to rest from wherever it is. */
  settle(now: number): void {
    this.reading = false;
    if (!this.now_) return;
    if (this.still) { this.now_ = null; this.from = null; return; }
    const over = this.joint();
    this.from = this.pose(now);
    this.fromAt = now;
    this.over = over;
    this.now_ = null;
  }
  active(now: number): boolean {
    const move = this.now_;
    if (move && now - move.at >= MOVES[move.kind]!.ms(move.way)) {
      const at = move.at + MOVES[move.kind]!.ms(move.way);
      this.now_ = null;
      if (move.kind === "catch") this.play(this.reading ? "chew" : "gulp", at);
    }
    return this.now_ !== null || (this.from !== null && now - this.fromAt < this.over);
  }
  /** Held, and nothing in it is going to change: whoever draws it can stop. */
  resting(now: number): boolean {
    const move = this.now_, stays = move ? MOVES[move.kind]!.stays : undefined;
    return Boolean(move && stays !== undefined && !this.from && now - this.heard > HEARD_MS && (this.still || now - move.at > stays));
  }
  /** The body at `now`; null at rest. */
  pose(now: number): BodyPose | null {
    if (!this.active(now)) { this.from = null; return null; }
    const move = this.now_, to = { ...REST, ...(move ? MOVES[move.kind]!.at(this.still ? MOVES[move.kind]!.still(move.way) : now - move.at, move.way) : null) };
    if (this.still && move) { this.from = null; return to; }
    const dip = move?.kind === "lean" ? arc((now - this.heard) / HEARD_MS) : 0;
    to.lift += dip * 0.025; to.rot += dip * 0.025;
    const from = this.from;
    if (from) {
      const w = 1 - smoothstep(clamp01((now - this.fromAt) / this.over));
      if (w <= 0) this.from = null;
      else for (const name of NAMES) to[name]! += ((from[name] ?? 0) - to[name]!) * w;
    }
    return to;
  }
}

/** Where a walk ends: one small bounce as it lands (founder, 2026-11-26: "make it
    do a motion once it arrives but stay in place"). Null once it stands. */
export const ARRIVE_MS = 520;
export function arriving(t: number): BodyPose | null {
  if (t >= ARRIVE_MS) return null;
  const lift = -0.13 * arc((t - 90) / 260), land = along(t, [0, 0], [80, 0.07], [160, -0.05], [330, -0.02], [390, 0.09], [ARRIVE_MS, 0]);
  return { ...REST, lift, sx: 1 + land, sy: 1 - land };
}

/** The pose for an element centred on the body: the world's own order (to the
    middle, turned, leaned from the feet, then sized), so a page's is the same. */
export function poseTransform(pose: BodyPose, size: number): string {
  return `translate(${pose.dx * size}px, ${(pose.lift + FOOT * (1 - pose.sy)) * size}px) rotate(${pose.rot}rad) matrix(1, 0, ${-pose.skew}, 1, ${pose.skew * FOOT * size}, 0) scale(${pose.sx}, ${pose.sy})`;
}
/** How many times their own size its eyes and hands are: round, whatever its body is stretched to. */
export const featureScale = (pose: BodyPose | null): number => pose?.whole ? 1 + (Math.sqrt(pose.sx * pose.sy) - 1) * pose.whole : 1;
/** Whether the drawing itself changes, and not only where the body is (the first six). */
export const redraws = (pose: BodyPose | null): boolean => Boolean(pose && NAMES.some((name, at) => at > 5 && pose[name] !== REST[name]));
