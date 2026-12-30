/**
 * ═══ WAKA TAKES WHAT THEY GIVE IT (2026-12-30) ════════════════════════════
 *
 * The walk of the whole week: WAKA was charming everywhere except the one
 * moment it was handed something. A note faded into it and three dots stood
 * where its answer would. Now it jumps and CATCHES the thing itself, the
 * person's own words or their picture, looks at it, and takes it in
 * (`character/gesture.ts`: "catch"), and chews while it is really being read.
 *
 * TRUE, OR NOT DRAWN. It runs when the server HAS the save and never before.
 * One that waits for the network waits as a light over the bar and goes to
 * WAKA from there (`.waka-import-light`). One that was not saved is never
 * eaten: WAKA holds it out, back to them (`smallPaper`, `SimApi.offer`).
 *
 * HALF PAGE, HALF WORLD. On the way it is one copy moved by the compositor
 * (transform and opacity), which no press can reach. Caught, it is a picture
 * the size of WAKA's hands, drawn once and laid in them by the world's own
 * loop. The next press anywhere ends all of it, and nothing waits for it.
 *
 * REPLACED: the copy that dissolved into the body, and the hop after it.
 */
import { FACE } from "./face";
import { CAUGHT_AT, KEPT, catchTimes } from "../character/answers";
import type { SimApi } from "../canvas/simulation";
import type { Feeling } from "../character/gesture";
import { prefersStillness } from "./motion";

/** Never more of a long note than this share of the screen, nor a taller picture. */
const MOST = 0.4;
const PICTURE_MOST = 0.25;
/** The longest WAKA is waited for: on a short screen it stands out of sight
    while a note is open, and is back a frame or two after it closes. */
const COMES_BACK_MS = 300;
/** Whole for the first few on this phone; after that the same thing in a second. */
const WHOLE_TIMES = 3, SEEN = "waka:catches";
function shortNow(): boolean {
  try {
    const seen = Number(localStorage.getItem(SEEN)) || 0;
    if (seen < WHOLE_TIMES) localStorage.setItem(SEEN, String(seen + 1));
    return seen >= WHOLE_TIMES;
  } catch { return true; }
}

const shows = (node: Element) => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight; };
const first = (from: Element, what: string, holds: (node: Element) => unknown = Boolean) => [...from.querySelectorAll(what)].find(node => holds(node) && shows(node)) as HTMLElement | undefined;

