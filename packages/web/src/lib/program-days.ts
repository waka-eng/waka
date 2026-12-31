/**
 * A PROGRAM'S PLACE BESIDE YOUR OWN SAVES, BY DAY AND BY SESSION.
 *
 * Founder, 2026-12-30: "just have your inspirations and from SNUTI 2027 ...
 * it's kind of important to group inspirations by dates and even within the
 * same date, the session names and stuff."
 *
 * The program's own clock says which day and what time, wherever the phone
 * thinks it is. Down the page is always earlier: the newest day first, and in
 * a day the session just over first, so what was said an hour ago is on top.
 *
 *   a session with lines          its name, its time, its lines
 *   a session over, no line yet   its name, for a week: a transcript lives
 *                                 seven days, so after that none is coming
 *   a session going on now        its name, and that here is where to write
 *   a session still to come       not here; the program's page has the schedule
 *   a list of no session          the list's own title, on the day it was sent
 */
import type { ApiProgramLine } from "./api/lists";
import type { CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";
import { wallTimeIn } from "./words";

const WAITS_MS = 7 * 24 * 60 * 60 * 1000;

export interface ProgramSession {
  /** The session's id, or the list's where no session is named. */
  key: string;
  momentId: string | null;
  title: string;
  ms: number;
  /** It is going on now: its own page is where what is heard there is written. */
  on?: true;
  /** Lines came, and every one was taken down: "nothing yet" is not true of it. */
  emptied?: true;
  lines: ProgramLine[];
}
/** `down`: taken down while they pressed it, and whether it was saved. Its words are gone from here; where it stood says what became of the press. */
export type ProgramLine = ApiProgramLine & { down?: "saved" | "unsaved" };
export interface ProgramDay { key: string; /** Local midnight of that date, for the words of it. */ ms: number; sessions: ProgramSession[] }
export interface ProgramMonth { key: string; ms: number; days: ProgramDay[] }

export function programMonths(seat: Pick<CohortSeat, "id" | "timezone" | "moments">, lines: readonly ProgramLine[], now: number, emptied: readonly string[] = []): ProgramMonth[] {
  const sessions = new Map<string, ProgramSession>();
  const talks = new Map(seat.moments.filter((moment) => !moment.removed).map((moment) => [moment.id, moment]));
  /* An older list's lines first in its session: what is added later goes under what was read. */
  const inOrder = lines.filter((line) => line.groupId === seat.id)
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.listId.localeCompare(b.listId) || a.position - b.position);
  for (const line of inOrder) {
    const talk = line.momentId ? talks.get(line.momentId) : undefined;
    const key = talk ? talk.id : line.listId;
    const there = sessions.get(key);
    if (there) there.lines.push(line);
    else sessions.set(key, { key, momentId: talk?.id ?? null, title: talk?.title ?? line.listTitle, ms: Date.parse(talk?.startsAt ?? line.publishedAt), lines: [line] });
  }
  for (const talk of talks.values()) {
    const begins = Date.parse(talk.startsAt), over = Date.parse(talk.endsAt), on = begins <= now && now < over;
    /* Another team's hour, or a tour nobody said is theirs, is not a place they are waiting on. */
    if (sessions.has(talk.id) || begins > now || now - over > WAITS_MS || (talk.groupingId && talk.mine !== true)) continue;
    sessions.set(talk.id, { key: talk.id, momentId: talk.id, title: talk.title, ms: begins, ...(on ? { on } : {}), ...(emptied.includes(talk.id) ? { emptied: true as const } : {}), lines: [] });
  }
  const months: ProgramMonth[] = [];
  for (const session of [...sessions.values()].sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key))) {
    const day = wallTimeIn(session.ms, seat.timezone).slice(0, 10), [year, month, date] = day.split("-").map(Number) as [number, number, number];
    const monthKey = day.slice(0, 7);
    if (months.at(-1)?.key !== monthKey) months.push({ key: monthKey, ms: new Date(year, month - 1, 1).getTime(), days: [] });
    const days = months.at(-1)!.days;
    if (days.at(-1)?.key !== day) days.push({ key: day, ms: new Date(year, month - 1, date).getTime(), sessions: [] });
    days.at(-1)!.sessions.push(session);
  }
  return months;
}

/** The sessions that stand open when the place is opened: the newest day that has a line, and the one it was opened for. */
export function firstOpen(months: readonly ProgramMonth[], listId: string | null): string[] {
  const days = months.flatMap((month) => month.days);
  const newest = days.find((day) => day.sessions.some((session) => session.lines.length));
  const asked = listId ? days.flatMap((day) => day.sessions).filter((session) => session.lines.some((line) => line.listId === listId)) : [];
  return [...new Set([...(newest?.sessions ?? []), ...asked].map((session) => session.key))];
}

/** The one address of a shared list: the program's place, at the session it belongs to. */
export const programPlaceHref = (listId: string): string => `/?open=saves&list=${encodeURIComponent(listId)}`;

/** Its "<" is a step back to the page the press was on (`use-view-navigation`, `closeOpen`). */
export const programPlaceState = (scope: ProfileStorageScope, from: string) =>
  ({ wakaView: { scope: `${scope.accountId}:${scope.profileId}`, query: "", openFrom: from } });
