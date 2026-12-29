/**
 * WHAT IS IN THE FILM, before any of it is drawn. The server chose the lines that
 * go by and the one WAKA writes at the end (`ReportFilm`), all theirs word for
 * word. Here is what the person did to them, and the few words round them. Nothing
 * here guesses: a line the server could not place has no heading, and with no
 * last scene WAKA asks for one line.
 */
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import type { FilmCredit, ReportAsk, ReportSeason, ReportShown } from "../lib/report-parts";

/** What they did to it on this device: a line put in or left out, and the last scene. */
export interface FilmChoices { lines: Record<string, boolean>; scene: string | null }
export const NO_CHOICES: FilmChoices = { lines: {}, scene: null };
export interface FilmRow { heading: string | null; words: string }
export interface FilmScript { opens: string; label: string; rows: FilmRow[]; scene: string }

/** What the glass holds in letters that can be read across a table. The server's own longest is a little under it. */
export const SCENE_MAX = 60;

const tidy = (words: string) => words.replace(/\s+/gu, " ").trim();

export const isIn = (credit: FilmCredit, { lines }: FilmChoices): boolean => lines[credit.words] ?? true;
const sceneOf = (report: ReportShown, choices: FilmChoices): string | null => tidy(choices.scene ?? "") || report.film.scene;

/** What the last scene can be instead, theirs every one: the want, what they wrote or chose, then the rest. */
export function sceneChoices(report: ReportShown, choices: FilmChoices): string[] {
  const all = [report.film.scene, choices.scene, ...report.film.credits.map(one => one.words), ...report.titles.map(one => one.words)];
  return [...new Set(all.filter((one): one is string => one !== null && one.length > 0 && one.length <= SCENE_MAX))].slice(0, 8);
}

/** The photos behind the lines that are in it, once each. */
export const filmPhotos = (report: ReportShown, choices: FilmChoices): string[] => [...new Set(report.film.credits.flatMap(one => one.photo && isIn(one, choices) ? [one.photo] : []))].slice(0, 3);

/** Somebody else may be on the line they chose to end on. What goes by never needs asking: the server keeps such a line out. */
export function toAskAbout(report: ReportShown, choices: FilmChoices): { words: string; ask: ReportAsk } | null {
  const scene = sceneOf(report, choices), found = scene === report.film.scene ? null : report.titles.find(one => one.words === scene);
  return found?.ask ? { words: found.words, ask: found.ask } : null;
}

const SEASON: Record<ReportSeason, MessageKey> = { winter: "filmWinter", spring: "filmSpring", summer: "filmSummer", autumn: "filmAutumn", lately: "filmLately" };
const OF: Record<ReportSeason, MessageKey> = { winter: "filmOfWinter", spring: "filmOfSpring", summer: "filmOfSummer", autumn: "filmOfAutumn", lately: "filmOfLately" };
const HEADING = { place: "filmPlaces", said: "filmSaid" } as const satisfies Record<string, MessageKey>;

/** Null while there is no last scene: then one line is asked for, and nothing plays. */
export function filmScript(report: ReportShown, choices: FilmChoices, name: string, locale: SupportedLocale): FilmScript | null {
  const scene = sceneOf(report, choices);
  if (!scene) return null;
  const who = tidy(name), { season } = report.film, opens = who ? formatMessage(locale, OF[season], { name: who }) : t(locale, SEASON[season]);
  let under: FilmCredit["kind"] = null;
  const rows = report.film.credits.filter(one => isIn(one, choices) && one.words !== scene).map((one): FilmRow => {
    const heading = one.kind && one.kind !== under ? t(locale, HEADING[one.kind]) : null;
    under = one.kind;
    return { heading, words: one.words };
  });
  return { opens, scene, rows, label: rows.length ? formatMessage(locale, "filmAfterwards", { title: opens }) : opens };
}

/** The same film in words, in the order it is seen, for whoever hears it. */
export const filmInWords = (script: FilmScript): string[] => [script.opens, ...script.rows.flatMap(({ heading, words }) => heading ? [heading, words] : [words]), ...(script.label !== script.opens ? [script.label] : []), script.scene];