/** In WAKA's hands: `wide` is of its body. Drawn at three pixels to one, once. */
function small(wide: number, tall: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement {
  const node = document.createElement("canvas"), g = node.getContext("2d");
  node.width = Math.round(wide * 360); node.height = Math.round(tall * 360);
  node.dataset.wide = String(wide);
  if (g) { g.beginPath(); g.roundRect?.(0, 0, node.width, node.height, 24); g.clip(); draw(g, node.width, node.height); }
  return node;
}
const smallPicture = (picture: HTMLImageElement) => small(0.58, 0.58, (g, w, h) => {
  const by = Math.max(w / (picture.naturalWidth || 1), h / (picture.naturalHeight || 1)), pw = picture.naturalWidth * by, ph = picture.naturalHeight * by;
  try { g.drawImage(picture, (w - pw) / 2, (h - ph) / 2, pw, ph); } catch { /* it could not be read: a dark square is what the page showed too */ }
});
/** Their words on a small pale paper: a texture of the real lines, too small to read. */
export const smallPaper = (words: string, lines = 0) => small(0.44, Math.min(0.38, Math.max(0.28, 0.17 + 0.05 * (lines || words.length / 26))), (g, w, h) => {
  g.fillStyle = "#e9dfcb"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#2b2822"; g.font = `12px ${FACE}`; g.textBaseline = "top";
  let at = 12;
  for (let row = words.trim(); row && at < h - 16; at += 18) {
    let n = row.length;
    while (n > 1 && g.measureText(row.slice(0, n)).width > w - 24) n = Math.floor(n * 0.9);
    g.fillText(row.slice(0, n), 12, at); row = row.slice(n).trimStart();
  }
});

/** What was saved, as it stands on the page: its picture, else its words or its link. */
function given(note: Element): { from: HTMLElement; copy: HTMLElement; thing: HTMLCanvasElement; picture: boolean } | null {
  const picture = first(note, "img") as HTMLImageElement | undefined;
  const words = picture ? undefined : first(note, "textarea", node => (node as HTMLTextAreaElement).value.trim()) as HTMLTextAreaElement | undefined;
  const from = picture ?? words ?? first(note, ".waka-compose-link-face");
  if (!from) return null;
  const said = words?.value ?? from.textContent ?? "";
  const box = from.getBoundingClientRect(), worn = getComputedStyle(from), tall = Math.min(box.height, window.innerHeight * (picture ? PICTURE_MOST : MOST)), wide = picture ? box.width * tall / box.height : box.width;
  const copy = document.createElement("div"), thing = picture ? smallPicture(picture) : smallPaper(said, box.height / 26);
  copy.className = "waka-given";
  copy.setAttribute("aria-hidden", "true");
  if (picture) { const image = document.createElement("img"); image.src = picture.currentSrc || picture.src; copy.append(image); }
  else { const words = document.createElement("span"); words.textContent = said; copy.append(words); copy.lang = from.closest<HTMLElement>("[lang]")?.lang ?? ""; /* breaks its lines as the page does */ copy.style.font = worn.font; copy.style.letterSpacing = worn.letterSpacing; copy.style.color = worn.color; copy.style.padding = worn.padding; }
  Object.assign(copy.style, { left: `${box.left + (box.width - wide) / 2}px`, top: `${picture ? box.top + (box.height - tall) / 2 : box.top}px`, [picture ? "width" : "maxWidth"]: `${wide}px`, height: `${tall}px` });
  return { from, copy, thing, picture: Boolean(picture) };
}

export interface Taker {
  /** Where the body will stand, its middle and its size. */
  at: () => { x: number; y: number; size: number } | null;
  take: (thing: HTMLCanvasElement, way: { picture: boolean; short: boolean; quiet: boolean }) => void;
  /** Words of pain (`isHard`): it goes slowly into WAKA's hands, and is held. */
  quiet?: boolean;
}
/**
 * Hands what `note` holds to WAKA; `says` runs once, when WAKA may speak of it
 * (at once when there is nothing to hand over, or a press ended it). `home`
 * keeps its words until then (`data-given`, `material.css`).
 *
 * THE BODY IS ASKED FOR AGAIN EVERY FRAME, never once: the phone's keyboard is
 * still going down, and the world stands WAKA somewhere else as it does.
 */
export function giveToWaka(note: Element | null, waka: Taker, home: HTMLElement | null, says: () => void): void {
  const it = note && document.visibilityState !== "hidden" && typeof Element.prototype.animate === "function" ? given(note) : null;
  if (!it) { says(); return; }
  const { from, copy, thing, picture } = it, quiet = Boolean(waka.quiet);
  /* less motion: it simply has it in its hands, one still picture */
  if (prefersStillness()) { waka.take(thing, { picture, short: false, quiet }); says(); return; }
  const short = !quiet && shortNow(), times = quiet ? KEPT : catchTimes(picture, short);
  document.body.append(copy);
  home?.setAttribute("data-given", "");
  /* one of it, never two: the page it leaves is still going */
  from.style.visibility = "hidden";
  const box = copy.getBoundingClientRect(), start = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  let over = false, timer = 0, way: Animation | null = null, aim = "";
  const land = () => { copy.remove(); from.style.removeProperty("visibility"); };
  const end = () => {
    if (over) return;
    over = true; land(); window.clearTimeout(timer);
    window.removeEventListener("pointerdown", end, true); window.removeEventListener("keydown", end, true);
    home?.removeAttribute("data-given"); says();
  };
  window.addEventListener("pointerdown", end, true); window.addEventListener("keydown", end, true);
  const began = performance.now();
  const follow = () => {
    if (!copy.isConnected) return;
    const at = waka.at(), there = at && at.y > 0 && at.y < window.innerHeight ? at : null;
    if (there) {
      const wide = Number(thing.dataset.wide) * there.size;
      const to = `translate(${Math.round(there.x - start.x)}px, ${Math.round(there.y + (quiet ? KEPT.at : CAUGHT_AT) * there.size - start.y)}px) scale(${(wide / box.width).toFixed(3)})`;
      if (to !== aim) {
        aim = to;
        const path = [{ transform: "none" }, { transform: to }];
        if (way) (way.effect as KeyframeEffect).setKeyframes(path);
        else {
          /* it turns into the thing WAKA will hold as it goes: same place, same size, no cut */
          thing.style.width = `${box.width}px`; copy.append(thing);
          const fade = { duration: times.caught, fill: "forwards" } as const, small = Math.min(0.6, 1.8 * there.size / box.width);
          /* a picture is itself all the way; words go before the paper they become comes in, small, or two sizes of them lie on each other */
          thing.animate(picture ? [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }]
            : [{ opacity: 0, transform: `scale(${small})` }, { opacity: 0, transform: `scale(${small})`, offset: 0.34 }, { opacity: 1, transform: `scale(${small * 1.2})`, offset: 0.55 }, { opacity: 1, transform: "none" }], fade);
          copy.firstElementChild!.animate(picture ? [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }]
            : [{ opacity: 1 }, { opacity: 0, offset: 0.36 }, { opacity: 0 }], fade);
          way = copy.animate(path, { duration: times.caught, easing: quiet ? "cubic-bezier(0.4, 0, 0.3, 1)" : "cubic-bezier(0.5, 0, 0.75, 0.4)", fill: "forwards" });
          waka.take(thing, { picture, short, quiet });
          way.finished.then(land, land);
          timer = window.setTimeout(end, times.says);
        }
      }
    } else if (!way && performance.now() - began > COMES_BACK_MS) { end(); return; }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}

