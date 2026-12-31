/**
 * WHAT A PAGE NEEDS OF THE WORLD'S PALETTE: its colours, read off the root, and
 * its film. Apart from `palette.ts`, which bakes the whole world and which the
 * first screen, drawing one creature, would otherwise carry (2026-12-31).
 */
import { type Ramp } from "../lib/appearance";
import { GRAIN_AMP, GRAIN_PX, GRAIN_TILE, makeSprite, parseColor } from "./sprites";

/**
 * TEXTURE, AND ENOUGH OF IT TO SEE.
 *
 * A tile of noise laid over the whole canvas every frame, as one fillRect with
 * a baked pattern — no filter, no per-frame noise. The previous pass ran it at
 * 0.05 alpha with a one-device-pixel cell, which is to say invisibly, and that
 * smooth vector cleanliness is a named cause of the look the founder rejected.
 * So each skin sets its own CELL SIZE (coarse grain is what you can actually
 * see), its own swing, and its own colour cast — grain that is purely
 * luminance reads as a filter, grain that carries the ground's own warmth
 * reads as the material.
 */
export function rasterGrain(cast: [number, number, number]): HTMLCanvasElement | null {
  /* ═══ THE FILM STAYS AT CSS RESOLUTION, AND THE REASON IS MEASURED ═══
     An attempt on 2026-10-12 baked this at `GRAIN_PX * dpr` to stop the
     browser magnifying it 3x on a phone. The magnification is real — a
     128px tile in a 128 CSS px box, measured at exactly 3.00x — and
     sharpening it measured +15% on the film in isolation. It was still
     wrong, and a review measured why.

     IT CANNOT BE THE BLUR ANYBODY SEES. The layer is `opacity: 0.035` at
     normal blend: composited over the ground it is a 9-out-of-255
     perturbation. A 96.5%-transparent additive dither cannot soften an
     edge beneath it. `claims.css` already names the threshold — "over
     ~0.05 it becomes texture" — so this is tuned below perceptibility on
     purpose.

     AND SHARPENING IT BREAKS WHAT IT IS FOR. This film exists to dissolve
     8-bit contour banding in the companion's glow. A hard 6-device-px cell
     guarantees six identical adjacent pixels, where the magnified cell's
     ramped edge broke a run almost every pixel: measured over 6 trials x
     24 scanlines, mean flat runs grew 2.21 -> 3.05 at dpr 3 and 1.69 ->
     2.36 at dpr 2 — a 38-40% WORSE dither at identical amplitude. The
     blurry tile was, by accident, the better one.

     It also coarsened the creature's matte — which `rasterBody` lays at
     14% over a light body, the one place this grain is actually visible —
     by 45-61% of its fine texture, and took the tile's backing store from
     64KB to 576KB.

     THE SELF-REFUTING PART, which is the lesson worth keeping: the
     sharpening was measured in Chromium at dpr 3, while the defect it
     claimed to fix does not reproduce in Chromium at dpr 3. Both cannot be
     true of one cause. ANY CANDIDATE THAT REPRODUCES HERE IS NOT THE
     FOUNDER'S SYMPTOM — four attempts have now died on that sentence. */
  const cell = GRAIN_PX;
  const cells = GRAIN_TILE;
  const D = cell * cells;
  const [c, g] = makeSprite(D);
  if (!g) return null;
  const img = g.createImageData(D, D);
  const px = img.data;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      /* one value per CELL, not per pixel: this is what makes it visible */
      const n = (Math.random() - 0.5) * 255 * GRAIN_AMP;
      const r = 128 + n + (cast[0] - 128) * 0.16;
      const gr = 128 + n + (cast[1] - 128) * 0.16;
      const b = 128 + n + (cast[2] - 128) * 0.16;
      for (let y = 0; y < cell; y++) {
        const row = ((cy * cell + y) * D + cx * cell) * 4;
        for (let x = 0; x < cell; x++) {
          const i = row + x * 4;
          px[i] = r;
          px[i + 1] = gr;
          px[i + 2] = b;
          px[i + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * ═══ THE FILM OVER THE WORLD, AT THE SCREEN'S OWN PIXELS ═══════════════
 *
 * Founder, 2026-12-11, with home beside the principles sky after the
 * device-pixel fix had shipped: "still blurry". Measured on those
 * screenshots, not reproduced here:
 *   - the creature's body and edges are now device-sharp (an edge is one or
 *     two device px; no 3-phase upscale signature);
 *   - home's GROUND and the creature's NUBS carry a soft ~6-device-px
 *     mottle and almost no pixel-level detail (fine std 0.2 and 0.16);
 *   - the principles sky's ground, which the founder calls crisp, has
 *     pixel-level film (fine std 1.68) at the same coarse strength.
 * That mottle is this layer: `rasterGrain`'s 2-CSS-px cells, magnified 3x
 * and smoothed by the browser. Its strength (0.035, about 4.5 levels over a
 * light nub) is too faint to soften an edge, but over a flat light surface
 * a smoothed blotch is exactly what out-of-focus looks like.
 *
 * So the film is now baked at the screen's own pixels, one value for each.
 * This answers the note in `rasterGrain`: the dither argument there was
 * against HARD 6-px cells, which make runs of six identical pixels; a value
 * per device pixel breaks a run at every pixel, the best dither there is.
 * The creature's own matte (`rasterBody`) keeps `rasterGrain`, so its body is
 * unchanged. The tile repeats every `FILM_CSS_PX` CSS px: at 3% opacity
 * random noise shows no repeat, and the tile stays a small data URI.
 */
export const FILM_CSS_PX = 64;
export function rasterFilm(cast: [number, number, number], dpr: number): HTMLCanvasElement | null {
  const D = Math.max(1, Math.round(FILM_CSS_PX * Math.min(Math.max(dpr, 1), 4)));
  const [c, g] = makeSprite(D);
  if (!g) return null;
  const img = g.createImageData(D, D);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (Math.random() - 0.5) * 255 * GRAIN_AMP;
    px[i] = 128 + n + (cast[0] - 128) * 0.16;
    px[i + 1] = 128 + n + (cast[1] - 128) * 0.16;
    px[i + 2] = 128 + n + (cast[2] - 128) * 0.16;
    px[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * THE RAMP, READ OFF THE ROOT — once, for the world's palette and for every
 * creature drawn off the world's canvas (a page's `Companion`, the walk to
 * the timeless page, a share card), so each is lit by the stylesheet rather
 * than by a copy of its values, and the warm/cold decision stays in one
 * place.
 *
 * Every colour the canvas paints with lives in jar.css beside the ones the
 * DOM paints with, so the surface is ONE block to read and one to change.
 */
export function rampFromCss(root: HTMLElement): Ramp {
  const cs = getComputedStyle(root);
  const v = (name: string, fallback: string) =>
    parseColor(cs.getPropertyValue(name).trim() || fallback);
  return {
    live: v("--jar-live", "#fff2dc"),
    liveEdge: v("--jar-live-edge", "#f7ead4"),
    liveBloom: v("--jar-live-bloom", "#ffedd0"),
    fade: v("--jar-fade", "#b9c4d1"),
    dorm: v("--jar-dorm", "#28323f"),
    dust: v("--jar-dust", "#cdd8e6"),
    /* These fallbacks MUST match jar.css's warm ivory. A cold fallback here
       deletes the one channel that tells an agent's body from yours —
       coolRamp() shifts an agent a step colder, and a companion that starts
       cold has nothing left to step. pal.body is baked once, so a single
       miss (stylesheet not yet applied, or a root outside `.jar`) would bake
       a cold companion for the whole session. */
    bodyLit: v("--jar-body-lit", "#f7f1e4"),
    bodyShade: v("--jar-body-shade", "#a49b8c"),
  };
}
