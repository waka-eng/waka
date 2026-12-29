/**
 * ═══ A PICTURE OF HOME ════════════════════════════════════════════════════
 *
 * Founder, 2026-12-29, with a thought in WAKA's bubble: "I want a way to take
 * a screenshot of this view and basically I want it to be exactly the same
 * thing as what I'm like seeing basically here but just remove the bottom
 * thought remove the settings icon and the bottom bar."
 *
 * So it is home and not a card about home. The world is home's own `draw`, on
 * the moment on screen, onto larger paper (`SimApi.still`); the film is the
 * same tile; the bubble is painted from what the browser computed for the one
 * on screen, its words where the browser put them (`lib/css-paint`). Nothing
 * is described twice, so nothing can drift.
 *
 * Nothing here touches the network. The picture is made on the device and
 * stays there until the person sends it.
 */
import { FILM_CSS_PX } from "../canvas/palette";
import { screenRatio } from "../canvas/scale";
import { onPixels, paintBox, paintWords, pseudoBox, type Box } from "./css-paint";

/** Up to here the window is a phone, and the picture is all of it. */
export const WHOLE_VIEW = 560;
const AIR = 72;
/** Enough for a story or a post, whatever the window. */
export const LEAST_WIDE = 1080;
/** The most a phone will hold in one canvas without complaint, in pixels. */
const MOST = 16_000_000;

const whole = (box: Box): Box => { const x = Math.round(box.x), y = Math.round(box.y); return { x, y, w: Math.round(box.x + box.w) - x, h: Math.round(box.y + box.h) - y }; };

/**
 * What the picture holds. A phone: the view. A wider window: the bubble and
 * WAKA with air round them, four wide to five tall, as the founder cuts it by
 * hand, and squarer (then wider) where the window or a bubble beside WAKA asks.
 */
export function pictureArea(view: { w: number; h: number; /** Where the way back and the acts stand, which a cut picture keeps clear of. */ foot?: number }, subject: Box): Box {
  if (view.w <= WHOLE_VIEW && view.h >= view.w) return { x: 0, y: 0, w: view.w, h: view.h };
  const most = view.foot && view.foot - AIR / 3 >= subject.y + subject.h + AIR / 2 ? view.foot - AIR / 3 : view.h;
  const h = Math.min(most, Math.max(subject.h + AIR * 2, (subject.w + AIR * 2) * (subject.w > subject.h * 1.6 ? 0.625 : 1.25)));
  const w = Math.min(view.w, Math.max(subject.w + AIR * 2, h * 0.8));
  const at = (middle: number, size: number, most: number) => Math.min(Math.max(0, middle - size / 2), most - size);
  return whole({ x: at(subject.x + subject.w / 2, w, view.w), y: at(subject.y + subject.h / 2, h, most), w, h });
}

/** Three pixels for one at least, and never under a post's own width. */
export function pictureScale(area: Box, ratio: number): number {
  const wanted = Math.max(3, Math.min(ratio || 1, 4), LEAST_WIDE / area.w);
  return Math.min(wanted, Math.sqrt(MOST / (area.w * area.h)));
}

/** For the picture that gets the person's own lines: as tall as the window lets it be, so there is night under WAKA for them. */
export function tallArea(view: { w: number; h: number }, subject: Box): Box {
  if (view.w <= WHOLE_VIEW && view.h >= view.w) return { x: 0, y: 0, w: view.w, h: view.h };
  const w = Math.min(view.w, Math.max(subject.w + AIR / 2, view.h * 0.5625)), x = Math.min(Math.max(0, subject.x + subject.w / 2 - w / 2), view.w - w);
  return whole({ x, y: 0, w, h: view.h });
}

const FACES_BY_MS = 400;

export const bubbleOn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(".jar-mouth .jar-char-bubble")].at(-1) ?? null;

export interface HomePicture { blob: Blob; area: Box; scale: number; /** Where the bubble and WAKA stand in it, in its own pixels of the screen. */ bubble?: Box; being?: Box }

