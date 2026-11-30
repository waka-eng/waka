/**
 * YOUR INSPIRATIONS, BY DAY — months, a strip of day lights, and a thread.
 *
 * Founder, 2026-11-30, choosing "C · Days" over the plain list: "inspiration
 * the time and sequence matters ... how often this is saved ... time is a
 * very important axis, therefore it should be emphasized in how people see
 * inspirations."
 *
 * THE STRIP. One small dot per date of the month. A day you saved on is a
 * lit cream dot with a glow; a day you did not is a faint one, still drawn,
 * because a quiet day is a day you had (fading never deletes). Today is the
 * largest. A busier day burns a step brighter, in three steps, and that is
 * all it says: light is the only meaning channel, and the strip prints no
 * numeral anywhere (`archive-days.test.tsx` reads its text to hold that).
 * A lit day is a real button: pressing it goes to that day on the thread.
 *
 * THE THREAD. Each day with saves is one row: its date at the left, its light
 * on a thin fading line, then what was kept that day, pictures whole as soft
 * thumbnails and words in the reading voice. Several saves on one day sit
 * together in that day's row, which is what makes "how often" visible.
 *
 * Every row keeps the archive's own classes (`waka-list-row`,
 * `waka-list-lead`, `waka-list-photo`) so a press opens the same note page
 * it always did, by the same handler.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { leadPicture, onlyAttachments, SavedPhoto } from "./SavedPhoto";
import { archiveMonths, dayKey, lightLevel, monthKey, monthLights, type ArchiveMonth } from "../lib/archive-days";
import { dayName, dayWords, monthWords } from "../lib/words";
import type { Inspiration } from "../lib/data";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { prefersStillness } from "../lib/motion";
import { textLang } from "../lib/text-lang";

/** A light's brightness step, as the class that draws it. */
const LEVEL = ["waka-days-light--0", "waka-days-light--1", "waka-days-light--2", "waka-days-light--3"] as const;

function goTo(node: HTMLElement | null): void {
  if (!node) return;
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: "start", behavior: prefersStillness() ? "auto" : "smooth" });
}

function SaveRow({ row, onOpen }: { row: Inspiration; onOpen: (row: Inspiration) => void }): JSX.Element {
  const words = row.preview.trim();
  const picture = leadPicture(row.attachments);
  /* EVERY PICTURE OF THE SAVE, the one with read words first. On a desk two
     sit beside the words, as two prints laid down together; on a phone they
     are a row of their own that scrolls sideways when there are many. */
  const pictures = picture ? [picture.id, ...row.attachments.filter((item) => item.type === "image" && item.id !== picture.id).map((item) => item.id)] : [];
  const wordless = onlyAttachments(row.preview, row.attachments);
  /* A save that is only pictures says the first line read off it, or
     nothing: no scene description, no "Photo". Its name stays for a screen
     reader. */
  const shown = wordless ? picture?.line ?? null : words;
  return (
    <li>
      <button type="button" className={`waka-list-row waka-days-save${picture ? " waka-days-save--picture" : ""}`} data-save={row.id} onClick={() => onOpen(row)}>
        {pictures.length ? (
          <span className="waka-days-pictures">
            {pictures.map((id, at) => <SavedPhoto key={id} id={id} className={at === 0 ? "waka-list-photo waka-days-photo" : "waka-days-photo waka-days-photo--more"} />)}
          </span>
        ) : null}
        {shown
          ? <span className="waka-list-lead waka-days-words" lang={textLang(shown)}>{shown}</span>
          : <span className="sr-only">{words}</span>}
      </button>
    </li>
  );
}

