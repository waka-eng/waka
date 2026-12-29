/**
 * A PAPER WORTH POSTING, WHATEVER THE PHOTO WAS.
 *
 * Several hundred pictures are made here, most of them the ones people really
 * have: a receipt under a flash, an open laptop, a blur in the dark, a
 * screenshot of text, a face, a sky with nothing in it, one lamp.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Numbers in, colours out.
 * Whether a paper is beautiful is not something this can say; every one was
 * looked at (docs/goals/a-report-about-me.md).
 */
import { describe, expect, it } from "vitest";
import { PAPERS, contrast, oklch, paperFor } from "../src/lib/report-paper";

const W = 60, H = 80;
type RGB = [number, number, number];
function stream(seed: number) { let s = seed * 7919 + 13; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => a[i]! + (b[i]! - a[i]!) * t) as RGB;
function picture(at: (x: number, y: number, rand: () => number) => RGB, seed: number, grain = 10, w = W, h = H): Uint8ClampedArray {
  const rand = stream(seed), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const colour = at(x / w, y / h, rand), n = (rand() - 0.5) * grain;
    out.set([colour[0] + n, colour[1] + n, colour[2] + n, 255], (y * w + x) * 4);
  }
  return out;
}
const hsl = (h: number, s: number, l: number): RGB => [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }) as RGB;

/** Each kind of picture, by a seed. */
const KINDS: Record<string, (seed: number) => Uint8ClampedArray> = {
  receipt: s => picture((x, y, r) => x > 0.25 && x < 0.7 && y > 0.1 ? (r() < 0.12 ? [70, 70, 76] : [232, 230, 222]) : mix([70, 42, 26], [40, 26, 18], y), s),
  laptop: s => picture((x, y) => y < 0.45 && x > 0.1 && x < 0.9 ? [225, 230, 236] : y < 0.6 ? [58, 60, 64] : mix([176, 146, 112], [150, 122, 92], x), s),
  darkBlur: s => picture((x, y) => mix([16, 14, 18], [30, 27, 32], (x + y) / 2), s, 16),
  chatShot: s => picture((x, y, r) => (y * 12) % 1 < 0.5 && (x > 0.4) === (Math.floor(y * 12) % 3 === 0) ? (r() < 0.2 ? [30, 30, 30] : [250, 225, 77]) : [178, 199, 217], s, 0),
  textShot: s => picture((x, y, r) => (y * 20) % 1 < 0.5 && r() < 0.4 ? [40, 40, 40] : [255, 255, 255], s, 0),
  face: s => { const r = stream(s), tone = mix([241, 208, 186], [92, 58, 42], r()); return picture((x, y) => Math.hypot(x - 0.5, (y - 0.5) * 1.2) < 0.4 ? mix(tone, [tone[0] * 0.8, tone[1] * 0.75, tone[2] * 0.75], y) : [120, 116, 112], s); },
  veryBright: s => picture((x, y) => mix([255, 255, 253], [243, 246, 250], y * x), s, 4),
  greySky: s => picture((_x, y) => mix([188, 193, 201], [214, 215, 217], y), s, 6),
  blueSky: s => picture((_x, y) => mix([82, 142, 214], [176, 208, 240], y), s),
  oneLamp: s => { const h = stream(s)() * 360; return picture((x, y) => Math.hypot(x - 0.6, y - 0.3) < 0.16 ? hsl(h, 0.95, 0.55) : [14, 14, 17], s); },
  greyColour: s => { const h = stream(s)() * 360; return picture(() => hsl(h, 0.16, 0.45), s); },
  mud: s => picture((x, y, r) => mix([92, 78, 48], [64, 66, 44], (x + y + r()) / 3), s, 24),
  loud: s => { const r = stream(s), a = r() * 360; return picture((x) => hsl(a + (x > 0.5 ? 120 : 0), 0.9, 0.5), s); },
  leaves: s => picture((x, y, r) => mix([38, 74, 30], [120, 156, 70], r() * (1 - y) + x * 0.2), s, 20),
  anything: s => { const r = stream(s), all = Array.from({ length: 6 }, (): RGB => [r() * 255, r() * 255, r() * 255]); return picture((x, y) => all[Math.floor(x * 2) + 2 * Math.floor(y * 3)]!, s, 30); },
};
const EACH = 40;
const all = Object.entries(KINDS).flatMap(([kind, make]) => Array.from({ length: EACH }, (_, at) => ({ kind, seed: at + 1, paper: paperFor(make(at + 1)) })));