export async function takeHomePicture(root: HTMLElement, sim: {
  still: (area: Box, scale: number) => HTMLCanvasElement | null;
  creatureAt: () => { x: number; y: number; size: number } | null;
}, foot?: number, tall = false): Promise<HomePicture> {
  const slot = bubbleOn(root), body = slot?.querySelector<HTMLElement>(".jar-char-bubble-body"), being = sim.creatureAt();
  if (!slot || !body || !being) throw new Error("Nothing stands in the bubble");
  /* A face still on its way (a slow line, none at all) is not waited for: the
     screen is standing in the one it has, and so does the picture. */
  await Promise.race([document.fonts?.ready, new Promise(done => { window.setTimeout(done, FACES_BY_MS); })]);
  const edge = root.getBoundingClientRect();
  const boxOf = (node: Element): Box => { const r = node.getBoundingClientRect(); return { x: r.left - edge.left, y: r.top - edge.top, w: r.width, h: r.height }; };
  const said = boxOf(body), r = being.size * 0.62;
  const left = Math.min(said.x, being.x - r), top = Math.min(said.y, being.y - r);
  const subject = { x: left, y: top, w: Math.max(said.x + said.w, being.x + r) - left, h: Math.max(said.y + said.h, being.y + r) - top };
  const area = tall ? tallArea({ w: edge.width, h: edge.height }, subject) : pictureArea({ w: edge.width, h: edge.height, foot }, subject), scale = pictureScale(area, screenRatio());

  const drawn = sim.still(area, scale);
  if (!drawn) throw new Error("The world could not be drawn");
  const sheet = document.createElement("canvas");
  sheet.width = Math.round(area.w * scale);
  sheet.height = Math.round(area.h * scale);
  const pen = sheet.getContext("2d");
  if (!pen) throw new Error("No canvas");
  const place = () => pen.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
  place();
  /* the night, then the world, then the film over both */
  paintBox(pen, { x: 0, y: 0, w: edge.width, h: edge.height }, getComputedStyle(root), scale);
  const night = root.querySelector(".jar-atmos");
  if (night) paintBox(pen, boxOf(night), getComputedStyle(night), scale);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.drawImage(drawn, 0, 0);
  drawn.width = drawn.height = 0;
  place();
  await film(pen, root, edge);
  /* A canvas shadow and a clip outlive neither of these: each saves and restores. */
  const slotBox = boxOf(slot), paper = onPixels(said, scale);
  paintBox(pen, paper, getComputedStyle(body), scale);
  for (const name of ["::before", "::after"] as const) {
    const style = getComputedStyle(body, name), at = pseudoBox(said, style);
    if (at) paintBox(pen, name === "::before" ? paper : onPixels(at, scale), style, scale);
  }
  paintWords(pen, body, { x: edge.left, y: edge.top }, scale);
  const bridge = getComputedStyle(slot, "::after"), under = pseudoBox(slotBox, bridge);
  if (under) paintBox(pen, under, bridge, scale);

  const blob = await new Promise<Blob | null>(done => sheet.toBlob(done, "image/png"));
  sheet.width = sheet.height = 0;
  if (!blob) throw new Error("The picture could not be made");
  const inside = (box: Box): Box => ({ ...box, x: box.x - area.x, y: box.y - area.y });
  return { blob, area, scale, bubble: inside(said), being: inside({ x: being.x - being.size / 2, y: being.y - being.size / 2, w: being.size, h: being.size }) };
}

/** The film on the lens, the same tile the screen wears (`rasterFilm`). */
async function film(pen: CanvasRenderingContext2D, root: HTMLElement, edge: DOMRect) {
  const node = root.querySelector(".jar-grain"), style = node && getComputedStyle(node), url = style && /url\("?(data:[^")]+)"?\)/.exec(style.backgroundImage)?.[1];
  if (!style || !url) return;
  const tile = new Image();
  tile.src = url;
  try { await tile.decode(); } catch { return; }
  pen.save();
  pen.globalAlpha = parseFloat(style.opacity || "1");
  for (let y = 0; y < edge.height; y += FILM_CSS_PX) for (let x = 0; x < edge.width; x += FILM_CSS_PX) pen.drawImage(tile, x, y, FILM_CSS_PX, FILM_CSS_PX);
  pen.restore();
}