/** A month's lights: a dot per date, a lit one a press that goes to its day. */
function MonthLights({ month, now, locale, onDay, legend = false }: {
  month: ArchiveMonth<Inspiration>;
  now: number;
  locale: SupportedLocale;
  onDay: (key: string) => void;
  legend?: boolean;
}): JSX.Element {
  const name = monthWords(month.ms, now, locale);
  return (
    <div className="waka-days-strip">
      <ol className="waka-days-lights" aria-label={formatMessage(locale, "worldDaysLights", { month: name })}>
        {monthLights(month, now).map((light) => {
          const modifiers = `waka-days-light ${LEVEL[light.level]}${light.today ? " waka-days-light--today" : ""}`;
          return light.level ? (
            <li key={light.key}>
              <button type="button" className={modifiers} aria-label={dayName(light.ms, locale)} onClick={() => onDay(light.key)} />
            </li>
          ) : <li key={light.key} className={modifiers} aria-hidden="true" />;
        })}
      </ol>
      {legend ? <p className="waka-days-legend">{t(locale, "worldDaysLegend")}</p> : null}
    </div>
  );
}

/** The months the rows fall in, or this month alone when there are none. */
export function daysMonths(rows: readonly Inspiration[], now: number): ArchiveMonth<Inspiration>[] {
  const found = archiveMonths(rows, now);
  if (found.length) return found;
  const today = new Date(now);
  return [{ key: monthKey(now), ms: new Date(today.getFullYear(), today.getMonth(), 1).getTime(), days: [] }];
}

/** The day's row on the thread, found from anywhere inside the card. */
export function goToDay(from: Element | null, key: string): void {
  goTo(from?.querySelector<HTMLElement>(`[data-day="${key}"]`) ?? null);
}

/**
 * ═══ ON A PHONE, THE TOP STAYS (founder's phone board, 2026-11-30) ═══
 * The month you are in, its lights and the tag chips are pinned while the
 * thread scrolls under them; search is a glyph that opens into the field.
 * One block, fed the month the thread is showing (`onActiveMonth`).
 */
export function DaysPin({ month, now, locale, onDay, find, finding = false, chips }: {
  month: ArchiveMonth<Inspiration>;
  now: number;
  locale: SupportedLocale;
  onDay: (key: string) => void;
  /** The search glyph, or the field it opened into. */
  find: ReactNode;
  /** The field is open, and takes the month's place in the row. */
  finding?: boolean;
  chips: ReactNode;
}): JSX.Element {
  /* THE PIN'S REAL HEIGHT, observed (Law 6): a pressed day lands just under
     it, so the thread's targets keep this much clear (`--days-pin-h`). */
  const pin = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = pin.current, card = node?.closest<HTMLElement>(".waka-days-card");
    if (!node || !card) return undefined;
    const write = () => card.style.setProperty("--days-pin-h", `${Math.ceil(node.getBoundingClientRect().height)}px`);
    write();
    if (typeof ResizeObserver !== "function") return () => card.style.removeProperty("--days-pin-h");
    const watch = new ResizeObserver(write);
    watch.observe(node);
    return () => { watch.disconnect(); card.style.removeProperty("--days-pin-h"); };
  }, []);
  return (
    <div className="waka-days-pin" ref={pin}>
      <div className="waka-days-pin-row">
        {finding ? null : <h3 className="waka-days-month-name">{monthWords(month.ms, now, locale)}</h3>}
        {find}
      </div>
      <MonthLights month={month} now={now} locale={locale} onDay={onDay} />
      {chips}
    </div>
  );
}