describe("the paper", () => {
  it(`always reads: the ink stands 4.5 to 1 on it, over ${EACH * Object.keys(KINDS).length} pictures`, () => {
    expect(all.length).toBeGreaterThan(500);
    /* the grain moves a channel by seven at most, and the ink still stands */
    const nudged = (hex: string, by: number) => `#${[1, 3, 5].map(at => Math.max(0, Math.min(255, parseInt(hex.slice(at, at + 2), 16) + by)).toString(16).padStart(2, "0")).join("")}`;
    for (const { kind, seed, paper } of all) expect(contrast(paper.paper, paper.ink), `${kind} ${seed}: ${paper.name}`).toBeGreaterThanOrEqual(4.5);
    for (const one of PAPERS) for (const by of [-7, 7]) expect(contrast(nudged(one.paper, by), one.ink), `${one.name} under its grain`).toBeGreaterThanOrEqual(4.3);
  });

  it("is never muddy: no paper is a half-dark half-colour", () => {
    for (const { paper } of all) {
      const { l, c } = oklch(...[1, 3, 5].map(at => parseInt(paper.paper.slice(at, at + 2), 16)) as RGB);
      expect(l > 0.78 || c > 0.09 || l < 0.45, `${paper.name} l ${l.toFixed(2)} c ${c.toFixed(2)}`).toBe(true);
    }
  });

  it("goes with the photo", () => {
    const names = (kind: string) => new Set(all.filter(one => one.kind === kind).map(one => one.paper.name));
    expect(names("greySky")).toEqual(new Set(["slate"]));
    expect([...names("receipt")].every(name => name === "bone")).toBe(true);
    expect([...names("blueSky")].every(name => name === "sky" || name === "cobalt" || name === "ice")).toBe(true);
    expect([...names("darkBlur")].every(name => name === "pine" || name === "midnight")).toBe(true);
    /* one lamp in the dark is what the eye goes to, so forty lamps are many papers */
    expect(names("oneLamp").size).toBeGreaterThan(5);
  });

  it("is never the colour of a face behind that face", () => {
    for (const { kind, seed, paper } of all) if (kind === "face") expect(["peach", "vermilion", "butter", "marigold"], `face ${seed}`).not.toContain(paper.name);
  });

  it("is the same for the same photo at another size", () => {
    for (const kind of ["blueSky", "receipt", "leaves", "laptop"]) {
      const small = paperFor(KINDS[kind]!(3));
      const from = KINDS[kind]!(3), large = picture((x, y) => { const i = (Math.floor(y * H) * W + Math.floor(x * W)) * 4; return [from[i]!, from[i + 1]!, from[i + 2]!]; }, 3, 0, 90, 120);
      expect(paperFor(large).name, kind).toBe(small.name);
    }
  });

  it("comes without a photo too, and stays the same for the same words", () => {
    expect(paperFor(null, "악기 없음")).toEqual(paperFor(null, "악기 없음"));
    expect(new Set(["폐장 후", "악기 없음", "첫차", "세 번째 김", "After closing", "우산", "빈 의자", "하차벨"].map(words => paperFor(null, words).name)).size).toBeGreaterThan(3);
    expect(PAPERS).toContainEqual(paperFor(new Uint8ClampedArray(400), "see-through"));
    expect(PAPERS).toContainEqual(paperFor(new Uint8ClampedArray(0)));
  });
});

it("a photo's paper is its own whatever came before, and words alone never take one already used", () => {
  const taken: string[] = [];
  for (let page = 0; page < 6; page += 1) { const { name } = paperFor(null, `page ${page}`, taken); expect(taken).not.toContain(name); taken.push(name); }
  const red = picture(() => [200, 30, 30]);
  expect(paperFor(red, "", [paperFor(red).name])).toEqual(paperFor(red));
});
