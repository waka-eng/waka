/**
 * YOUR CHATS — one of four destinations, wearing what the other three wear.
 *
 * Founder: "where do I see all my past chat history is unclear."
 *
 * It was genuinely unreachable for a while. A conversation could be started
 * two ways — from the box, and from the receipt after a save — and both of
 * them START one. Nothing led back. Every conversation this product had ever
 * held was one URL away and no door away, which is the same as not existing.
 *
 * IT WAS A LEFT SIDEBAR, AND THE HEADER SAYING SO OUTLIVED IT BY TWO
 * REWRITES. The argument was good at the time — a list you SCAN wants to be
 * tall and narrow and off to one side, beside the thing you are about to
 * bring it back into — and it stopped being true the moment this became one
 * of four peers in the dock. Founder: "conversation still opens the side
 * panel first." The rail's geometry went then. Its TYPE did not, which is
 * why this file is being edited again: the two lists in the bar were still
 * disagreeing about every measurable property a list row has.
 *
 * Founder, this time: "chat and inspirations should have same look and feel
 * and workflow and experience."
 *
 * So the row is `SavesOverlay`'s row — `.waka-list-*`, lead line and then
 * its meta — and what is left here is only what a chat genuinely has that a
 * save does not.
 *
 * GROUPED BY DAY, BECAUSE THAT IS HOW THE QUESTION IS ASKED. Nobody looks
 * for a conversation by its title; they look for it by WHEN — "that was
 * Tuesday". This is the one part of the rail that was never about being a
 * rail, and it is kept exactly as it was: the archive groups by chapter
 * because a save is remembered by roughly how long ago, a chat by the day
 * it happened on.
 */
import { useEffect, useRef, useState } from "react";

import { deleteConversation, listConversations, type ConversationSummary } from "../lib/api/conversations";
import { DialogSurface } from "./DialogSurface";
import { ChatBar } from "./ChatBar";
import { usePageFollowsKeyboard } from "../lib/use-page-follows-keyboard";
import { useNativeBack } from "./SurfaceHeader";
import { t, type SupportedLocale } from "../lib/locales";
import { dateWords, timeOf } from "../lib/words";
import { textLang } from "../lib/text-lang";
import { useListFilters, useListScroll, type ListViewState } from '../lib/list-view-state';

/** How far a row is pulled before its Delete shows, and how long it is held. */
const PULL_PX = 24, HOLD_MS = 500, HOLD_SLOP = 8;

type Phase = "loading" | "ready" | "failed";

/* THE SAME TWO LINES THE ARCHIVE'S ROW IS MADE OF, read off a conversation
   rather than off a save. `SavesOverlay` splits a kept thing at its first
   newline — the first line is the title nobody had to write, the rest is the
   second line — and a transcript preview answers to exactly that shape once
   the markdown is off it. One anatomy, two readers. */
