/**
 * THE APP'S SHEET COMES AFTER THE PAGE A PRESS OPENS (2026-12-30). It is fifty
 * kilobytes, and the account page meets a quarter of them; those are cut out for
 * it (`dressDoor`, `pages-ahead.ts`). So when the hello stood here first, the
 * whole sheet leaves once the account page is here, and every page of its own
 * file waits for it (`main.tsx`): nothing is ever drawn without its rules.
 *
 * Until then a link that asks for nothing stands in its place. The build's
 * loader finds it there and does not wait, and the order of the sheets is what
 * it would have been.
 */
let held: HTMLLinkElement[] = [];
let coming: Promise<unknown> | null = null;

function linkTo(href: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "stylesheet"; link.crossOrigin = ""; link.setAttribute("href", href);
  return link;
}

export function dressLater(sheets: readonly string[]): void {
  held = sheets.map((href) => {
    const link = linkTo(href);
    link.setAttribute("disabled", "");
    document.head.append(link);
    return link;
  });
}

/** The rules of the page a press opens; if they cannot be had, all of them. */
export function dressDoor(sheet: string): Promise<unknown> {
  return new Promise<boolean>((done) => {
    const link = linkTo(sheet);
    link.onload = () => done(true);
    link.onerror = () => { link.remove(); done(false); };
    const place = held[0];
    if (place) place.before(link); else document.head.append(link);
  }).then((came) => (came ? undefined : dressed()));
}

/** Resolves when the whole sheet is here, at once where it was never held back.
 * One that did not come is asked for again at the next call, and keeps nobody waiting. */
export function dressed(): Promise<unknown> {
  if (!held.length) return Promise.resolve();
  return coming ??= Promise.all(held.map((place) => new Promise<void>((done) => {
    const link = linkTo(place.getAttribute("href")!);
    link.onload = () => { held = held.filter((one) => one !== place); place.remove(); done(); };
    link.onerror = () => { link.remove(); done(); };
    place.before(link);
  }))).finally(() => { coming = null; });
}
