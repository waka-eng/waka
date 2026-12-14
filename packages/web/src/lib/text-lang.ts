/**
 * THE LANGUAGE OF A SAVED SENTENCE, AS FAR AS LINE BREAKING NEEDS IT.
 *
 * Korean keeps its words whole (`:lang(ko)` in `global.css`). The interface's
 * language is on `<html lang>`, but a saved note is written in whatever
 * language its author wrote it in, so an English interface still holds
 * Korean sentences. A save has no stored language, so this reads the script:
 * any Hangul and no kana marks it Korean. Everything else answers
 * `undefined`, which leaves the element on the page's own language, so
 * Japanese and Chinese keep the breaking rules they need.
 */
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const KANA = /[぀-ヿ]/;

export function textLang(text: string | null | undefined): "ko" | undefined {
  if (!text) return undefined;
  return HANGUL.test(text) && !KANA.test(text) ? "ko" : undefined;
}