export function ArchiveDays({ rows, now, locale, onOpen, earlier, onEarlier, emptyNow = false, pinned = false, onActiveMonth }: {
  /** Newest first, already filtered by whatever search or tag is on. */
  rows: readonly Inspiration[];
  now: number;
  locale: SupportedLocale;
  onOpen: (row: Inspiration) => void;
  /** More of the archive is behind the server's cursor. */
  earlier: boolean;
  /** Read the next page of the archive. */
  onEarlier: () => Promise<void> | void;
  /** Draw this month's strip, unlit, when there is nothing at all yet. */
  emptyNow?: boolean;
  /** A phone: each month's own name and lights give way to the pinned top
      (`DaysPin`), which is told which month the thread is showing. */
  pinned?: boolean;
  onActiveMonth?: (key: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const months = useMemo<ArchiveMonth<Inspiration>[]>(() => emptyNow ? daysMonths(rows, now) : archiveMonths(rows, now), [rows, emptyNow, now]);
  const today = dayKey(now);
  const root = useRef<HTMLDivElement>(null);
  /* "EARLIER MONTHS" PRESSED ON THE LAST MONTH LOADED reads the next page
     and, when THAT read has finished, goes to the month it brought, if it
     brought one. A read that failed, or brought only more of the same
     month, ends the wait: a later page the thread loads on its own never
     moves anybody (code review, 2026-11-30). */
  const [settled, setSettled] = useState<{ after: string } | null>(null);
  useEffect(() => {
    if (!settled) return;
    setSettled(null);
    const at = months.findIndex((month) => month.key === settled.after);
    const next = at >= 0 ? months[at + 1] : undefined;
    if (next) goTo(root.current?.querySelector<HTMLElement>(`[data-month="${next.key}"] .waka-days-month-name`) ?? null);
  }, [months, settled]);

  /* WHICH MONTH THE THREAD IS SHOWING, for the pinned top: the first month
     still reaching below the pin. Read on every scroll and resize,
     never once. */
  const report = useRef(onActiveMonth); report.current = onActiveMonth;
  useEffect(() => {
    const node = root.current, scroller = node?.closest<HTMLElement>("[data-jar-surface]");
    if (!pinned || !node || !scroller) return undefined;
    const read = () => {
      const pin = scroller.querySelector<HTMLElement>(".waka-days-pin");
      const line = (pin ?? scroller).getBoundingClientRect().bottom + 1;
      /* The first month still reaching below the pin is the one under it. */
      const under = [...node.querySelectorAll<HTMLElement>("[data-month]")].find((section) => section.getBoundingClientRect().bottom > line);
      const active = under?.dataset.month ?? months[0]?.key;
      if (active) report.current?.(active);
    };
    read();
    scroller.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => { scroller.removeEventListener("scroll", read); window.removeEventListener("resize", read); };
  }, [pinned, months]);

  const toEarlier = (index: number) => {
    const next = months[index + 1];
    if (next) {
      goTo(root.current?.querySelector<HTMLElement>(`[data-month="${next.key}"] .waka-days-month-name`) ?? null);
      return;
    }
    const after = months[index]!.key;
    void Promise.resolve(onEarlier()).catch(() => undefined).then(() => setSettled({ after }));
  };

  return (
    <div className="waka-days-months" ref={root}>
      {months.map((month, index) => {
        const name = monthWords(month.ms, now, locale);
        const more = Boolean(months[index + 1]) || earlier;
        return (
          <section key={month.key} className="waka-days-month" data-month={month.key} aria-label={name}>
            {/* On a phone the pin names the month the thread is in; where a new
                month begins under it, a quiet word says so in the thread. */}
            {pinned && index > 0 ? <h3 className="waka-days-month-mark">{name}</h3> : null}
            {pinned ? null : <>
              <header className="waka-days-month-head">
                <h3 className="waka-days-month-name" tabIndex={-1}>{name}</h3>
                {more ? <button type="button" className="waka-days-earlier" onClick={() => toEarlier(index)}>{say("worldDaysEarlier")}</button> : null}
              </header>
              <MonthLights month={month} now={now} locale={locale} legend={index === 0}
                onDay={(key) => goToDay(root.current, key)} />
            </>}
            {month.days.length ? (
              <div className="waka-days-thread">
                {month.days.map((day) => (
                  <div key={day.key} className="waka-days-day">
                    <h4 className="waka-days-date" data-day={day.key} tabIndex={-1}>{dayWords(day.ms, locale)}</h4>
                    <span className={`waka-days-knot ${LEVEL[lightLevel(day.rows.length)]}${day.key === today ? " waka-days-light--today" : ""}`} aria-hidden="true" />
                    <ul className="waka-days-saves">
                      {day.rows.map((row) => <SaveRow key={row.id} row={row} onOpen={onOpen} />)}
                    </ul>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
