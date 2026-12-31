/**
 * IT LANDED (founder, 2026-12-31: "how to make this experience of viewing how my top of mind
 * evolved more prettier").
 *
 * One press on "그다음" and the change is seen: the thought WAKA said goes up and dims, what they
 * saved in between drops on WAKA's head, and WAKA says the thought it became. Nothing here says
 * why; it is the order in which it happened. "그 전" only lets the earlier thought come down again.
 *
 * WHAT FALLS COMES IN FROM THE SIDE, UNDER THE OLD WORDS, AND NEVER OVER THEM (drawn first straight
 * down, over the sentence that had just become the earlier one). WAKA's new words come once it is off them.
 *
 * The page is drawn as it will stand first, and this only plays the way there: the next press
 * takes away what is still under way (`stop`) and goes on from a page that is whole. With reduced
 * motion things light where they stand, and nothing travels.
 */
import { back } from '../character/gesture';
import { prefersStillness, scriptEasing } from './motion';

/** The first one falls this long after the press, each next one this much later. */
const FIRST_MS = 170, NEXT_MS = 170;
const FALL_MS = 320, LIFT_MS = 380;

/** What stood when they pressed, as it is seen going: a picture of it, over the page. */
export interface Stood { bubble: DOMRect | null; before: DOMRect | null; gone: HTMLElement | null;
  /** The pictures of what may fall next, already open (`data-ahead`): its own is opened only once it is on the page. */ pictures: Map<string, HTMLImageElement> }

const part = (stage: HTMLElement, name: string) => stage.querySelector<HTMLElement>(`[data-part="${name}"]`);
const middle = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

/** A copy that is only seen: over the page, read by nobody and pressed by nobody. */
function picture(copy: HTMLElement): void {
  for (const node of [copy, ...copy.querySelectorAll('*')]) for (const name of ['id', 'aria-live', 'data-part', 'data-thought', 'data-ground-save']) node.removeAttribute(name);
  copy.setAttribute('aria-hidden', 'true'); copy.setAttribute('inert', '');
  Object.assign(copy.style, { position: 'fixed', margin: '0', pointerEvents: 'none' });
}

