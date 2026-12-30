/**
 * ═══ A WHOLE SCHEDULE, PASTED (2026-12-30) ════════════════════════════════
 *
 * Twenty talks were four fields and a save each. An organizer already has them
 * in a sheet or a message, so the words are read here and shown back as talks
 * before anything is saved.
 *
 * NOTHING IS DROPPED WITHOUT BEING SAID: a line that is not a day, a talk or a
 * heading row comes back in `unread`. What had to be supposed (an end nobody
 * wrote, a talk in the small hours) comes back marked, for a person to look at.
 *
 * WHAT IS READ. A row of a sheet, or a line of words: a day, a time or two, a
 * title and a speaker. A day may stand on a line of its own over its talks. A
 * year nobody wrote is the one that puts the day nearest to now. Every time is
 * on the program's clock.
 */
import { instantOfWallTime, wallTimeIn } from "./words";

export interface PastedTalk {
  title: string;
  speaker: string | null;
  startsAt: string;
  endsAt: string;
  /** `end`: nobody wrote when it ends. `early`: it starts before six in the morning. */
  look: Array<"end" | "early">;
}

/** As the server takes them (`momentSchema`). */
const FIELD_MAX = 200;
const HOUR = 3_600_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = `(${MONTHS.join("|")})[a-z]*\\.?`;
const WEEKDAY = String.raw`(?:[\s,]*[([]?(?:[월화수목금토일](?:요일)?|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)[)\]]?(?![\p{L}]))?`;
const DAYS: Array<[RegExp, (m: RegExpExecArray) => [string | undefined, string | number, string]]> = [
  [new RegExp(String.raw`^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?!\d)(?:T(?=\d))?${WEEKDAY}`, "iu"), (m) => [m[1], m[2]!, m[3]!]],
  [new RegExp(String.raw`^(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일${WEEKDAY}`, "iu"), (m) => [m[1], m[2]!, m[3]!]],
  [new RegExp(String.raw`^${MONTH}\s+(\d{1,2})(?:st|nd|rd|th)?(?![\d:])(?:,?\s+(\d{4}))?${WEEKDAY}`, "iu"), (m) => [m[3], MONTHS.indexOf(m[1]!.toLowerCase()) + 1, m[2]!]],
  [new RegExp(String.raw`^(\d{1,2})\s+${MONTH}(?:\s+(\d{4}))?${WEEKDAY}`, "iu"), (m) => [m[3], MONTHS.indexOf(m[2]!.toLowerCase()) + 1, m[1]!]],
  [new RegExp(String.raw`^(\d{1,2})\s*/\s*(\d{1,2})(?![\d/:])${WEEKDAY}`, "iu"), (m) => [undefined, m[1]!, m[2]!]],
];
/** "Sat, Jan 24": the weekday first says nothing the day does not. */
const LEADING_WEEKDAY = /^(?:[월화수목금토일]요일|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)[\s,]+/iu;

const CLOCK = String.raw`(?:(오전|오후|am|pm)\s*)?(\d{1,2})(?::(\d{2})(?::\d{2})?|시(?:\s*(\d{1,2})분|\s*(반))?)?(?:\s*(am|pm|a\.m\.|p\.m\.))?`;
const ONE = new RegExp(`^${CLOCK}(?!\\d)`, "iu");
const TWO = new RegExp(String.raw`^${CLOCK}\s*(?:[-–—~〜]|부터|to\b|until\b)\s*${CLOCK}(?:\s*까지)?(?!\d)`, "iu");

interface Clock { minutes: number; half: "am" | "pm" | null; /** written as a time, and not only a number */ sure: boolean }
function clockOf(m: RegExpExecArray, at: number): Clock | null {
  const [before, hour, colon, minute, half, after] = [m[at], m[at + 1], m[at + 2], m[at + 3], m[at + 4], m[at + 5]];
  const side = (before ?? after)?.toLowerCase().replaceAll(".", "") ?? "", which = side === "오전" || side === "am" ? "am" : side === "오후" || side === "pm" ? "pm" : null;
  const h = Number(hour), min = half ? 30 : Number(colon ?? minute ?? 0);
  if (h > 24 || min > 59) return null;
  return { minutes: (which === "pm" && h < 12 ? h + 12 : which === "am" && h === 12 ? 0 : h) * 60 + min, half: which, sure: Boolean(which || colon) || /시/.test(m[0]) };
}

