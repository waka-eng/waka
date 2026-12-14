// @vitest-environment jsdom
/**
 * ═══ THE WORLD'S FILM IS BAKED AT THE SCREEN'S OWN PIXELS ═══════════════
 *
 * Founder, 2026-12-11, after the device-pixel fix: "still blurry". Their
 * screenshots measured the creature sharp, but home's ground and the
 * creature's nubs carried a soft ~6-device-px mottle with no pixel-level
 * detail. The film over the world was baked in 2-CSS-px cells and magnified
 * 3x by the browser, while the principles sky they call crisp has
 * pixel-level film. `rasterFilm` bakes one value per DEVICE pixel, in a tile
 * exactly `FILM_CSS_PX * dpr` device pixels square, so it is laid at 1:1.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `document.createElement` for "canvas"
 * only: jsdom has no canvas, so a minimal 2D context records the one
 * `putImageData` the bake makes. Nothing is drawn; the test reads the bytes
 * the bake wrote, which is the claim. `Math.random` is left real: the claim
 * is about how many distinct values there are, not which ones.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FILM_CSS_PX, rasterFilm } from "../src/canvas/palette";

let written: Uint8ClampedArray | null = null;
function stubCanvas() {
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    if (tag !== "canvas") return real(tag);
    const c = { width: 0, height: 0, getContext: () => ({
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img: { data: Uint8ClampedArray }) => { written = img.data; },
    }) };
    return c as unknown as HTMLCanvasElement;
  }) as typeof document.createElement);
}
afterEach(() => { vi.restoreAllMocks(); written = null; });

describe("the world's film", () => {
  it.each([1, 2, 3])("is baked at %i device pixels per CSS pixel, one value per device pixel", (dpr) => {
    stubCanvas();
    const tile = rasterFilm([20, 24, 40], dpr)!;
    expect(tile.width, "the tile is not laid 1:1 on the screen").toBe(FILM_CSS_PX * dpr);
    expect(tile.height).toBe(FILM_CSS_PX * dpr);
    const px = written!;
    const w = tile.width;
    /* In 2-px cells, half of all horizontal neighbours are equal; per pixel
       almost none are. */
    let equal = 0, pairs = 0;
    for (let y = 0; y < w; y++) for (let x = 0; x + 1 < w; x++) {
      const i = (y * w + x) * 4;
      pairs++;
      if (px[i] === px[i + 4]) equal++;
    }
    expect(equal / pairs, "neighbouring pixels share a value: the film is in cells again").toBeLessThan(0.05);
  });
});
