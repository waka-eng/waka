/**
 * ═══ THE FILM, DRAWN FROM A CLOCK ═════════════════════════════════════════
 *
 * Their lines go by like the end of a film, WAKA watching with its back to us.
 * Then it looks round and drops out of sight, the one thing still to come is said
 * large, and WAKA climbs up behind it and looks at us over it, holding on.
 *
 * WHAT IT REPLACED: WAKA breathed on a window and wrote the line there. At the size
 * a friend sees a story it was smaller than WAKA and could not be read, and a story
 * is mostly seen with no sound, as one still.
 *
 * ONE DRAWING. What they watch and what is saved are this function asked for a
 * moment (`draw(ms)`), on whatever canvas it is given. Nothing in it reads the
 * time, a random number or the screen, so the two cannot differ.
 *
 * IT IS WAKA'S OWN BODY (`character/raster`'s `turnedPose`), its own light and
 * its own typeface. Larger than its one size in the last shot, and only there. No
 * canvas `filter` anywhere: Safari has none.
 */
import { NEAR } from "../character/answers";
import { rampFromCss, rasterGrain } from "../canvas/palette";
import { OWNER_BEING } from "../character/body";
import { brush, type BodyPose } from "../character/gesture";
import { NUB_R_LIT, NUB_X, turnedPose } from "../character/raster";
import { FACE } from "../lib/face";
import { together } from "../lib/held-words";
import { AFTER, BEAT, cuesOf, SAFE, seatOf } from "./last-shot";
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
const soft: Curve = u => { const x = hold(u); return x * x * (3 - 2 * x); }, even: Curve = u => u;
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

/** Between the last line going by and WAKA dropping out of sight. */
const TURN = 650;
/** Where nothing goes by first, it sits a moment. */
const SITS = 480;

/* ── the last shot ── */
/** How large WAKA is in it, the row its letters keep, and how heavy they are. */
const BIG = 1.9, LEAD = 1.16, HEAVY = 700;
/** The widest a line gets: the page the film plays on fades its two sides into the dark. */
const ACROSS = 330;
/** Its hands are drawn on their own, over the letters' top edge: the body's own two wait behind it. */
const TUCKED = { lx: NUB_X * 0.8, rx: -NUB_X * 0.8, ly: -0.24, ry: -0.24, front: 0, lid: 0, cheek: 0, dent: 0, bulge: 0 } as BodyPose;
interface Block { size: number; lines: string[]; tall: number }

export interface Film { lastsMs: number; draw: (ms: number) => void }

