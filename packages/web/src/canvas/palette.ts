import { type Ramp } from "../lib/appearance";
import { ditherAlpha, makeSprite, mix, rasterBloom, rgbCss } from "./sprites";
import { rampFromCss, rasterFilm, rasterGrain } from "./ramp";
import { OWNER_BEING, type Being } from "../character/body";
import { bakeTiers, coolRamp, rasterBody } from "../character/raster";

/** The radius each layer of the creature's glow is baked at; it is scaled at draw. */
const GLOW_PX = 82.5;

/**
 * EVERY SPRITE THE WORLD OWNS, RASTERED ONCE.
 *
 * A `Palette` is the whole drawable inventory for one skin at one device pixel
 * ratio: the companion's aura, motes, the seam, the grain, the
 * vignette, and the companion's baked bodies. `buildPalette` makes one; the
 * frame loop only ever reads it.
 *
 * One reason to exist: this is the boundary between work done once and work
 * done sixty times a second. `createRadialGradient`, `ctx.filter` and
 * `shadowBlur` appear in this file and must appear nowhere the loop can reach
 * — that is the performance discipline of the whole page, and putting every
 * such call behind one function is how it stays true.
 */
export interface Palette {
  dpr: number;
  ramp: Ramp;
  /**
   * The companion's four aura layers, each with a slightly different falloff
   * curve — four identical curves stacked at four radii is exactly how faint
   * banding becomes visible banding.
   */
  auraLayers: HTMLCanvasElement[];
  /** One tiny point; motes and background sparkles share it. */
  mote: HTMLCanvasElement;
  /** The lit seam that travels across the companion as it turns. */
  seam: HTMLCanvasElement;
  /**
   * THE FILM GRAIN LIVES ON A DOM LAYER, NOT IN THE CANVAS.
   *
   * `overlay` blends against its BACKDROP, and the canvas is transparent
   * wherever nothing was drawn — where alpha is zero the blend degenerates to
   * source-over, so a grain tile centred on mid-grey was laying a flat 7%
   * grey sheet over the whole frame, every frame. The image had no true black
   * anywhere and read as milky: the pass did the exact opposite of what its
   * own comment said it did.
   *
   * On a DOM layer above the canvas the backdrop is opaque, so overlay runs
   * its real response curve (peaking in the midtones, leaving black black);
   * the tile is sized in CSS pixels rather than device pixels; it covers the
   * TYPE as well as the world, so the poster wears the same emulsion as the
   * frame; and it costs no per-frame work at all. The grain belongs to the
   * LENS, not to the world — which is also why it must not ride the camera.
   */
  grainUrl: string | null;
  /** Baked once, stretched over the viewport: the photographic corner fall. */
  vignette: HTMLCanvasElement;
  /** [dimTier] — the OWNER's companion, matte and hand-made. */
  body: HTMLCanvasElement[];
  /**
   * The same emulsion, as a pattern, kept so a being baked later in the
   * session wears the identical film — with only its ORIGIN moved. Phase is
   * anti-cloning texture, never an identity signal.
   */
  bodyGrain: CanvasPattern | null;
  /**
   * Every other being in the world, baked once each on the wall's first wake
   * and held for the session. A wall never renders half-baked: the sprites
   * exist before the column is ever drawn.
   */
  beings: Map<string, BeingSprites>;
}

/**
 * A soft vertical band of light — the lit seam that drifts across the
 * companion as it turns, and the only thing that keeps the rotation legible
 * once the eyes have gone round the back. Baked once; the frame loop only
 * moves it.
 */
