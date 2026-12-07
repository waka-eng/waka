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
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { leadPicture, onlyAttachments, SavedPhoto } from "./SavedPhoto";
import { archiveMonths, dayKey, lightLevel, monthKey, monthLights, type ArchiveMonth } from "../lib/archive-days";
import { dayName, dayWords, monthWords } from "../lib/words";
import type { Inspiration } from "../lib/data";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { prefersStillness } from "../lib/motion";
import { textLang } from "../lib/text-lang";

/** A light's brightness step, as the class that draws it. */
const LEVEL = ["waka-days-light--0", "waka-days-light--1", "waka-days-light--2", "waka-days-light--3"] as const;

/**
 * TO A DAY: its row (never sticky) is brought to the top, under whatever is
 * held there (the scroller's padding and the row's own margin are those
 * heights), and then its date takes focus where it already stands. The date
 * itself is held while its day is on screen, so it is the wrong thing to
 * scroll to (code review, 2026-11-30).
 */
function goTo(row: HTMLElement | null, focus: HTMLElement | null): void {
  if (!row || !focus) return;
  row.scrollIntoView({ block: "start", behavior: prefersStillness() ? "auto" : "smooth" });
  focus.focus({ preventScroll: true });
}

function SaveRow({ row, onOpen }: { row: Inspiration; onOpen: (row: Inspiration) => void }): JSX.Element {
  const words = row.preview.trim();
  const picture = leadPicture(row.attachments);
  /* EVERY PICTURE OF THE SAVE, the one with read words first. On a desk
     they are a row that wraps across the column, the words beside them or
     under them (founder, 2026-11-30, at 2000px: "Aren't we wasting so much
     space on the right?"); on a phone they are a row of their own that
     scrolls sideways when there are many. */
  const pictures = picture ? [picture.id, ...row.attachments.filter((item) => item.type === "image" && item.id !== picture.id).map((item) => item.id)] : [];
  const wordless = onlyAttachments(row.preview, row.attachments);
  /* A save that is only pictures says the first line read off it, or
     nothing: no scene description, no "Photo". Its name stays for a screen
     reader. */
  const shown = wordless ? picture?.line ?? null : words;
  /* A TALL PICTURE (a phone screenshot, narrower than 0.6 of its height) gets
     a taller frame, so what is written in it reads; its shape is only known
     once it has loaded, from the image itself. */
  const [tall, setTall] = useState<ReadonlySet<string>>(() => new Set());
  const [frames, setFrames] = useState<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!frames) return undefined;
    const measure = (event: Event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) return;
      const id = image.closest<HTMLElement>("[data-picture]")?.dataset.picture;
      if (!id || image.naturalWidth / image.naturalHeight >= 0.6) return;
      setTall((was) => was.has(id) ? was : new Set([...was, id]));
    };
    /* `load` does not bubble; it is caught on the way down. */
    frames.addEventListener("load", measure, true);
    return () => frames.removeEventListener("load", measure, true);
  }, [frames]);
  return (
    <li>
      <button type="button" className={`waka-list-row waka-days-save${picture ? " waka-days-save--picture" : ""}`} data-save={row.id} onClick={() => onOpen(row)}>
        {pictures.length ? (
          <span className="waka-days-pictures" ref={setFrames}>
            {pictures.map((id, at) => (
              <span key={id} className={`waka-days-frame${tall.has(id) ? " waka-days-frame--tall" : ""}`} data-picture={id}>
                <SavedPhoto id={id} className={at === 0 ? "waka-list-photo waka-days-photo" : "waka-days-photo waka-days-photo--more"} />
              </span>
            ))}
          </span>
        ) : null}
        {shown
          ? <span className="waka-list-lead waka-days-words" lang={textLang(shown)}>{shown}</span>
          : <span className="sr-only">{words}</span>}
      </button>
    </li>
  );
}

