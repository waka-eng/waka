/**
 * ONE LANGUAGE AT A TIME (2026-12-30). Every word WAKA can say is twenty-three
 * kilobytes in each language, and both came before anything could be shown. Now
 * the language a person reads comes with the app and the other a while after it,
 * when nothing waits for the line.
 *
 * Somebody whose account speaks another language than this phone waits for its
 * words once, before they are let in (`inTheirWords`), and does not see the page
 * change its language in front of them. Anywhere else a word that is not here
 * yet is said in the language that is, and the page is drawn again when it comes.
 */
import { holdLanguage, onLacking, readStoredLocale, speaks, supportedLocaleValues, isSupportedLocale, type SupportedLocale } from "./index";

type En = typeof import("./messages/en-US.json");
type Ko = typeof import("./messages/ko-KR.json");
/** Neither language may lack a word, or have one the other does not. */
type Same = [Exclude<keyof En, keyof Ko>, Exclude<keyof Ko, keyof En>] extends [never, never] ? true : never;
const same: Same = true;
void same;

const FILES: Record<SupportedLocale, () => Promise<{ default: En | Ko }>> = {
  "en-US": () => import("./messages/en-US.json"),
  "ko-KR": () => import("./messages/ko-KR.json"),
};
const coming: Partial<Record<SupportedLocale, Promise<void>>> = {};

/** Resolves once this language can be spoken. One that did not come is asked for again at the next call. */
export function bringWords(locale: SupportedLocale): Promise<void> {
  if (speaks(locale)) return Promise.resolve();
  return coming[locale] ??= FILES[locale]().then((file) => { holdLanguage(locale, file.default as En); }).finally(() => { delete coming[locale]; });
}

/** A file can hang and never fail. This long, and it is not waited for by itself any more. */
const PATIENCE_MS = 8_000;
/** And the first of the two after that, before the page says it cannot be reached; it is still taken when it lands. */
const THEN_MS = 3_000;
function inTime<T>(coming: Promise<T>, patience: number): Promise<T> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("The words did not come in time")), patience);
    void coming.then(done, fail).finally(() => clearTimeout(timer));
  });
}
/** The first of the two languages to come, whichever it is. */
export const anyWords = (): Promise<void> => Promise.any(supportedLocaleValues.map(bringWords));

/** Waited for once and not here: nobody waits for it a second time. */
const late = new Set<SupportedLocale>();
/** A page in this language can be drawn now: in its words or, where they are late, in the other's. */
export const canStandIn = (locale: SupportedLocale): boolean => speaks(locale) || (late.has(locale) && supportedLocaleValues.some(speaks));
/** Resolves once a page in this language can be drawn. Rejects when neither language can be had. */
export async function wordsFor(locale: SupportedLocale): Promise<void> {
  if (canStandIn(locale)) return;
  try { await inTime(bringWords(locale), PATIENCE_MS); } catch { late.add(locale); await inTime(anyWords(), THEN_MS); }
}
/** The language of this visit: the one chosen here, and the one an address asks for (`Login`). */
export function wordsForThisVisit(): Promise<unknown> {
  const asked = new URLSearchParams(window.location.search).get("lang");
  return Promise.all([wordsFor(readStoredLocale()), isSupportedLocale(asked) ? wordsFor(asked) : undefined]);
}

/** How long after the app the other language is asked for: past an account, a name and home's first opening. */
const OTHER_AFTER_MS = 30_000;
/** `draw` is called when words come that were already wanted. */
export function bringTheRest(draw: () => void): void {
  onLacking((locale) => { void bringWords(locale).then(draw, () => undefined); });
  setTimeout(() => { for (const one of supportedLocaleValues) void bringWords(one).catch(() => undefined); }, OTHER_AFTER_MS);
}

/** An answer about who somebody is, once their language can be spoken. Words that do not come, or hang, never
 * mean no way in: what waits on the device is sent only once it is known whose it is. */
export async function inTheirWords<T extends { profile: { preferredLocale?: unknown } }>(answer: Promise<T>): Promise<T> {
  const viewer = await answer, theirs = viewer.profile?.preferredLocale;
  if (isSupportedLocale(theirs)) await wordsFor(theirs).catch(() => undefined);
  return viewer;
}