function rasterSeam(dpr: number): HTMLCanvasElement {
  const w = Math.max(8, Math.ceil(64 * dpr));
  const h = Math.max(2, Math.ceil(4 * dpr));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return c;
  const grd = g.createLinearGradient(0, 0, w, 0);
  grd.addColorStop(0, "rgba(255,255,255,0)");
  grd.addColorStop(0.5, "rgba(255,255,255,1)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  return c;
}

/** A plain soft-edged dot, in the air's own colour. */
function rasterDot(
  dpr: number,
  px: number,
  falloff: number,
  rgb: [number, number, number] = [255, 255, 255],
): HTMLCanvasElement {
  const D = Math.ceil(px * dpr);
  const [c, g] = makeSprite(D);
  if (!g) return c;
  const grd = g.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, D / 2);
  grd.addColorStop(0, rgbCss(rgb, 1));
  grd.addColorStop(Math.max(0, 1 - falloff), rgbCss(rgb, 1));
  grd.addColorStop(1, rgbCss(rgb, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, D, D);
  return c;
}

/**
 * A photographic vignette: nothing in the middle, darkening to the corners.
 * Baked square and stretched over whatever viewport it finds — a vignette is
 * soft enough that the stretch is invisible, and this way a resize costs
 * nothing. Moonlight only; it is a photographic idea, not a page-wide one.
 */
function rasterVignette(dpr: number): HTMLCanvasElement {
  const D = Math.ceil(256 * dpr);
  const [c, g] = makeSprite(D);
  if (!g) return c;
  const grd = g.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, D / 2);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    grd.addColorStop(t, `rgba(0,0,0,${(Math.pow(t, 2.4)).toFixed(4)})`);
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, D, D);
  ditherAlpha(g, D);
  return c;
}

/**
 * The WAKA companion: a drop of light that came to rest.
 *
 * Not Auwa's character — that is another brand's illustrated being by a named
 * artist. We take only the register (small, soft, luminous, matte, tiny dot
 * eyes on a dark ground) and draw WAKA's own silhouette: a rounded pebble-drop,
 * a wide slightly asymmetric oval with a generous dome and a flat-ish resting
 * base. No arms, no legs, no dome-head proportions.
 *
 * `tier` dims it toward quiet: at full inspiration it is warm off-white, and
 * with nothing alive in the jar it fades to a muted stone. That the companion
 * goes quiet when the jar does is the whole point.
 */

/** The bakes one after another, giving way between them, so whoever draws while a
    person may press (`Home.tsx`, once its words stand) can stop at each. */
export function* bakePalette(
  root: HTMLElement,
  dpr: number,
  ctx: CanvasRenderingContext2D,
): Generator<void, Palette, void> {
  const ramp = rampFromCss(root);
  const grainTile = rasterGrain(ramp.dorm);
  /* the same tile, as a pattern, for the one bake that genuinely has an
     opaque backdrop to blend against: the companion's own body */
  const bodyGrain = grainTile ? ctx.createPattern(grainTile, "repeat") : null;
  yield;
  const body = bakeTiers((tier) => rasterBody(dpr, tier, bodyGrain, ramp, OWNER_BEING));
  yield;
  /* NO ORB SHEETS (2026-10-15). The discs, their blooms, the hued sheets for
     other people's memories and the focused orb's aura were baked here for
     every size and brightness, for the field painter. The painter and the
     balls are deleted, so the bake went with them. */
  const auraLayers: HTMLCanvasElement[] = [];
  for (let i = 0; i < 4; i++) {
    auraLayers.push(rasterBloom(mix(ramp.liveBloom, ramp.live, i * 0.18), GLOW_PX, dpr, 2 + i * 0.2));
    if (i === 1) yield;
  }
  yield;
  /* NO CLOUDS (2026-12-28): two of 900 by 900 pixels were baked and dithered
     here on every opening of home, for a sky nothing draws any more. */
  /* nothing tainted has ever touched this canvas — it is generated noise —
     so reading it back is safe */
  /* the DOM film is its own bake, at device pixels (`rasterFilm`) */
  const film = rasterFilm(ramp.dorm, dpr);
  const grainUrl = film ? film.toDataURL() : null;
  yield;
  return {
    dpr,
    ramp,
    auraLayers,
    mote: rasterDot(dpr, 16, 0.9, ramp.dust),
    seam: rasterSeam(dpr),
    grainUrl,
    vignette: rasterVignette(dpr),
    body,
    bodyGrain,
    beings: new Map(),
  };
}

/** The same palette with its two sharp things baked larger, for a still drawn
    bigger than the screen. The creature keeps its own grain; the glows, the
    seam and the vignette are soft and are only enlarged. */
export function sharperPalette(pal: Palette, dpr: number): Palette {
  return { ...pal, dpr, mote: rasterDot(dpr, 16, 0.9, pal.ramp.dust), body: bakeTiers((tier) => rasterBody(dpr, tier, pal.bodyGrain, pal.ramp, OWNER_BEING)), beings: new Map() };
}

