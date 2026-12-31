import { bentPath, bentRow, paintBody } from "./bend";
import { brush, featureScale, type BodyPose } from "./gesture";
import { type Ramp } from "../lib/appearance";
import { KEY_X, KEY_Y, ditherAlpha, makeSprite, mix, rgbCss } from "../canvas/sprites";
import { type Being } from "./body";
import { radius } from "../lib/num";





/* ---------- the light, in numbers ----------
   A bright point through a night lens: the bloom is WIDE and THIN, nothing
   like a hot little flame. Reach first, then the alpha it peaks at, then how
   fast it falls away. */

/**
 * ═══ THE CREATURE'S GEOMETRY, IN ONE PLACE ═════════════════════════════
 *
 * These five numbers used to live in `Home.tsx` beside the frame loop that
 * draws with them, which was correct while the loop was the only thing that
 * ever drew a creature. It is not any more — see `restPose` at the foot of
 * this file — and two copies of "where the eyes sit" is how a product ends
 * up with two creatures that are almost the same.
 *
 * The LOOP still owns the creature's BEHAVIOUR: yaw, pitch, blink, gaze, the
 * machine-cell grid, the bob, the nubs swelling with the glow. None of that
 * belongs here. What belongs here is the anatomy those behaviours are
 * applied to, and it is imported by both.
 */
/** Where an eye sits, as a longitude on the turning form. The pair are ~1
    radian apart, which is what puts them where they have always sat when the
    companion is facing you. */
export const EYE_LON = 0.5;
/** The equator's radius as seen head-on, as a fraction of the body's width. */
export const FACE_R = 0.34;
/** An eye's radius, as a fraction of the body. */
export const EYE_R = 0.038;
/** The eyes' ink. Not `--ink`: it is a feature of the creature's own
    illustration, not interface text, and it is the same brown-black at every
    aliveness. */
export const EYE_INK = "#2b2822";
/** How tall an eye is when it is shut, as a fraction of its open height. The
    loop's blink squashes toward this and stops there, so a closed eye is a
    short dark line rather than nothing; the rest pose's `eyes: "shut"` uses
    the same floor, so a page's sleeping creature is the world's mid-blink. */
export const EYE_SHUT = 0.12;
/* ═══ A PRESS SHINES ═══════════════════════════════════════════════════
   The flare: an event of light, raised to 1 by a press and decaying to 0.
   The world's loop reads all three, and so does `Companion` off the canvas,
   so a creature pressed on a page lights the way it does at home. */
/** Seconds for a full flare to decay to nothing, linearly. */
export const FLARE_SECONDS = 0.7;
/** How much a full flare adds to the aura's strength (`auraLit`). */
export const FLARE_REACH = 0.5;
/** How much a full flare widens the aura's radius. */
export const FLARE_SPREAD = 0.25;
/** Reading glasses, worn only while reviewing — "big soft rounds", the
    founder's pick of six drawn pairs (2026-10-15). A lens's radius, as a
    fraction of the body: oversized, so the pair nearly meets over the nose. */
export const GLASS_R = 0.135;
/** A rim's stroke, as a fraction of the body: thick, then softened by
    `GLASS_RIM_ALPHA`. Drawn in `EYE_INK` — the glasses belong to the same
    illustration as the eyes, not to the interface. */
export const GLASS_W = 0.021;
/** How much of the eyes' ink the rim keeps: soft, not a hard outline. */
export const GLASS_RIM_ALPHA = 0.85;
/** The lens's own faint tint, painted under the eyes. */
export const GLASS_TINT = "rgba(196, 208, 245, 0.24)";
/** The glint at each lens's upper left. */
export const GLASS_GLINT = "rgba(255, 255, 255, 0.75)";
/** Behind a lens the eye reads this much larger, as through glass. */
export const GLASS_MAGNIFY = 1.12;
/** Off the world, where there is no loop to land them, the glasses come on
    and off over this many ms — a fade with a small settle in scale, from
    `GLASS_FROM` of their size to all of it. Instant under reduced motion. */
export const GLASS_EASE_MS = 200;
const GLASS_FROM = 0.9;
/* THE THINKING FACE that goes with the glasses (`think` in the loop). The
   gaze in px, in the same units as the hover's ±2 — up and to one side,
   held — and the share of their height the eyes narrow to: weighing, not
   dozing. Moved here from the loop (2026-11) so a page's creature can make
   the same face; `rest-pose.test.ts` holds both to these. */
