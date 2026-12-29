/**
 * WHAT IS IN THE FILM, before any of it is drawn: which of their lines go by,
 * which one WAKA writes at the end, and what has to be asked first. Nothing here
 * calls a model and nothing here is WAKA's own sentence about them.
 *
 * THE LAST SCENE is a want of theirs. The server gives one (`want`) only where
 * their own words say so ("…하고 싶다", "I want to…"). With none it is never
 * guessed at: WAKA asks for one line, and `scene` is null until there is one.
 *
 * THINGS AND SAYINGS. The server does not say which line is a place and which a
 * remark. "Places" would be untrue of a rice cooker, so the headings are what a
 * line can be held to: it ends as a sentence does, or it does not.
 */
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { MAY_BE_POSTED, type ReportAsk, type ReportPageShown, type ReportSeason, type ReportShown } from "../lib/report-parts";

export interface FilmLine { words: string; ask: ReportAsk | null; /** Taken out where the report is kept. */ out: boolean }
/** What they did to it on this device: a line put in or left out, and the last scene. */
export interface FilmChoices { lines: Record<string, boolean>; scene: string | null }
export const NO_CHOICES: FilmChoices = { lines: {}, scene: null };
export interface FilmPhoto { id: string; ask: ReportAsk | null; }
export interface FilmScript { opens: string; label: string; things: string[]; said: string[]; headings: { things: string; said: string }; scene: string }

/** The most lines that go by. More than this and nobody reads the last of them. */
const MOST_LINES = 7;
/** What fits the glass in letters that can be read across a room. */
export const SCENE_MAX = 40;

const tidy = (words: string) => words.replace(/\s+/gu, " ").trim();
const keyOf = (words: string) => tidy(words).toLowerCase().replace(/[.!?…]+$/u, "");

/** Its words, the ones that make it the page it is first. */
function wordsOf({ page }: ReportPageShown): { first: string[]; then: string[] } {
  switch (page.kind) {
    case "poster": return { first: [page.title, ...page.things], then: [] };
    case "work": return { first: [page.name], then: page.line ? [page.line] : [] };
    case "turn": return { first: [page.now], then: [] };
    case "want": case "pair": return { first: [], then: [] };
  }
}

/** Every line that may go by, once each, in the order the report has them. What stands under another line goes first when there are too many. The two that disagree are never here. */
export function filmLines(report: ReportShown): FilmLine[] {
  const seen = new Set<string>(), wanted = filmWant(report);
  if (wanted) seen.add(keyOf(wanted));
  const all = report.pages.filter(one => MAY_BE_POSTED[one.page.kind]).flatMap(one => {
    const { first, then } = wordsOf(one);
    return [...first.map(words => ({ words, spare: false })), ...then.map(words => ({ words, spare: true }))].map(({ words, spare }) => ({ words: tidy(words), ask: one.ask, out: one.out, spare }));
  }).filter(({ words }) => { const key = keyOf(words); if (!key || seen.has(key)) return false; seen.add(key); return true; });
  const kept = new Set([...all.filter(one => !one.spare), ...all.filter(one => one.spare)].slice(0, MOST_LINES));
  return all.filter(one => kept.has(one)).map(({ words, ask, out }) => ({ words, ask, out }));
}

/** The want their own words gave, unless they took it out. */
export function filmWant(report: ReportShown, choices: FilmChoices = NO_CHOICES): string | null {
  const found = report.pages.find(one => one.page.kind === "want"), words = found?.page.kind === "want" ? tidy(found.page.thing) : null;
  return words && (choices.lines[words] ?? !found!.out) ? words : null;
}

export const isIn = (line: FilmLine, { lines }: FilmChoices): boolean => lines[line.words] ?? !line.out;

/** What the last scene can be instead: the want, then any line of theirs short enough to be written large. */
export function sceneChoices(report: ReportShown, choices: FilmChoices): string[] {
  return [...new Set([filmWant(report, choices), choices.scene, ...filmLines(report).map(one => one.words)].filter((one): one is string => Boolean(one) && one!.length <= SCENE_MAX))];
}

