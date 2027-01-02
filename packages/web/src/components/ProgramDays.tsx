/**
 * ═══ FROM THE PROGRAM, BY DAY AND BY SESSION (founder, 2026-12-30) ═══
 * "it's kind of important to group inspirations by dates and even within the
 * same date, the session names and stuff. So I think the current design makes
 * that easier." So it is that design: the day at the left, its light on the
 * line. Each session of the day has a smaller light on the same line, its
 * name and its time, and under them what was said there.
 *
 * The save control adds or removes their personal copy. A saved row body
 * opens that copy separately. Nothing here says who else added it.
 *
 * An older day starts as its sessions' names. The same disclosure opens
 * and closes the cards, while the separate quiet link opens the talk itself.
 * Neither action changes meaning after a press.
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
import { dayWords, monthWords, timeIn, wallTimeIn } from "../lib/words";
import { HeldMonth, ThreadDay } from "./ArchiveDays";
import { HelpHere } from "./HelpHere";

/** A session shown to its last line, in the same set as those standing open. */
export const wholeOf = (session: string): string => `${session}*`;
/** Closed dates use an isolated, program-qualified key in the remembered view. */
export const closedDayOf = (programId: string, day: string): string => `day:${programId}:${day}`;
/** A session's first lines; the rest are one press away, so the next session is never far. */
const FIRST_LINES = 5;
/** Half of a line on the screen is a line seen. */
const HALF = 0.5;

function Line({ line, added, refused, removeRefused, confirmation, help, locale, onAdd, onRemove, onCancelRemove, onOpen }: {
  help: Help | null; line: ApiProgramLine; added: LineAdded; refused: boolean; removeRefused: boolean; confirmation: boolean; locale: SupportedLocale;
  onAdd: () => void; onRemove: (approved?: boolean) => void; onCancelRemove: () => void; onOpen: (id: string) => void;
}): JSX.Element {
  const host = line.kind === "link" && line.url ? hostOf(line.url) : null;
  const saved = added !== null && typeof added === "object";
  const busy = added === "sending" || added === "waiting" || added === "removing";
  const words = <>
    <span className="waka-from-said" lang={textLang(line.body)}>{line.body}</span>
    {line.secondaryText ? <span className="waka-from-by" lang={textLang(line.secondaryText)}>{line.secondaryText}</span> : null}
    {line.attribution ? <span className="waka-from-by" lang={textLang(line.attribution)}>{line.attribution}</span> : null}
  </>;
  return (
    <li className="waka-from-line" data-line={line.id} data-list={line.listId} data-added={added ? "" : undefined} data-saved={saved ? "" : undefined}>
      <div className="waka-list-row waka-thread-row waka-from-row">
        {saved ? <button type="button" className="waka-from-words" data-act="open-added" onClick={() => onOpen(added.id)}>{words}</button>
          : <span className="waka-from-words">{words}</span>}
        <button type="button" className="waka-from-toggle" data-act={saved ? "remove-line" : "add-line"} aria-pressed={saved || added === "removing"}
          aria-label={t(locale, saved ? "programLineRemove" : wordOf(added))} aria-busy={busy} disabled={busy}
          onClick={() => saved ? onRemove() : onAdd()}>
          <svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={busy ? "M6 12h.01M12 12h.01M18 12h.01" : saved ? "M6 5h12v15l-6-4-6 4z" : "M12 5v14M5 12h14"} /></svg>
        </button>
      </div>
      {confirmation ? <div className="waka-from-confirm"><p>{t(locale, "programLineRemoveEdited")}</p>
        <button type="button" disabled={busy} onClick={() => onRemove(true)}>{t(locale, "programLineRemove")}</button>
        <button type="button" disabled={busy} onClick={onCancelRemove}>{t(locale, "worldCancel")}</button></div> : null}
      {host ? <a className="waka-from-link" href={line.url!} target="_blank" rel="noopener noreferrer">{host}</a> : null}
      {added === "waiting" ? <p className="waka-from-refused" aria-hidden="true">{t(locale, "programLineWaits")}</p> : null}
      {refused || removeRefused ? <p className="waka-from-refused" role="alert">{t(locale, removeRefused ? "programLineRemoveError" : "listSaveError")}</p> : null}
      {help && added ? <HelpHere help={help} locale={locale} /> : null}
    </li>
  );
}
const wordOf = (added: LineAdded) => added === "waiting" ? "programLineWaits" as const : added === "sending" ? "programLineSaving" as const : added === "removing" ? "programLineRemoving" as const : added ? "programLineAdded" as const : "programLineAdd" as const;
const hostOf = (url: string) => { try { const parsed = new URL(url); return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.hostname.replace(/^www\./, "") : null; } catch { return null; } };

