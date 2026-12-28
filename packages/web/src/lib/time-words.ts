/**
 * ═══ A TIME, SAID THE WAY IT IS SAID (2026-12-29) ═════════════════════════
 * Someone with seven months of inspirations could not get to one of them:
 * "8월", "지난 여름", "last summer" and "작년 12월" found nothing. The one
 * search field reads them now, alone or beside other words ("8월 간판"), as
 * stretches of time. There is no calendar and no second control.
 *
 * WHOSE CLOCK: this device's, the one the list's months are drawn by, and its
 * hemisphere for a season (`season-zone.ts`). Only the instants are sent.
 * Where there are no seasons to speak of, a season stays a word.
 *
 * WHICH ONE, WHEN NO YEAR IS SAID: "8월" is every August there has been; the
 * list names the year of any but this one. "지난" and "last" are the latest
 * that is over, "작년" is last year's, and a winter belongs to the year it
 * begins in. A word that is also just a word ("may", "봄") is looked for as
 * one too: the server gives what was made then first, and after it what says
 * the word.
 */
import { seasonZoneHere, type SeasonZone } from './season-zone';

export interface TimeSaid {
  /** Newest first; `to` is the first instant after it. */
  times: Array<{ from: number; to: number }>;
  /** The time as they said it, without what joins it to a sentence. */
  said: string;
  /** What they typed beside it. */
  beside: string;
}

/** How far back a time with no year goes. */
const YEARS_BACK = 6;
const EN_MONTHS = ['january|jan', 'february|feb', 'march|mar', 'april|apr', 'may', 'june|jun', 'july|jul', 'august|aug', 'september|sept|sep', 'october|oct', 'november|nov', 'december|dec'];
const KO_MONTHS = ['일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월'];
const SEASONS = [/^(?:spring|봄)$/iu, /^(?:summer|여름)$/iu, /^(?:autumn|fall|가을)$/iu, /^(?:winter|겨울)$/iu];

const KO_YEAR = '(?<year>작년|지난해|재작년|올해|금년|\\d{4}년|\\d{2}년)';
const KO = new RegExp(`(?<=^|\\s)(?:(?:${KO_YEAR}\\s*)?(?:(?<rel>지난|저번|이번|올)\\s*)?(?:(?<month>1[0-2]|0?[1-9])월|(?<named>${[...KO_MONTHS].reverse().join('|')}))(?:\\s*(?<day>[12]\\d|3[01]|0?[1-9])일)?|(?:${KO_YEAR.replace('year', 'year2')}\\s*)?(?:(?<rel2>지난|저번|이번|올)\\s*)?(?<season>봄|여름|가을|겨울)|(?<near>지난|저번|이번)\\s*달|${KO_YEAR.replace('year', 'year3')})(?<tail>에는|에도|에|엔|의|은|는|동안|때)?(?=\\s|$)`, 'u');
const EN = new RegExp(`(?<=^|\\s)(?:(?:in|from|during)\\s+)?(?:the\\s+)?(?<said>(?:(?<rel>last|past|this)\\s+)?(?:(?<month>${EN_MONTHS.join('|')})\\.?(?:\\s+(?<day>[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?)?|(?<season>spring|summer|autumn|fall|winter))(?:,?\\s+(?:of\\s+)?(?<year>(?:19|20)\\d{2}|last year|this year))?|(?<near>last|past|this)\\s+(?<unit>month|year))(?=\\s|$)`, 'iu');

/** The time in what they typed, or null when it names none. */
export function timeSaid(query: string, now: number, zone: SeasonZone = seasonZoneHere()): TimeSaid | null {
  const text = query.replace(/\s+/g, ' ').trim();
  const ko = KO.exec(text), en = ko ? null : EN.exec(text), found = ko ?? en;
  if (!found) return null;
  const g = found.groups!, today = new Date(now), thisYear = today.getFullYear();
  const yearWord = g.year ?? g.year2 ?? g.year3, rel = g.rel ?? g.rel2;
  const back = rel ? /^(?:지난|저번|last|past)$/i.test(rel) : false, current = rel ? !back : false;
  const year = !yearWord ? null : /^(?:작년|지난해|last year)$/i.test(yearWord) ? thisYear - 1 : yearWord === '재작년' ? thisYear - 2
    : /^(?:올해|금년|this year)$/i.test(yearWord) ? thisYear : /^\d{2}년$/.test(yearWord) ? 2000 + Number.parseInt(yearWord, 10) : Number.parseInt(yearWord, 10);
  /* Local midnights, so a day of a clock change is still a whole day. */
  const span = (y: number, month: number, months: number, day?: number) => day
    ? { from: new Date(y, month, day).getTime(), to: new Date(y, month, day + 1).getTime() }
    : { from: new Date(y, month, 1).getTime(), to: new Date(y, month + months, 1).getTime() };
  const pick = (of: (y: number) => { from: number; to: number }) => {
    if (year !== null) return [of(year)];
    const all = Array.from({ length: YEARS_BACK }, (_, ago) => of(thisYear - ago));
    if (current) return [all.find(one => one.from <= now && now < one.to) ?? all[0]!];
    const begun = all.filter(one => one.from <= now);
    return back ? begun.filter(one => one.to <= now).slice(0, 1) : begun;
  };
  let times: TimeSaid['times'];
  if (g.month || g.named) {
    const month = g.named ? KO_MONTHS.indexOf(g.named) : /^\d/.test(g.month!) ? Number(g.month) - 1 : EN_MONTHS.findIndex(names => names.split('|').includes(g.month!.toLowerCase()));
    const day = g.day ? Number(g.day) : undefined;
    /* The 31st of a month that has none is no day of it. */
    if (day && day > new Date(2024, month + 1, 0).getDate()) return null;
    times = pick(y => span(y, month, 1, day));
  } else if (g.season) {
    if (zone === 'none') return null;
    const season = SEASONS.findIndex(names => names.test(g.season!));
    /* Spring begins in March in the north and in September in the south. */
    const month = zone === 'north' ? 2 + season * 3 : (8 + season * 3) % 12;
    times = pick(y => span(y, month, 3));
  } else if (g.near && g.unit?.toLowerCase() !== 'year') {
    const ago = /^(?:이번|this)$/i.test(g.near) ? 0 : 1;
    times = [span(thisYear, today.getMonth() - ago, 1)];
  } else {
    times = [span(year ?? (g.near!.toLowerCase() === 'this' ? thisYear : thisYear - 1), 0, 12)];
  }
  if (!times.length) return null;
  const said = (en ? g.said! : found[0].slice(0, found[0].length - (g.tail?.length ?? 0))).trim()
    .replace(new RegExp(`^(?:${EN_MONTHS.join('|')})(?![a-z])`, 'i'), word => word[0]!.toUpperCase() + word.slice(1));
  return { times, said, beside: `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.replace(/\s+/g, ' ').trim() };
}

/** As the server reads it (`when`). */
export const whenAsked = (said: TimeSaid) => said.times.map(({ from, to }) => `${new Date(from).toISOString()}/${new Date(to).toISOString()}`).join(',');
