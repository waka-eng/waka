/**
 * ═══ THE FILM, DRAWN FROM A CLOCK ═════════════════════════════════════════
 *
 * Their lines go by like the end of a film, WAKA watching with its back to us.
 * Then it looks round, comes up to the glass, breathes on it and writes the one
 * thing that is still to come.
 *
 * ONE DRAWING. What they watch and what is saved are this function asked for a
 * moment (`draw(ms)`), on whatever canvas it is given. Nothing in it reads the
 * time, a random number or the screen, so the two cannot differ.
 *
 * IT IS WAKA'S OWN BODY (`character/raster`'s `turnedPose`), its own light and
 * its own typeface. No canvas `filter` anywhere: Safari has none, and would have
 * drawn the breath sharp without a word. The breath is the picture itself made
 * very small and large again.
 */
import { rampFromCss, rasterGrain } from "../canvas/palette";
import { rgbCss } from "../canvas/sprites";
import { OWNER_BEING } from "../character/body";
import { NUB_LIT, NUB_R_LIT, turnedPose } from "../character/raster";
import { FACE } from "../lib/face";
import { filmInWords, type FilmScript } from "./script";

/** It is laid out on this many points across and drawn as large as the canvas is. */
export const STAGE = { width: 390, height: (390 * 16) / 9 } as const;
const W = STAGE.width, H = STAGE.height, MID = W / 2;
/** WAKA's own size, and how far below its middle its feet are. */
const BODY = 120, FEET = 0.404;
/** Where it sits to watch, and the ink its light writes in. */
const SEAT = H - 104, INK = "#fff6e6";

type Pen = CanvasRenderingContext2D;
type Curve = (u: number) => number;
type Key = readonly [at: number, value: number, curve?: Curve];
const hold = (value: number, least = 0, most = 1) => Math.max(least, Math.min(most, value));
const soft: Curve = u => { const x = hold(u); return x * x * (3 - 2 * x); }, settles: Curve = u => 1 - (1 - hold(u)) ** 3, even: Curve = u => u;
/** The value at `ms` along the marks. */
function along(ms: number, keys: readonly Key[]): number {
  let [from, was] = keys[0]!;
  if (ms <= from) return was;
  for (const [at, value, curve = soft] of keys.slice(1)) {
    if (ms <= at) return was + (value - was) * curve((ms - from) / (at - from));
    [from, was] = [at, value];
  }
  return was;
}
/** The same scatter every time. */
const scatter = (i: number, n: number) => { const x = Math.sin(i * 97.13 + n * 31.7) * 43758.5; return x - Math.floor(x); };

const paper = (width: number, height: number): [HTMLCanvasElement, Pen] => {
  const sheet = document.createElement("canvas");
  sheet.width = Math.max(1, Math.round(width)); sheet.height = Math.max(1, Math.round(height));
  const pen = sheet.getContext("2d");
  if (!pen) throw new Error("No canvas");
  return [sheet, pen];
};

const face = (pen: Pen, size: number, weight: number) => { pen.font = `${weight} ${size}px ${FACE}`; if ("letterSpacing" in pen) pen.letterSpacing = `${-(size > 30 ? 0.035 : 0.02) * size}px`; };

/** Broken between words, into as few lines as fit and then as even as they go. A word wider than the line is broken in itself. */
export function broken(words: string, wide: (text: string) => number, most: number): string[] {
  const parts = words.split(" ").flatMap(word => {
    if (wide(word) <= most) return [word];
    const cut: string[] = [];
    let run = "";
    for (const letter of word) { if (run && wide(run + letter) > most) { cut.push(run); run = letter; } else run += letter; }
    return [...cut, run];
  });
  const fit = (within: number) => {
    const out: string[] = [];
    let line = "";
    for (const part of parts) { const next = line ? `${line} ${part}` : part; if (line && wide(next) > within) { out.push(line); line = part; } else line = next; }
    return [...out, line];
  };
  let best = fit(most);
  if (best.length > 1) for (let within = most; within > 60; within -= 6) {
    const tighter = fit(within);
    if (tighter.length > best.length || tighter.some(line => wide(line) > most)) break;
    best = tighter;
  }
  return best;
}

interface Row { heading: string | null; lines: string[]; y: number; size: number }
const LINE = 1.34;