/** The time or two a piece of words opens with, and what is left of it. */
function timesAt(words: string): { from: number; to: number | null; rest: string } | null {
  const two = TWO.exec(words), a = two && clockOf(two, 1), b = two && clockOf(two, 7);
  if (two && a && b && (a.sure || b.sure)) {
    let from = a.minutes, to = b.minutes;
    /* "2-3pm" and "오후 2시~3시": the one word is for both, unless the hours say otherwise. */
    if (!a.half && b.half === "pm" && from + 720 < to + (to >= 720 ? 0 : 720) && from < 720) from += 720;
    if (a.half === "pm" && !b.half && to < 720 && to + 720 > from) to += 720;
    return { from, to, rest: words.slice(two[0].length) };
  }
  const one = ONE.exec(words), only = one && clockOf(one, 1);
  return one && only?.sure ? { from: only.minutes, to: null, rest: words.slice(one[0].length) } : null;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** `YYYY-MM-DD`, or null when there is no such day. */
function realDay(year: number, month: number, day: number): string | null {
  const made = new Date(Date.UTC(year, month - 1, day));
  return made.getUTCMonth() === month - 1 && made.getUTCDate() === day ? `${year}-${pad(month)}-${pad(day)}` : null;
}
function dayAt(words: string, today: string): { day: string; rest: string } | null {
  const said = words.replace(LEADING_WEEKDAY, "");
  for (const [shape, read] of DAYS) {
    const m = shape.exec(said);
    if (!m) continue;
    const [year, month, date] = read(m), now = Date.parse(today);
    const years = year ? [Number(year)] : [-1, 0, 1].map((by) => Number(today.slice(0, 4)) + by);
    const days = years.map((one) => realDay(one, Number(month), Number(date))).filter((one): one is string => one !== null);
    const nearest = days.sort((a, b) => Math.abs(Date.parse(a) - now) - Math.abs(Date.parse(b) - now))[0];
    if (nearest) return { day: nearest, rest: said.slice(m[0].length) };
  }
  return null;
}

const HEAD = { speaker: /^(?:연사|강연자|발표자|speaker|presenter)s?$/iu, title: /^(?:제목|강연|강연명|주제|세션|내용|title|talk|session|topic)$/iu, other: /^(?:날짜|일자|일시|요일|시간|시작|종료|끝|장소|비고|date|day|time|start|end|starts|ends|start time|end time|location|room|place|#|no\.?|번호)$/iu };
const trimmed = (words: string) => words.replace(/^[\s,:;|·•\-–—]+|[\s,;|·\-–—]+$/gu, "").trim();

/** "Title / Kim", "Title - Kim", "Title (Kim)", "Title, 연사: Kim". */
function titleAndSpeaker(words: string): [string, string | null] {
  const named = /^(.+?)[\s,/|(-]+(?:연사|강연자|speaker)\s*[:：]\s*([^)]+)\)?$/iu.exec(words) ?? /^(.+)\s+\/\s*(.+)$/u.exec(words) ?? /^(.+)\s+[-–—]\s+(.+)$/u.exec(words) ?? /^(.+?)\s*\(([^()]+)\)$/u.exec(words);
  const who = named?.[2]?.trim();
  /* A name is short. A long tail is the rest of the title. */
  return named && who && who.length <= 40 && who.split(/\s+/).length <= 5 ? [trimmed(named[1]!), who] : [words, null];
}

export function readSchedule(pasted: string, timezone: string, now = Date.now()): { talks: PastedTalk[]; unread: string[] } {
  const today = wallTimeIn(now, timezone).slice(0, 10), unread: string[] = [];
  const rows: Array<{ day: string; from: number; to: number | null; title: string; speaker: string | null; line: string }> = [];
  let day: string | null = null, speakerFirst = false, place = -1;
  for (const raw of pasted.normalize("NFKC").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[-=_*|\s:]+$/.test(line)) continue;
    const cells = raw.split(/\t|\s*\|\s*/).map((cell) => cell.trim());
    const named = cells.filter(Boolean);
    if (named.length > 1 && named.every((cell) => HEAD.speaker.test(cell) || HEAD.title.test(cell) || HEAD.other.test(cell))) {
      const title = cells.findIndex((cell) => HEAD.title.test(cell)), speaker = cells.findIndex((cell) => HEAD.speaker.test(cell));
      speakerFirst = speaker >= 0 && speaker < title;
      place = cells.findIndex((cell) => /^(?:장소|비고|location|room|place)$/iu.test(cell));
      continue;
    }
    let times: { from: number; to: number | null } | null = null, dayHere = false;
    const words: string[] = [];
    for (const [index, cell] of cells.entries()) {
      if (index === place) continue;
      let rest = cell.replace(/^(?:[-*•·]\s+|\d{1,2}[.)]\s+(?=\S))/u, "").replace(/^[[(](?=\d)/, "");
      const said = dayAt(rest, today);
      if (said) { day = said.day; dayHere = true; rest = trimmed(said.rest); }
      const found = timesAt(rest);
      if (found) {
        if (!times) times = { from: found.from, to: found.to };
        else if (times.to === null) times.to = found.from;
        rest = trimmed(found.rest.replace(/^[\])]/, ""));
      }
      if (trimmed(rest) && !/^(?:[월화수목금토일](?:요일)?|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)$/iu.test(rest)) words.push(trimmed(rest));
    }
    /* A day alone, or a day and what it is called: the talks are under it. */
    if (!times && dayHere) continue;
    if (!times || !day || words.length === 0) { unread.push(line); continue; }
    const [title, speaker] = words.length > 1 ? (speakerFirst ? [words[1]!, words[0]!] : [words[0]!, words[1]!]) : titleAndSpeaker(words[0]!);
    if (!title || title.length > FIELD_MAX || (speaker?.length ?? 0) > FIELD_MAX) { unread.push(line); continue; }
    rows.push({ day, from: times.from, to: times.to, title, speaker, line });
  }

  const at = (on: string, minutes: number) => instantOfWallTime(`${on}T${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`, timezone) + (minutes >= 1440 ? 24 * HOUR : 0);
  const starts = rows.map((row) => at(row.day, row.from));
  const talks: PastedTalk[] = [];
  for (const [index, row] of rows.entries()) {
    const start = starts[index]!, next = Math.min(...starts.filter((one, i) => one > start && rows[i]!.day === row.day));
    let end = row.to === null ? (next - start <= 4 * HOUR ? next : start + HOUR) : at(row.day, row.to);
    /* Past midnight; any other end before its start is a slip, and is not guessed at. */
    if (end <= start && row.from >= 18 * 60) end += 24 * HOUR;
    if (!Number.isFinite(start) || !(end > start)) { unread.push(row.line); continue; }
    talks.push({
      title: row.title, speaker: row.speaker, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(),
      look: [...(row.to === null ? ["end" as const] : []), ...(row.from < 6 * 60 ? ["early" as const] : [])],
    });
  }
  return { talks: talks.sort((a, b) => a.startsAt.localeCompare(b.startsAt)), unread };
}
