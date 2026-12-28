/**
 * ═══ THE VEIL A PAGE STANDS ON (founder, 2026-11-30) ══════════════════════
 *
 * Save, a chat and Past chats come in on a veil over home's world (home's
 * ground at 60%, `--page-veil`) that fades in over `--veil-ms`. The world's
 * creature is set aside only once the veil is in, and the page's own creature
 * appears only after that, so there is never a frame with two.
 *
 * `--veil-ms` in system.css is the one duration: this reads it rather than
 * keeping a copy. The hand-off waits on the veil element's own animations
 * finishing, with that duration (and a little) as the fallback, and is at
 * once where there is nothing to wait for (reduced motion, no animation API,
 * no duration).
 */
function veilMs(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--veil-ms').trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : value;
}

/** The element whose background is the veil: the composer's surface, or the
    page a chat or Past chats stands in. */
export function veilElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.jar-inspiration-composer')
    ?? document.querySelector<HTMLElement>('.waka-over--talk, .waka-over--chats, .waka-over--line')?.closest<HTMLElement>('.waka-page') ?? null;
}

/** Calls `done` once the veil is in; returns a cancel. */
export function whenVeiled(node: HTMLElement | null, done: () => void): () => void {
  const ms = veilMs();
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!node || still || ms <= 0) { done(); return () => undefined; }
  /* Never before the veil's own duration (an animation can finish early or
     not have started yet), and never long after it: the element's
     animations ending after that point the hand-off, the duration and a
     little more is the fallback. */
  let over = false, served = false, ended = false;
  const finish = () => { if (over) return; over = true; window.clearTimeout(least); window.clearTimeout(most); done(); };
  const least = window.setTimeout(() => { served = true; if (ended) finish(); }, ms);
  const most = window.setTimeout(finish, ms + 120);
  const running = typeof node.getAnimations === 'function' ? node.getAnimations() : [];
  const end = () => { ended = true; if (served) finish(); };
  if (running.length) void Promise.all(running.map(animation => animation.finished)).then(end, end); else ended = true;
  return () => { over = true; window.clearTimeout(least); window.clearTimeout(most); };
}

/** A page started to leave (`leaveAsModal`): the world comes back now, as
    the veil goes, rather than after the page is gone. */
export const PAGE_LEAVING_EVENT = 'waka-page-leaving';
