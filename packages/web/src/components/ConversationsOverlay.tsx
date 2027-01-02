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
 * So the row is the saves sheet's row: one day of a thread (`ThreadDay`),
 * each chat the same soft card a save is (2026-12-26, "ONE ROW" in
 * claims.css). What is left here is only what a chat genuinely has that a
 * save does not.
 *
 * GROUPED BY DAY, BECAUSE THAT IS HOW THE QUESTION IS ASKED. Nobody looks
 * for a conversation by its title; they look for it by WHEN ("that was
 * Tuesday"). Older days stand under their month, as a save's do.
 *
 * ON A DESKTOP, WITH A MOUSE (founder, 2026-12-27: "새 대화도 버튼 좀 쓸데없이
 * 큰 듯", "삭제 위치도 좀 이상하고"). The pass of 2026-12-26 judged this list
 * at phone width only and never with a mouse. What it left: Delete under
 * the pointer on the card that opens the chat; New chat a pill of two words
 * alone at the centre of the foot; "지난 대화" as both the title and the
 * label of everything older; a search field heavier than the three rows
 * under it. Each is answered where it stands below.
 */
import { useAgainByItself } from "../lib/again-by-itself";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import { deleteConversation, listConversations, type ConversationSummary } from "../lib/api/conversations";
import { DialogSurface } from "./DialogSurface";
import { ChatBar } from "./ChatBar";
import { usePageFollowsKeyboard } from "../lib/use-page-follows-keyboard";
import { useNativeBack } from "./SurfaceHeader";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { dayWords, monthWords, timeOf } from "../lib/words";
import { dayKey, monthKey } from "../lib/archive-days";
import { useDockMenu } from "../lib/use-dock-menu";
import { useMediaQuery } from "../lib/use-media-query";
import { textLang } from "../lib/text-lang";
import { useListFilters, useListScroll, useNothingFound, type ListViewState } from '../lib/list-view-state';
import { ThreadDay } from "./ArchiveDays";

/** How far a row is pulled before its menu opens, and how long it is held. */
const PULL_PX = 24, HOLD_MS = 500, HOLD_SLOP = 8;

/** Chats asked for at a time: more than two screens of a tall phone. */
const PAGE = 30, MOST = 100;
type Phase = "loading" | "ready" | "failed";

/* THE SAME TWO LINES THE ARCHIVE'S ROW IS MADE OF, read off a conversation
   rather than off a save. `SavesOverlay` splits a kept thing at its first
   newline — the first line is the title nobody had to write, the rest is the
   second line — and a transcript preview answers to exactly that shape once
   the markdown is off it. One anatomy, two readers. */
function plain(value: string): string {
  return value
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
    .filter(Boolean)
    .join(" ");
}

/* ═══ THE ROW SAYS HOW THE CHAT BEGAN, WHOLE, AND THE STYLE SHEET CUTS IT
   (the second look, 2026-12-28) ═══ The lead was the first eighty characters
   and "whatever did not fit" was printed after the hour, so a long opening
   broke inside a word and its tail stood beside the time ("오후 11:54 ght").
   The lead is the whole flattened preview now, held to three lines with an
   ellipsis by `.waka-thread-words`; the second line is the hour alone.
   REPLACES "then whatever did not fit on the first line" (2026-12-06). */
function lead(row: ConversationSummary): string {
  return plain(row.preview);
}

/* A search's second line earns its place only if it says something the
   opening does not already show. Compare the displayed words, not the raw
   markdown; a different excerpt (including a longer match) stays visible. */
function rest(row: ConversationSummary): string {
  const match = plain(row.match ?? "");
  const sameWords = (value: string) => value.replace(/\s+/g, " ").trim().normalize("NFC");
  return sameWords(match) === sameWords(lead(row)) ? "" : match;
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

export function ConversationsOverlay({ locale, profileId, title, onBack, gesture = null, onOpen, onGone, viewState, topRequest, still = false, above }: {
  /** Talks with people (`people/PeopleList`), while finding people is on. */
  above?: ReactNode;
  /** This chat was deleted, so what was left unsent in it goes too. */
  onGone?: (id: string) => void;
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
  onOpen: (conversationId: string | null, matchPosition?: number) => void;
}): JSX.Element {
  const searchField = useRef<HTMLInputElement>(null);
  const { query, setQuery, memory } = useListFilters(viewState);
  const changeQuery = (value: string) => {
    if (value !== query) memory.from = undefined;
    setQuery(value);
  };
  const openChat = (id: string | null, matchPosition?: number) => {
    // The selected result, not the search field or the first row, is where
    // a return from the chat belongs. The owner-scoped list already remembers
    // its query and scroll; use the same memory for this one row.
    memory.from = id ?? undefined;
    memory.keep?.();
    if (id && matchPosition !== undefined) onOpen(id, matchPosition);
    else onOpen(id);
  };
  const [search, setSearch] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const [rows, setRows] = useState<ConversationSummary[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [loadedSearch, setLoadedSearch] = useState<string | null>(null);
  /** The last chat listed, while there are more after it. */
  const [next, setNext] = useState<string | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const request = useRef<AbortController | null>(null), paging = useRef(false);
  const ready = phase === 'ready' && loadedSearch === search && search === query.trim();
  const listScroll = useListScroll(memory, ready, query, topRequest);
  useNothingFound(memory, ready && rows.length === 0 && Boolean(search));
  useLayoutEffect(() => {
    if (!ready || !memory.from) return;
    const row = [...(listScroll.ref.current?.querySelectorAll<HTMLButtonElement>('[data-chat-row]') ?? [])]
      .find(each => each.dataset.chatRow === memory.from);
    memory.from = undefined;
    memory.keep?.();
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [ready, rows, memory, listScroll.ref]);
  /**
   * ERASING ONE: IN THE ROW'S OWN ⋯, NEVER ON THE ROW'S PRESS (founder,
   * 2026-12-27, on a desktop with a mouse: "삭제 위치도 좀 이상하고").
   *
   * Last night's pass (2026-12-26) laid the word Delete over the card's own
   * corner and judged it at phone width only, never with a mouse. With a
   * mouse there is no pull and no hold, so the word came up under the pointer
   * on hover, inside the card whose whole face opens the chat, and one press
   * there erased the chat at once. Unseen it still took the press.
   *
   * So a chat is erased the way an opened save is (`NoteTools`: "the ⋯ keeps
   * the verbs about the note away from Save"): a quiet ⋯ at the row's end
   * opens the row's menu, and Delete is a row of that menu. The ⋯ is all a
   * slip on the card can reach, and it erases nothing. With a pointer the ⋯
   * shows while the row is under it; from the keyboard it is the stop after
   * the row; on a phone the row is pulled left or held, as before, and the
   * same menu opens (the sheet from the foot that ⋯ is on a phone). One
   * press on Delete still erases ("dont confirm and just delete",
   * 2026-11-26). The row never changes size.
   *
   * `failed` is per-row because a failure belongs beside the thing that
   * failed, and the honest message is "it is still here".
   */
  const [going, setGoing] = useState<string | null>(null);
  const goingRef = useRef(false);
  const [failed, setFailed] = useState<string | null>(null);
  /* A press that puts a row's menu away is that and nothing more: it does
     not also open the chat under it. */
  const menuOpen = useRef(false);
  const pressClosed = useRef(false);
  /* The menu closes on the press itself, before or after this list hears
     of that press, so the two are matched by when they happened. */
  const pressedAt = useRef(0), closedAt = useRef(0);
  const SAME_PRESS_MS = 80;
  const foot = useRef<HTMLButtonElement>(null);
  const erase = (id: string, li: HTMLElement | null) => {
    if (goingRef.current) return;
    goingRef.current = true;
    /* Where the keyboard goes once the row is gone: the next chat, the one
       before, or New chat. */
    const all = [...(li?.closest("nav")?.querySelectorAll<HTMLButtonElement>(".waka-rail-item > .waka-thread-row") ?? [])];
    const at = all.findIndex((node) => node.parentElement === li);
    const next = all[at + 1] ?? all[at - 1] ?? null;
    setGoing(id);
    setFailed(null);
    void deleteConversation(profileId!, id)
      /* The list holds what was loaded, so it agrees without a refetch. */
      .then(() => { onGone?.(id); setRows((all) => all.filter((item) => item.id !== id)); (next ?? foot.current)?.focus(); })
      .catch(() => setFailed(id))
      .finally(() => { goingRef.current = false; setGoing(null); });
  };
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
    request.current = controller; paging.current = false;
    setPhase((now) => now === "failed" ? now : "loading"); setNext(null); setMore("idle");
    /* As far as had been read, so coming back to the list lands where it was left.
       Search has its own pages; the ordinary history depth does not change. */
    void (async () => {
      try {
        const body = await (search ? listConversations(profileId, controller.signal, search)
          : listConversations(profileId, controller.signal, "", { limit: Math.min(MOST, PAGE * (memory.archivePages ?? 1)) }));
        const seen = new Map(body.conversations.map(row => [row.id, row]));
        let cursor = body.more ? body.conversations.at(-1)?.id ?? null : null;
        const wanted = search ? memory.searchPages ?? 1 : 1;
        let pages = 1;
        while (!controller.signal.aborted && cursor && pages < wanted) {
          const nextPage = await listConversations(profileId, controller.signal, search, { limit: PAGE, before: cursor });
          for (const row of nextPage.conversations) seen.set(row.id, row);
          const last = nextPage.more ? nextPage.conversations.at(-1)?.id ?? null : null;
          cursor = cursor === last ? null : last;
          pages++;
        }
        if (!live.current || controller.signal.aborted) return;
        setRows([...seen.values()]);
        setLoadedSearch(search);
        setNext(cursor);
        if (search && memory.query.trim() === search) memory.searchPages = pages;
        setPhase("ready");
      } catch {
        if (live.current && !controller.signal.aborted) setPhase("failed");
      }
    })();
    return () => controller.abort();
  }, [profileId, attempt, search]);

  useAgainByItself(phase === "failed", () => setAttempt((n) => n + 1));

  /* ═══ THE REST AS THE LIST IS READ (2026-12-28) ═══ Every chat came at once,
     however many there were. The end of the list asks for the ones after it as
     it nears (`SavesOverlay` does the same), and says so with the three lights;
     a read that fails offers the press. */
  const endOfList = useRef<HTMLDivElement>(null);
  const readOn = useRef<() => void>(() => undefined);
  const further = async () => {
    const controller = request.current;
    if (!profileId || !next || !ready || !controller || controller.signal.aborted || paging.current) return;
    paging.current = true;
    setMore("loading");
    try {
      const body = await listConversations(profileId, controller.signal, search, { limit: PAGE, before: next });
      if (!live.current || controller.signal.aborted || memory.query.trim() !== search) return;
      /* A chat that moved up meanwhile is already here. */
      setRows((all) => { const here = new Set(all.map((row) => row.id)); return [...all, ...body.conversations.filter((row) => !here.has(row.id))]; });
      const last = body.more ? body.conversations.at(-1)?.id ?? null : null;
      setNext(next === last ? null : last);
      if (search) memory.searchPages = (memory.searchPages ?? 1) + 1;
      else memory.archivePages = (memory.archivePages ?? 1) + 1;
      memory.keep?.();
      setMore("idle");
    } catch {
      if (live.current && !controller.signal.aborted && memory.query.trim() === search) setMore("failed");
    } finally {
      if (request.current === controller && !controller.signal.aborted) {
        paging.current = false;
        if (memory.query.trim() !== search) setMore("idle");
      }
    }
  };
  readOn.current = () => { if (more === "idle") void further(); };
  useEffect(() => {
    const node = endOfList.current, scroller = listScroll.ref.current;
    if (!node || !scroller || typeof IntersectionObserver !== "function") return;
    const watch = new IntersectionObserver((seen) => { if (seen.some((entry) => entry.isIntersecting)) readOn.current(); }, { root: scroller, rootMargin: "0px 0px 240px 0px" });
    watch.observe(node);
    return () => watch.disconnect();
    /* Looked at again as each page lands: an end still in view keeps reading. */
  }, [next, more, phase, listScroll.ref]);

  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* The platform's back gesture, now that no corner carries it. */
  useNativeBack(onBack, gesture);
  /* Its bar stands on the keyboard while the search is typed into, as a chat's does. */
  usePageFollowsKeyboard(listScroll.ref);

  /**
   * THE SAVES SHEET'S OWN GROUPS: A MONTH, AND ITS DAYS (2026-12-27).
   *
   * Everything older than a week stood under one label, "Older", which in
   * Korean was "지난 대화": the page's own title, said again 250px under
   * itself. A label must not restate the title. The saves sheet, one press
   * away, groups what is older by month and names each day in it
   * (`ArchiveDays`), so this list says the same words in the same places:
   * a day is `dayWords` ("Fri 25", "25일 (금)"), and where an earlier month
   * begins its name is said once in the thread (`monthWords`). This month
   * is not named: the title is over it and its days need no more.
   *
   * WHAT STAYS A CHAT'S OWN: today and yesterday are said as words, because
   * a chat is looked for by when ("that was yesterday").
   *
   * Built once per render from the rows themselves, so a day with nothing
   * in it never appears.
   */
  const now = Date.now();
  const monthsOf = (rows: readonly ConversationSummary[]) => {
    const today = dayKey(now), yesterday = dayKey(now - 86_400_000), thisMonth = monthKey(now);
    const out: Array<{ key: string; name: string | null; days: Array<{ key: string; label: string; today: boolean; rows: ConversationSummary[] }> }> = [];
    for (const row of rows) {
      const ms = new Date(row.updatedAt).getTime();
      const known = !Number.isNaN(ms);
      const month = known ? monthKey(ms) : "", day = known ? dayKey(ms) : "";
      let section = out[out.length - 1];
      if (!section || section.key !== month) {
        section = { key: month, name: known && month !== thisMonth ? monthWords(ms, now, locale) : null, days: [] };
        out.push(section);
      }
      const last = section.days[section.days.length - 1];
      if (last && last.key === day) last.rows.push(row);
      else section.days.push({
        key: day,
        label: !known ? "" : day === today ? say("worldChatsToday") : day === yesterday ? say("worldChatsYesterday") : dayWords(ms, locale),
        today: day === today,
        rows: [row],
      });
    }
    return out;
  };
  /* The phrase as typed first, then the chats that have its words apart (2026-12-29). */
  const apart = rows.filter((row) => row.foundBy === "words"), exact = apart.length ? rows.filter((row) => row.foundBy !== "words") : rows;
  const groups = [{ how: "phrase", label: null, months: monthsOf(exact) }, { how: "words", label: exact.length ? say("worldSearchAllWords") : null, months: monthsOf(apart) }].filter((group) => group.months.length);

  /* ═══ SEARCH IS A GLYPH UNTIL IT IS ASKED FOR (2026-12-27) ═══ The field
     stood open under the title, the heaviest thing on a page of three rows.
     It is the saves sheet's rule now: a glyph at the end of the title's
     line opens into the field, which takes the line; emptied and left, it
     is the glyph again. NOTHING TO SEARCH, NO SEARCH stands (founder,
     2026-12-06, of an empty list: "like wtf is this"): the glyph is there
     once there is a chat to find, and it earns its place with one chat,
     because it reads inside the chats, not only their first lines. */
  const [finding, setFinding] = useState(false);
  const leftFind = useRef(false);
  useEffect(() => { if (finding) searchField.current?.focus({ preventScroll: true }); }, [finding]);
  const findOpen = finding || Boolean(query);
  /* On a phone the field opens at the foot, by the thumb, and the title keeps its line. */
  const narrow = useMediaQuery("(max-width: 899px)");
  const canFind = findOpen || (phase === "ready" && rows.length > 0);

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
      <DialogSurface {...listScroll} className="waka-over waka-over--chats" focusFirst={false} motion={still ? undefined : "modal"} aria-label={title} modal={false} escapeLeavesAsModal={false} onClose={onBack}>
        {/* ═══ THE TITLE IS THE PAGE'S FIRST LINE (2026-12-27) ═══ It was a
            small grey word centred over a column that starts at the left,
            under which the search field was the loudest thing. It is said
            the way the saves sheet says the month it is in: in ink, at the
            column's own edge, with the search glyph at the other end of its
            line. With the field open the title is still the page's heading
            for a reader. */}
        <header className="chat-list-head">
          <h2 className={`chat-list-title${findOpen && !narrow ? " sr-only" : ""}`}>{title}</h2>
          {!canFind ? null : findOpen ? <div className="waka-over-find">
            <span className="waka-over-find-glyph" aria-hidden="true" />
            <input ref={searchField} className="waka-over-search" type="search" maxLength={200}
              aria-label={say("worldChatsSearch")} placeholder={say("worldChatsSearch")}
              value={query} onChange={event => changeQuery(event.target.value)}
              onBlur={() => { if (!query.trim()) setFinding(false); }}
              onKeyDown={event => {
                // Like inspiration search: Escape closes this field, not
                // the whole history. The next Escape leaves the list.
                if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
                event.preventDefault(); event.stopPropagation();
                leftFind.current = true; changeQuery(""); setFinding(false);
              }} />
            {query ? <button type="button" className="waka-over-find-clear" aria-label={say("worldInspirationsSearchClear")} title={say("worldInspirationsSearchClear")}
              onClick={() => { changeQuery(''); setFinding(true); searchField.current?.focus(); }} /> : null}
          </div> : (
            <button type="button" ref={node => { if (node && leftFind.current && ready) { leftFind.current = false; node.focus({ preventScroll: true }); } }}
              className="waka-days-find-open" aria-label={say("worldChatsSearch")} title={say("worldChatsSearch")} onClick={() => setFinding(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </button>
          )}
        </header>
        {search ? null : above}

        {phase === "loading" ? (
          /* WAITING: the app's three lights where the list will be, as on
             the saves sheet; the words are a reader's. */
          <p className="waka-over-status waka-over-wait" role="status">
            <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="sr-only">{say("worldChatLoading")}</span>
          </p>
        ) : phase === "failed" ? (
          /* A FAILURE WITH A WAY ON. This sentence used to be the whole
             screen, and the only thing that could ever change it was leaving
             and coming back — which is a retry the person has to invent. */
          <p className="waka-over-status waka-over-empty" role="alert">{say("worldChatHistoryFailed")}{" "}
            <button type="button" onClick={() => { setPhase("loading"); setAttempt((n) => n + 1); }}>{say("worldRetry")}</button></p>
        ) : rows.length === 0 && search ? (
          <p className="waka-over-status waka-over-empty"><span role="status">{say("worldChatsNoMatches")}</span>
            <button type="button" onClick={() => openChat(null)}>{say("worldConversationNew")}</button></p>
        ) : rows.length === 0 ? (
          /* the empty list gives its one step (founder, 2026-12-28), as the
             empty saves list does */
          <p className="waka-over-status waka-over-empty"><span className="waka-chats-none">{say("worldChatsEmpty")}</span>
            <button type="button" onClick={() => openChat(null)}>{say("worldConversationNew")}</button></p>
        ) : (
          /* ═══ THE SAME LIST THE ARCHIVE IS ═══════════════════════════
              Founder: "chat and inspirations should have same look and feel
              and workflow and experience."

              The same thread, drawn by the same `ThreadDay`: the day at the
              left, its light on the line, each chat one card
              (`.waka-thread-row`), an earlier month named where it begins
              (`.waka-days-month-mark`). "Every single text and design
              component must earn its place ... consistent across entire
              experience."

              WHAT IS STILL ITS OWN, because a chat is not a save: today and
              yesterday are words, a row says its hour, and a row can be
              erased. */
          <nav aria-label={title}
            onPointerDown={() => {
              pressedAt.current = performance.now();
              pressClosed.current = menuOpen.current || pressedAt.current - closedAt.current < SAME_PRESS_MS;
            }}>
            {search && phase === "ready" && rows.length > 0 ? (
              <p className="sr-only" role="status" aria-live="polite" data-chat-search-count>
                {formatMessage(locale, "worldChatSearchResultCount", { count: rows.length })}
              </p>
            ) : null}
            {groups.map((group) => <Fragment key={group.how}>
            {group.label ? <p className="waka-over-status waka-search-meaning">{group.label}</p> : null}
            {group.months.map((month) => (
              <section key={month.key} className="waka-days-month" aria-label={month.name ?? undefined}>
                {month.name ? <h3 className="waka-days-month-mark">{month.name}</h3> : null}
                <div className="waka-days-thread">
                  {month.days.map((day) => (
                    <ThreadDay key={day.key} label={day.label} count={day.rows.length} today={day.today} level={month.name ? 4 : 3}>
                      {day.rows.map((row) => (
                        <ChatRow key={row.id} id={row.id} locale={locale} lead={lead(row)} rest={rest(row)} clock={clock(row, locale)}
                          going={going === row.id} failed={failed === row.id}
                          onMenu={(open) => {
                            if (menuOpen.current && !open) {
                              closedAt.current = performance.now();
                              if (closedAt.current - pressedAt.current < SAME_PRESS_MS) pressClosed.current = true;
                            }
                            menuOpen.current = open;
                          }}
                          onOpen={() => {
                            if (pressClosed.current) { pressClosed.current = false; return; }
                            openChat(row.id, ready && search ? row.matchPosition : undefined);
                          }}
                          onErase={(li) => erase(row.id, li)} />
                      ))}
                    </ThreadDay>
                  ))}
                </div>
              </section>
            ))}
            </Fragment>)}
            {next ? <div ref={endOfList} className="waka-over-status">{more === "failed"
              ? <button type="button" onClick={() => void further()}>{say("worldRetry")}</button>
              : <span className="chat-thinking-dots" role="status" aria-label={say("worldChatLoading")}><i /><i /><i /></span>}</div> : null}
          </nav>
        )}
        {/* ═══ THE FOOT: THE WAY OUT AND THE DOOR, ON THE BAR'S LINE
            (founder, 2026-12-27: "새 대화도 버튼 좀 쓸데없이 큰 듯") ═══ New
            chat was a pill of two words floating at the centre with the
            "<" 240px to its left. It is home's own Chat now: the same
            raised material, a pill with 10px beside its words, at the end of the bar's line, which is the column's
            right edge; the "<" is at the line's start, the column's left
            edge, where every page keeps it. Its two words stand in it where a
            bare bubble was (2026-12-30, as home's own). */}
        <ChatBar locale={locale} onBack={onBack} className="chat-list-bar"
          /* ONE NEW CHAT ON A PAGE (2026-12-28): with nothing listed the
             page's own word is it, and the round door beside it was the
             same press twice. */
          action={phase === "ready" && rows.length === 0 ? undefined : <button ref={foot} type="button" className="chat-list-new waka-home-bar-round"
            onClick={() => openChat(null)}><span>{say("worldConversationNew")}</span></button>} />
      </DialogSurface>
    </div>
  );
}

/**
 * ONE CHAT: the thread's card, and its ⋯.
 *
 * The card is the whole press and opens the chat. The ⋯ is the row's menu
 * (`useDockMenu`, the keys and the closing an opened save's ⋯ has), and
 * Delete is in it. A finger has no hover, so a row pulled left or held opens
 * the same menu.
 */
function ChatRow({ id, locale, lead, rest, clock, going, failed, onOpen, onErase, onMenu }: {
  id: string;
  locale: SupportedLocale;
  lead: string;
  rest: string;
  clock: string;
  going: boolean;
  failed: boolean;
  onOpen: () => void;
  onErase: (row: HTMLLIElement | null) => void;
  onMenu: (open: boolean) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const item = useRef<HTMLLIElement>(null);
  const menu = useDockMenu(going);
  const told = useRef(onMenu); told.current = onMenu;
  useEffect(() => { told.current(menu.open); return () => { if (menu.open) told.current(false); }; }, [menu.open]);
  const touch = useRef<{ id: number; x: number; y: number; hold: number; moved: boolean } | null>(null);
  /* A pull or a hold ends in a click on the row under the finger: that click
     is the end of the gesture, not a wish to open the chat. */
  const gestured = useRef(false);
  const letGo = () => { if (touch.current) window.clearTimeout(touch.current.hold); touch.current = null; };
  useEffect(() => letGo, []);
  const reach = () => { gestured.current = true; if (!menu.open) menu.buttonProps.onClick(); };
  const down = (event: ReactPointerEvent<HTMLLIElement>) => {
    if (event.pointerType === "mouse" || menu.open) return;
    if (event.target instanceof Element && event.target.closest(".waka-row-more")) return;
    letGo(); gestured.current = false;
    const hold = window.setTimeout(reach, HOLD_MS);
    touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY, hold, moved: false };
  };
  const move = (event: ReactPointerEvent<HTMLLIElement>) => {
    const at = touch.current;
    if (!at || at.id !== event.pointerId) return;
    const dx = event.clientX - at.x, dy = event.clientY - at.y;
    if (Math.abs(dx) > HOLD_SLOP || Math.abs(dy) > HOLD_SLOP) window.clearTimeout(at.hold);
    if (at.moved || Math.abs(dx) < PULL_PX || Math.abs(dy) > Math.abs(dx)) return;
    at.moved = true; gestured.current = true;
    if (dx < 0) reach();
  };
  return (
    <li ref={item} className="waka-rail-item" data-reached={menu.open ? "" : undefined} data-going={going ? "" : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={letGo} onPointerCancel={letGo}>
      <button type="button" className="waka-list-row waka-thread-row" data-chat-row={id} disabled={going} onClick={() => {
        if (gestured.current) { gestured.current = false; return; }
        onOpen();
      }}>
        {/* THE FIRST LINE THAT HAS WORDS IN IT, with the markdown stripped. A
            preview is for recognising which conversation this is, and a
            leading blank line or a stray backtick spends that recognition
            on punctuation. */}
        <span className="waka-list-lead waka-thread-words" lang={textLang(lead)}>
          {lead || say("worldConversationNew")}
        </span>
        {/* A distinct match is useful reading, not part of the timestamp.
            It has its own short line so that a narrow phone can show it. */}
        {rest ? <span className="waka-list-rest" lang={textLang(rest)}>{rest}</span> : null}
        <span className="waka-list-meta">
          <span className="waka-list-date">{clock}</span>
        </span>
      </button>
      <span ref={menu.wrap} className="jar-note-actions waka-row-acts">
        <button {...menu.buttonProps} type="button" className="jar-note-actions-trigger waka-row-more" disabled={going}>
          {say("worldMoreActions")}
        </button>
        {menu.open ? (
          <div {...menu.menuProps} className="waka-add-menu jar-draft-menu" aria-label={say("worldMoreActions")}>
            <button type="button" role="menuitem" className="waka-add-row" data-row-delete=""
              onClick={() => { menu.close(false); onErase(item.current); }}>
              <span>{say("worldDelete")}</span>
            </button>
          </div>
        ) : null}
      </span>
      {/* A failure is said on the row it belongs to. */}
      {failed ? <span className="waka-rail-warn" role="alert">{say("worldDeleteFailed")}</span> : null}
    </li>
  );
}