/* ═══ A HEAP, PIECE BY PIECE (2026-12-30) ═══ More than one note holds, let go
   over home at a desk: every piece is a save of its own. They lie where they
   were let go, and WAKA catches each one when the server has it, never before.
   One that could not be saved is never eaten: it is still lying there when the
   rest are gone, and goes out in its place while the bar says why. */
export interface Heap {
  /** This one is saved. `eaten` runs when WAKA has it. */
  take: (file: File, eaten: () => void) => void;
  /** Nothing more is coming, or home is not on the screen any more. */
  clear: () => void;
}
/** The most that are drawn: the ones under them are a heap already. */
const LAID = 12;
/** One catch, whole; and the least between two when many wait for their turn. */
const TURN_MS = 860, HURRY_MS = 320, GOES_OUT_MS = 900;
export function layHeap(files: File[], letGo: { x: number; y: number }, waka: Taker): Heap {
  const heap = document.createElement("div"), pieces = new Map<File, { card: HTMLElement; thing: HTMLCanvasElement }>(), still = prefersStillness();
  heap.className = "waka-heap"; heap.setAttribute("aria-hidden", "true");
  const urls: string[] = [], timers: number[] = [], untold = new Set<() => void>();
  const body = waka.at(), near = body ? body.size * 1.15 : 0;
  /* beside WAKA, never on it: it has to be seen to come for them */
  const aside = body && Math.abs(letGo.x - body.x) < near && Math.abs(letGo.y - body.y) < near ? body.x + (letGo.x < body.x ? -near : near) : letGo.x;
  const within = (value: number, most: number) => Math.min(most - 110, Math.max(110, value));
  heap.style.left = `${within(aside, window.innerWidth)}px`; heap.style.top = `${within(letGo.y, window.innerHeight)}px`;
  /* the first picked lies on top, and the heap falls the same way every time */
  files.slice(0, LAID).map((file, k) => ({ file, k })).reverse().forEach(({ file, k }) => {
    const card = document.createElement("span"), piece = { card, thing: smallPaper(file.name || " ") };
    card.style.setProperty("--turn", `${((k * 47) % 27) - 13}deg`);
    card.style.setProperty("--x", `${((k * 61) % 97) - 48}px`); card.style.setProperty("--y", `${((k * 37) % 61) - 30}px`);
    if (file.type.startsWith("image/")) {
      const image = document.createElement("img"), url = URL.createObjectURL(file);
      urls.push(url); image.src = url;
      image.onload = () => { piece.thing = smallPicture(image); };
      image.onerror = () => { image.remove(); card.append(piece.thing); };
      card.append(image);
    } else card.append(piece.thing);
    heap.append(card); pieces.set(file, piece);
  });
  document.body.append(heap);
  /* nothing is said over a thing being caught: the bubble stands where it is caught */
  const home = document.querySelector(".jar");
  home?.setAttribute("data-heap", "");
  let over = false, freeAt = 0, waiting = 0;
  const end = () => {
    if (over) return;
    over = true; home?.removeAttribute("data-heap"); timers.forEach(id => window.clearTimeout(id));
    untold.forEach(tell => tell()); heap.remove(); urls.forEach(url => URL.revokeObjectURL(url));
  };
  const goes = (file: File, eaten: () => void) => {
    const piece = pieces.get(file), at = waka.at();
    pieces.delete(file);
    if (!piece || !at || still) { piece?.card.remove(); eaten(); return; }
    const { card, thing } = piece, picture = file.type.startsWith("image/"), times = catchTimes(picture, true);
    const from = heap.getBoundingClientRect(), small = Number(thing.dataset.wide) * at.size / (card.offsetWidth || 1);
    card.style.zIndex = "1";
    waka.take(thing, { picture, short: true, quiet: false });
    card.animate([{ transform: `translate(${Math.round(at.x - from.left)}px, ${Math.round(at.y + CAUGHT_AT * at.size - from.top)}px) scale(${small.toFixed(3)})` }],
      { duration: times.caught, easing: "cubic-bezier(0.5, 0, 0.75, 0.4)", fill: "forwards" }).finished.then(() => card.remove(), () => card.remove());
    timers.push(window.setTimeout(eaten, times.taken));
  };
  return {
    take(file, eaten) {
      if (over) { eaten(); return; }
      const tell = () => { if (untold.delete(tell)) eaten(); };
      untold.add(tell);
      const now = performance.now(), wait = Math.max(0, freeAt - now);
      waiting = wait ? waiting + 1 : 0;
      freeAt = now + wait + Math.max(HURRY_MS, TURN_MS - 90 * waiting);
      timers.push(window.setTimeout(() => goes(file, tell), wait));
    },
    clear() {
      if (over) return;
      if (!pieces.size || untold.size || still) { end(); return; }
      home?.removeAttribute("data-heap"); heap.setAttribute("data-left", ""); timers.push(window.setTimeout(end, GOES_OUT_MS));
    },
  };
}