export const THINK_EYE_X = 1.5;
export const THINK_EYE_Y = -1.9;
export const THINK_SQUINT = 0.74;
/** A head turned to look at something: how far round it goes at most, in
    radians, and how far the eyes travel up or down, as a share of the body.
    One look, whoever draws it. */
export const LOOK_YAW = 0.62;
export const LOOK_DOWN = 0.085;
/** The way to something `dx`, `dy` away, as a look: full across at 45°. */
export function towards(dx: number, dy: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy) || 1, most = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: most((dx / d) * 1.4), y: most((dy / d) * 1.4) };
}
/** How far a px of vertical gaze turns the eyes' latitude on the form. */
export const GAZE_LAT = 0.06;
/** A nub's seat: a quarter turn either side, at this height on the body. */
export const NUB_LON = Math.PI / 2;
export const NUB_X = 0.42;
export const NUB_Y = 0.24;
/** How far a nub swells between a quiet archive and a full one. They are
    anatomy, so they are never absent — the light decides the size only. */
export const NUB_R_DIM = 0.062;
export const NUB_R_LIT = 0.1;
/**
 * HOW FAR THE CREATURE SPILLS PAST ITS OWN BOX, as a fraction of the size.
 *
 * Founder, of the companion standing over an empty chat: "the character is
 * cut off on the left and right."
 *
 * It was, and the arithmetic is exactly this line. A nub is seated at
 * `NUB_X` from the centre and swells to `NUB_R_LIT` at full light, so at
 * rest its outer edge sits at 0.52 of the size from the middle — two percent
 * beyond the half-box the body is drawn in. On the world that costs nothing,
 * because the canvas is the whole window. On a page the canvas is the
 * creature's own size, so the two percent is a flat edge on each side.
 *
 * DERIVED, NOT MEASURED. A caller that padded by an eyeballed "a couple of
 * pixels" would be a second opinion about the anatomy, and the first retune
 * of `NUB_R_LIT` would crop the creature again without failing anything.
 * `rest-pose.test.ts` holds this to the constants above it.
 */
export const REST_BLEED = NUB_X + NUB_R_LIT - 0.5;

/** A nub's own colour at those two ends. */
export const NUB_DIM: [number, number, number] = [166, 163, 156];
export const NUB_LIT: [number, number, number] = [214, 209, 197];

/** Dim tiers the character's body is baked at. */
export const BODY_TIERS = 4;
/** How lit the body is on the quietest home there is (`canvas/simulation`). */
export const BODY_FLOOR = 0.55;
/** The tiers home draws. Those under the floor were baked on every opening and
    never drawn (2026-12-28), so each is the quietest that is. */
export function bakeTiers(bake: (tier: number) => HTMLCanvasElement): HTMLCanvasElement[] {
  const quietest = Math.round(BODY_FLOOR * (BODY_TIERS - 1)), first = bake(quietest);
  return Array.from({ length: BODY_TIERS }, (_, tier) => tier <= quietest ? first : bake(tier));
}
/** The character's baked sprite size in logical px; it is scaled at draw. */
export const BODY_PX = 240;

/** How many aliveness tiers the orb sprites are baked at. */
export function bodyPath(g: CanvasRenderingContext2D, bw: number, bh: number, be: Being): void {
  /* MASS IS CONSTANT, ASPECT IS NOT. w·h is the same number at every aspect —
     a wide being is not a big being — and at aspect 1.15 this reduces to the
     canonical geometry byte for byte. At the extremes W runs 0.810 → 0.921 of
     the sprite, so nothing ever clips. */
  const K = Math.sqrt(be.aspect / 1.15);
  const W = 0.86 * K;
  const H = W / be.aspect;
  const A = be.asym;
  const F = be.base;
  const cy = 0.5 + H * 0.04;
  const l = 0.5 - W / 2;
  const r = 0.5 + W / 2;
  const top = cy - H / 2;
  const bot = cy + H / 2;
  const X = (u: number) => (u - 0.5) * bw;
  const Y = (v: number) => (v - 0.5) * bh;
  g.beginPath();
  g.moveTo(X(l), Y(cy + H * 0.1));
  /* the dome. Its APEX tilt (r − W·0.06) is canonical for every being: an
     off-centre apex is what exposes the planet fiction under yaw. */
  g.bezierCurveTo(
    X(l),
    Y(top - H * be.dome[0]),
    X(r - W * 0.06),
    Y(top - H * be.dome[1]),
    X(r),
    Y(cy + H * 0.04),
  );
  /* right shoulder down into the resting curve, then the flat-ish base */
  g.bezierCurveTo(X(r + W * A), Y(cy + H * 0.32), X(r - W * F), Y(bot), X(0.5 + W * A), Y(bot));
  g.bezierCurveTo(X(l + W * (F - A)), Y(bot), X(l - W * A), Y(cy + H * 0.34), X(l), Y(cy + H * 0.1));
  g.closePath();
}


