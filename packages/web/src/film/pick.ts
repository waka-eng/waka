/**
 * WHAT THEY PICKED, and the film it makes. Nothing is chosen for them: the rules that
 * find their lines cannot know which one hurts or names a friend, so a line goes by
 * only where they pressed it, and the last scene is one they pressed or wrote.
 *
 * A PICK IS AN INSPIRATION AND ITS WORDS. It stands while that inspiration still says
 * it: gone, changed or no longer brought, and the pick is gone with it. What they wrote
 * themselves rests on none.
 */
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { namesSomeone } from "../lib/names-someone";
import type { FilmLine, FilmLines, ReportSeason } from "../lib/report-parts";
import type { FilmRow, FilmScript } from "./script";

export interface Picked { from: string; words: string }
export interface FilmPicks { goBy: Picked[]; last: Picked | { from: null; words: string } | null }
export const NOTHING_PICKED: FilmPicks = { goBy: [], last: null };

/** More than this and each is gone before it is read. */
export const GO_BY_MOST = 9;
/** What the last shot holds in letters a friend can read on a phone. The server's own longest is a little under it. */
export const SCENE_MAX = 60;

export const same = (one: Picked | FilmPicks["last"], line: Picked): boolean => one?.from === line.from && one.words === line.words;
export function standing({ goBy, last }: FilmPicks, lines: readonly FilmLine[]): FilmPicks {
  const there = (pick: Picked) => lines.some(line => same(pick, line));
  return { goBy: goBy.filter(there).slice(0, GO_BY_MOST), last: last && (last.from === null || there(last)) ? last : null };
}

/** In, or out again. Past the most, nothing changes. */
export function pressed(picks: FilmPicks, { from, words }: FilmLine): FilmPicks {
  const had = picks.goBy.some(one => same(one, { from, words }));
  if (!had && picks.goBy.length >= GO_BY_MOST) return picks;
  return { ...picks, goBy: had ? picks.goBy.filter(one => !same(one, { from, words })) : [...picks.goBy, { from, words }] };
}

/** The picked words somebody else is named in, asked of the words themselves. */
export const naming = ({ goBy, last }: FilmPicks): string[] => [...new Set([...goBy, ...(last ? [last] : [])].map(one => one.words).filter(namesSomeone))];
export const without = ({ goBy, last }: FilmPicks, words: readonly string[]): FilmPicks => ({ goBy: goBy.filter(one => !words.includes(one.words)), last: last && words.includes(last.words) ? null : last });

/* As they go by: those with no heading first, then places, then what was said, each short to long. */
const ORDER = [null, "place", "said"] as const;
const goingBy = ({ goBy, last }: FilmPicks, lines: readonly FilmLine[]): FilmLine[] => {
  const picked = lines.filter(line => goBy.some(one => same(one, line)) && line.words !== last?.words);
  return ORDER.flatMap(kind => picked.filter(line => line.kind === kind).sort((a, b) => a.words.length - b.words.length));
};
/** The photos behind the lines that go by, once each. */
export const photosOf = (picks: FilmPicks, lines: readonly FilmLine[]): string[] => [...new Set(goingBy(picks, lines).flatMap(line => line.photo ?? []))].slice(0, 3);

const SEASON: Record<ReportSeason, MessageKey> = { winter: "filmWinter", spring: "filmSpring", summer: "filmSummer", autumn: "filmAutumn", lately: "filmLately" };
const OF: Record<ReportSeason, MessageKey> = { winter: "filmOfWinter", spring: "filmOfSpring", summer: "filmOfSummer", autumn: "filmOfAutumn", lately: "filmOfLately" };
const HEADING = { place: "filmPlaces", said: "filmSaid" } as const satisfies Record<string, MessageKey>;

/** Null while there is no last scene: then nothing plays. */
export function filmScript({ season, lines }: Pick<FilmLines, "season" | "lines">, picks: FilmPicks, name: string, locale: SupportedLocale): FilmScript | null {
  if (!picks.last) return null;
  const who = name.replace(/\s+/gu, " ").trim(), opens = who ? formatMessage(locale, OF[season], { name: who }) : t(locale, SEASON[season]);
  let under: FilmLine["kind"] = null;
  const rows = goingBy(picks, lines).map((line): FilmRow => {
    const heading = line.kind && line.kind !== under ? t(locale, HEADING[line.kind]) : null;
    under = line.kind;
    return { heading, words: line.words };
  });
  return { opens, scene: picks.last.words, rows, label: rows.length ? formatMessage(locale, "filmAfterwards", { title: opens }) : opens };
}