/** When it looks over the top of its bubble, in ms from the no (`gesture.ts`, "hide"). */
const PEEKS = 880, DOWN = 2060;
/** ITS HANDS, ON THE EDGE OF THE BUBBLE IT LOOKS OVER. The bubble is the
    page's and stands in front of the world, so the two hands on it are the
    page's too. Any press takes them away, as it ends the look. */
function holdOn(bubble: () => HTMLElement | null, middle: () => number | null, size: () => number): void {
  const hands = [-1, 1].map(() => { const hand = document.createElement("span"); hand.className = "waka-grip"; hand.setAttribute("aria-hidden", "true"); return hand; });
  let timer = 0;
  /* the answer that comes up in the bubble comes whole, or WAKA shows through it */
  const home = document.querySelector(".jar");
  home?.setAttribute("data-behind", "");
  const done = () => { home?.removeAttribute("data-behind"); window.clearTimeout(timer); hands.forEach(hand => hand.remove()); window.removeEventListener("pointerdown", done, true); window.removeEventListener("keydown", done, true); };
  window.addEventListener("pointerdown", done, true); window.addEventListener("keydown", done, true);
  timer = window.setTimeout(() => {
    const on = bubble(), at = middle(), wide = size();
    if (!on || at === null || !wide) { done(); return; }
    const left = on.getBoundingClientRect().left;
    hands.forEach((hand, i) => { hand.style.left = `${at - left + (i ? 0.44 : -0.44) * wide}px`; hand.style.width = `${wide * 0.24}px`; on.append(hand); });
    timer = window.setTimeout(done, DOWN - PEEKS);
  }, PEEKS);
}

/** Home's WAKA answers a feeling. A no sends it behind its bubble, which is read
    as it goes: the answer that comes up in it may be shorter than the question
    was, and the body goes with its edge, never in a jump. */
export function answer(sim: SimApi, feeling: Feeling): void {
  const bubble = () => document.querySelector<HTMLElement>(".jar .jar-char-bubble .jar-char-bubble-body");
  let edge: { top: number; bottom: number } | null = null, at = 0, gone = false;
  const move = sim.feel(feeling, () => {
    const box = bubble()?.getBoundingClientRect(), now = performance.now();
    if (!box?.height) { if (edge && !gone) { gone = true; queueMicrotask(() => sim.settleMoves()); } return edge; }
    const near = edge ? 1 - Math.exp(-(now - at) / 90) : 1, was = edge ?? box;
    at = now;
    return edge = { top: was.top + (box.top - was.top) * near, bottom: was.bottom + (box.bottom - was.bottom) * near };
  });
  if (move === "hide") holdOn(bubble, () => sim.creatureAt()?.x ?? null, () => sim.creatureAt({ resting: true })?.size ?? 0);
}
