/**
 * A BOX AS THE STYLESHEET DRAWS IT, DRAWN ON A CANVAS.
 *
 * For the picture of home (`lib/home-picture.ts`). The bubble there must be the
 * one on the screen, and a second description of it (this fill, those halos)
 * would be another bubble the first time `material.css` changed. So nothing
 * about the bubble is written here: its fill, shadows, corners and clip are
 * read from what the browser computed, and this only knows how CSS paints them.
 *
 * It knows the forms home uses: radial and linear gradients in percentages,
 * outer and inset shadows, elliptical corners, a clipped inset. What it does
 * not know it leaves out, and `picture-of-home.test.ts` fails on a value it
 * could not read.
 */

export interface Box { x: number; y: number; w: number; h: number }
type Corner = [number, number];
/** Top left, top right, bottom right, bottom left. */
export type Corners = [Corner, Corner, Corner, Corner];

/** Splits on a separator outside every bracket. */
export function splitTop(text: string, by: "," | " " = ","): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth += 1;
    else if (c === ")") depth -= 1;
    else if (c === by && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map(part => part.trim()).filter(Boolean);
}

const length = (value: string, of: number) => value.endsWith("%") ? parseFloat(value) / 100 * of : parseFloat(value) || 0;
const isColour = (value: string) => /^(rgba?|hsla?|color|oklab|oklch|lab|lch)\(|^#|^transparent$|^[a-z]+$/i.test(value) && value !== "inset";

export function cornersOf(style: CSSStyleDeclaration, w: number, h: number): Corners {
  const one = (value: string): Corner => { const [x = "0", y = x] = value.split(" "); return [length(x, w), length(y, h)]; };
  const all = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(one) as Corners;
  /* Corners that do not fit are all made smaller together, as CSS does. */
  const fit = Math.min(1, w / (all[0][0] + all[1][0] || 1), w / (all[3][0] + all[2][0] || 1), h / (all[0][1] + all[3][1] || 1), h / (all[1][1] + all[2][1] || 1));
  return all.map(([x, y]) => [x * fit, y * fit]) as Corners;
}

/** A box on whole pixels of the paper, as a screen draws one: no soft edge. */
export const onPixels = ({ x, y, w, h }: Box, scale: number): Box => {
  const at = (value: number) => Math.round(value * scale) / scale;
  return { x: at(x), y: at(y), w: at(x + w) - at(x), h: at(y + h) - at(y) };
};

/** The corners of the box once a shadow has grown (or shrunk) it. */
const grown = (corners: Corners, by: number): Corners => corners.map(([x, y]) => [x > 0 ? Math.max(0, x + by) : 0, y > 0 ? Math.max(0, y + by) : 0]) as Corners;

function trace(pen: CanvasRenderingContext2D, { x, y, w, h }: Box, [tl, tr, br, bl]: Corners) {
  const q = Math.PI / 2;
  pen.moveTo(x + tl[0], y);
  pen.lineTo(x + w - tr[0], y);
  pen.ellipse(x + w - tr[0], y + tr[1], tr[0], tr[1], 0, -q, 0);
  pen.lineTo(x + w, y + h - br[1]);
  pen.ellipse(x + w - br[0], y + h - br[1], br[0], br[1], 0, 0, q);
  pen.lineTo(x + bl[0], y + h);
  pen.ellipse(x + bl[0], y + h - bl[1], bl[0], bl[1], 0, q, 2 * q);
  pen.lineTo(x, y + tl[1]);
  pen.ellipse(x + tl[0], y + tl[1], tl[0], tl[1], 0, 2 * q, 3 * q);
  pen.closePath();
}

export interface Shadow { colour: string; x: number; y: number; blur: number; spread: number; inset: boolean }
export function shadowsOf(value: string): Shadow[] {
  if (!value || value === "none") return [];
  return splitTop(value).map(one => {
    const parts = splitTop(one, " ");
    const [x = 0, y = 0, blur = 0, spread = 0] = parts.filter(part => /^-?[\d.]/.test(part)).map(parseFloat);
    return { colour: parts.find(isColour) ?? "transparent", x, y, blur, spread, inset: parts.includes("inset") };
  });
}

export interface Stop { at: number; colour: string }
/** Colour stops with every place filled in, as CSS fills them. */
export function stopsOf(parts: string[]): Stop[] {
  const known = parts.map(part => { const [colour = "transparent", at] = splitTop(part, " "); return { colour, at: at === undefined ? null : parseFloat(at) / 100 }; });
  if (known[0] && known[0].at === null) known[0].at = 0;
  const last = known.at(-1);
  if (last && last.at === null) last.at = 1;
  for (let i = 1; i < known.length; i++) {
    if (known[i]!.at !== null) continue;
    let next = i;
    while (known[next]!.at === null) next += 1;
    const from = known[i - 1]!.at!, step = (known[next]!.at! - from) / (next - i + 1);
    for (let k = i; k < next; k++) known[k]!.at = from + step * (k - i + 1);
  }
  /* A stop that is fully clear is CSS's "the neighbour's colour, gone": a canvas
     would grey on the way (rgba(0,0,0,0) is black). */
  return known.map((stop, i) => ({ at: stop.at!, colour: /rgba\(0, ?0, ?0, ?0\)|^transparent$/.test(stop.colour) ? cleared((known[i - 1] ?? known[i + 1])?.colour ?? stop.colour) : stop.colour }));
}
function cleared(colour: string): string {
  if (colour.startsWith("color(")) return colour.replace(/\s*(\/[^)]*)?\)$/, " / 0)");
  const [r = "0", g = "0", b = "0"] = colour.match(/[\d.]+/g) ?? [];
  return `rgba(${r}, ${g}, ${b}, 0)`;
}