function plain(row: ConversationSummary): string[] {
  return row.preview
    /* `\u0060` IS A BACKTICK, written as an escape on purpose.
       `scripts/check-vocabulary.mjs` hand-scans this file for identifiers and
       treats a bare backtick as the start of a template literal — which, for
       one inside a character class, means it blanks everything up to the next
       backtick anywhere in the file and then reads prose out of a comment as
       code. The escape is the same character to the regex engine and not a
       delimiter to the scanner. */
    .replace(/[*\u0060]/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function lead(row: ConversationSummary): string {
  return plain(row)[0]?.slice(0, 80) ?? "";
}

function rest(row: ConversationSummary): string {
  return row.match ?? plain(row).join(" ").slice(80);
}

/**
 * THE HOUR, which is the only thing that tells two chats on one day apart —
 * the heading above them has already said which day it was.
 *
 * `timeOf` RATHER THAN THIS FILE'S OWN `toLocaleTimeString`. The two agreed,
 * character for character, in both languages on the day this was changed —
 * which is exactly why it was worth changing. `timeOf` delegates to `Intl`
 * for English and hand-builds the Korean (`오전 7:05`), and the hand-built
 * string happening to match the platform's is a coincidence of today's ICU,
 * not a property this project holds. The transcript's own timestamps already
 * come from `timeOf`; a chat row and a chat message printing the same minute
 * two different ways is the drift this import makes impossible.
 *
 * WHAT STAYS LOCAL: that an unparseable `updatedAt` yields an empty string
 * rather than a phrase. That is a decision about a broken row on this list,
 * not about how this world says a time.
 */
function clock(row: ConversationSummary, locale: SupportedLocale): string {
  const when = new Date(row.updatedAt);
  return Number.isNaN(when.getTime()) ? "" : timeOf(when.getTime(), locale);
}

export function ConversationsOverlay({ locale, profileId, title, onBack, gesture = null, onOpen, viewState, topRequest, still = false }: {
  topRequest?: number;
  /** Arrived from a chat: no fade, so the header and the bar that both
      pages share hold still while only the middle changes. */
  still?: boolean;
  viewState?: ListViewState;
  locale: SupportedLocale;
  /** Whose conversations — so an agent's talks are its own. */
  profileId: string | null | undefined;
  title: string;
  /** "Back to now" and Escape, one handler: home (2026-11-30). */
  onBack: () => void;
  /** The page's address, for the native back gestures. */
  gesture?: string | null;
  onOpen: (conversationId: string | null) => void;
}): JSX.Element {
  const searchField = useRef<HTMLInputElement>(null);
  const { query, setQuery, memory } = useListFilters(viewState);
  const [search, setSearch] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const [rows, setRows] = useState<ConversationSummary[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const listScroll = useListScroll(memory, phase === 'ready' && search === query.trim(), query, topRequest);
  /**
   * ERASING ONE — asked on the row, never on the row's own press.
   *
   * This verb had no home in the product at all for a while. It used to live
   * in a `···` menu inside the conversation you were reading, which the chat
   * sweep removed for a good reason the founder gave: "so many different
   * buttons that I have no idea what its supposed to do" — and inside the
   * thing you are reading, "delete" sits one slip away from "send".
   *
   * It belongs here, beside the row it would remove, and it asks first. The
   * ask stays on the row and explains that the chat cannot be reopened.
   * `failed` is per-row because a failure belongs beside the thing
   * that failed, and because the honest message is "it is still here" —
   * which is only true of one row.
   */
  const [going, setGoing] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /* ═══ DELETE IS REACHED FOR, NOT PRINTED ON EVERY ROW (the second
     whole-flow walk, 2026-12-26) ═══ "Every single text and design component
     must earn its place." With a pointer the word was already unseen until
     the row was under it; on a phone, where nothing hovers, it stood on
     every row of a list people scan, so the list read as a list of things
     to delete. On a phone a row now shows its Delete when it is pulled to
     the left or held, the way a list row does on that phone, in the place
     the word always stood, so nothing moves. One row at a time; a press
     anywhere else puts it away. Pressing it still deletes at once (founder,
     2026-11-26: "dont confirm and just delete"), and a failure is still
     said on the row. */
  const [reached, setReached] = useState<string | null>(null);
  const touch = useRef<{ id: number; row: string; x: number; y: number; hold: number; moved: boolean } | null>(null);
  /* A pull or a hold ends in a click on the row under the finger: that click
     is the end of the gesture, not a wish to open the chat. */
  const gestured = useRef(false);
  const letGo = () => { if (touch.current) window.clearTimeout(touch.current.hold); touch.current = null; };
  useEffect(() => letGo, []);
  const live = useRef(true);
  /* BUMPED BY "Try again". The list is fetched by the effect below, so a
     retry is that effect running again rather than a second copy of it. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  /* Fetched when this opens, which is now the only time it exists. As a
     corner sheet it sat mounted on every screen and had to be careful not to
     fetch a list nobody had asked for; an overlay is unmounted until asked
     for, so the care is structural. */
  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    setPhase("loading");
    void listConversations(profileId, controller.signal, ...(search ? [search] as const : []))
      .then((body) => {
        if (!live.current || controller.signal.aborted) return;
        setRows(body.conversations);
        setPhase("ready");
      })
      .catch(() => {
        if (live.current && !controller.signal.aborted) setPhase("failed");
      });
    return () => controller.abort();
  }, [profileId, attempt, search]);

  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* The platform's back gesture, now that no corner carries it. */
  useNativeBack(onBack, gesture);
  /* Its bar stands on the keyboard while the search is typed into, as a chat's does. */
  usePageFollowsKeyboard(listScroll.ref);

  /**
   * TODAY, YESTERDAY, THE DAY ITSELF, THEN OLDER.
   *
   * Named days for the week a person can still place from memory, the date
   * for the rest of the recent past, and one bucket beyond it — because past
   * a week "the 14th" stops being a memory and starts being a lookup, and a
   * heading nobody can use is a line of noise between two rows they can.
   *
   * Built once per render from the rows themselves, so a day with nothing in
   * it never appears — the headings describe what is there rather than a
   * calendar the list is being fitted into.
   */
  const groups = (() => {
    const startOfDay = (value: Date): number =>
      new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const today = startOfDay(new Date());
    const out: Array<{ label: string; rows: ConversationSummary[] }> = [];
    for (const row of rows) {
      const when = new Date(row.updatedAt);
      const daysAgo = Number.isNaN(when.getTime())
        ? Number.POSITIVE_INFINITY
        : Math.round((today - startOfDay(when)) / 86_400_000);
      const label =
        daysAgo <= 0
          ? say("worldChatsToday")
          : daysAgo === 1
            ? say("worldChatsYesterday")
            : daysAgo <= 7
              /* `dateWords` RATHER THAN A FOURTH OPTION BAG. This heading
                 printed `Oct 11` / `10월 11일` out of its own
                 `toLocaleDateString`, which is the same string `dateWords`
                 returns — so nothing a person sees moves, and the phrasing
                 stops being this file's to get wrong.

                 AND NOT `dateStamp`, WHICH WAS THE SUGGESTION. That one
                 always carries its year ("Oct 11, 2026") because a memory
                 product's dates are read across years. A heading over chats
                 from inside the last week is the one place that argument does
                 not reach: the year is never in doubt there, every heading on
                 screen would wear the same one, and the paragraph above this
                 block is about headings a person can USE — "past a week 'the
                 14th' stops being a memory and starts being a lookup". A
                 year printed four times down a list nobody needs it in is
                 the same noise, one rung smaller. `dateWords` is the
                 function whose stated rule is "the year is only there when it
                 is not this one", which is this heading's rule exactly. */
              ? dateWords(when.getTime(), today, locale)
              : say("worldChatsOlder");
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(row);
      else out.push({ label, rows: [row] });
    }
    return out;
  })();

  return (
    <div className="waka-page">
      {/* A PAGE, NOT A DIALOG — `modal={false}`. The bar's "Chats" row is
          what this list is reached by and what it is left by; it was
          declaring `aria-modal` over that row, so a screen reader was told
          the row did not exist and Tab wrapped back into the list rather
          than walking out to it. See `DialogSurface`'s header: the exemption
          in `test/way-out.test.ts` rests on the bar being reachable, and
          until this prop it was not. Nothing else about this surface
          changes — Escape still leaves, and there is no scrim to press
          away on, because `.waka-page` is the ground rather than a film
          over one. */}
      <DialogSurface {...listScroll} className="waka-over waka-over--chats" motion={still ? undefined : "modal"} aria-label={title} modal={false} escapeLeavesAsModal={false} onClose={onBack}>
        {/* NOTHING IN THE TOP CORNERS (2026-11-30), as in the chat: the title
            alone at the top, the way out and New chat in the bar at the foot. */}
        <h2 className="chat-list-title">{title}</h2>
        {/* NOTHING TO SEARCH, NO SEARCH (founder, 2026-12-06, of an empty
            list: "like wtf is this"): the field appears once there is a chat
            to find. A query typed before stays reachable. */}
        {phase === "ready" && rows.length === 0 && !query ? null : <div className="waka-over-find">
          <span className="waka-over-find-glyph" aria-hidden="true" />
          <input ref={searchField} className="waka-over-search" type="search" maxLength={200}
            aria-label={say("worldChatsSearch")} placeholder={say("worldChatsSearch")}
            value={query} onChange={event => setQuery(event.target.value)} />
          {query ? <button type="button" className="waka-over-find-clear" aria-label={say("worldInspirationsSearchClear")}
            onClick={() => { setQuery(''); searchField.current?.focus(); }} /> : null}
        </div>}

        {phase === "loading" ? (
          <p className="waka-over-status" role="status">{say("worldChatLoading")}</p>
        ) : phase === "failed" ? (
          /* A FAILURE WITH A WAY ON. This sentence used to be the whole
             screen, and the only thing that could ever change it was leaving
             and coming back — which is a retry the person has to invent. */
          <p className="waka-over-status" role="alert">{say("worldChatHistoryFailed")}{" "}
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>{say("worldRetry")}</button></p>
        ) : rows.length === 0 && search ? (
          <p className="waka-over-status" role="status">{say("worldChatsNoMatches")}</p>
        ) : rows.length === 0 ? (
          <p className="waka-over-status">{say("worldChatsEmpty")}</p>
        ) : (
          /* ═══ THE SAME LIST THE ARCHIVE IS ═══════════════════════════
              Founder: "chat and inspirations should have same look and feel
              and workflow and experience."

              This wore `.waka-rail-*` — the register of a left sidebar that
              was deleted when this became one of four peer destinations —
              so the two lists disagreed about the size, the weight, the
              casing and the ground of every part they both have. They share
              `.waka-list-*` now, and the row has the anatomy the archive's
              row has: the line you recognise it by, and under it the facts
              that tell you whether this is the one.

              WHAT IS STILL ITS OWN, because a chat is not a save: the
              headings are days rather than chapters (nobody looks for a
              conversation by "Previous 30 Days"), there is no ordinal
              (a conversation is not a numbered thing you collected), and
              a row can be erased. */
          <nav className="waka-list" aria-label={title}>
            {groups.map((group) => (
              <section key={group.label} className="waka-list-chapter">
                <h3 className="waka-list-when">{group.label}</h3>
                <ul className="waka-list-rows">
                  {group.rows.map((row) => (
                    <li key={row.id} className="waka-rail-item" data-reached={reached === row.id || failed === row.id || going === row.id ? "" : undefined}
                      onPointerDown={(event) => {
                        if (event.pointerType === "mouse") return;
                        letGo(); gestured.current = false;
                        const hold = window.setTimeout(() => { gestured.current = true; setReached(row.id); }, HOLD_MS);
                        touch.current = { id: event.pointerId, row: row.id, x: event.clientX, y: event.clientY, hold, moved: false };
                      }}
                      onPointerMove={(event) => {
                        const at = touch.current;
                        if (!at || at.id !== event.pointerId) return;
                        const dx = event.clientX - at.x, dy = event.clientY - at.y;
                        if (Math.abs(dx) > HOLD_SLOP || Math.abs(dy) > HOLD_SLOP) window.clearTimeout(at.hold);
                        if (at.moved || Math.abs(dx) < PULL_PX || Math.abs(dy) > Math.abs(dx)) return;
                        at.moved = true; gestured.current = true;
                        setReached(dx < 0 ? row.id : null);
                      }}
                      onPointerUp={letGo} onPointerCancel={letGo}>
                      <button type="button" className="waka-list-row" onClick={() => {
                        if (gestured.current) { gestured.current = false; return; }
                        if (reached !== null) { setReached(null); return; }
                        onOpen(row.id);
                      }}>
                        {/* THE FIRST LINE THAT HAS WORDS IN IT, with the
                            markdown stripped. A preview is for recognising
                            which conversation this is, and a leading blank
                            line or a stray backtick spends that recognition
                            on punctuation. */}
                        <span className="waka-list-lead" lang={textLang(lead(row))}>
                          {lead(row) || say("worldConversationNew")}
                        </span>
                        {/* THE SECOND LINE IS THE ONE THAT DECIDES IT, the
                            same as in the archive: when, and then whatever
                            did not fit on the first line. The day heading
                            carries the date, so this carries the time —
                            which is the thing that distinguishes two chats
                            on one day, and the only reason this list ever
                            needed a second line. */}
                        <span className="waka-list-meta">
                          <span className="waka-list-date">{clock(row, locale)}</span>
                          {rest(row) ? <span className="waka-list-rest">{rest(row)}</span> : null}
                        </span>
                      </button>
                      {/* ERASING ONE, ON THE ROW, AT ONCE (founder, 2026-11-26:
                          "dont confirm and just delete"). The verb sits beside
                          the row it removes; a failure is said there. */}
                      {failed === row.id ? <span className="waka-rail-warn" role="alert">{say("worldDeleteFailed")}</span> : null}
                      <button type="button" className="waka-rail-del" disabled={going === row.id}
                        onClick={() => {
                          setGoing(row.id);
                          setFailed(null);
                          void deleteConversation(profileId!, row.id)
                            /* The list holds what was loaded, so it agrees
                               without a refetch. */
                            .then(() => { setReached(null); setRows((all) => all.filter((item) => item.id !== row.id)); })
                            .catch(() => setFailed(row.id))
                            .finally(() => setGoing(null));
                        }}>
                        {say(going === row.id ? "worldDeleting" : "worldDelete")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
        )}
        {/* ═══ ONE BAR, THE CHAT'S (2026-11-30) ═══ The list's way out is the
            chat's: "Back to now" in a floating pill at the foot, with New
            chat as its pebble. Escape and the platform's back do the same. */}
        <ChatBar locale={locale} onBack={onBack} className="chat-list-bar"
          action={<button type="button" className="waka-over-new chat-list-new chat-pebble" onClick={() => onOpen(null)}>{say("worldConversationNew")}</button>} />
      </DialogSurface>
    </div>
  );
}
