/**
 * YOUR INSPIRATIONS, BY DAY — months, and a thread of days.
 *
 * Founder, 2026-11-30, choosing "C · Days" over the plain list: "inspiration
 * the time and sequence matters ... how often this is saved ... time is a
 * very important axis, therefore it should be emphasized in how people see
 * inspirations."
 *
 * NO STRIP OF DOTS (founder, 2026-12-26, of this sheet: "I took screenshots
 * of all the things that look 'off'"; "Every single text and design
 * component must earn its place"). Each month had a row of some thirty
 * dots, one per date, a lit one a press that scrolled to its day. The
 * thread under it already says the same thing in order (each day's date and
 * its light), and scrolling is how anybody reaches a day, so the row was a
 * second, smaller copy of the list above the list. It is gone, with the
 * line that explained it. Time is still the axis: the thread is by day, and
 * a busier day's light still burns a step brighter. Replaces the strip of
 * "C · Days" (2026-11-30).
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

import { HomeActionIcon } from "./HomeActionIcon";
import { onlyLinks } from "../lib/inspiration-input";
import { leadPicture, onlyAttachments, SavedPhoto } from "./SavedPhoto";
import { calledOnList } from "../lib/inspiration-preview";
import { archiveMonths, dayKey, lightLevel, monthKey, type ArchiveMonth } from "../lib/archive-days";
import { dateWords, dayWords, monthWords } from "../lib/words";
import type { ApiAttachmentSummary } from "../lib/api";
import { attachmentLabel } from "../lib/attachment-label";
import { photoSpoken } from "./GroundSaves";
import type { Inspiration } from "../lib/data";
import type { SupportedLocale } from "../lib/locales";
import { textLang } from "../lib/text-lang";

/** A light's brightness step, as the class that draws it. */
const LEVEL = ["waka-days-light--0", "waka-days-light--1", "waka-days-light--2", "waka-days-light--3"] as const;

/**
 * ═══ ONE DAY OF A THREAD, FOR EVERY LIST THAT IS ONE (2026-12-26) ═══
 * Founder: "Every single text and design component must earn its place ...
 * consistent across entire experience." A row of the saves sheet and a row
 * of the past-chats list were two components under two sets of rules (a
 * soft card beside its date here, a ruled line under a heading there). A
 * day is now drawn once: when it was at the left, its light on the line,
 * and its rows as the one card (`.waka-thread-row`, claims.css). What goes
 * IN a row stays each list's own: a save's pictures and words, a chat's
 * first words, its hour and its Delete.
 */
export function ThreadDay({ label, count, today = false, day, level = 4, disclosure, children }: {
  /** When, in the list's own words ("Fri 25", "Yesterday"). */
  label: string;
  /** How many rows the day holds: a busier day's light burns a step brighter. */
  count: number;
  today?: boolean;
  /** The day's key, where a list can send focus to a day. */
  day?: string;
  /** The heading's level under whatever names the list above it. */
  level?: 3 | 4;
  /** Only program lists collapse an entire date; personal archives stay unchanged. */
  disclosure?: { id: string; expanded: boolean; onToggle: () => void };
  children: ReactNode;
}): JSX.Element {
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <div className="waka-days-day">
      <Heading className="waka-days-date" {...(day ? { "data-day": day, tabIndex: -1 } : {})}>{disclosure ? (
        <button className="waka-days-toggle" type="button" aria-expanded={disclosure.expanded} aria-controls={disclosure.id}
          data-act="toggle-day" onClick={event => { event.currentTarget.focus({ preventScroll: true }); disclosure.onToggle(); }}>
          {label}<svg viewBox="0 0 24 24" aria-hidden="true"><path d={disclosure.expanded ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>
        </button>
      ) : label}</Heading>
      <span className={`waka-days-knot ${LEVEL[lightLevel(count)]}${today ? " waka-days-light--today" : ""}`} aria-hidden="true" />
      <ul className="waka-days-saves" id={disclosure?.id} hidden={disclosure ? !disclosure.expanded : undefined}>{!disclosure || disclosure.expanded ? children : null}</ul>
    </div>
  );
}

/**
 * ═══ WHAT A SAVE WITH NO WORDS IS (audit SAV-01, 2026-12-27) ═══
 * "A save that is only a link or only a voice note is a blank card in the
 * saves list." The row drew the person's words or a picture and, having
 * neither, drew nothing: its only text was for a screen reader, and that
 * was English ("Recording") in the Korean product (A11Y-01). A save that
 * cannot be seen is deleted to the eye. Every kind now draws something true
 * of it, with the marks the notepad already uses for the same three things
 * (`HomeActionIcon`: link, record, file):
 *
 *   a link       its mark and what the page called itself; with no title,
 *                where it is from (the host), never the raw address
 *   a recording  its mark and the word for one. What was said in it never
 *                rides on a list (the server's rule, 2026-11-28), and its
 *                stored name is a file name nobody chose
 *   a file       its mark and its own name
 *
 * Words in the reader's language come from `attachmentLabel`, so the name a
 * screen reader hears is the name on screen.
 */