export type Gradient =
  | { kind: "linear"; stops: Stop[] }
  | { kind: "radial"; rx: number; ry: number; cx: number; cy: number; stops: Stop[] };
/** One background layer over a box of this size; null for a form it does not know. */
export function gradientOf(value: string, w: number, h: number): Gradient | null {
  const inside = /^(linear|radial)-gradient\((.*)\)$/s.exec(value.trim());
  if (!inside) return null;
  const parts = splitTop(inside[2]!);
  if (inside[1] === "linear") {
    if (parts[0] === "to bottom" || parts[0] === "180deg") parts.shift();
    else if (!isColour(splitTop(parts[0] ?? "", " ")[0] ?? "")) return null;
    return { kind: "linear", stops: stopsOf(parts) };
  }
  let rx = w / 2, ry = h / 2, cx = w / 2, cy = h / 2;
  if (!isColour(splitTop(parts[0] ?? "", " ")[0] ?? "") || /^(closest-side|ellipse|at)\b/.test(parts[0]!)) {
    const [size = "", place] = parts.shift()!.split(/(?:^| )at /);
    const [x = "50%", y = "50%"] = (place ?? "50% 50%").split(" ");
    cx = length(x, w); cy = length(y, h);
    const given = size.replace("ellipse", "").trim();
    if (given === "closest-side") { rx = Math.min(cx, w - cx); ry = Math.min(cy, h - cy); }
    else if (given) { const [a = "0", b = a] = given.split(" "); rx = length(a, w); ry = length(b, h); }
    else return null;
  }
  return { kind: "radial", rx, ry, cx, cy, stops: stopsOf(parts) };
}

/** `inset(8px -24px -40px)` as a box, or null for no clip. */
export function clipOf(value: string, { x, y, w, h }: Box): Box | null {
  const inside = /^inset\(([^)]*)\)$/.exec(value);
  if (!inside) return null;
  const [t = "0", r = t, b = t, l = r] = inside[1]!.split(" ");
  const top = length(t, h), right = length(r, w), bottom = length(b, h), left = length(l, w);
  return { x: x + left, y: y + top, w: w - left - right, h: h - top - bottom };
}