export function ProgramDays({ programId, timezone, months, now, locale, added, refused, removeRefused, confirmation, open, pinned, onToggleSession, onWhole, onAdd, onRemove, onCancelRemove, onOpenSave, onSeen, onLeave, talkState }: {
  programId: string;
  timezone: string;
  months: readonly ProgramMonth[];
  now: number;
  locale: SupportedLocale;
  added: (line: ApiProgramLine) => LineAdded;
  /** The line whose add the server refused. */
  refused: string | null;
  removeRefused: string | null;
  confirmation: string | null;
  /** Sessions standing open, and those shown to their last line (`wholeOf`). */
  open: ReadonlySet<string>;
  /** A phone: the month is a small word in the thread, as it is in their own list there. */
  pinned: boolean;
  onToggleSession: (session: string) => void;
  onWhole: (session: string) => void;
  onAdd: (line: ApiProgramLine) => void;
  onRemove: (line: ApiProgramLine, approved?: boolean) => void;
  onCancelRemove: () => void;
  onOpenSave: (id: string) => void;
  /** The lists whose lines have been on the screen, so their light on the program's page goes. */
  onSeen: (listIds: string[]) => void;
  /** Going to a talk's page: where this stands is written down first. */
  onLeave: () => void;
  /** So that a talk opened from here comes back here. */
  talkState: unknown;
}): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState<{ id: string; removal: boolean } | null>(null);
  const [heard, setHeard] = useState<ReadonlyMap<string, Help>>(() => new Map());
  /* THE KEYBOARD STAYS WHERE IT WAS: what was pressed goes as it opens, so
     focus moves to the session's name, or to the first line that came. */
  const next = useRef<string | null>(null);
  useLayoutEffect(() => {
    const to = next.current && place.current?.querySelector<HTMLElement>(next.current);
    if (to) { next.current = null; to.focus({ preventScroll: true }); }
  });
  const read = months.flatMap((month) => month.days).filter(day => !open.has(closedDayOf(programId, day.key))).flatMap((day) => day.sessions).filter((session) => open.has(session.key)).flatMap((session) => session.lines.map((line) => line.listId));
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
  /* Grouping, session clocks, today and the month heading must all use
     the program's calendar, not the visitor's device timezone. `monthWords`
     reads local date parts, as does the synthetic month.ms built by
     programMonths; put the program calendar date on that same basis. */
  const today = wallTimeIn(now, timezone).slice(0, 10);
  const calendarToday = new Date(`${today}T12:00:00`).getTime();
  const session = (one: ProgramSession) => {
    const stands = open.has(one.key) || !one.lines.length, all = open.has(wholeOf(one.key)) || one.lines.length <= FIRST_LINES + 1;
    const name = <span className="waka-from-title">
      <span className="waka-from-name" lang={textLang(one.title)}>{one.title}</span>
      {one.momentId ? <span className="waka-from-time">{timeIn(one.ms, timezone, locale)}</span> : null}
    </span>;
    const cardsId = `program-cards-${programId}-${one.key}`;
    return (
      <li key={one.key} className="waka-from-session" data-session={one.key} data-empty={one.lines.length ? undefined : ""}>
        <h5 className="waka-from-head">
          {one.lines.length ? (
            <button type="button" className="waka-from-door" aria-expanded={stands} aria-controls={cardsId} data-act="toggle-session"
              onClick={event => { event.currentTarget.focus({ preventScroll: true }); onToggleSession(one.key); }}>
              {name}<svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={stands ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>
            </button>
          ) : one.momentId ? (
            <Link className="waka-from-door" data-act="open-talk" to={`/together/c/${programId}/t/${one.momentId}`} state={talkState} onClick={onLeave}>
              {name}<svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </Link>
          ) : <span className="waka-from-door" tabIndex={-1}>{name}</span>}
          {one.lines.length && one.momentId ? <Link className="waka-from-open" data-act="open-talk" aria-label={`${t(locale, "programOpenSession")}: ${one.title}`}
            to={`/together/c/${programId}/t/${one.momentId}`} state={talkState} onClick={onLeave}>
            <svg className="waka-from-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </Link> : null}
        </h5>
        {!one.lines.length ? <p className="waka-from-none">{t(locale, one.on ? "weekNoteLabel" : "programSessionNone")}</p> : (
          <ul id={cardsId} className="waka-from-lines" hidden={!stands}>
            {(stands ? (all ? one.lines : one.lines.slice(0, FIRST_LINES)) : []).map((line) => (
              <Line key={line.id} line={line} added={added(line)} refused={refused === line.id} removeRefused={removeRefused === line.id} confirmation={confirmation === line.id} help={heard.get(line.id) ?? null} locale={locale} onAdd={() => { setPressed({ id: line.id, removal: false }); const help = helpIn(formatListItemSaveText(line)); if (help) setHeard((was) => new Map(was).set(line.id, help)); onAdd(line); }} onRemove={(approved) => { setPressed({ id: line.id, removal: true }); onRemove(line, approved); }} onCancelRemove={onCancelRemove} onOpen={onOpenSave} />
            ))}
            {!stands || all ? null : <li><button type="button" className="waka-from-more" data-act="whole-session" onClick={() => { next.current = `[data-line="${one.lines[FIRST_LINES]!.id}"] .waka-from-toggle`; onWhole(one.key); }}>{t(locale, "worldMoreInspirations")}</button></li>}
          </ul>
        )}
      </li>
    );
  };
  return (
    <div ref={place} className="waka-days-months waka-from" data-program-place={programId}>
      {/* One voice for the page: what became of the last press. A refusal speaks for itself, under its line. */}
      <p className="sr-only" role="status">{pressed ? (() => { const latest = months.flatMap(m => m.days).flatMap(d => d.sessions).flatMap(s => s.lines).find(l => l.id === pressed.id); const state = latest ? added(latest) : null; return state ? t(locale, wordOf(state)) : pressed.removal && latest && removeRefused !== pressed.id ? t(locale, "programLineRemoved") : ""; })() : ""}</p>
      {months.map((month) => {
        const name = monthWords(month.ms, calendarToday, locale);
        return (
          <section key={month.key} className="waka-days-month" data-month={month.key} aria-label={name}>
            {pinned ? <h3 className="waka-days-month-mark">{name}</h3>
              : <HeldMonth refresh={seen}><header className="waka-days-month-head"><h3 className="waka-days-month-name">{name}</h3></header></HeldMonth>}
            <div className="waka-days-thread">
              {month.days.map((day) => (
                <ThreadDay key={day.key} label={dayWords(day.ms, locale)} count={day.sessions.reduce((sum, one) => sum + one.lines.length, 0)} today={day.key === today} day={day.key}
                  disclosure={{ id: `program-day-${programId}-${day.key}`, expanded: !open.has(closedDayOf(programId, day.key)), onToggle: () => onToggleSession(closedDayOf(programId, day.key)) }}>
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