/**
 * COLDER LIGHT IS THE ONE THING AN AGENT'S BODY MAY CHANGE.
 *
 * Invariant 4 says two beings at the same aliveness are the same colour. This
 * shifts an agent's BODY a step down the temperature channel and nothing else
 * — and it does not break the law, because the warm end still belongs to what
 * is most alive, and on an agent's wall that is the memories in its peek row,
 * which stay exactly as warm as they are anywhere. What it says is that YOUR
 * companion is the warmest body on any wall in the world, and an agent's is a
 * creature of the same species made of colder light. One channel, no badge,
 * read before you read a word.
 */
export const COOL_BODY = 0.42;
export function coolRamp(ramp: Ramp, cool: boolean): Ramp {
  if (!cool) return ramp;
  return {
    ...ramp,
    bodyLit: mix(ramp.bodyLit, ramp.fade, COOL_BODY),
    bodyShade: mix(ramp.bodyShade, ramp.dorm, COOL_BODY * 0.5),
  };
}

/**
 * ANOTHER PERSON'S CREATURE, IN ITS OWN LAVENDER LIGHT (design
 * "Introductions", 2026-11-29). Someone visiting through an introduction is
 * neither you (the warmest body in the world) nor an agent (the colder
 * step): the same species in a soft lavender, so light alone says "another
 * person". The tone is the design's `#e2e0f4`, a step deeper on the body so
 * it still reads as lavender under the world's own film.
 */
const LAVENDER: [number, number, number] = [210, 204, 242];
const LAVENDER_BODY = 0.55;
const OWN_BODY = 0.8;
export function lavenderRamp(ramp: Ramp, lavender: boolean | [number, number, number]): Ramp {
  if (!lavender) return ramp;
  /* A colour of their own is who they are in that talk, so it is all of them, hands too. */
  const light = lavender === true ? LAVENDER : lavender, body = lavender === true ? LAVENDER_BODY : OWN_BODY;
  return {
    ...ramp,
    bodyLit: mix(ramp.bodyLit, light, body),
    bodyShade: mix(ramp.bodyShade, light, body * 0.5),
    ...(lavender === true ? {} : { nub: mix(NUB_LIT, light, body) }),
  };
}