type Kept = { id: string; kind: "link" | "record" | "file"; lead: string; from: string | null };
const isAddress = (value: string) => /^https?:\/\//i.test(value);
const hostOf = (value: string) => { try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return null; } };
export function keptLines(attachments: readonly ApiAttachmentSummary[], locale: SupportedLocale): Kept[] {
  return attachments.filter((item) => item.type !== "image").map((item) => {
    const label = item.label?.trim() ?? "";
    if (item.type === "audio") return { id: item.id, kind: "record", lead: attachmentLabel(locale, "audio"), from: null };
    /* An unnamed upload's label is its address in storage: say what it is. */
    if (item.type === "file") return { id: item.id, kind: "file", lead: attachmentLabel(locale, "file", isAddress(label) ? null : label), from: null };
    const host = hostOf(item.url ?? (isAddress(label) ? label : ""));
    const titled = label && !isAddress(label) && label !== host;
    return { id: item.id, kind: "link", lead: titled ? label : host ?? label, from: titled ? host : null };
  });
}

function SaveRow({ row, locale, onOpen }: { row: Inspiration; locale: SupportedLocale; onOpen: (row: Inspiration) => void }): JSX.Element {
  /* The stored name of a save with nothing in it is said in the reader's
     language (2026-12-28, `shownPreview`). */
  const words = calledOnList(locale, row).trim();
  const picture = leadPicture(row.attachments);
  /* EVERY PICTURE OF THE SAVE, the one with read words first. On a desk
     they are a row that wraps across the column, the words beside them or
     under them (founder, 2026-11-30, at 2000px: "Aren't we wasting so much
     space on the right?"); on a phone they are a row of their own that
     scrolls sideways when there are many. */
  const pictures = picture ? [picture.id, ...row.attachments.filter((item) => item.type === "image" && item.id !== picture.id).map((item) => item.id)] : [];
  const wordless = onlyAttachments(row.preview, row.attachments) || onlyLinks(row.preview, row.attachments)
    || row.attachments.some((item) => item.type === "link" && item.label.trim() === words);
  /* A save that is only pictures says the first line read off it, or
     nothing: no scene description, no "Photo". Its name stays for a screen
     reader, in the reader's language. */
  /* Beside a picture stands the line read off it, or nothing. Its file's
     name went on 2026-12-28 ("shot9.png" in the size of their own words): it
     says how the picture was stored, and the picture is right there. */
  const beside = wordless ? picture?.line ?? null : null;
  const shown = wordless ? beside : words;
  /* A RECORDING THAT A SEARCH FOUND SAYS THE WORDS IT WAS FOUND BY (2026-12-29);
     "녹음" alone sent them into each one to see. Only in a search. */
  const heard = row.heard;
  /* A LINK SAVED WITH A WORD KEEPS ITS LINK (2026-12-28): "read again later"
     alone does not say what. A recording or a file with words says enough. */
  const kept = keptLines(row.attachments, locale).filter((item) => wordless || item.kind === "link" || heard && item.kind === "record")
    .map((item, at, all) => heard && item.kind === "record" && all.findIndex((one) => one.kind === "record") === at ? { ...item, lead: heard } : item);
  /* ═══ A PICTURE'S BOX IS RESERVED, AND NEVER CHANGES (audit SAV-02,
     2026-12-27) ═══ "it grows from 226 to 376px when the picture loads": a
     tall picture was given a taller frame once its bytes had landed, so
     every row under it jumped. The list carries no dimensions, so every
     picture stands in the one frame from the first paint; a tall one (a
     phone screenshot) is only read from its top, where its words start,
     which moves nothing. Replaces "A TALL PICTURE ... gets a taller frame"
     (2026-11-30). */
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
      <button type="button" className={`waka-list-row waka-thread-row waka-days-save${picture ? " waka-days-save--picture" : ""}`} data-save={row.id} onClick={() => onOpen(row)}>
        {pictures.length ? (
          <span className="waka-days-pictures" ref={setFrames}>
            {pictures.map((id, at) => (
              <span key={id} className="waka-days-frame" data-picture={id} data-tall={tall.has(id) ? "" : undefined}>
                <SavedPhoto small id={id} className={at === 0 ? "waka-list-photo waka-days-photo" : "waka-days-photo waka-days-photo--more"} />
              </span>
            ))}
          </span>
        ) : null}
        {shown ? <span className="waka-list-lead waka-thread-words waka-days-words" data-of-picture={beside ? "" : undefined} lang={textLang(shown)}>{shown}</span> : null}
        {kept.map((item) => (
          <span key={item.id} className="waka-days-kept" data-kept={item.kind}>
            <HomeActionIcon kind={item.kind} className="waka-days-kept-mark" />
            <span className="waka-days-kept-words">
              <span className="waka-list-lead waka-thread-words" lang={textLang(item.lead)}>{item.lead}</span>
              {item.from ? <span className="waka-list-meta">{item.from}</span> : null}
            </span>
          </span>
        ))}
        {!shown && !kept.length ? <span className="sr-only">{photoSpoken(locale, row.capturedMs)}</span> : null}
      </button>
    </li>
  );
}

