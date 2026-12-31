/**
 * WHERE THEIR WORDS STAND, IN A WINDOW WITH ROOM FOR THEM BESIDE WAKA (founder, 2026-12-30: "못생겼고 헷갈림").
 *
 * WAKA's place is known: the middle of the window. Theirs is made to go with it: the column is as wide as their lines are,
 * so the two are one group with no hole between them, and the middle of their words is level with the middle of WAKA's
 * bubble, or of WAKA itself when it has nothing to say. Measured once, before they are seen, and again only for a window
 * of another size: nothing moves for a letter typed, for a bubble that comes late, or for the close ones opened.
 */
const LEAST = 300, UNDER_TOP = 24, LEAST_OVER = 16;
const px = (value: string) => parseFloat(value) || 0;

export function standTheirs(page: HTMLElement, field: HTMLElement, words: string, /** WAKA has, or may still have, something to say. */ speaks: boolean): void {
  for (const name of ['--theirs-wide', '--theirs-top']) page.style.removeProperty(name);
  const day = page.querySelector<HTMLElement>('.waka-note-day'), said = field.parentElement, waka = page.querySelector<HTMLElement>('.waka-became-says > .waka-became-waka');
  if (!day || !said) return;
  /* A field cannot say how wide its lines are; the same words in the same type can. */
  const twin = document.createElement('div'), type = getComputedStyle(field), most = field.clientWidth;
  for (const part of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordBreak'] as const) twin.style[part] = type[part];
  Object.assign(twin.style, { position: 'absolute', visibility: 'hidden', width: `${most}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
  twin.style.setProperty('text-wrap', 'balance'); twin.lang = field.lang; twin.textContent = words; said.append(twin);
  const lines = document.createRange(); lines.selectNodeContents(twin);
  const wide = Math.max(0, ...[...(lines.getClientRects?.() ?? [])].map(line => line.width)), high = twin.offsetHeight;
  twin.remove();
  if (!wide || !high) return;
  page.style.setProperty('--theirs-wide', `${Math.min(most, Math.max(Math.min(LEAST, most), Math.ceil(wide) + 2))}px`);
  const bubble = page.querySelector<HTMLElement>('.waka-became-says > .jar-char-bubble-body');
  const two = 2 * px(getComputedStyle(document.documentElement).fontSize) * 1.4 * 2 + 72;
  const middle = window.innerHeight / 2 - (speaks ? (waka?.offsetHeight ?? 88) / 2 + (bubble?.offsetHeight || two) / 2 : 0);
  const scrolled = page.closest<HTMLElement>('.waka-over--note')?.scrollTop ?? 0;
  const from = day.getBoundingClientRect().top + scrolled - px(getComputedStyle(day).marginTop);
  const over = field.getBoundingClientRect().top - day.getBoundingClientRect().top + px(type.paddingTop);
  page.style.setProperty('--theirs-top', `${Math.round(Math.max(UNDER_TOP, middle - high / 2 - over) - from)}px`);
}

/** Beside a picture: the two stand in the middle of the window, and stay where they stood. The close ones opened under
    WAKA go down from there and push nothing up. */
export function standPair(page: HTMLElement, /** They are writing: WAKA is held again in the window as it is now. */ writes = false): void {
  leavePair(page);
  const [pair, seen, says] = theTwo(page), became = page.querySelector<HTMLElement>('.waka-became');
  if (!pair || !seen) return;
  /* As they stand with the close ones shut, whatever is open: come back to, or in a window of another size, they stood elsewhere. */
  const shown = became && shut(became);
  const top = pair.getBoundingClientRect().top;
  hold(page, { '--pair-top': top - page.getBoundingClientRect().top, '--seen-top': seen.getBoundingClientRect().top - top - px(getComputedStyle(pair).paddingTop), '--says-high': says?.offsetHeight ?? 0 });
  shown?.();
  if (writes) standWord(page);
}
/**
 * WHILE THEY WRITE WAKA IS HELD WHERE IT STANDS, and not by how high its own box was. That box shares its column with their
 * words and with the close ones: with those open it gave them its room and WAKA went up 98 to 180, and under a long thought
 * the field pushed it down by up to 65 (MEASURED at 900x700 and 1280x800, 2026-12-31). So what is over WAKA is at least as
 * high as it was at the press, and the close ones as far under it (`opened.css`).
 */
export function standWord(page: HTMLElement): void {
  const [pair, seen, says] = theTwo(page), said = page.querySelector<HTMLElement>('.waka-note-said'), waka = says?.querySelector<HTMLElement>('.waka-became-waka'), list = page.querySelector<HTMLElement>('.waka-became-part');
  if (!pair || !seen || !said || !waka || page.style.getPropertyValue('--over-waka')) return;
  const at = waka.getBoundingClientRect().top, over = px(getComputedStyle(waka).marginTop);
  hold(page, { '--pair-left': seen.getBoundingClientRect().left - pair.getBoundingClientRect().left, '--seen-wide': seen.getBoundingClientRect().width, '--over-waka': at - said.getBoundingClientRect().top - over, '--to-list': list ? list.getBoundingClientRect().top - at + over : 0 });
}
/** Their words need more than was over it: they go up into what is free over them, line by line, and what WAKA says and
    WAKA stand still. With no more free the day goes, and only then WAKA goes down. */
export function standStill(page: HTMLElement): void {
  const [, , says] = theTwo(page), said = page.querySelector<HTMLElement>('.waka-note-said'), waka = says?.querySelector<HTMLElement>('.waka-became-waka');
  if (!said || !waka || !page.style.getPropertyValue('--over-waka')) return;
  const scrolled = page.closest<HTMLElement>('.waka-over--note')?.scrollTop ?? 0;
  for (let once = 0; once < 2; once += 1) {
    const top = said.getBoundingClientRect().top, up = px(page.style.getPropertyValue('--lift'));
    const down = waka.getBoundingClientRect().top - top - px(getComputedStyle(waka).marginTop) - px(page.style.getPropertyValue('--over-waka')) - up;
    if (down < 1) return;
    /* Out of sight under a long text there is nothing to hold, and the line they are on stays where it is. */
    if (waka.getBoundingClientRect().top >= window.innerHeight) { hold(page, { '--over-waka': px(page.style.getPropertyValue('--over-waka')) + down }); return; }
    const free = Math.max(0, top + scrolled - LEAST_OVER);
    if (free) hold(page, { '--lift': up + Math.min(free, down) });
    if (free >= down) return;
    page.style.setProperty('--no-day', '1');
  }
}
export function leavePair(page: HTMLElement): void { for (const name of ['--pair-top', '--seen-top', '--says-high', '--over-waka', '--to-list', '--lift', '--no-day', '--pair-left', '--seen-wide']) page.style.removeProperty(name); }
/** At the press for the close ones, on every opened page: what is free over WAKA, and over a picture beside it, is held as
    it is while they are open, so they go down from under WAKA and nothing over them moves. */
export function holdOver(became: HTMLElement, held: boolean): void {
  const seen = became.closest('.waka-note-two')?.querySelector<HTMLElement>('.waka-note-seen'), over = seen?.parentElement;
  const parts = [...became.querySelectorAll<HTMLElement>('.waka-became-says, .waka-became-says > .jar-char-bubble-body, .waka-became-near')];
  const free = parts.map(part => getComputedStyle(part).marginTop);
  const down = seen && over && getComputedStyle(over).display === 'grid' ? seen.getBoundingClientRect().top - over.getBoundingClientRect().top - px(getComputedStyle(over).paddingTop) : null;
  /* Beside a long text the list stands on its own under WAKA, and under what is said to it. */
  const last = became.querySelector('.waka-became-says')?.lastElementChild;
  if (held && last) became.style.setProperty('--under-says', `${Math.round(last.getBoundingClientRect().bottom)}px`); else became.style.removeProperty('--under-says');
  parts.forEach((part, at) => { part.style.marginTop = held ? free[at]! : ''; });
  if (seen) Object.assign(seen.style, held && down !== null ? { alignSelf: 'start', marginTop: `${Math.max(0, down)}px` } : { alignSelf: '', marginTop: '' });
}
/** Open already as the page is laid out, or as its window changed: held as it is with them shut. */
export function holdAgain(became: HTMLElement): void { shut(became)(); }
/** The close ones out and nothing held, until what it gives is called: then they are back, and what is over them is held. */
function shut(became: HTMLElement): () => void {
  const list = became.querySelector<HTMLElement>('.waka-became-part');
  holdOver(became, false);
  if (!list) return () => {};
  list.style.display = 'none';
  return () => { holdOver(became, true); list.style.display = ''; };
}
const theTwo = (page: HTMLElement) => ['.waka-note-two', '.waka-note-seen', '.waka-became-says'].map(name => page.querySelector<HTMLElement>(name));
const hold = (page: HTMLElement, held: Record<string, number>) => { for (const [name, value] of Object.entries(held)) page.style.setProperty(name, `${Math.max(0, Math.round(value * 100) / 100)}px`); };