/** How far off the paper a shape stands while only its shadow is wanted. */
const AWAY = 20_000;

/** The box's own light and fill: halos, colour, gradients, inner light. */
export function paintBox(pen: CanvasRenderingContext2D, box: Box, style: CSSStyleDeclaration, scale: number) {
  if (style.display === "none" || style.visibility === "hidden" || !(box.w > 0) || !(box.h > 0)) return;
  const corners = cornersOf(style, box.w, box.h), shadows = shadowsOf(style.boxShadow);
  pen.save();
  pen.globalAlpha *= parseFloat(style.opacity || "1");
  const clip = clipOf(style.clipPath, box);
  if (clip) { pen.beginPath(); pen.rect(clip.x, clip.y, clip.w, clip.h); pen.clip(); }

  /* A canvas shadow is measured in the paper's own pixels and ignores the
     transform; the shape that casts it is drawn off the paper. */
  const cast = (shadow: Shadow, shape: () => void) => {
    pen.save();
    pen.shadowColor = shadow.colour;
    pen.shadowBlur = shadow.blur * scale;
    pen.shadowOffsetX = (AWAY + shadow.x) * scale;
    pen.shadowOffsetY = shadow.y * scale;
    pen.fillStyle = "#000";
    pen.translate(-AWAY, 0);
    shape();
    pen.restore();
  };
  for (const shadow of shadows.filter(one => !one.inset).reverse()) {
    pen.save();
    /* never under the box itself: a clear box shows no halo through it */
    pen.beginPath();
    pen.rect(-AWAY, -AWAY, AWAY * 2, AWAY * 2);
    trace(pen, box, corners);
    pen.clip("evenodd");
    const by = shadow.spread;
    cast(shadow, () => {
      pen.beginPath();
      trace(pen, { x: box.x - by, y: box.y - by, w: Math.max(0, box.w + by * 2), h: Math.max(0, box.h + by * 2) }, grown(corners, by));
      pen.fill();
    });
    pen.restore();
  }

  pen.beginPath();
  trace(pen, box, corners);
  pen.clip();
  if (style.backgroundColor) { pen.fillStyle = style.backgroundColor; pen.fillRect(box.x, box.y, box.w, box.h); }
  if (style.backgroundImage && style.backgroundImage !== "none")
    for (const layer of splitTop(style.backgroundImage).reverse()) {
      const seen = gradientOf(layer, box.w, box.h);
      if (!seen) continue;
      pen.save();
      let light: CanvasGradient;
      if (seen.kind === "linear") light = pen.createLinearGradient(0, box.y, 0, box.y + box.h);
      else {
        /* a circle, and the paper squeezed to its ellipse */
        pen.translate(box.x + seen.cx, box.y + seen.cy);
        pen.scale(seen.rx || 1, seen.ry || 1);
        light = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      }
      for (const { at, colour } of seen.stops) light.addColorStop(Math.min(1, Math.max(0, at)), colour);
      pen.fillStyle = light;
      if (seen.kind === "linear") pen.fillRect(box.x, box.y, box.w, box.h);
      else pen.fillRect(-seen.cx / seen.rx, -seen.cy / seen.ry, box.w / seen.rx, box.h / seen.ry);
      pen.restore();
    }
  for (const shadow of shadows.filter(one => one.inset).reverse())
    cast(shadow, () => {
      const by = shadow.spread, reach = shadow.blur * 2 + Math.abs(shadow.x) + Math.abs(shadow.y) + Math.abs(by) + 8;
      pen.beginPath();
      pen.rect(box.x - reach, box.y - reach, box.w + reach * 2, box.h + reach * 2);
      trace(pen, { x: box.x + by, y: box.y + by, w: Math.max(0, box.w - by * 2), h: Math.max(0, box.h - by * 2) }, grown(corners, -by));
      pen.fill("evenodd");
    });
  pen.restore();
}