/** All of it at once: a new screen ratio, under a loop that is already drawing. */
export function buildPalette(root: HTMLElement, dpr: number, ctx: CanvasRenderingContext2D): Palette {
  const bakes = bakePalette(root, dpr, ctx);
  for (;;) {
    const step = bakes.next();
    if (step.done) return step.value;
  }
}

/**
 * THE COMPANION, BAKED.
 *
 * `body.ts` beside this file says what a being IS — its proportions, its hue,
 * whether it is an agent. This says how one becomes pixels: the silhouette
 * (`bodyPath`), the four dim tiers of body sprite (`rasterBody`), the whole
 * appearance assembled once (`bakeBeing`), and the quantisation that makes an
 * agent read as machine-made (`pixelate`).
 *
 * One reason to exist: everything here runs at load, at a skin switch, or at a
 * DPR change — never inside a frame. The loop draws these sprites and never
 * makes one, and giving the baking its own file is what makes that rule
 * visible rather than merely intended.
 *
 * It lives under `character/` rather than `canvas/` because the subject decides
 * the home: `canvas/sprites.ts` bakes anything, this bakes a being. That also
 * settles what looked like a cycle — `buildPalette` calls `rasterBody` — since
 * the chain now runs canvas/palette -> character/raster -> canvas/sprites ->
 * lib, one direction only, with no signature changed to achieve it.
 */
export interface BeingSprites {
  body: HTMLCanvasElement[];
}
/**
 * HOW COARSE A MACHINE'S FORM IS. Roughly how many cells the body is quantised
 * to across its width — low enough to be unmistakable at a glance on a phone,
 * high enough that the silhouette is still the same species.
 */
export const MACHINE_CELLS = 20;
/**
 * SNAP A BAKED FORM TO A GRID.
 *
 * An agent is not another individual, it is another KIND of mind, and the hash
 * ladders alone could never say that — they vary proportion, which reads as
 * "someone else", not as "something else". So a machine's body is baked once
 * through a grid: rendered small and blown back up with interpolation off, so
 * its edges are steps rather than curves.
 *
 * It happens HERE, at the bake, and that is the whole point — the sprite that
 * comes out is the same size as every other body sprite, so the draw pass
 * cannot tell the difference and the frame loop does no extra work at all.
 */
function pixelate(src: HTMLCanvasElement, cells: number): HTMLCanvasElement {
  const small = Math.max(4, Math.round(cells));
  const [lo, lg] = makeSprite(small);
  if (!lg) return src;
  lg.imageSmoothingEnabled = true;
  lg.drawImage(src, 0, 0, small, small);
  const [out, og] = makeSprite(src.width);
  if (!og) return src;
  /* the step: no interpolation on the way back up, or the grid dissolves into
     exactly the smooth edge it exists to replace */
  og.imageSmoothingEnabled = false;
  og.drawImage(lo, 0, 0, src.width, src.height);
  return out;
}
/**
 * Bake a being. Called once per wall, never per frame — the frame loop has no
 * business making a gradient, and that rule does not soften because there is
 * more than one companion now.
 */
export function bakeBeing(
  pal: Palette,
  key: string,
  be: Being,
  cool: boolean,
  machine: boolean,
): BeingSprites {
  const got = pal.beings.get(key);
  if (got) return got;
  const ramp = coolRamp(pal.ramp, cool);
  let grain = pal.bodyGrain;
  if (grain && (be.grainPhase[0] !== 0 || be.grainPhase[1] !== 0)) {
    try {
      grain.setTransform(
        new DOMMatrix().translate(be.grainPhase[0], be.grainPhase[1]),
      );
    } catch {
      /* no DOMMatrix on this engine: the film is simply in phase, which costs
         nothing but a little anti-cloning texture */
    }
  }
  const body = bakeTiers((t) => {
    const tier = rasterBody(pal.dpr, t, grain, ramp, be);
    return machine ? pixelate(tier, MACHINE_CELLS) : tier;
  });
  if (grain) {
    try {
      grain.setTransform(new DOMMatrix());
    } catch {
      /* as above */
    }
  }
  /* Its glow is the world's own four layers (`Palette.auraLayers`), whoever it is. */
  const made = { body };
  pal.beings.set(key, made);
  return made;
}
