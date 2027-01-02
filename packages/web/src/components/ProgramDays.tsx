/**
 * ═══ FROM THE PROGRAM, BY DAY AND BY SESSION (founder, 2026-12-30) ═══
 * "it's kind of important to group inspirations by dates and even within the
 * same date, the session names and stuff. So I think the current design makes
 * that easier." So it is that design: the day at the left, its light on the
 * line. Each session of the day has a smaller light on the same line, its
 * name and its time, and under them what was said there.
 *
 * ONE PRESS A LINE. The whole row adds it to their own; the + turns to a
 * check and the row stays lit, in the same size, where it stood. Pressed
 * again it opens their own copy. Nothing here says who else added it.
 *
 * AN OLDER DAY IS ITS SESSIONS' NAMES until one is pressed: twenty sessions
 * of a week are one screen to look down, not nine. A session standing open
 * leads by its name to that talk's own page.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import type { ApiProgramLine } from "../lib/api/lists";
import { formatListItemSaveText } from "../lib/broadcast-lists";
import { helpIn, type Help } from "../lib/help-heard";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProgramMonth, ProgramSession } from "../lib/program-days";
import { textLang } from "../lib/text-lang";
import type { LineAdded } from "../lib/use-program-lines";
import { dayKey } from "../lib/archive-days";
import { dayWords, monthWords, timeIn } from "../lib/words";
import { HeldMonth, ThreadDay } from "./ArchiveDays";
import { HelpHere } from "./HelpHere";

/** A session shown to its last line, in the same set as those standing open. */
export const wholeOf = (session: string): string => `${session}*`;
/** A session's first lines; the rest are one press away, so the next session is never far. */
const FIRST_LINES = 5;
/** Half of a line on the screen is a line seen. */
const HALF = 0.5;

function Line({ line, added, refused, help, locale, onAdd, onOpen }: {
  /** What was heard in it as it was added on this visit. */ help: Help | null; line: ApiProgramLine; added: LineAdded; refused: boolean; locale: SupportedLocale;
  onAdd: () => void; onOpen: (id: string) => void;
}): JSX.Element {
  const host = line.kind === "link" && line.url ? hostOf(line.url) : null;
  return (
    <li className="waka-from-line" data-line={line.id} data-list={line.listId} data-added={added ? "" : undefined}>
      <button type="button" className="waka-list-row waka-thread-row waka-from-row" data-act={added ? "open-added" : "add-line"}
        onClick={() => { if (!added) onAdd(); else if (typeof added === "object") onOpen(added.id); }}>
        <span className="waka-from-words">
          <span className="waka-from-said" lang={textLang(line.body)}>{line.body}</span>
          {line.secondaryText ? <span className="waka-from-by" lang={textLang(line.secondaryText)}>{line.secondaryText}</span> : null}
          {line.attribution ? <span className="waka-from-by" lang={textLang(line.attribution)}>{line.attribution}</span> : null}
        </span>
        <svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={added === "waiting" ? "M6 12h.01M12 12h.01M18 12h.01" : added ? "M5 12.5l4.5 4.5L19 7.5" : "M12 5v14M5 12h14"} /></svg>
        <span className="sr-only">{t(locale, wordOf(added))}</span>
      </button>
      {host ? <a className="waka-from-link" href={line.url!} target="_blank" rel="noopener noreferrer">{host}</a> : null}
      {added === "waiting" ? <p className="waka-from-refused" aria-hidden="true">{t(locale, "programLineWaits")}</p> : null}
      {refused ? <p className="waka-from-refused" role="alert">{t(locale, "listSaveError")}</p> : null}
      {help && added ? <HelpHere help={help} locale={locale} /> : null}
    </li>
  );
}
const wordOf = (added: LineAdded) => added === "waiting" ? "programLineWaits" as const : added ? "programLineAdded" as const : "programLineAdd" as const;
const hostOf = (url: string) => { try { const parsed = new URL(url); return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.hostname.replace(/^www\./, "") : null; } catch { return null; } };