export function rasterBody(
  dpr: number,
  tier: number,
  grain: CanvasPattern | null,
  ramp: Ramp,
  be: Being,
): HTMLCanvasElement {
  const D = Math.ceil(BODY_PX * dpr);
  const [c, g] = makeSprite(D);
  if (!g) return c;
  const life = tier / (BODY_TIERS - 1);
  /* The companion belongs to the same light as everything else: it is the
     brightest thing in an ember room, a cool silver form under moonlight, and
     lantern-warm on hanji. With nothing alive in the jar it fades toward the
     the ground's own shadow — that it goes quiet when the field does is the
     point. */
  const lit = mix(ramp.bodyShade, ramp.bodyLit, life);
  const shade = mix(mix(ramp.bodyShade, ramp.dorm, 0.45), ramp.bodyShade, life);

  /* the pebble-drop, at THIS being's proportions. The silhouette is traced by
     the one tracer the draw pass clips its features to, so the bake and the
     clip can never drift apart. */
  const K = Math.sqrt(be.aspect / 1.15);
  const w = D * 0.86 * K;
  const h = w / be.aspect;
  const cx = D / 2;
  const cy = D / 2 + h * 0.04;
  const bot = cy + h / 2;
  g.save();
  g.translate(cx, D / 2);
  bodyPath(g, D, D, be);
  g.restore();
  g.clip();

  /* THE SAME KEY. It used to be lit straight down, which is a different light
     from the one every orb in the frame obeys — and a frame with two lights in
     it is a frame that was drawn, not photographed. */
  const body = g.createLinearGradient(
    cx + KEY_X * w * 0.6,
    cy + KEY_Y * h * 0.7,
    cx - KEY_X * w * 0.5,
    bot,
  );
  body.addColorStop(0, rgbCss(lit, 1));
  body.addColorStop(0.55, rgbCss(mix(lit, shade, 0.25), 1));
  body.addColorStop(1, rgbCss(shade, 1));
  g.fillStyle = body;
  g.fillRect(0, 0, D, D);

  /* its own rim, on the key side, and the cold bounce opposite */
  const bRimX = cx + KEY_X * w * 0.46;
  const bRimY = cy + KEY_Y * h * 0.5;
  const bRim = g.createRadialGradient(bRimX, bRimY, 0, bRimX, bRimY, w * 0.5);
  bRim.addColorStop(0, `rgba(255,252,246,${(0.16 * (0.4 + 0.6 * life)).toFixed(3)})`);
  bRim.addColorStop(1, "rgba(255,252,246,0)");
  g.fillStyle = bRim;
  g.fillRect(0, 0, D, D);
  const bCx = cx - KEY_X * w * 0.44;
  const bCy = cy - KEY_Y * h * 0.42;
  const bCounter = g.createRadialGradient(bCx, bCy, 0, bCx, bCy, w * 0.55);
  bCounter.addColorStop(0, "rgba(176,196,222,0.09)");
  bCounter.addColorStop(1, "rgba(176,196,222,0)");
  g.fillStyle = bCounter;
  g.fillRect(0, 0, D, D);

  /* a faint darker underside so it reads as volume, not a sticker */
  const under = g.createLinearGradient(0, cy + h * 0.1, 0, bot);
  under.addColorStop(0, "rgba(90,86,78,0)");
  under.addColorStop(1, "rgba(90,86,78,0.22)");
  g.fillStyle = under;
  g.fillRect(0, 0, D, D);

  /* matte and handmade: the same grain the rest of the page wears */
  if (grain) {
    g.globalCompositeOperation = "overlay";
    g.globalAlpha = 0.14;
    g.fillStyle = grain;
    g.fillRect(0, 0, D, D);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
  ditherAlpha(g, D);
  return c;
}


/**
 * ═══ THE GLASSES, DRAWN ONCE, FOR THE WORLD AND THE PAGE ═══════════════
 *
 * Founder, 2026-10-15, choosing from six drawn pairs: "lets do big soft
 * rounds". Oversized round lenses with a faint blue tint (painted UNDER the
 * eyes, so the eyes are read through the lens), a thick rim in the eyes' ink
 * softened to `GLASS_RIM_ALPHA`, a small glint at each lens's upper left, and
 * a heavier bridge. On the same turning surface the eyes sit on: each lens
 * foreshortens with its eye and fades with it at the edge, and the bridge is
 * drawn only while both are in view. A machine's glasses are made of cells,
 * like everything else it is.
 *
 * This lived inside the frame loop until onboarding asked for the same pair
 * ("it should wear the glasses we designed for when we want user to review
 * inspirations they saved"). The loop and `turnedPose` both call these two,
 * so there is one pair of glasses in the product, not a world pair and a
 * page pair. How they ARRIVE is each caller's own: the world lands them from
 * above on its `thinkNow`; a page fades them in over `GLASS_EASE_MS`.
 */
export interface Lens { x: number; rx: number; ry: number; alpha: number }

/** Where the two lenses sit: where the eyes REST, not where they look —
    glasses stay on the face while the eyes move behind them. */
export function glassLenses(
  size: number,
  /** The face's width (the body's, after any squash). */
  faceW: number,
  /** The form's turn, 0 facing you. */
  turn: number,
  /** cos of the eyes' latitude. */
  cosLat: number,
  /** 0..1, how far on they are: multiplies the alpha. */
  fade: number,
  /** Their size against the drawn pair. */
  scale = 1,
): Lens[] {
  const lenses: Lens[] = [];
  for (const lon of [-EYE_LON, EYE_LON]) {
    const a = turn + lon;
    const ca = Math.cos(a);
    if (ca <= 0) continue;
    lenses.push({
      x: Math.sin(a) * faceW * FACE_R * cosLat,
      rx: size * GLASS_R * scale * Math.max(ca * cosLat, 0.2),
      ry: size * GLASS_R * scale * Math.max(cosLat, 0.35),
      alpha: Math.min(1, ca / Math.sin(0.25)) * fade,
    });
  }
  return lenses;
}

/** Draw one layer of the pair at height `y`: "tint" before the eyes, "rims"
    after them. `cells` is a machine's grid; then there is no tint and the
    rims are stepped. Leaves the context as it found it. */
export function drawGlasses(
  g: CanvasRenderingContext2D,
  lenses: Lens[],
  y: number,
  size: number,
  layer: "tint" | "rims",
  cells: { x: number; y: number } | null = null,
): void {
  if (!lenses.length) return;
  g.save();
  if (layer === "tint") {
    if (!cells) {
      g.fillStyle = GLASS_TINT;
      for (const lens of lenses) {
        g.globalAlpha = lens.alpha;
        g.beginPath();
        g.ellipse(lens.x, y, radius(lens.rx), radius(lens.ry), 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
    return;
  }
  g.strokeStyle = EYE_INK;
  g.fillStyle = EYE_INK;
  if (cells) {
    const cx = cells.x;
    const cy = cells.y;
    for (const lens of lenses) {
      g.globalAlpha = lens.alpha;
      const wC = Math.max(3, Math.round((2 * lens.rx) / cx));
      const hC = Math.max(3, Math.round((2 * lens.ry) / cy));
      const left = Math.round((lens.x - (wC * cx) / 2) / cx) * cx;
      const top = Math.round((y - (hC * cy) / 2) / cy) * cy;
      const t = Math.max(1, Math.min(cx, cy) * 0.5);
      g.fillRect(left, top, wC * cx, t);
      g.fillRect(left, top + hC * cy - t, wC * cx, t);
      g.fillRect(left, top, t, hC * cy);
      g.fillRect(left + wC * cx - t, top, t, hC * cy);
    }
    g.restore();
    return;
  }
  const w = size * GLASS_W;
  g.lineCap = "round";
  for (const lens of lenses) {
    /* the rim, softened */
    g.globalAlpha = lens.alpha * GLASS_RIM_ALPHA;
    g.lineWidth = w;
    g.beginPath();
    g.ellipse(lens.x, y, radius(lens.rx), radius(lens.ry), 0, 0, Math.PI * 2);
    g.stroke();
    /* the glint: a short arc inside the upper left of the lens */
    g.strokeStyle = GLASS_GLINT;
    g.globalAlpha = lens.alpha;
    g.lineWidth = w * 0.62;
    g.beginPath();
    g.ellipse(lens.x, y, radius(lens.rx * 0.66), radius(lens.ry * 0.66), 0, Math.PI * 1.08, Math.PI * 1.42);
    g.stroke();
    g.strokeStyle = EYE_INK;
  }
  if (lenses.length === 2) {
    const [l, r] = lenses[0]!.x < lenses[1]!.x ? [lenses[0]!, lenses[1]!] : [lenses[1]!, lenses[0]!];
    g.globalAlpha = Math.min(l.alpha, r.alpha) * GLASS_RIM_ALPHA;
    g.lineWidth = w * 0.85;
    g.beginPath();
    g.moveTo(l.x + l.rx, y - l.ry * 0.12);
    g.quadraticCurveTo((l.x + r.x) / 2, y - Math.min(l.ry, r.ry) * 0.5, r.x - r.rx, y - r.ry * 0.12);
    g.stroke();
  }
  g.restore();
}

/* The last body baked by `turnedPose`, keyed by the identity of what it was
   baked from. One entry: a page draws one creature at a time, and the walk
   asks for the same one ~130 times in a row. */
const bakeIds = new WeakMap<object, number>();
let bakeSeq = 0;
const idOf = (value: object | null): number => {
  if (!value) return 0;
  let id = bakeIds.get(value);
  if (!id) { id = ++bakeSeq; bakeIds.set(value, id); }
  return id;
};
const bakeKey = (need: number, ramp: Ramp, be: Being, grain: CanvasPattern | null) => `${need}:${idOf(ramp)}:${idOf(be)}:${idOf(grain)}`;
const lastBake: { key: string; body: HTMLCanvasElement | null } = { key: "", body: null };

/**
 * THE SAME DRAWING, TURNED AND MID-STEP — for the one page-side performance
 * that needs it: the walk between Now and Principles (`CrossingCompanion`).
 *
 * `yaw` is the loop's planet turn (0 faces you, ±π/2 is profile) and
 * `stride` is a step, -1..1: the near nub lifts as the far one drops. It is
 * NOT a second simulation: nothing here reads the world, and the crossing
 * passes its own two numbers for its own second and a half. The rest pose
 * below is this function at zero and zero, so the two cannot drift.
 */
export function turnedPose(
  g: CanvasRenderingContext2D,
  size: number,
  ramp: Ramp,
  be: Being,
  lit: number,
  /** Device pixels per CSS pixel — see `restPose`. */
  dpr: number,
  yaw: number,
  stride: number,
  /** Where it looks, up (-1) to down (+1): the eyes slide along the face and
      flatten a little, the way a glance reads on a pebble with no neck. */
  look = 0,
  /** The world's film, so a page's creature is the same matte material as
      the world's (founder: "use exact same code ... for the character"). */
  grain: CanvasPattern | null = null,
  /** Eyes closed: each eye squashed to `EYE_SHUT` of its height. */
  shut = false,
  /** 0..1, how far the reading glasses are on (see `drawGlasses`). */
  glasses = 0,
  /** 0..1, how far into the thinking face: the loop's gaze up and aside
      (`THINK_EYE_X`, `THINK_EYE_Y`) and its narrowing (`THINK_SQUINT`). */
  thinking = 0,
  /** What the body is doing back to the person (`gesture.ts`): bent, its eyes
      shut or turned, its hands off their seats. Where the whole of it goes is
      the caller's (`poseTransform`). */
  move: BodyPose | null = null,
): void {
  /* ═══ BAKE AT LEAST AS LARGE AS WE PAINT ═══════════════════════════════
     The factor was `round(size / BODY_PX * 4)` with no `dpr` in it, while
     `rasterBody` bakes `BODY_PX * factor` DEVICE pixels and this context is
     scaled by the ratio. So the bake was chosen in CSS pixels and spent in
     device pixels.

     ONE CONFIGURATION WAS ACTUALLY BROKEN, and it is worth naming exactly
     because the first write-up of this change claimed more: at 88 CSS px
     and dpr 3 the factor is `round(1.467)` = 1, a 240px sprite painted at
     264 device px. Analytically that is the only under-bake — it needs
     size in (80, 90) at dpr 3 — and 88 is the login and onboarding
     companion. Every other caller and ratio was already large enough.

     THE REAL WIN IS THE LOADING SCREEN, which the first write-up missed
     entirely. At 190 CSS px and dpr 1 the old rule baked 720px and painted
     190 — a 0.264x reduction, which ALIASES. Measured against ground truths
     baked at 4x, 6x, 8x and 12x the paint, the new 240px bake is about
     twice as faithful for a ninth of the memory; at dpr 2 it is ~25% more
     faithful for a quarter. That is a desktop improvement, honestly, not a
     phone one.

     AND NO, IT IS NOT "7% SHARPER" AT 88/dpr3. That number came from mean
     gradient, which REWARDS ALIASING and calls it sharpness — the old
     0.264x path scores well on it precisely because it aliases. Measured
     properly, the 88/dpr3 case moves +0.29% and the ranking flips with the
     ground truth. The under-bake is worth fixing because a bake smaller
     than its paint is wrong, not because anyone can see it.

     CEIL, NOT ROUND. Rounding is what let 1.467 become 1 and put the bake
     below the paint; `ceil` on DEVICE pixels makes that unrepresentable. */
  const need = Math.max(1, Math.ceil((size * dpr) / BODY_PX));
  /* The walk draws this every frame with the same inputs; bake once. */
  const key = bakeKey(need, ramp, be, grain);
  const body = key === lastBake.key && lastBake.body ? lastBake.body : rasterBody(need, BODY_TIERS - 1, grain, ramp, be);
  if (key !== lastBake.key) { lastBake.key = key; lastBake.body = body; }
  const half = size / 2;

  /* THE NUBS GO FIRST AND THEY ARE BOTH IN FRONT, which is the loop's
     behaviour at yaw 0 rather than a simplification of it: its guard is
     `cos(a) < 0 !== behind`, and `Math.cos(Math.PI / 2)` is 6.1e-17 — not
     negative — so at rest the behind-pass draws neither and the front-pass
     draws both. They are painted before the body here for the same reason
     the loop paints the far one first: a nub protrudes, so the body's edge
     has to land on top of it rather than meet it. */
  /* The page stretches this whole drawing afterwards (`poseTransform`): what
     is to stay round is drawn the other way first. */
  const own = featureScale(move), wide = move?.whole ? 1 + (own / move.sx - 1) * move.whole : 1, high = move?.whole ? 1 + (own / move.sy - 1) * move.whole : 1;
  const nubR = size * (NUB_R_DIM + (NUB_R_LIT - NUB_R_DIM) * lit);
  const nubRgb = ramp.nub ?? mix(NUB_DIM, NUB_LIT, lit);
  g.fillStyle = rgbCss(nubRgb, 1);
  g.save();
  g.translate(half, half);
  /* A nub turned toward you, off the silhouette's edge, is in front of the
     body and is painted after it; at rest both sit on the edge (cos ≈ 0) and
     go first, as above. */
  const nub = (lon: number, side: number) => {
    const row = move ? bentRow(move, NUB_Y) : null;
    const out = (Math.sin(lon + yaw) * NUB_X * (row?.wide ?? 1) + (row?.aside ?? 0) + (move ? (side < 0 ? move.lx : move.rx) : 0)) * size;
    /* this canvas is the body's own box: a round hand on a narrow one stays inside it */
    const x = move?.whole ? Math.min(half - nubR * wide, Math.max(nubR * wide - half, out)) : out;
    const y = size * (NUB_Y + (move ? (side < 0 ? move.ly : move.ry) : 0)) - side * stride * size * 0.05;
    g.beginPath();
    if (move?.whole) g.ellipse(x, y, radius(nubR * wide), radius(nubR * high), 0, 0, Math.PI * 2); else g.arc(x, y, radius(nubR), 0, Math.PI * 2);
    g.fill();
    if (move) brush.hand(g, x, y, nubR, size, move);
  };
  const nubs = [[-NUB_LON, -1], [NUB_LON, 1]] as const;
  if (!move?.front) for (const [lon, side] of nubs) if (Math.cos(lon + yaw) <= 0.05) nub(lon, side);

  paintBody(g, body, size, size, be, move);

  const hands = () => { g.fillStyle = rgbCss(nubRgb, 1); for (const [lon, side] of nubs) if (move?.front || Math.cos(lon + yaw) > 0.05) nub(lon, side); };
  if (!move?.front) hands();

  /* THE EYES, CLIPPED TO THE SILHOUETTE the same way the loop clips them —
     `bodyPath` is the one tracer, so the bake and the clip cannot drift. */
  g.save();
  bentPath(g, size, size, be, move);
  g.clip();
  const er = size * EYE_R * (1 + (move?.wide ?? 0));
  /* THE THINKING GAZE IS THE LOOP'S, at its own numbers: a px offset on the
     face, whose vertical part also turns the eyes' latitude (`GAZE_LAT`). At
     `thinking` 0 every term below is the plain rest pose. */
  const gazeX = THINK_EYE_X * thinking;
  const gazeY = THINK_EYE_Y * thinking;
  const lat = gazeY * GAZE_LAT;
  const cosLat = Math.cos(lat);
  /* `-size * 0.06` is the loop's `eyY` at latitude 0: the eyes sit a little
     above the equator, which is what makes the dome read as a forehead. */
  const restY = -size * 0.06 + Math.sin(lat) * size * FACE_R + look * size * 0.08;
  const eyY = restY + gazeY;
  /* the tint first, so the eyes are read THROUGH the lens */
  const lenses = glasses > 0.01 ? glassLenses(size, size, yaw, cosLat, glasses, GLASS_FROM + (1 - GLASS_FROM) * glasses) : [];
  drawGlasses(g, lenses, restY, size, "tint");
  g.fillStyle = EYE_INK;
  /* behind a lens the eye reads a touch larger, as through glass */
  const mag = 1 + (GLASS_MAGNIFY - 1) * glasses;
  const squint = 1 + (THINK_SQUINT - 1) * thinking;
  for (const lon of [-EYE_LON, EYE_LON]) {
    const ca = Math.cos(lon + yaw);
    if (ca <= 0) continue;
    const x = Math.sin(lon + yaw) * size * FACE_R * cosLat + gazeX * ca;
    if (move && brush.lid(g, x, eyY, size, ca, move)) continue;
    g.beginPath();
    g.ellipse(
      x,
      eyY,
      radius(er * mag * wide * Math.max(ca * cosLat, 0.2)),
      radius(er * mag * high * Math.max(cosLat, 0.35) * squint * (1 - 0.22 * Math.abs(look)) * (shut ? EYE_SHUT : 1 - (1 - EYE_SHUT) * (move?.lid ?? 0))),
      0, 0, Math.PI * 2,
    );
    g.fill();
  }
  drawGlasses(g, lenses, restY, size, "rims");
  g.restore();
  if (move) brush.held(g, null, size, move);
  if (move?.front) hands();
  g.restore();
}

/**
 * ═══ THE REST POSE — the creature with nothing happening to it ══════════
 *
 * Founder: "do the rest pose so the creature can be on every screen."
 *
 * WHY THIS IS A SEPARATE FUNCTION AND NOT A CALL INTO THE LOOP. The world
 * draws the companion sixty times a second from live simulation state — yaw,
 * pitch, blink, gaze, bob, flare, the machine-cell grid, four drifting aura
 * layers. A page has none of that and should pay for none of it. What a page
 * needs is the creature as it looks when nothing is happening to it, which is
 * that same drawing with every behaviour set to zero:
 *
 *   yaw 0      both eyes forward, both nubs at the silhouette's widest
 *   pitch 0    the eyes on the equator
 *   blink 0    open
 *   bob 0      the body square, so bw and bh are both `size`
 *
 * SO THE ARITHMETIC BELOW IS THE LOOP'S ARITHMETIC WITH THE ZEROS SUBSTITUTED
 * IN, not a second opinion about where a face goes. Every number it uses is
 * imported from the block at the top of this file, which `Home.tsx` imports
 * too — so a change to the anatomy moves both, and `rest-pose.test.ts` fails
 * if `Home.tsx` grows its own copy of any of them back.
 *
 * WHAT IT DELIBERATELY DOES NOT DRAW: the aura. On the world that is four
 * drifting layers composited with `lighter`, because it has to interact with
 * what is alive in the field. On a page it is a fact rather than a reading,
 * and `.waka-companion` states it in one CSS gradient built from the same
 * `--jar-live` ivory — a radial gradient cannot be clipped out of step with
 * a canvas that holds only the body.
 *
 * `lit` is the one thing a caller chooses, and on a page it should be 1: the
 * world dims the creature to report how little is alive in your field, which
 * is a reading of your material. A page is not a reading of anything, so a
 * dimmed companion there would be saying something untrue about you.
 */
export function restPose(
  g: CanvasRenderingContext2D,
  size: number,
  ramp: Ramp,
  be: Being,
  lit = 1,
  /** Device pixels per CSS pixel. REQUIRED, and the reason is the bug this
      fixed: a default would silently restore it the first time somebody
      forgot the argument. */
  dpr: number,
  grain: CanvasPattern | null = null,
  /** "shut" for a page whose creature is reading with its eyes closed — a
      pose, not a behaviour: it never changes while the page is up. */
  eyes: "open" | "shut" = "open",
  /** 0..1, the reading glasses — on while it asks you something, as they are
      at home while it reviews with you. A caller eases it (`Companion`). */
  glasses = 0,
  /** 0..1, the thinking face the world wears with them. */
  thinking = 0,
  /** Where its head is turned (`towards`), or nowhere. */
  look = { x: 0, y: 0 },
  /** What it is doing back to the person, if anything (`gesture.ts`). */
  move: BodyPose | null = null,
): void {
  turnedPose(g, size, ramp, be, lit, dpr, (look.x + (move?.lookX ?? 0)) * LOOK_YAW, 0, look.y + (move?.lookY ?? 0), grain, eyes === "shut", glasses, thinking, move);
}
