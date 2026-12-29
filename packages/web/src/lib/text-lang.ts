/**
 * THE LANGUAGE OF A SAVED SENTENCE, AS FAR AS LINE BREAKING NEEDS IT.
 *
 * Korean keeps its words whole (`:lang(ko)` in `global.css`). The interface's
 * language is on `<html lang>`, but a saved note is written in whatever
 * language its author wrote it in, so an English interface still holds
 * Korean sentences. A save has no stored language, so this reads the script:
 * any Hangul and no kana marks it Korean, Latin letters alone English.
 * Everything else answers
 * `undefined`, which leaves the element on the page's own language, so
 * Japanese and Chinese keep the breaking rules they need.
 */
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const KANA = /[぀-ヿ]/;

const LETTERS = /[A-Za-z]{2}/, NOT_LATIN = /[^\P{L}\p{Script=Latin}]/u;

/* AND THE VOICE IT IS READ IN (2026-12-29). Under a Korean interface an English
   save was read out by the Korean voice, because only Korean was ever named.
   Words in Latin letters alone say so now; nothing about how they are drawn
   changes, since Korean's word breaking is inherited past the mark. */
export function textLang(text: string | null | undefined): "ko" | "en" | undefined {
  if (!text) return undefined;
  if (HANGUL.test(text)) return KANA.test(text) ? undefined : "ko";
  return LETTERS.test(text) && !NOT_LATIN.test(text) ? "en" : undefined;
}

/**
 * THE LANGUAGE A CARD SPEAKS: its line's own (founder, 2026-12-26, of an
 * English line under Korean labels). A line in Hangul is a Korean card and
 * a line in Latin letters an English one, whatever the menus are in; a line
 * that is neither keeps the menus' language.
 */
export function cardLocale<L extends string>(line: string, menus: L): L | "ko-KR" | "en-US" {
  if (textLang(line) === "ko") return "ko-KR";
  return /[A-Za-z]/.test(line) ? "en-US" : menus;
}
