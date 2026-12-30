/**
 * ═══ THE BODY, BENT ═══════════════════════════════════════════════════════
 *
 * A full cheek, a finger pressed into its side, a swallow going down
 * (`gesture.ts`). The body is baked once and never baked again for these: its
 * OUTLINE is bent, and the same picture is laid inside it.
 *
 * WHY NOT THE PICTURE ITSELF. Bent in sixty strips it took 10 ms a frame with
 * the processor slowed six times; an outline and one picture take 1.3, and a
 * hand laid down as a picture 0.2 where drawing its soft edge took 1.1
 * (measured 2026-12-29, 240 px on a phone's screen).
 */
import type { Being } from "./body";
import type { BodyPose } from "./gesture";
import { bodyPath } from "./raster";

type Pen = CanvasRenderingContext2D;
/** The outline of a being as points of a unit body, read off its one tracer. */
const outlines = new WeakMap<Being, Array<[number, number]>>();
function outline(be: Being): Array<[number, number]> {
  const known = outlines.get(be);
  if (known) return known;
  const points: Array<[number, number]> = [];
  let x = 0, y = 0;
  bodyPath({ beginPath() {}, closePath() {}, moveTo(a: number, b: number) { x = a; y = b; },
    bezierCurveTo(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
      for (let i = 1; i <= 14; i++) {
        const u = i / 14, v = 1 - u, p = v * v * v, q = 3 * v * v * u, r = 3 * v * u * u, s = u * u * u;
        points.push([p * x + q * ax + r * bx + s * cx, p * y + q * ay + r * by + s * cy]);
      }
      x = cx; y = cy;
    } } as unknown as Pen, 1, 1, be);
  outlines.set(be, points);
  return points;
}
const near = (y: number, at: number, reach: number) => Math.exp(-(((y - at) / reach) ** 2));
const CHEEK_Y = 0.13;
const isBent = (p: BodyPose | null): p is BodyPose => Boolean(p && (Math.abs(p.cheek) > 1e-3 || Math.abs(p.dent) > 1e-3 || p.bulge > 1e-3));
/** How wide a row is, and how far it is pushed aside, at height `y`. */
export function bentRow(p: BodyPose, y: number): { wide: number; aside: number } {
  const cheek = p.cheek * near(y, CHEEK_Y, 0.13), dent = p.dent * near(y, p.dentY, 0.2);
  return { wide: 1 + Math.abs(cheek) - Math.abs(dent) + p.bulge * near(y, p.bulgeY, 0.17), aside: (cheek + dent) / 2 };
}
/** The body's own outline, bent when it is. */
export function bentPath(g: Pen, bw: number, bh: number, be: Being, p: BodyPose | null): void {
  if (!isBent(p)) { bodyPath(g, bw, bh, be); return; }
  g.beginPath();
  for (const [x, y] of outline(be)) { const row = bentRow(p, y); g.lineTo((x * row.wide + row.aside) * bw, y * bh); }
  g.closePath();
}
/** The baked body, laid inside that outline. */
export function paintBody(g: Pen, body: HTMLCanvasElement, bw: number, bh: number, be: Being, p: BodyPose | null): void {
  if (!isBent(p)) { g.drawImage(body, -bw / 2, -bh / 2, bw, bh); return; }
  const grow = 1 + 2 * (Math.abs(p.cheek) + p.bulge), side = (p.cheek + p.dent) / 2 * bw;
  g.save();
  bentPath(g, bw, bh, be, p);
  g.clip();
  g.drawImage(body, -bw * grow / 2 + side, -bh * grow / 2, bw * grow, bh * grow);
  g.restore();
}

/** How much rounder a hand is in front than at its side. */
export const HAND_NEAR = 1.12;