/** With every line of its page left out, a photo goes too. */
export function filmPhotos(report: ReportShown, choices: FilmChoices): FilmPhoto[] {
  const seen = new Set<string>();
  return report.pages.flatMap(one => {
    if (!one.photo || seen.has(one.photo) || !MAY_BE_POSTED[one.page.kind]) return [];
    const { first, then } = wordsOf(one), of = [...first, ...then].map(tidy);
    if (!filmLines(report).some(line => of.includes(line.words) && isIn(line, choices))) return [];
    seen.add(one.photo);
    return [{ id: one.photo, ask: one.ask }];
  }).slice(0, 3);
}

/** Lines still in it that somebody else may be on. Asked about once, before it is sent. */
export const toAskAbout = (report: ReportShown, choices: FilmChoices): FilmLine[] => {
  const want = filmWant(report, choices), scene = choices.scene ?? want, ask = report.pages.find(one => one.page.kind === "want")?.ask;
  return [...filmLines(report).filter(line => line.ask && (isIn(line, choices) || line.words === scene)), ...(ask && want && want === scene ? [{ words: want, ask, out: false }] : [])];
};

/* A sentence, not a thing: how a line of Korean ends when it says something, and what an English one has when somebody is saying it. */
const SAID_KO = /(?:[다요죠지네까냐래자음됨함임듯ㅋㅎ어아야해]|싶음|거든|는데|니까|[어아나려러가]감)[.!?~…ㅋㅎ\s]*$/u, NOT_SAID_KO = /(?:바다|의자|모자|상자|과자|그림자|피자|여자|남자|혼자|아버지|어머니|할머니|강아지|먼지|편지|반지|휴지|바지|단지|이야기|소리|바구니|주머니|언니|베개|시래기|노래|빨래|모래|동네|그네|야자|부자|액자|탁자|지다)$/u;
const SAID_EN = /\b(?:i|i['’]m|i['’]ve|i['’]d|me|we|you|it['’]s|is|are|was|were|don['’]t|can['’]t|won['’]t|let|never|always)\b/iu;
export function isSaid(words: string): boolean {
  const line = tidy(words);
  if (/[가-힣ㄱ-ㅎ]/u.test(line)) return /[가-힣][.!?]\s/u.test(line) || SAID_KO.test(line) && !NOT_SAID_KO.test(line);
  return SAID_EN.test(line) || /[?!]$/u.test(line);
}

const SEASON: Record<ReportSeason, MessageKey> = { winter: "filmWinter", spring: "filmSpring", summer: "filmSummer", autumn: "filmAutumn", lately: "filmLately" };
const OF: Record<ReportSeason, MessageKey> = { winter: "filmOfWinter", spring: "filmOfSpring", summer: "filmOfSummer", autumn: "filmOfAutumn", lately: "filmOfLately" };
/** "서이의 겨울", or "올겨울" where nobody has given a name. */
function filmTitle(report: ReportShown, name: string, locale: SupportedLocale): string {
  const page = report.pages.find(one => one.page.kind === "poster")?.page, season = page?.kind === "poster" ? page.season : "lately", who = tidy(page?.kind === "poster" ? page.name : name);
  return who ? formatMessage(locale, OF[season], { name: who }) : t(locale, SEASON[season]);
}

/** Null while there is no last scene: then one line is asked for, and nothing plays. */
export function filmScript(report: ReportShown, choices: FilmChoices, name: string, locale: SupportedLocale): FilmScript | null {
  const scene = tidy(choices.scene ?? filmWant(report, choices) ?? "");
  if (!scene) return null;
  const opens = filmTitle(report, name, locale), lines = filmLines(report).filter(line => isIn(line, choices) && keyOf(line.words) !== keyOf(scene)).map(line => line.words);
  return { opens, scene, things: lines.filter(line => !isSaid(line)), said: lines.filter(isSaid), headings: { things: t(locale, "filmThings"), said: t(locale, "filmSaid") },
    label: lines.length ? formatMessage(locale, "filmAfterwards", { title: opens }) : opens };
}

/** The same film in words, in the order it is seen, for whoever hears it. */
export const filmInWords = (script: FilmScript): string[] => [script.opens, ...(script.things.length ? [script.headings.things, ...script.things] : []), ...(script.said.length ? [script.headings.said, ...script.said] : []), ...(script.label !== script.opens ? [script.label] : []), script.scene];
