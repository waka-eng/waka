/**
 * The words of finding people (`WAKA_PEOPLE`), in both languages. Not in the one
 * catalog on purpose: that one travels with home, and with the switch off home must
 * carry nothing of this. They come with the pages that say them, and are held to the
 * catalog's own rules by `test/people-line.test.tsx`.
 */
import en from "./i18n/people/en-US.json";
import ko from "./i18n/people/ko-KR.json";
import type { SupportedLocale } from "./locales";

export type PeopleWord = keyof typeof en;
/* A key in one language and not in the other does not compile. */
const WORDS: Record<SupportedLocale, Record<PeopleWord, string>> = { "en-US": en, "ko-KR": ko satisfies Record<PeopleWord, string> };
export const peopleSay = (locale: SupportedLocale) => (key: PeopleWord, values: Record<string, string> = {}): string =>
  WORDS[locale][key].replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "");
