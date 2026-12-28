/**
 * ═══ ONE MOTION LANGUAGE: THE CREATURE'S CURVES, FOR EVERYTHING ELSE ══════
 *
 * The creature already moves well: it gathers, floats a touch past its mark
 * and settles (`CrossingCompanion.tsx`'s `easeOutBack`, c1 = 1.15, after a
 * 0.22 gather), and a squish pops up and dies away (`character/flourish.ts`).
 * The interface moved on seven other curves, three of them `ease` and one
 * `linear`, so a press on the bar and a press on the creature felt like two
 * products. These are the creature's curves as pure functions, and the CSS
 * custom properties in `styles/motion.css` are these functions sampled into
 * `linear()` — `motion-tokens.test.ts` holds the two to each other, so a
 * change here that is not carried to the stylesheet fails.
 *
 * Every motion still answers something the person did (a press, an arrival,
 * their own drag); these say only HOW it moves, never that it should.
 */

/** Past the mark and back: the creature's float (c1 = 1.15). */
export const float = (t: number) => {
  const c1 = 1.15, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Slow away, slow to rest, nothing past the mark: a fade, a light, a close. */
export const settle = (t: number) => t * t * (3 - 2 * t);

/** The creature's rise: a small gather (it dips first), then the float. */
const GATHER = 0.22;
export const glide = (t: number) =>
  t <= GATHER ? -0.035 * Math.sin(Math.PI * (t / GATHER)) : float((t - GATHER) / (1 - GATHER));

/** A pebble let go: the squish flourish's tail — it springs back past its
    rest and dies away (`flourish.ts`'s `cos(1.5πv)(1 − v)`). */
export const squish = (t: number) => 1 - Math.cos(1.5 * Math.PI * t) * (1 - t);

/** How long each kind of motion takes, in ms. The CSS reads the same names. */
export const DUR = {
  press: 90,
  fade: 360,
  focus: 420,
  close: 420,
  carry: 320,
  dissolve: 480,
  spring: 560,
  well: 640,
  glide: 720,
  bloom: 720,
  stagger: 90,
  /** the glow under the bubble's tail as it wells up, its longest part */
  bridge: 1400,
} as const;

const num = (v: number) => {
  const s = v.toFixed(3).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};

/** A curve sampled into CSS `linear()`, the way `motion.css` spells it. */
function cssLinear(fn: (t: number) => number, steps: number): string {
  const points = ["0"];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    points.push(`${num(fn(t))} ${num(t * 100)}%`);
  }
  points.push("1");
  return `linear(${points.join(", ")})`;
}

/** The sampled curves `motion.css` carries, by token name. */
export const CURVES = {
  "--ease-settle": cssLinear(settle, 12),
  "--ease-float": cssLinear(float, 24),
  "--ease-glide": cssLinear(glide, 28),
  "--ease-squish": cssLinear(squish, 24),
} as const;

const FALLBACK = {
  settle: "cubic-bezier(0.45, 0, 0.55, 1)",
  float: "cubic-bezier(0.3, 1.25, 0.5, 1)",
  glide: "cubic-bezier(0.5, -0.12, 0.3, 1.15)",
  squish: "cubic-bezier(0.3, 1.6, 0.5, 1)",
} as const;

/** The same curve for `element.animate()`, which cannot read a custom
    property: `linear()` where the engine has it, `motion.css`'s cubic
    fallback where it does not (an invalid easing there would throw). */
export function scriptEasing(name: keyof typeof FALLBACK): string {
  const supported = typeof CSS !== "undefined" && typeof CSS.supports === "function"
    && CSS.supports("transition-timing-function", "linear(0, 1)");
  return supported ? CURVES[`--ease-${name}`] : FALLBACK[name];
}

/**
 * WHETHER THE PERSON HAS ASKED FOR LESS MOTION.
 *
 * One answer for every surface that animates in script — the claim slip's
 * throw, the walk to the timeless page, the sky that streams behind it. They
 * each carried their own copy of this check, and three copies of a question
 * are three chances to answer it differently. Read at the moment of asking,
 * not cached: the setting can change while the page is open.
 */
const STILLNESS = "(prefers-reduced-motion: reduce)";

function stillnessQuery(): MediaQueryList | null {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(STILLNESS) : null;
  } catch {
    return null;
  }
}

export function prefersStillness(): boolean {
  try {
    return stillnessQuery()?.matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Tells `changed` the new answer whenever the person changes the setting,
 * for a loop that asks every frame and would rather hold the answer than ask
 * the browser sixty times a second. Returns the unsubscribe.
 */
export function onStillnessChange(changed: (still: boolean) => void): () => void {
  const list = stillnessQuery();
  if (!list) return () => undefined;
  const told = () => changed(prefersStillness());
  if (typeof list.addEventListener === "function") {
    list.addEventListener("change", told);
    return () => list.removeEventListener("change", told);
  }
  list.addListener?.(told);
  return () => list.removeListener?.(told);
}