/** Ready to be asked for any moment, in any order. `photos` are drawn dark, behind the words. */
export function filmOn(sheet: HTMLCanvasElement, script: FilmScript, photos: readonly CanvasImageSource[] = [], root: HTMLElement = document.documentElement): Film {
  const g = sheet.getContext("2d", { alpha: false });
  if (!g) throw new Error("No canvas");
  const scale = sheet.width / W, sheetPen: Pen = g;
  const ramp = rampFromCss(root), tile = rasterGrain(ramp.dorm), grain = tile ? g.createPattern(tile, "repeat") : null;
  const count = script.rows.length, rolls = count > 0;
  const rollMs = rolls ? hold(1900 + count * 330, 2500, 4200) : 0, cues = cuesOf(script.scene), sets = rolls ? rollMs + TURN : SITS, lastsMs = sets + cues.over;

  /* ── parts ── */
  const wide = (text: string) => g.measureText(text).width;
  const type = (words: readonly string[], x: number, y: number, { size, weight = 600, ink = INK, glow = 0, alpha = 1, lead = LINE }: { size: number; weight?: number; ink?: string; glow?: number; alpha?: number; lead?: number }) => {
    if (alpha <= 0) return;
    g.save();
    face(g, size, weight);
    g.globalAlpha *= alpha; g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    words.forEach((line, i) => {
      const at = y + (i + 0.5) * size * lead;
      if (glow) { g.shadowColor = `rgba(255,226,180,${glow})`; g.shadowBlur = Math.min(40, size * 0.75) * scale; }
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
  const waka = (ms: number, x: number, feet: number, { size = 1, yaw = 0, look = 0, lift = 0, lean = 0, tilt = 0, shut = false, move = null }: { size?: number; yaw?: number; look?: number; lift?: number; lean?: number; tilt?: number; shut?: boolean; move?: BodyPose | null }, g: Pen = sheetPen) => {
    const across = BODY * size;
    g.save();
    g.translate(x, feet + breathes(ms) * 1.5 + lift); g.rotate(tilt);
    g.scale(1 - lean * 0.6, 1 + lean + Math.sin((ms / 1000) * 1.4 + 1.5) * 0.008);
    g.translate(-across / 2, -(0.5 + FEET) * across);
    turnedPose(g, across, ramp, OWNER_BEING, 1, scale, yaw, 0, look, grain, shut, 0, 0, move);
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
    waka(ms, MID, SEAT, { yaw, lift: hop - (laughs ? Math.abs(Math.sin(ms / 62)) * 3.4 : 0), shut: blinks(ms), tilt: ms < turns ? 0.055 * Math.sin(ms / 620) : 0, lean: laughs ? 0.03 * Math.sin(ms / 62) : 0 });
  };

  /* ── the last shot ── */
  /** The words as large as go in there. More rows only where they win a good deal, and more still where they come out uneven. */
  const largest = (words: string, across: number, high: number, most: number): Block => {
    const found = new Map<number, Block & { even: number }>(), held = together(words, "\u00a0");
    let last: Block = { size: 18, lines: [words], tall: 18 * LEAD };
    for (const text of held === words ? [words] : [held, words]) {
      for (let size = most; size > 17; size--) {
        face(g, size, HEAVY);
        /* a word is broken in itself only when nothing else is left */
        if (size > 30 && text.split(" ").some(word => wide(word) > across)) continue;
        const lines = broken(text, wide, across), tall = lines.length * size * LEAD, widths = lines.map(wide);
        last = { size, lines, tall };
        if (tall <= high && !found.has(lines.length)) found.set(lines.length, { ...last, even: Math.min(...widths) / Math.max(...widths) });
      }
      if ([...found.values()].some(({ size }) => size > 30)) break;
    }
    let best: Block | undefined;
    for (const one of [...found.values()].sort((a, b) => a.lines.length - b.lines.length)) if (!best || one.size > best.size * (one.even < 0.55 ? 1.5 : 1.22)) best = one;
    best ??= last;
    return { ...best, lines: best.lines.map(line => line.replaceAll("\u00a0", " ")) };
  };
  face(g, 18, 500);
  const label = broken(script.label, wide, 320), LABEL = 18 * LINE, NAME = 30;
  const under = SAFE.bottom * H - NAME * LINE, called = under - label.length * LABEL, clear = called - 12 - (SAFE.top * H + 116);
  const line = largest(script.scene, ACROSS, clear, 104), top = called - 12 - line.tall, a = BODY * BIG;
  /* one size for all of them, so only the words change */
  const said = Math.min(...cues.phrases.map(({ words }) => largest(words, ACROSS, 210, 104).size));
  /* Said large, one into the next, only where that is a good deal larger than the line itself. Anywhere else each phrase comes where it will stay, and nothing that has come goes out. */
  const alone = said > line.size * 1.25, phrases = !alone ? [] : cues.phrases.map(({ words, from }) => {
    face(g, said, HEAVY);
    const lines = broken(together(words, "\u00a0"), wide, ACROSS).map(text => text.replaceAll("\u00a0", " "));
    return { from, lines, tall: lines.length * said * LEAD };
  });
  face(g, line.size, HEAVY);
  const comes = alone ? [] : cues.phrases.flatMap(({ words, from }) => words.split(" ").map(() => from));
  let nth = 0;
  const placed = line.lines.flatMap((words, row) => words.split(" ").map((word, i, all) => {
    const before = all.slice(0, i).join(" "), left = MID - wide(words) / 2 + wide(before ? `${before} ` : "");
    return { word, x: left + wide(word) / 2, y: top + row * line.size * LEAD, from: comes[nth++] ?? cues.whole };
  }));

  /* where the letters leave a place for a hand, read off the letters themselves */
  const r = a * NUB_R_LIT * 0.78, [ink, inkPen] = paper(W, H);
  face(inkPen, line.size, HEAVY); inkPen.textAlign = "center"; inkPen.textBaseline = "middle";
  line.lines.forEach((words, i) => inkPen.fillText(words, MID, top + (i + 0.5) * line.size * LEAD));
  const inked = inkPen.getImageData(0, 0, W, H).data, tops = Array.from({ length: W }, (_, x) => { for (let y = Math.floor(top); y < H; y++) if (inked[(y * W + x) * 4 + 3]! > 24) return y; return Infinity; });
  ink.width = ink.height = 0;
  const seats = [-1, 1].map(side => seatOf(x => tops[Math.round(x)] ?? Infinity, { from: MID + side * a * 0.16, to: MID + side * a * 0.5, likes: MID + side * a * 0.42, r }) ?? { x: MID + side * a * 0.42, y: top - r }), level = Math.min(...seats.map(seat => seat.y));

  const [behind, back] = paper(sheet.width, sheet.height);
  const last = (ms: number, now: number) => {
    const { whole } = cues, since = ms - whole;
    /* it drops out of sight, and its light stays on below */
    const drops = along(ms, [[0, 0], [90, -0.06], [380, 1]]), up = along(since, [[AFTER.peeks, 1.05], [AFTER.looks, 0.08], [AFTER.up, 0.08], [AFTER.stands - 110, -0.03], [AFTER.stands, 0]]);
    const rises = along(since, [[AFTER.peeks - 200, 0], [AFTER.up, 1]]), low = SEAT - 50 + drops * 150;
    night(1);
    light(MID, low + (top - a * 0.3 - low) * rises, 0.8 + 0.35 * (1 - drops) - 0.1 * drops + 0.4 * rises - 0.4 * Math.sin(rises * Math.PI), 0.95 + 0.55 * drops);
    if (drops < 1) waka(now, MID, SEAT + drops * 250, { lean: along(ms, [[0, 0], [110, -0.1], [240, 0.06]]) });
    phrases.forEach(({ from, lines, tall }, i) => {
      const seen = soft((ms - from) / BEAT.fades), gone = soft((ms - (phrases[i + 1]?.from ?? whole)) / BEAT.fades);
      type(lines, MID, top + (line.tall - tall) / 2, { size: said, weight: HEAVY, glow: 0.5, lead: LEAD, alpha: seen * (1 - gone) });
    });
    if (since > AFTER.peeks) {
      back.setTransform(scale, 0, 0, scale, 0, 0); back.globalCompositeOperation = "source-over"; back.clearRect(0, 0, W, H);
      waka(now, MID, top + a * 0.25 + up * a * 0.72, { size: BIG, move: TUCKED, tilt: up * 0.07 * Math.sin(since / 70),
        look: along(since, [[AFTER.looks - 80, 0], [AFTER.looks + 60, 0.9], [AFTER.up, 0.9], [AFTER.up + 180, 0]]), shut: since > AFTER.blinks && since < AFTER.blinks + 100 }, back);
      /* its light falls off behind the words, so it stands behind them and is not cut */
      back.globalCompositeOperation = "destination-in";
      back.fillStyle = stops(back.createLinearGradient(0, top - 34, 0, top + line.size * 0.62), [[0, "#000"], [0.2, "rgba(0,0,0,.86)"], [0.42, "rgba(0,0,0,.4)"], [0.66, "rgba(0,0,0,.13)"], [1, "rgba(0,0,0,0)"]]);
      back.fillRect(0, 0, W, H);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(behind, 0, 0); g.restore();
    }
    const holds = along(since, [[AFTER.hands, 0], [AFTER.hands + 170, 1]]);
    if (holds > 0) for (const seat of seats) { const large = r * (0.6 + 0.4 * holds); brush.hand(g, seat.x, level - (1 - holds) * 7, large, large / NEAR.r, { ...TUCKED, front: holds }); }
    /* the letters go over everything, so nothing can ever be on one */
    for (const { word, x, y, from } of placed) type([word], x, y, { size: line.size, weight: HEAVY, glow: 0.5, lead: LEAD, alpha: soft((ms - from) / (alone ? BEAT.fades : 380)) });
    const named = soft((since - AFTER.named) / 350);
    type(label, MID, called, { size: 18, weight: 500, ink: "#fff2dc", alpha: 0.8 * named });
    type(["waka.im"], MID, under, { size: NAME, ink: "#fff2dc", alpha: 0.9 * named });
  };

  return { lastsMs, draw: ms => {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.globalAlpha = 1;
    if (rolls && ms < sets) roll(ms); else last(Math.max(0, Math.min(ms, lastsMs) - sets), ms);
  } };
}

/** The letters' own files, only the ones these words need. Not come in time, the film is in the device's face. */
export async function filmFace(script: FilmScript, withinMs = 2500): Promise<void> {
  const words = [...filmInWords(script), "waka.im"].join("");
  await Promise.race([Promise.allSettled([400, 500, 600, HEAVY].map(weight => document.fonts?.load(`${weight} 40px ${FACE}`, words))), new Promise(done => { setTimeout(done, withinMs); })]);
}