export function ProgramDays({ programId, timezone, months, now, locale, added, refused, open, pinned, onUnfold, onWhole, onAdd, onOpenSave, onSeen, onLeave, talkState }: {
  programId: string;
  timezone: string;
  months: readonly ProgramMonth[];
  now: number;
  locale: SupportedLocale;
  added: (line: ApiProgramLine) => LineAdded;
  /** The line whose add the server refused. */
  refused: string | null;
  /** Sessions standing open, and those shown to their last line (`wholeOf`). */
  open: ReadonlySet<string>;
  /** A phone: the month is a small word in the thread, as it is in their own list there. */
  pinned: boolean;
  onUnfold: (session: string) => void;
  onWhole: (session: string) => void;
  onAdd: (line: ApiProgramLine) => void;
  onOpenSave: (id: string) => void;
  /** The lists whose lines have been on the screen, so their light on the program's page goes. */
  onSeen: (listIds: string[]) => void;
  /** Going to a talk's page: where this stands is written down first. */
  onLeave: () => void;
  /** So that a talk opened from here comes back here. */
  talkState: unknown;
}): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<ApiProgramLine | null>(null);
  const [heard, setHeard] = useState<ReadonlyMap<string, Help>>(() => new Map());
  /* THE KEYBOARD STAYS WHERE IT WAS: what was pressed goes as it opens, so
     focus moves to the session's name, or to the first line that came. */
  const next = useRef<string | null>(null);
  useLayoutEffect(() => {
    const to = next.current && place.current?.querySelector<HTMLElement>(next.current);
    if (to) { next.current = null; to.focus({ preventScroll: true }); }
  });
  const read = months.flatMap((month) => month.days).flatMap((day) => day.sessions).filter((session) => open.has(session.key)).flatMap((session) => session.lines.map((line) => line.listId));
  const seen = [...new Set(read)].join(" ");
  /* Read is what was on the screen, not what stood open further down. */
  useEffect(() => {
    const there = place.current;
    if (!there || !seen) return undefined;
    const watch = new IntersectionObserver((entries) => {
      const lists = entries.filter((entry) => entry.isIntersecting && entry.intersectionRatio >= HALF).map((entry) => (entry.target as HTMLElement).dataset.list!);
      if (lists.length) onSeen(lists);
    }, { threshold: HALF });
    there.querySelectorAll("[data-list]").forEach((line) => watch.observe(line));
    return () => watch.disconnect();
  }, [seen, open, onSeen]);
  const today = dayKey(now);
  const session = (one: ProgramSession) => {
    const stands = open.has(one.key) || !one.lines.length, all = open.has(wholeOf(one.key)) || one.lines.length <= FIRST_LINES + 1;
    const name = <span className="waka-from-name" lang={textLang(one.title)}>{one.title}</span>;
    return (
      <li key={one.key} className="waka-from-session" data-session={one.key} data-empty={one.lines.length ? undefined : ""}>
        <span className="waka-from-light" aria-hidden="true" />
        <h5 className="waka-from-head">
          {!stands ? (
            <button type="button" className="waka-from-door" aria-expanded={false} data-act="unfold-session" onClick={() => { next.current = `[data-session="${one.key}"] .waka-from-door:not([data-act="unfold-session"])`; onUnfold(one.key); }}>
              {name}<svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
          ) : one.momentId ? (
            <Link className="waka-from-door" data-act="open-talk" to={`/together/c/${programId}/t/${one.momentId}`} state={talkState} onClick={onLeave}>
              {name}<svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          ) : <span className="waka-from-door" tabIndex={-1}>{name}</span>}
          {one.momentId ? <span className="waka-from-time">{timeIn(one.ms, timezone, locale)}</span> : null}
        </h5>
        {!one.lines.length ? <p className="waka-from-none">{t(locale, one.on ? "weekNoteLabel" : "programSessionNone")}</p> : stands ? (
          <ul className="waka-from-lines">
            {(all ? one.lines : one.lines.slice(0, FIRST_LINES)).map((line) => (
              <Line key={line.id} line={line} added={added(line)} refused={refused === line.id} help={heard.get(line.id) ?? null} locale={locale} onAdd={() => { setPressed(line); const help = helpIn(formatListItemSaveText(line)); if (help) setHeard((was) => new Map(was).set(line.id, help)); onAdd(line); }} onOpen={onOpenSave} />
            ))}
            {all ? null : <li><button type="button" className="waka-from-more" data-act="whole-session" onClick={() => { next.current = `[data-line="${one.lines[FIRST_LINES]!.id}"] .waka-from-row`; onWhole(one.key); }}>{t(locale, "worldMoreInspirations")}</button></li>}
          </ul>
        ) : null}
      </li>
    );
  };
  return (
    <div ref={place} className="waka-days-months waka-from" data-program-place={programId}>
      {/* One voice for the page: what became of the last press. A refusal speaks for itself, under its line. */}
      <p className="sr-only" role="status">{pressed && added(pressed) ? t(locale, wordOf(added(pressed))) : ""}</p>
      {months.map((month) => {
        const name = monthWords(month.ms, now, locale);
        return (
          <section key={month.key} className="waka-days-month" data-month={month.key} aria-label={name}>
            {pinned ? <h3 className="waka-days-month-mark">{name}</h3>
              : <HeldMonth refresh={seen}><header className="waka-days-month-head"><h3 className="waka-days-month-name">{name}</h3></header></HeldMonth>}
            <div className="waka-days-thread">
              {month.days.map((day) => (
                <ThreadDay key={day.key} label={dayWords(day.ms, locale)} count={day.sessions.reduce((sum, one) => sum + one.lines.length, 0)} today={day.key === today} day={day.key}>
                  {day.sessions.map(session)}
                </ThreadDay>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
