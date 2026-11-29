/**
 * ═══ WHAT AN INTRODUCTION MAY SAY: WAKA'S OWN THEMES, NEVER ANYONE'S WORDS ═══
 *
 * The shared line between two people is written from this catalog and from
 * nothing else. Each theme is a phrase WAKA wrote, broad enough that many
 * people hold it, and the line is a fixed sentence around it. So the input
 * to the line is never a save, a reading, a principle or a signal: matching
 * compares meaning (vectors) and names the theme the two people are both
 * close to, and only the theme's key crosses into the writer.
 *
 * A theme is described only when at least K people hold it (k-anonymity, see
 * `introductionsK`), and the finished line still has to pass the leak check
 * against both people's raw material (`introduction-leak-check.ts`); when
 * either refuses, the introduction is light only.
 *
 * Copy rules (founder laws): plain words, no dashes, Korean uses the app's
 * words and never 당신 or a 니다 ending.
 */

export interface IntroductionTheme {
  key: string;
  en: string;
  ko: string;
}

export const INTRODUCTION_THEMES: readonly IntroductionTheme[] = Object.freeze([
  { key: "daily-rituals", en: "small daily rituals", ko: "매일의 작은 습관" },
  { key: "making-by-hand", en: "making things with your hands", ko: "손으로 무언가를 만드는 일" },
  { key: "quiet-alone", en: "quiet time alone", ko: "혼자 보내는 조용한 시간" },
  { key: "outdoors", en: "time spent outdoors", ko: "바깥에서 보내는 시간" },
  { key: "learning", en: "learning something new", ko: "새로운 것을 배우는 일" },
  { key: "care", en: "looking after other people", ko: "다른 사람을 돌보는 일" },
  { key: "own-thing", en: "building something of your own", ko: "나만의 무언가를 만드는 일" },
  { key: "design", en: "how things are designed", ko: "물건이 만들어지는 방식" },
  { key: "music", en: "music", ko: "음악" },
  { key: "food", en: "food and cooking", ko: "음식과 요리" },
  { key: "movement", en: "moving your body", ko: "몸을 움직이는 일" },
  { key: "slowing-down", en: "slowing down", ko: "속도를 늦추는 일" },
  { key: "honest-talk", en: "honest conversations", ko: "솔직한 대화" },
  { key: "finishing", en: "finishing what you start", ko: "시작한 일을 끝내는 것" },
  { key: "new-places", en: "places you have not been yet", ko: "아직 가 보지 않은 곳" },
  { key: "reading", en: "books and reading", ko: "책과 읽기" },
  { key: "meaningful-work", en: "work that means something", ko: "의미 있는 일" },
  { key: "rest", en: "rest and recovery", ko: "쉼과 회복" },
  { key: "seeing", en: "noticing what is around you", ko: "주변을 알아차리는 일" },
  { key: "home", en: "home and the people in it", ko: "집과 그 안의 사람들" },
  { key: "starting-over", en: "change and starting over", ko: "변화와 새로운 시작" },
  { key: "seasons", en: "nature and the seasons", ko: "자연과 계절" },
  { key: "freedom", en: "freedom in how you spend your days", ko: "하루를 보내는 방식의 자유" },
  { key: "writing-down", en: "writing things down", ko: "기록하는 일" },
]);

const BY_KEY = new Map(INTRODUCTION_THEMES.map((theme) => [theme.key, theme]));
export const introductionTheme = (key: string): IntroductionTheme | undefined => BY_KEY.get(key);

/** The phrase that is embedded for a theme: English, the matching space's
 * language for WAKA's own words. Never a person's text. */
export const themeEmbeddingInput = (theme: IntroductionTheme): string => theme.en;

export type LineLocale = "en" | "ko";

/**
 * The line both people will see, from a theme key alone. A fixed sentence:
 * the writer takes no other input, so nothing of either person can reach it.
 */
export function writeIntroductionLine(themeKey: string, locale: LineLocale): string | null {
  const theme = introductionTheme(themeKey);
  if (!theme) return null;
  return locale === "ko" ? `두 사람 모두 ${theme.ko}에 마음이 가요.` : `You're both drawn to ${theme.en}.`;
}

/** The fixed sentence around a theme, in each locale: WAKA's frame, never
 * compared with anyone's material (it says nothing about either person). */
export const LINE_FRAMES: Readonly<Record<LineLocale, string>> = Object.freeze({
  en: "You're both drawn to",
  ko: "두 사람 모두 에 마음이 가요",
});

/** The words of every theme phrase: WAKA's own vocabulary, which the rare
 * word rule never counts as either person's. */
export function catalogVocabulary(): Set<string> {
  const words = new Set<string>();
  const add = (text: string) => { for (const word of text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []) words.add(word); };
  for (const theme of INTRODUCTION_THEMES) { add(theme.en); add(theme.ko); }
  return words;
}

/** K: a theme is described only when at least this many consenting people hold it. */
export const DEFAULT_INTRODUCTIONS_K = 20;
export function introductionsK(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number.parseInt(env.WAKA_INTRODUCTIONS_K ?? "", 10);
  return Number.isInteger(parsed) && parsed >= 2 ? parsed : DEFAULT_INTRODUCTIONS_K;
}