/**
 * A month's lights: a dot per date, a lit one a press that goes to its day.
 *
 * WHAT A LIGHT IS, SAID ONLY WHEN ASKED (founder, 2026-11-30): the line
 * "Each light is a day you saved" no longer stands beside the strip. It
 * comes up quietly over the strip's right end when a pointer rests on the
 * strip or focus is in it, and a lit day shows its date under itself
 * ("Thu 17", never a count). Both are drawn by CSS from what is here, for a
 * pointer that can hover; a screen reader has the sentence as the strip's
 * description and each lit day's full date as its name.
 */
function MonthLights({ month, now, locale, onDay }: {
  month: ArchiveMonth<Inspiration>;
  now: number;
  locale: SupportedLocale;
  onDay: (key: string) => void;
}): JSX.Element {
  const name = monthWords(month.ms, now, locale);
  const said = useId();
  return (
    <div className="waka-days-strip">
      <ol className="waka-days-lights" aria-label={formatMessage(locale, "worldDaysLights", { month: name })} aria-describedby={said}>
        {monthLights(month, now).map((light) => {
          const modifiers = `waka-days-light ${LEVEL[light.level]}${light.today ? " waka-days-light--today" : ""}`;
          return light.level ? (
            <li key={light.key}>
              <button type="button" className={modifiers} aria-label={dayName(light.ms, locale)} data-tip={dayWords(light.ms, locale)} onClick={() => onDay(light.key)} />
            </li>
          ) : <li key={light.key} className={modifiers} aria-hidden="true" />;
        })}
      </ol>
      <span className="waka-days-legend" id={said} role="tooltip">{t(locale, "worldDaysLegend")}</span>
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
  const date = from?.querySelector<HTMLElement>(`[data-day="${key}"]`) ?? null;
  goTo(date?.closest<HTMLElement>(".waka-days-day") ?? null, date);
}

/**
 * AN ELEMENT'S REAL HEIGHT, OBSERVED (Law 6), written as a custom property on
 * the nearest `holder` around it (or the node itself), and removed again when
 * the node goes. `offsetHeight`, not the bounding box: the days grow out of
 * what opened them, and a transform mid-flight is not the layout height.
 */
export function useObservedHeight(node: HTMLElement | null, name: string, holder?: string): void {
  useLayoutEffect(() => {
    const on = node ? holder ? node.parentElement?.closest<HTMLElement>(holder) ?? null : node : null;
    if (!node || !on) return undefined;
    const write = () => on.style.setProperty(name, `${node.offsetHeight}px`);
    write();
    if (typeof ResizeObserver !== "function") return () => on.style.removeProperty(name);
    const watch = new ResizeObserver(write);
    watch.observe(node);
    return () => { watch.disconnect(); on.style.removeProperty(name); };
  }, [node, name, holder]);
}

/**
 * ═══ ON A PHONE, THE TOP STAYS (founder's phone board, 2026-11-30) ═══
 * The month you are in, its lights and the tag chips are pinned while the
 * thread scrolls under them; search is a glyph beside the month that opens
 * into the field. The pinned block itself, and the search, are the caller's
 * (`SavesOverlay` keeps the field in one place in every layout); this is
 * what goes in it, fed the month the thread is showing (`onActiveMonth`).
 */
export function DaysPin({ month, now, locale, onDay, finding = false, chips }: {
  month: ArchiveMonth<Inspiration>;
  now: number;
  locale: SupportedLocale;
  onDay: (key: string) => void;
  /** The field is open, and takes the month's place in the row. */
  finding?: boolean;
  chips: ReactNode;
}): JSX.Element {
  return (
    <>
      {finding ? null : <h3 className="waka-days-month-name">{monthWords(month.ms, now, locale)}</h3>}
      <MonthLights month={month} now={now} locale={locale} onDay={onDay} />
      {chips}
    </>
  );
}

/**
 * GROUNDED ONLY WHILE HELD. The days are a veil over the dimmed world, and
 * what is held at the top (search and chips, the pin, a month's name and
 * lights) is painted in the night only while it is held with the thread
 * scrolling under it (`data-held`). Where it simply stands at rest it is on
 * the veil like everything else, so it never shows as a box.
 */
export function useHeldGround(node: HTMLElement | null, edge: "top" | "bottom" = "top", refresh = ""): void {
  useEffect(() => {
    /* The surface it stands on, or a list that scrolls on its own inside a
       place with no surface (the sky's principles, `data-held-scroller`),
       which may be the node itself. */
    const scroller = node?.closest<HTMLElement>("[data-held-scroller], [data-jar-surface]");
    if (!node || !scroller) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      /* At the top: held at its line with the thread scrolled under it. At
         the foot: held while there is more of the thread below it. */
      const held = edge === "bottom"
        ? scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1
        : scroller.scrollTop > 0 && node.getBoundingClientRect().top - scroller.getBoundingClientRect().top <= (parseFloat(getComputedStyle(node).top) || 0) + 1;
      if (held) node.dataset.held = ""; else delete node.dataset.held;
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    scroller.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    /* The thread growing or shrinking under it (a page read on, a filter)
       moves what is under it without a scroll. NOT ONLY THE DAYS' THREAD
       (design audit, 2026-12-06): the way back's foot rides on this too, on
       surfaces whose rows arrive after it mounts (a search's results), and
       a scroller's own box does not change when its content does. So every
       child is watched for its size, and the content for rows coming and
       going. */
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(soon) : null;
    const observeChildren = () => { for (const child of scroller.children) watch?.observe(child); };
    watch?.observe(scroller);
    observeChildren();
    const thread = scroller.querySelector(".waka-days-months");
    if (thread) watch?.observe(thread);
    const rows = typeof MutationObserver === "function" ? new MutationObserver(() => { observeChildren(); soon(); }) : null;
    rows?.observe(scroller, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(frame); watch?.disconnect(); rows?.disconnect(); scroller.removeEventListener("scroll", soon); window.removeEventListener("resize", soon); };
  }, [node, edge, refresh]);
}

/** A month's name and lights, held under the top on a desk while its days
    scroll; its height is the month's own (`--days-month-h` on its section),
    so a day pressed in it lands just under it. */
function HeldMonth({ children, refresh }: { children: ReactNode; refresh: string }): JSX.Element {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useObservedHeight(node, "--days-month-h", ".waka-days-month");
  useHeldGround(node, "top", refresh);
  return <div className="waka-days-month-top" ref={setNode}>{children}</div>;
}

export function ArchiveDays({ rows, now, locale, onOpen, emptyNow = false, pinned = false, onActiveMonth }: {
  /** Newest first, already filtered by whatever search or tag is on. */
  rows: readonly Inspiration[];
  now: number;
  locale: SupportedLocale;
  onOpen: (row: Inspiration) => void;
  /** Draw this month's strip, unlit, when there is nothing at all yet. */
  emptyNow?: boolean;
  /** A phone: each month's own name and lights give way to the pinned top
      (`DaysPin`), which is told which month the thread is showing. */
  pinned?: boolean;
  onActiveMonth?: (key: string) => void;
}): JSX.Element {
  const months = useMemo<ArchiveMonth<Inspiration>[]>(() => emptyNow ? daysMonths(rows, now) : archiveMonths(rows, now), [rows, emptyNow, now]);
  const today = dayKey(now);
  const root = useRef<HTMLDivElement>(null);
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

  return (
    <div className="waka-days-months" ref={root}>
      {months.map((month, index) => {
        const name = monthWords(month.ms, now, locale);
        return (
          <section key={month.key} className="waka-days-month" data-month={month.key} aria-label={name}>
            {/* On a phone the pin names the month the thread is in; where a new
                month begins under it, a quiet word says so in the thread. */}
            {pinned && index > 0 ? <h3 className="waka-days-month-mark">{name}</h3> : null}
            {/* On a desk the month's name and its lights are held together
                under the pinned search and chips while the month's days
                scroll under them; scrolling on brings the next month up to
                take its place (founder, 2026-11-30: "I do like the scrolling
                experience ... let the user scroll", so no "Earlier months"). */}
            {pinned ? null : <HeldMonth refresh={`${rows.length}`}>
              <header className="waka-days-month-head">
                <h3 className="waka-days-month-name">{name}</h3>
              </header>
              <MonthLights month={month} now={now} locale={locale}
                onDay={(key) => goToDay(root.current, key)} />
            </HeldMonth>}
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