/** Where a `::before` or `::after` that is placed by its corners stands, inside `host`. */
export function pseudoBox(host: Box, style: CSSStyleDeclaration): Box | null {
  if (!style.content || style.content === "none" || style.content === "normal" || style.display === "none") return null;
  const px = (value: string) => parseFloat(value) || 0;
  return { x: host.x + px(style.left) + px(style.marginLeft), y: host.y + px(style.top) + px(style.marginTop), w: px(style.width), h: px(style.height) };
}

const parts = (text: string, lang?: string): string[] =>
  typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(lang, { granularity: "grapheme" }).segment(text)].map(one => one.segment) : [...text];

/** Every word under `within`, where the browser put it, in its own face and ink. */
export function paintWords(pen: CanvasRenderingContext2D, within: HTMLElement, origin: { x: number; y: number }, scale = 1) {
  const walk = document.createTreeWalker(within, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  pen.save();
  pen.textBaseline = "alphabetic";
  pen.textAlign = "left";
  const base = pen.globalAlpha;
  while (walk.nextNode()) {
    const node = walk.currentNode as Text, host = node.parentElement!;
    const style = getComputedStyle(host);
    if (style.visibility === "hidden" || !node.data.trim() || host.closest(".sr-only")) continue;
    let clear = 1, struck = "";
    for (let at: HTMLElement | null = host; at && at !== within.parentElement; at = at.parentElement) {
      const own = getComputedStyle(at);
      clear *= parseFloat(own.opacity || "1");
      if (own.textDecorationLine.includes("line-through")) struck = own.textDecorationColor || own.color;
    }
    pen.globalAlpha = base * clear;
    /* Words that scroll are seen only inside their own box. */
    const pane = host.closest<HTMLElement>(".jar-char-bubble-reading"), held = pane && within.contains(pane) && pane.scrollHeight - pane.clientHeight > 2 ? pane.getBoundingClientRect() : null;
    pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    pen.fillStyle = style.color;
    const spaced = parseFloat(style.letterSpacing) || 0;
    const whole = !spaced || "letterSpacing" in pen;
    if ("letterSpacing" in pen) pen.letterSpacing = `${spaced}px`;
    const m = pen.measureText("가Hg"), down = m.fontBoundingBoxDescent;
    const put = (text: string, from: number) => {
      range.setStart(node, from);
      range.setEnd(node, from + text.length);
      const rects = [...range.getClientRects()].filter(rect => rect.width > 0);
      const rect = rects[0];
      if (!rect || (held && (rect.top < held.top - 2 || rect.bottom > held.bottom + 2))) return;
      /* A word broken over two lines is drawn letter by letter where each fell. */
      if (rects.some(other => Math.abs(other.top - rect.top) > 1) || (!whole && text.length > 1)) {
        const letters = parts(text, host.lang || undefined);
        if (letters.length > 1) { let at = from; for (const letter of letters) { put(letter, at); at += letter.length; } return; }
      }
      /* The line's foot less the face's own descent, on a whole pixel, as the browser sets it. */
      const x = rect.left - origin.x, y = Math.round((rect.bottom - origin.y - down) * scale) / scale;
      pen.fillText(text, x, y);
      if (struck) {
        const ink = pen.fillStyle, size = parseFloat(style.fontSize);
        pen.fillStyle = struck;
        pen.fillRect(x, y - size * 0.3, rects.at(-1)!.right - rect.left, Math.max(1, size / 16));
        pen.fillStyle = ink;
      }
    };
    /* Word by word (a struck line with its spaces), so no small difference adds up along a line. */
    for (const word of node.data.matchAll(struck ? /\s*\S+/g : /\S+/g)) put(word[0], word.index);
  }
  pen.restore();
}
