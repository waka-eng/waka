/**
 * THE SAME ONE STAYS, THE OTHER ARRIVES (founder, 2026-12-29). When another
 * inspiration is put beside this one the movement says which of the two is
 * still theirs to look at: the one that was beside it goes out to one side,
 * the next comes in from the other, and the one that stays only settles where
 * it now stands. Back is the same the other way. With reduced motion, or in a
 * browser without it, the page is simply the next page.
 */
export interface Standing { keep?: DOMRect; gone?: HTMLElement; from?: DOMRect }

const theirs = (body: HTMLElement) => [...body.querySelectorAll<HTMLElement>('.waka-line-from')];

/** Where the two stand now, and a picture of the one that is about to go. */
export function standing(body: HTMLElement): Standing {
  const all = theirs(body), gone = all[0], keep = all.at(-1);
  if (all.length !== 2 || !gone || !keep) return {};
  return { keep: keep.getBoundingClientRect(), from: gone.getBoundingClientRect(), gone: gone.cloneNode(true) as HTMLElement };
}

export function turn(body: HTMLElement, was: Standing, onward: boolean): void {
  /* The press is gone with the row it stood on: the keyboard goes to what came. */
  const all = theirs(body), came = all[0], keep = all.at(-1);
  body.scrollTop = 0;
  if (document.activeElement === document.body || !document.activeElement) came?.focus({ preventScroll: true });
  const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || typeof body.animate !== 'function' || !came || !keep || came === keep || !was.keep || !was.from || !was.gone) return;
  const ease = 'cubic-bezier(0.22, 1, 0.36, 1)', side = onward ? 1 : -1, now = keep.getBoundingClientRect();
  keep.animate([{ transform: `translate(${was.keep.left + was.keep.width / 2 - now.left - now.width / 2}px, ${was.keep.top - now.top}px)` }, { transform: 'none' }], { duration: 420, easing: ease });
  came.animate([{ opacity: 0, transform: `translateX(${side * 56}px)` }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 150, easing: ease, fill: 'backwards' });
  const left = was.gone, over = body.parentElement;
  if (!over) return;
  left.removeAttribute('data-ground-save'); left.setAttribute('aria-hidden', 'true'); left.tabIndex = -1; left.setAttribute('data-leaving', '');
  Object.assign(left.style, { position: 'fixed', left: `${was.from.left}px`, top: `${was.from.top}px`, width: `${was.from.width}px`, pointerEvents: 'none' });
  over.append(left);
  const going = left.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${side * -56}px)` }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
  going.onfinish = going.oncancel = () => left.remove();
}