/** Taken before the page changes under the press. */
export function stood(stage: HTMLElement, over: HTMLElement): Stood {
  const box = stage.getBoundingClientRect(), gone = prefersStillness() ? null : stage.cloneNode(true) as HTMLElement;
  if (gone) {
    picture(gone); gone.setAttribute('data-leaving', '');
    Object.assign(gone.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  }
  return { bubble: part(stage, 'words')?.getBoundingClientRect() ?? null, before: part(stage, 'before')?.getBoundingClientRect() ?? null, gone,
    pictures: new Map([...over.querySelectorAll<HTMLImageElement>('[data-ahead] img')].map(image => [image.closest<HTMLElement>('[data-ahead]')!.dataset.ahead!, image.cloneNode() as HTMLImageElement])) };
}

/** Plays the way to the page as it stands now. `over`: the page, which what is in the air is over. `body`: WAKA's. `hit`: one of them is on WAKA's head. Returns what ends it at once. */
export function landed(stage: HTMLElement, over: HTMLElement, body: HTMLElement | null, was: Stood, onward: boolean, hit: () => void): () => void {
  const moves: Animation[] = [], air: HTMLElement[] = [], timers: number[] = [], play = (node: Element | null, frames: Keyframe[], ms: number, delay = 0, easing = scriptEasing('settle')) => {
    const move = typeof node?.animate === 'function' ? node.animate(frames, { duration: ms, delay, easing, fill: 'backwards' }) : undefined;
    if (move) moves.push(move);
    return move;
  };
  const stop = () => { timers.forEach(timer => window.clearTimeout(timer)); moves.forEach(move => move.cancel()); [was.gone, ...air].forEach(node => node?.remove()); };
  const before = part(stage, 'before'), bubble = part(stage, 'bubble'), words = part(stage, 'words'), waka = body?.getBoundingClientRect();
  const falls = [...stage.querySelectorAll<HTMLElement>('[data-part="fell"]')];
  if (prefersStillness()) {
    for (const node of [before, bubble, ...falls]) play(node, [{ opacity: 0 }, { opacity: 1 }], 240);
    return stop;
  }
  if (was.gone) {
    const gone = was.gone;
    over.append(gone);
    const going = play(gone, [{ opacity: 1 }, { opacity: 0 }], 150);
    if (going) going.onfinish = () => gone.remove(); else gone.remove();
  }
  /* Where each stands at rest, read before any of it moves. */
  const at = (node: HTMLElement | null) => node ? middle(node.getBoundingClientRect()) : null;
  const beforeAt = at(before), wordsAt = at(words), rests = falls.map(node => ({ node, box: node.getBoundingClientRect() }));
  if (!onward) {
    /* It comes down from where it was, into the bubble, and nothing else moves. */
    const from = was.before && wordsAt ? middle(was.before) : null;
    play(bubble, [{ opacity: 0 }, { opacity: 1 }], 260, 90);
    if (from) play(words, [{ transform: `translate(${from.x - wordsAt!.x}px, ${from.y - wordsAt!.y}px) scale(0.9)` }, { transform: 'none' }], 380, 40);
    for (const node of [before, ...falls]) play(node, [{ opacity: 0 }, { opacity: 1 }], 260, 240);
    return stop;
  }
  if (beforeAt && was.bubble) {
    const from = middle(was.bubble);
    play(before, [{ opacity: 0, transform: `translate(${from.x - beforeAt.x}px, ${from.y - beforeAt.y}px) scale(1.12)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], 360, 20);
  }
  /* The old words are off its place by then. */
  let opens = 250;
  if (waka?.width) rests.forEach(({ node, box }, index) => {
    const falls_ = FIRST_MS + index * NEXT_MS, side = index % 2 ? -1 : 1, rest = middle(box);
    const head = { x: waka.left + waka.width / 2 - rest.x, y: waka.top - box.height * 0.36 - rest.y };
    /* From past the edge of a phone, and from no further away on a wide screen. */
    const from = { x: side * Math.min(window.innerWidth / 2 + box.width / 2, 300) + waka.left + waka.width / 2 - rest.x, y: 24 };
    /* With WAKA beside its words, straight down on it: from the side it went over WAKA's face. */
    if (Math.abs(head.x) > waka.width * 1.2) Object.assign(from, { x: head.x + side * 40, y: head.y - 150 });
    const all = FALL_MS + LIFT_MS, frames: Keyframe[] = [], STEPS = 28;
    /* Off its head, a little past where it rests and back: not so far that it is over the old words. */
    for (let step = 0; step <= STEPS; step += 1) {
      const ms = step / STEPS * all, down = Math.min(1, ms / FALL_MS), up = Math.max(0, (ms - FALL_MS) / LIFT_MS), ease = up * up * (3 - 2 * up);
      const x = up ? head.x * (1 - ease) : from.x + (head.x - from.x) * down, lifts = head.y * (1 - back(up)), y = !up ? from.y + (head.y - from.y) * down * down : lifts < 0 ? lifts * 0.4 : lifts;
      const turn = up ? side * -9 * (1 - ease) : side * (14 - 23 * down);
      frames.push({ offset: step / STEPS, opacity: Math.min(1, down * 5), transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(2)}deg)` });
    }
    /* What falls is seen past the edge of what scrolls, so a copy of it does, and its own place is empty until it is there. */
    const holds = document.createElement('div'), falling = node.cloneNode(true) as HTMLElement;
    holds.className = 'waka-past-moved'; holds.dataset.of = String(rests.length);
    Object.assign(falling.style, { flex: '1 1 100%', rotate: getComputedStyle(node).rotate }); holds.append(falling);
    const tile = falling.querySelector<HTMLElement>('.waka-saved-photo'), open = node.dataset.picture ? was.pictures.get(node.dataset.picture) : undefined;
    if (tile && open && !tile.querySelector('img')) tile.replaceChildren(open);
    picture(holds); holds.setAttribute('data-falls', '');
    Object.assign(holds.style, { left: `${rest.x - node.offsetWidth / 2}px`, top: `${rest.y - node.offsetHeight / 2}px`, width: `${node.offsetWidth}px`, zIndex: '4' });
    over.append(holds); air.push(holds);
    const flies = play(holds, frames, all, falls_, 'linear');
    if (flies) { flies.onfinish = () => holds.remove(); play(node, [{ opacity: 0 }, { opacity: 0 }], all, falls_); } else holds.remove();
    timers.push(window.setTimeout(hit, falls_ + FALL_MS));
    opens = falls_ + FALL_MS + 60;
  });
  play(bubble, [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], 360, opens, scriptEasing('float'));
  play(words, [{ opacity: 0 }, { opacity: 1 }], 200, opens + (rests.length ? 160 : 60));
  return stop;
}