/* When each part of the glass happens, from the moment WAKA sets off. */
const GLASS = { there: 560, breath: 760, foggy: 1500, writes: 1500, wrote: 2650, clear: 3350, over: 3620 } as const;
/** Between the last line going by and WAKA setting off. */
const TURN = 650;

export interface Film { lastsMs: number; draw: (ms: number) => void }

/** Ready to be asked for any moment, in any order. `photos` are drawn dark, behind the words. */
export function filmOn(sheet: HTMLCanvasElement, script: FilmScript, photos: readonly CanvasImageSource[] = [], root: HTMLElement = document.documentElement): Film {
  const g = sheet.getContext("2d", { alpha: false });
  if (!g) throw new Error("No canvas");
  const scale = sheet.width / W;
  const ramp = rampFromCss(root), tile = rasterGrain(ramp.dorm), grain = tile ? g.createPattern(tile, "repeat") : null;
  const count = script.rows.length, rolls = count > 0;
  const rollMs = rolls ? hold(1900 + count * 330, 2500, 4200) : 0, lastsMs = rolls ? rollMs + TURN + GLASS.over : GLASS.over + 480;

  /* ── parts ── */
  const wide = (text: string) => g.measureText(text).width;
  const type = (words: readonly string[], x: number, y: number, { size, weight = 600, ink = INK, glow = 0, alpha = 1 }: { size: number; weight?: number; ink?: string; glow?: number; alpha?: number }) => {
    if (alpha <= 0) return;
    g.save();
    face(g, size, weight);
    g.globalAlpha *= alpha; g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    words.forEach((line, i) => {
      const at = y + (i + 0.5) * size * LINE;
      if (glow) { g.shadowColor = `rgba(255,226,180,${glow})`; g.shadowBlur = size * 0.75 * scale; }
      g.fillText(line, x, at);
      if (glow) { g.shadowColor = `rgba(255,236,204,${glow * 0.5})`; g.shadowBlur = size * 0.2 * scale; g.fillText(line, x, at); }
    });
    g.restore();
  };
  const fill = (paint: CanvasGradient | string, alpha = 1) => { g.save(); g.globalAlpha *= alpha; g.fillStyle = paint; g.fillRect(0, 0, W, H); g.restore(); };
  const stops = (paint: CanvasGradient, marks: ReadonlyArray<readonly [number, string]>) => { for (const [at, colour] of marks) paint.addColorStop(at, colour); return paint; };
  const sky = stops(g.createLinearGradient(0, 0, 0, H), [[0, "#070d16"], [1, "#02040a"]]), ground = stops(g.createRadialGradient(MID, H * 0.78, 10, MID, H * 0.78, 330), [[0, "rgba(10,20,36,1)"], [1, "rgba(10,20,36,0)"]]);
  const shade = stops(g.createLinearGradient(0, 0, 0, H), [[0, "rgba(4,7,14,.94)"], [0.25, "rgba(4,7,14,.5)"], [0.55, "rgba(4,7,14,.56)"], [0.75, "rgba(4,7,14,.96)"], [1, "#04070e"]]);
  const night = (specks: number) => {
    fill(sky); fill(ground);
    if (specks > 0) for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(190,206,226,${specks * (0.05 + 0.2 * scatter(i, 5))})`;
      g.beginPath(); g.arc(scatter(i, 3) * W, scatter(i, 4) * H, 0.6 + scatter(i, 6) * 1.1, 0, Math.PI * 2); g.fill();
    }
  };
  const light = (x: number, y: number, strength: number, size: number) => {
    const r = 235 * size;
    g.fillStyle = stops(g.createRadialGradient(x, y, r * 0.05, x, y, r), ([[0, 0.6], [0.17, 0.44], [0.36, 0.19], [0.6, 0.065], [0.82, 0.015], [1, 0]] as const).map(([at, a]) => [at, `rgba(255,237,208,${hold(a * strength)})`] as const));
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const breathes = (ms: number) => Math.sin((ms / 1000) * 1.4);
  const blinks = (ms: number) => (ms + 900) % 3400 < 130;
  /** WAKA, its feet at `feet`. `lean` squashes it from there. */
  const waka = (ms: number, x: number, feet: number, { size = 1, yaw = 0, look = 0, lift = 0, lean = 0, tilt = 0, shut = false }: { size?: number; yaw?: number; look?: number; lift?: number; lean?: number; tilt?: number; shut?: boolean }) => {
    const across = BODY * size;
    g.save();
    g.translate(x, feet + breathes(ms) * 1.5 + lift); g.rotate(tilt);
    g.scale(1 - lean * 0.6, 1 + lean + Math.sin((ms / 1000) * 1.4 + 1.5) * 0.008);
    g.translate(-across / 2, -(0.5 + FEET) * across);
    turnedPose(g, across, ramp, OWNER_BEING, 1, scale, yaw, 0, look, grain, shut || blinks(ms));
    g.restore();
  };

  /* ── the lines that go by ── */
  const rows: Row[] = [];
  let tall = 0;
  const row = (words: string, heading: string | null, size: number, after: number) => { face(g, size, 600); const lines = broken(words, wide, 330); if (heading) tall += 40; rows.push({ heading, lines, y: tall, size }); tall += size * LINE * lines.length + after; };
  g.setTransform(scale, 0, 0, scale, 0, 0);
  row(script.opens, null, 44, 120);
  for (const { heading, words } of script.rows) row(words, heading, 25, 17);

  const roll = (ms: number) => {
    const lift = soft((ms - rollMs + 300) / 800);
    night(0.7 + 0.3 * lift);
    photos.forEach((photo, i) => {
      const each = (rollMs - 500) / photos.length, from = 300 + i * each, seen = along(ms, [[from, 0], [from + 450, 1], [from + each, 1], [from + each + 450, 0]]);
      if (seen <= 0) return;
      const { width, height } = photo as { width: number; height: number }, by = Math.max(W / width, H / height);
      g.save(); g.globalAlpha = seen * 0.66; g.drawImage(photo, (W - width * by) / 2, (H - height * by) * 0.4, width * by, height * by); g.restore();
    });
    if (photos.length) fill(shade, 1 - lift);
    const up = along(ms, [[0, 216], [480, 212, even], [rollMs, 62 - tall, even]]);
    let laughs = false;
    for (const { heading, lines, y, size } of rows) {
      const at = up + y, seen = hold((at - 34) / 120) * hold((SEAT - 118 - at) / 60);
      if (lines.some(line => /ㅋㅋ/u.test(line)) && at > 230 && at < 430) laughs = true;
      if (seen <= 0) continue;
      if (heading) type([heading], MID, at - 26, { size: 15, weight: 400, alpha: 0.66 * seen });
      type(lines, MID, at, { size, alpha: seen, glow: 0.45 });
    }
    /* it looks over its shoulder first, then turns with a small hop */
    const turns = rollMs + 60, yaw = along(ms, [[0, Math.PI], [turns, Math.PI], [turns + 170, Math.PI * 0.47], [turns + 350, Math.PI * 0.47], [turns + 540, 0]]);
    const hop = ms > turns + 330 && ms < turns + 590 ? -Math.sin(((ms - turns - 330) / 260) * Math.PI) * 10 : 0;
    light(MID, SEAT - 50, 0.8 + 0.35 * lift, 1 - 0.05 * lift);
    waka(ms, MID, SEAT, { yaw, lift: hop - (laughs ? Math.abs(Math.sin(ms / 62)) * 3.4 : 0), tilt: ms < turns ? 0.055 * Math.sin(ms / 620) : 0, lean: laughs ? 0.03 * Math.sin(ms / 62) : 0 });
  };

  /* ── the glass ── */
  const fine = Math.min(2, scale), [fog, f] = paper(W * fine, H * fine), [wiped, w] = paper(W * fine, H * fine);
  const small = [2, 4, 8].map(by => paper(W / by, H / by)), back = [4, 2].map(by => paper(W / by, H / by));
  const [frost, frostPen] = paper(260, 260);
  const specks = frostPen.createImageData(260, 260);
  for (let i = 0; i < specks.data.length; i += 4) { specks.data[i] = specks.data[i + 1] = specks.data[i + 2] = Math.floor(scatter(i, 5) * 255); specks.data[i + 3] = 255; }
  frostPen.putImageData(specks, 0, 0);
  /** What is on the sheet, out of focus, onto the fog. */
  const outOfFocus = () => {
    let from: HTMLCanvasElement = sheet;
    for (const [to, pen] of small) { pen.imageSmoothingQuality = "high"; pen.globalCompositeOperation = "copy"; pen.drawImage(from, 0, 0, to.width, to.height); from = to; }
    /* Made large again it is laid down four times, a little apart: laid once, one browser leaves it in squares. */
    for (const [to, pen] of back) {
      const apart = to.width / from.width;
      ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).forEach(([x, y], i) => { pen.globalCompositeOperation = i ? "source-over" : "copy"; pen.globalAlpha = 1 / (i + 1); pen.drawImage(from, x * apart * 0.6, y * apart * 0.6, to.width, to.height); });
      from = to;
    }
    f.imageSmoothingQuality = "high"; f.drawImage(from, 0, 0, W, H);
  };
  const letters = [...script.scene].reduce((sum, one) => sum + (/[가-힣]/u.test(one) ? 1 : 0.6), 0), big = letters > 27 ? 27 : letters > 19 ? 32 : letters > 13 ? 38 : letters > 7 ? 44 : 58, leading = big * 1.36;
  face(g, big, 600);
  const scene = broken(script.scene, wide, 290), widths = scene.map(wide), whole = widths.reduce((sum, one) => sum + one, 0), middle = 262, top = middle - (scene.length * leading) / 2, foot = top + scene.length * leading;
  g.save(); face(g, 15, 500); const label = broken(script.label, wide, 320); g.restore();

  const glass = (ms: number, now: number) => {
    const near = along(ms, [[0, 0], [GLASS.there, 1]]), size = 1 + 0.8 * near + 0.07 * along(ms, [[GLASS.wrote, 0], [3300, 1]]), feet = SEAT + (618 - SEAT) * near;
    const step = ms > 0 && ms < GLASS.there ? -Math.abs(Math.sin((ms / GLASS.there) * Math.PI * 2)) * 7 : 0;
    const puff = along(ms, [[GLASS.breath, 0], [900, 0.16], [GLASS.foggy, 1, settles]]), lean = along(ms, [[GLASS.there, 0], [GLASS.breath, -0.07], [930, 0.08], [1450, 0]]);
    const writing = ms > GLASS.writes - 120 && ms < GLASS.wrote + 60, written = along(ms, [[GLASS.writes, 0], [GLASS.wrote, 1, even]]) * whole;
    let before = 0, hand = { x: MID - widths[0]! / 2, y: top + leading * 0.52 };
    const done: Array<[number, number, number, number]> = [];
    widths.forEach((width, i) => {
      const part = hold(written - before, 0, width), y = top + i * leading;
      if (part > 0) { done.push([MID - width / 2 - 8, y - 4, part + (part >= width ? 16 : 8), leading + 6]); hand = { x: MID - width / 2 + part, y: y + leading * (0.52 + 0.2 * Math.sin(ms / 34)) }; }
      before += width;
    });
    night(1);
    light(MID, feet - BODY * size * 0.42, 1.15, size * 0.95);
    waka(now, MID, feet, { size, lift: step, lean, yaw: writing ? ((hand.x - MID) / 260) * 0.62 : 0, look: writing ? -0.75 : along(ms, [[GLASS.wrote, ms > GLASS.wrote ? -0.75 : 0], [GLASS.wrote + 260, 0]]), shut: ms > 700 && ms < 1150 });
    if (puff > 0) {
      const breath = feet - BODY * size * 0.49;
      f.setTransform(fine, 0, 0, fine, 0, 0); f.globalCompositeOperation = "source-over"; f.clearRect(0, 0, W, H);
      outOfFocus();
      f.fillStyle = stops(f.createRadialGradient(MID, breath - 70, 20, MID, breath - 120, 420), [[0, "rgba(226,212,188,.62)"], [0.3, "rgba(150,147,143,.56)"], [0.65, "rgba(84,94,112,.54)"], [1, "rgba(56,68,90,.5)"]]);
      f.fillRect(0, 0, W, H);
      f.globalCompositeOperation = "overlay"; f.globalAlpha = 0.09; f.drawImage(frost, 0, 0, W, W); f.drawImage(frost, 0, W, W, W); f.globalAlpha = 1;
      /* as far as the breath reached */
      const reach = 70 + puff * 215;
      f.globalCompositeOperation = "destination-in"; f.save(); f.translate(MID, middle + 90); f.scale(1, 1.32);
      f.fillStyle = stops(f.createRadialGradient(0, 0, reach * 0.5, 0, 0, reach), [[0, "#000"], [0.5, "rgba(0,0,0,.86)"], [0.8, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]]);
      f.fillRect(-W, -H, 2 * W, 2 * H); f.restore();
      /* what the hand wiped */
      w.setTransform(fine, 0, 0, fine, 0, 0); w.globalCompositeOperation = "source-over"; w.clearRect(0, 0, W, H);
      if (done.length) {
        w.save(); w.beginPath(); for (const box of done) w.rect(...box); w.clip();
        face(w, big, 600); w.fillStyle = w.strokeStyle = INK; w.textAlign = "center"; w.textBaseline = "middle"; w.lineJoin = "round"; w.lineWidth = big * 0.022;
        scene.forEach((line, i) => { const y = top + (i + 0.5) * leading; w.fillText(line, MID, y); w.strokeText(line, MID, y); });
        w.restore();
        const runs = along(ms, [[GLASS.wrote + 40, 0], [GLASS.wrote + 1700, 1]]);
        if (runs > 0) { const x = MID + widths.at(-1)! * 0.3, from = foot - leading * 0.22; w.strokeStyle = w.fillStyle = INK; w.lineCap = "round"; w.lineWidth = 2.4; w.beginPath(); w.moveTo(x, from); w.lineTo(x, from + runs * 44); w.stroke(); w.beginPath(); w.arc(x, from + runs * 44, 2.8, 0, Math.PI * 2); w.fill(); }
      }
      f.globalCompositeOperation = "destination-out"; f.drawImage(wiped, 0, 0, W, H);
      /* it comes closer, and its warmth clears the glass before its face */
      const melts = along(ms, [[2700, 0], [GLASS.clear, 1]]);
      if (melts > 0) {
        const r = 40 + 150 * melts;
        f.save(); f.translate(MID, breath + 16); f.scale(1.18, 1);
        f.fillStyle = stops(f.createRadialGradient(0, 0, r * 0.35, 0, 0, r), [[0, `rgba(0,0,0,${melts})`], [0.35, `rgba(0,0,0,${0.96 * melts})`], [0.7, `rgba(0,0,0,${0.4 * melts})`], [1, "rgba(0,0,0,0)"]]);
        f.fillRect(-W, -H, 2 * W, 2 * H); f.restore();
      }
      g.save(); g.globalAlpha = hold(puff * 2.4); g.drawImage(fog, 0, 0, W, H); g.restore();
      /* its light comes through what was wiped */
      if (done.length) { g.save(); g.shadowColor = "rgba(255,226,180,.75)"; g.shadowBlur = 22 * scale; g.drawImage(wiped, 0, 0, W, H); g.shadowBlur = 6 * scale; g.drawImage(wiped, 0, 0, W, H); g.restore(); }
    }
    if (writing) {
      const seen = hold((ms - GLASS.writes + 120) / 120) * hold((GLASS.wrote + 60 - ms) / 120);
      g.save(); g.globalAlpha = hold(seen * 3); g.fillStyle = rgbCss(NUB_LIT, 1); g.shadowColor = "rgba(40,32,22,.5)"; g.shadowBlur = 6 * scale; g.shadowOffsetY = 2 * scale;
      g.beginPath(); g.arc(hand.x + 5, hand.y + (1 - seen) * 14, BODY * NUB_R_LIT * 1.08, 0, Math.PI * 2); g.fill(); g.restore();
    }
    type(label, MID, top - 26 - label.length * 15 * LINE, { size: 15, weight: 500, ink: "#fff2dc", alpha: 0.72 * soft((ms - 1500) / 350) });
    type(["waka.im"], MID, H - 60, { size: 12, weight: 400, ink: "#fff2dc", alpha: 0.5 * soft((ms - 2900) / 400) });
  };

  return { lastsMs, draw: ms => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.globalAlpha = 1;
    const sets = rolls ? rollMs + TURN : 480;
    if (rolls && ms < sets) roll(ms); else glass(Math.max(0, Math.min(ms, lastsMs) - sets), ms);
  } };
}

/** The letters' own files, only the ones these words need. Not come in time, the film is in the device's face. */
export async function filmFace(script: FilmScript, withinMs = 2500): Promise<void> {
  const words = [...filmInWords(script), "waka.im"].join("");
  await Promise.race([Promise.allSettled([400, 500, 600].map(weight => document.fonts?.load(`${weight} 40px ${FACE}`, words))), new Promise(done => { setTimeout(done, withinMs); })]);
}