/**
 * WHAT WAS ADDED FROM ONE SESSION STANDS TOGETHER, under its name (founder,
 * 2026-12-30: "group inspirations by dates and even within the same date, the
 * session names"). On the day it was added, where the newest of them stands;
 * the rest of the day keeps its order around them.
 */
function DayRows({ rows, locale, onOpen }: { rows: readonly Inspiration[]; locale: SupportedLocale; onOpen: (row: Inspiration) => void }): JSX.Element {
  const placed = new Set<string>();
  return <>{rows.map((row) => {
    const from = row.fromProgram;
    if (!from) return <SaveRow key={row.id} row={row} locale={locale} onOpen={onOpen} />;
    if (placed.has(from.key)) return null;
    placed.add(from.key);
    return (
      <li key={`from ${from.key}`} className="waka-days-from" data-from={from.key}>
        <h5 className="waka-days-from-name" lang={textLang(from.title)}>{from.title}</h5>
        <ul className="waka-from-lines">
          {rows.filter((one) => one.fromProgram?.key === from.key).map((one) => <SaveRow key={one.id} row={one} locale={locale} onOpen={onOpen} />)}
        </ul>
      </li>
    );
  })}</>;
}

/** The months the rows fall in, or this month alone when there are none. */
export function daysMonths(rows: readonly Inspiration[], now: number): ArchiveMonth<Inspiration>[] {
  const found = archiveMonths(rows, now);
  if (found.length) return found;
  const today = new Date(now);
  return [{ key: monthKey(now), ms: new Date(today.getFullYear(), today.getMonth(), 1).getTime(), days: [] }];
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
export function DaysPin({ month, now, locale, finding = false, chips }: {
  month?: ArchiveMonth<Inspiration>;
  now: number;
  locale: SupportedLocale;
  /** Something is typed: what is found says its own months. The field alone is
      at the foot, and nothing up here moves for it. */
  finding?: boolean;
  chips: ReactNode;
}): JSX.Element {
  return (
    <>
      {finding || !month ? null : <h3 className="waka-days-month-name">{monthWords(month.ms, now, locale)}</h3>}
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
export function HeldMonth({ children, refresh }: { children: ReactNode; refresh: string }): JSX.Element {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useObservedHeight(node, "--days-month-h", ".waka-days-month");
  useHeldGround(node, "top", refresh);
  return <div className="waka-days-month-top" ref={setNode}>{children}</div>;
}

/**
 * NEAREST FIRST, EACH UNDER ITS OWN DAY (2026-12-29). What is close in meaning
 * was regrouped by month like everything else, so the closest of them could
 * stand last. Their order is the answer; the day beside each says when.
 */
export function NearRows({ rows, now, locale, onOpen }: { rows: readonly Inspiration[]; now: number; locale: SupportedLocale; onOpen: (row: Inspiration) => void }): JSX.Element {
  const today = dayKey(now);
  return <div className="waka-days-months"><div className="waka-days-thread waka-days-near">
    {rows.map((row) => <ThreadDay key={row.id} label={dateWords(row.capturedMs, now, locale)} count={1} today={dayKey(row.capturedMs) === today}>
      <SaveRow row={row} locale={locale} onOpen={onOpen} />
    </ThreadDay>)}
  </div></div>;
}

export function ArchiveDays({ rows, now, locale, onOpen, pinned = false, found = false, onActiveMonth }: {
  /** Newest first, already filtered by whatever search or tag is on. */
  rows: readonly Inspiration[];
  now: number;
  locale: SupportedLocale;
  onOpen: (row: Inspiration) => void;
  /** A phone: each month's own name and lights give way to the pinned top
      (`DaysPin`), which is told which month the thread is showing. */
  pinned?: boolean;
  /** Search results on a phone: the field is where the month's name was, so
      the first month is named in the thread too, or "14일" is nobody's. */
  found?: boolean;
  onActiveMonth?: (key: string) => void;
}): JSX.Element {
  const months = useMemo<ArchiveMonth<Inspiration>[]>(() => archiveMonths(rows, now), [rows, now]);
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
            {pinned && (index > 0 || (found && rows.length > 0)) ? <h3 className="waka-days-month-mark">{name}</h3> : null}
            {/* On a desk the month's name and its lights are held together
                under the pinned search and chips while the month's days
                scroll under them; scrolling on brings the next month up to
                take its place (founder, 2026-11-30: "I do like the scrolling
                experience ... let the user scroll", so no "Earlier months"). */}
            {pinned ? null : <HeldMonth refresh={`${rows.length}`}>
              <header className="waka-days-month-head">
                <h3 className="waka-days-month-name">{name}</h3>
              </header>
            </HeldMonth>}
            {month.days.length ? (
              <div className="waka-days-thread">
                {month.days.map((day) => (
                  <ThreadDay key={day.key} label={dayWords(day.ms, locale)} count={day.rows.length} today={day.key === today} day={day.key}>
                    <DayRows rows={day.rows} locale={locale} onOpen={onOpen} />
                  </ThreadDay>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
