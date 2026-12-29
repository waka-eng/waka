/**
 * ═══ WHAT IS SAVED GOES TO WAKA (2026-12-29) ══════════════════════════════
 *
 * The note went out like a lamp and WAKA said "저장했어요" over nothing: the
 * person's own words were never seen to arrive anywhere. Now the words, or the
 * picture, just saved travel from where they were written into WAKA, and only
 * then does it say so (the motion first, then the bubble, as on Principles).
 *
 * TRUE, OR NOT DRAWN. It runs when the server HAS the save and never before:
 * one that waits for the network waits as a light over the bar, and goes to
 * WAKA from there (`.waka-import-light`). It is the thing itself, not a stand-in.
 *
 * One copy, moved by the compositor (transform and opacity), that no press can
 * reach, gone when it arrives. Asked for less motion, or with nothing on the
 * page to carry, WAKA simply has it.
 */
import { prefersStillness, scriptEasing } from "./motion";

/** A carry's tempo (320), and a little for the length of the way. */
export const GIVE_MS = 400;
/** Never more of a long note than this share of the screen. */
const MOST = 0.4;
/** Nor a taller picture than this: at the size it had on the page (304 by 405
    on a laptop, most of a phone) it stood over WAKA for a third of the way. */
const PICTURE_MOST = 0.25;

const shows = (node: Element) => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight; };
const first = (from: Element, what: string, holds: (node: Element) => unknown = Boolean) => [...from.querySelectorAll(what)].find(node => holds(node) && shows(node)) as HTMLElement | undefined;

/** What was saved, as it stands on the page: its picture, else its words. */
function given(note: Element): { from: HTMLElement; copy: HTMLElement } | null {
  const picture = first(note, "img");
  const words = picture ? undefined : first(note, "textarea", node => (node as HTMLTextAreaElement).value.trim()) as HTMLTextAreaElement | undefined;
  const from = picture ?? words;
  if (!from) return null;
  const box = from.getBoundingClientRect(), worn = getComputedStyle(from), tall = Math.min(box.height, window.innerHeight * (picture ? PICTURE_MOST : MOST)), wide = picture ? box.width * tall / box.height : box.width, copy = document.createElement(picture ? "img" : "div");
  if (picture) { (copy as HTMLImageElement).src = (picture as HTMLImageElement).currentSrc || (picture as HTMLImageElement).src; Object.assign(copy.style, { objectFit: "cover", borderRadius: "20px" }); }
  else { copy.textContent = words!.value; copy.lang = words!.closest<HTMLElement>("[lang]")?.lang ?? ""; /* breaks its lines as the page does */ copy.style.font = worn.font; copy.style.letterSpacing = worn.letterSpacing; copy.style.color = worn.color; copy.style.padding = worn.padding; }
  copy.className = "waka-given";
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { left: `${box.left + (box.width - wide) / 2}px`, top: `${picture ? box.top + (box.height - tall) / 2 : box.top}px`, [picture ? "width" : "maxWidth"]: `${wide}px`, height: `${tall}px` });
  return { from, copy };
}

type Place = { x: number; y: number };
/** The longest WAKA is waited for: on a short screen it stands out of sight
    while a note is open, and is back a frame or two after it closes. */
const COMES_BACK_MS = 300;

/**
 * Carries what `note` holds to the body `body` finds; `taken` runs once, when
 * it is there (at once when there is nothing to carry). `home` keeps what WAKA
 * says about it until then (`data-given`, `material.css`). Returns where it
 * comes from, so WAKA can look there; null when nothing travels.
 *
 * THE BODY IS ASKED FOR AGAIN EVERY FRAME, never once: the phone's keyboard is
 * still going down, and the world stands WAKA somewhere else as it does.
 */
export function giveToWaka(note: Element | null, body: () => (Place & { size: number }) | null, home: HTMLElement | null, taken: () => void): Place | null {
  const it = note && !prefersStillness() && document.visibilityState !== "hidden" && typeof Element.prototype.animate === "function" ? given(note) : null;
  if (!it) { taken(); return null; }
  const { from, copy } = it;
  document.body.append(copy);
  home?.setAttribute("data-given", "");
  /* one of it, never two: the page it leaves is still going */
  from.style.visibility = "hidden";
  const box = copy.getBoundingClientRect(), start = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const end = () => { copy.remove(); from.style.removeProperty("visibility"); home?.removeAttribute("data-given"); taken(); };
  const began = performance.now();
  let way: Animation | null = null, aim = "";
  const follow = () => {
    const at = body(), there = at && at.y > 0 && at.y < window.innerHeight ? at : null;
    if (there) {
      const to = `translate(${Math.round(there.x - start.x)}px, ${Math.round(there.y - start.y)}px) scale(${Math.min(0.4, (there.size * 0.42) / Math.max(box.width, box.height)).toFixed(3)})`;
      if (to !== aim) {
        aim = to;
        const path = [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: to, opacity: 0 }];
        if (way) (way.effect as KeyframeEffect).setKeyframes(path);
        else { way = copy.animate(path, { duration: GIVE_MS, easing: scriptEasing("settle"), fill: "forwards" }); way.finished.then(end, end); }
      }
    } else if (!way && performance.now() - began > COMES_BACK_MS) { end(); return; }
    if (copy.isConnected) requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  return start;
}
