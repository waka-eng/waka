/**
 * YOUR INSPIRATIONS — the archive, OVER the world rather than instead of it.
 *
 * THIS WAS A PAGE AND IT IS NOT ANY MORE. Founder: "for your inspirations,
 * after I click on it, I feel like I'm lost how to go back to the previous
 * screen, and I didn't realise clicking on top of mind would leave me there.
 * So maybe for your inspirations, this should just be a modal that you can
 * escape to go back to your top of mind."
 *
 * WHY THE PAGE COULD NOT BE FIXED IN PLACE. Being lost was not a missing
 * back button — a page had been given everything a page can have: an
 * address, a browser Back, a switcher naming the view. The problem was that
 * reaching it UNMOUNTED THE WORLD. Once the world is gone there is nothing
 * to return to, only somewhere else to navigate, and every control that
 * could take you back necessarily reads as a trip rather than a return.
 * "Top of mind" in the switcher was the proof: pressing it did exactly what
 * it said and still felt like being moved, because it was moving you.
 *
 * An overlay cannot have that bug. The world is still mounted and still
 * visible behind the scrim, so leaving is dismissal — Escape, the scrim, the
 * close — and dismissal always lands you exactly where you were, with the
 * camera where you left it. See `ViewOpen` in `lib/view-location`: this is a
 * parameter on the world's address, not an address of its own.
 *
 * IT NAMES ITSELF NOW. As a page it deliberately did not, because the
 * switcher above it printed the view's name and two namers disagreed. An
 * overlay has no switcher above it and the world behind it is showing
 * someone's top of mind, so without a title the archive would be an
 * unlabelled grid floating over an unrelated statement.
 *
 * THE TILE IS UNIFORM WHETHER OR NOT THERE IS A PICTURE. A card is for
 * "discrete, self-contained items — things you could reorder, remove, or
 * interact with independently", which is exactly what one kept thing is. The
 * grid's whole readability comes from the tiles being the same size, so a
 * text-only keep fills the picture's space with its own words rather than
 * collapsing to a shorter card and breaking the rows.
 *
 * NOTHING IS TRUNCATED INTO A LIE. A long keep clips with a fade rather than
 * an ellipsis mid-word, and the full text is one press away on the item
 * itself — the grid is for finding the thing, not for reading it.
 */
import { InspirationRelevanceControl } from "./InspirationRelevanceControl";
import { Fragment, useCallback, useEffect, useRef, useState, useMemo } from "react";

import { DialogSurface } from "./DialogSurface";
import { NotePage } from "./NotePage";
import { SurfaceHeader, useNativeBack, type BackKind } from "./SurfaceHeader";
import { leadPicture, onlyAttachments, SavedPhoto } from "./SavedPhoto";
import { DUR, prefersStillness, scriptEasing } from "../lib/motion";
import { AttachmentPreview } from "./AttachmentPreview";
import { InspirationAttachments } from "./InspirationAttachments";
import { SavedImageWords } from "./ImageWords";
import { NotePicture } from "./NotePicture";
import { downloadOriginal } from "../lib/picture-download";
import { NOTE_ACTIONS_SLOT, NoteTools } from "./NoteTools";
import {
  ApiError,
  deleteInspiration,
  forgetDeletedInspiration,
  listDeletedInspirations,
  restoreInspiration,
  type ApiDeletedInspiration,
  updateInspiration,
} from "../lib/api";
import { attachToNote } from "../lib/attach-to-note";
import { useArchiveRecorderContext } from "../lib/archive-recorder";
import { canKeep, type KeepReadiness } from "../lib/keep-ready";
import { archiveChapter, dateWords } from "../lib/words";
import { ShareSheet, inspirationShareTarget, type ShareTarget } from "./ShareSheet";
/* THE SAME DOOR THE WORLD USES. `loadInspirations` is the archive's own
   reader — it pages, it carries the total the server reports, and it holds
   the invariant that a total is never smaller than what arrived. Reaching
   past it to the HTTP layer would have been a second way to read one thing,
   with its own pagination and its own idea of what the archive holds. */
import { loadInspiration, loadInspirations, type Inspiration } from "../lib/data";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { dictationAvailable, useDictation } from "../lib/use-dictation";
import { ListeningView } from "./ListeningView";
import { inspectInspirationPhoto } from "../lib/inspiration-photo";
import { inspectAttachmentFile } from "../lib/api/file-accept";
import { inspirationPreview } from "../lib/inspiration-preview";
import { readNoteEdit, writeNoteEdit, clearNoteEdit } from "../lib/note-edit-drafts";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { finishInspirationDelete, readAfterInspirationDeletes, trackInspirationDelete } from '../lib/pending-inspiration-deletes';
import { wordsCanStand } from "../lib/note-words";
import { useListFilters, useListScroll, type ListViewState } from '../lib/list-view-state';
import { useArchiveSearch } from '../lib/use-archive-search';
import { textLang } from "../lib/text-lang";

type Phase = "loading" | "ready" | "failed";
/** How long a note's full-text read may take before it is a failed read. */
const NOTE_READ_LIMIT_MS = 20_000;

/* How long a delete waits for Undo before the server hears about it. Long
   enough to read "Deleted." and reach the word beside it; short enough that
   it is the moment just after the press and not a pending state. */
const UNDO_MS = 6000;
/** How long "Couldn't download the picture." stays in the bar. */
const DOWNLOAD_SAID_MS = 5000;

/** How long a sheet takes to drop back down; `claims.css` `waka-sheet-down` matches. */
/* The drop is `material.css`'s `waka-sheet-drop`, `--dur-close` long; the
   sheet leaves when it ends, and this is only the fallback if no end comes
   (a tab in the background, an engine that skips it). */
const SHEET_DROP_MS = DUR.close + 120;
/* Likewise the rise (`waka-sheet-rise`, `--dur-glide`). */
const SHEET_RISE_MS = DUR.glide + 120;
/* And the reduced-motion fade it leaves on instead (`--dur-fade`). */
const SHEET_FADE_MS = DUR.fade + 120;

/** Where the sheet is right now, mid-rise or at rest, held inline so taking
    its animation off does not move it. Returns the offset in px. */
function heldAt(node: HTMLElement): number {
  const now = typeof getComputedStyle === "function" ? getComputedStyle(node).translate : "";
  const raw = now && now !== "none" ? now.split(/\s+/)[1] ?? "0" : "0";
  /* `translate` keeps a percentage as a percentage (the rise starts 30%
     below), and a percentage of `translate` is of the sheet's own height. */
  const y = raw.endsWith("%") ? (Number.parseFloat(raw) || 0) / 100 * node.offsetHeight : Number.parseFloat(raw) || 0;
  node.style.translate = y ? `0 ${y}px` : "";
  return y;
}

/** Back to its mark from wherever it was let go, on the float. */
function settleBack(node: HTMLElement) {
  const from = node.style.translate;
  node.style.translate = "";
  if (!from || prefersStillness() || typeof node.animate !== "function") return;
  node.animate([{ translate: from }, { translate: "0 0" }], { duration: DUR.close, easing: scriptEasing("float") });
}
/** How far the sheet's grabber is dragged down before it closes. */
const SHEET_DRAG_CLOSE_PX = 80;

export function SavesOverlay({ canReview, onRelevanceChanged, onArchiveChanged, locale, profileId, scope = null, ownerName, title, focus, onClearFocus, onNoteOpen, onBack, backKind = "close", gesture = null, note: noteAddress, onNoteAddress, viewState, topRequest, sheet = false }: {
  canReview?:boolean; onRelevanceChanged?:()=>void;
  /** The server has confirmed a change to the live archive. */
  onArchiveChanged?: () => void;
  /** "New note", the header's right word, as Past chats has New chat
      (founder, 2026-11-10). Absent where nothing may be written. */
  /** Pulled up from home's handle: rises over home above the home bar and
      drops back down on close (see `savesAsSheet` in `Home.tsx`). */
  sheet?: boolean;
  topRequest?: number;
  viewState?: ListViewState;
  /**
   * WHICH NOTE THE ADDRESS SAYS IS OPEN (`?open=saves&note=<id>`), when the
   * caller gives the note an address. The address leads: a row press asks
   * for it (`onNoteAddress('open', id)`), Back and Forward change it, a cold
   * link or a reload arrives with it — and this surface opens or lets go of
   * the note to agree. Letting go on screen (the return press, a delete, an
   * unchanged close) asks for the address back (`'close'`); an address naming
   * a note this archive does not hold is dropped (`'missing'`). Leaving the
   * address is what commits the words — the caller's `commitOpenNote`, the
   * same exit every other way out takes.
   */
  scope?: ProfileStorageScope | null;
  ownerName?: string;
  note?: string | null;
  onNoteAddress?: (change: 'open' | 'close' | 'missing', id: string) => void;
  locale: SupportedLocale;
  /** Whose archive. The caller already knows whose world is on screen; this
      surface should never work it out a second way and risk disagreeing. */
  profileId?: string | null;
  /** Named by the caller, because only the caller knows whether the world
      behind is yours or your agent's. */
  title: string;
  /**
   * WHETHER A NOTE IS OPEN IN HERE, AND HOW TO LEAVE IT.
   *
   * Founder, of an opened saved inspiration: "the bottom bar should also
   * change." It transforms while a NEW note is being written — the plus
   * becomes record and photo — and an opened saved note is the same page,
   * so it has to do the same thing.
   *
   * IT HANDS UP A CLOSER, NOT THE NOTE. Two things need it. The dock swaps
   * its middle slot while this is non-null, and — since the chevron went
   * (founder: "I can just go to all the inspirations using the bottom
   * panel") — pressing Inspirations in the bar IS the way back out of an
   * open note, so the bar has to be able to close one.
   *
   * AND CLOSING IS NOT `setOpen(null)`. It is `leaveNote`, which commits
   * what was typed on the way out — the autosave this page is built around.
   * Handing up a boolean and letting the world clear its own flag would
   * have been the version of this that silently discards edits.
   *
   * WHAT IS NOT HANDED UP is which note, or its words, or anything else the
   * world could form a second opinion with.
   */
  onNoteOpen?: (close: (() => void) | null) => void;
  /**
   * WHOSE ARCHIVE THIS COULD BE INSTEAD — asked in the corner, not here.
   *
   * Founder: "From the inspirations modal, it should always let the user
   * switch between your inspirations and your agent's inspirations as well.
   * And if the user changes it in the modal, then the page behind it should
   * also change."
   *
   * The second sentence is the design and it is unchanged: switching moves
   * the world and this surface together. What went is this surface's OWN
   * pair of buttons. `ME / MY AGENT` already stands in the top-left corner
   * of every screen in the product doing the identical thing, so the two of
   * them were one act offered twice in two registers — and this overlay's
   * own left edge was cutting the corner one in half, so it read "MY AGE".
   * One control, uncut, on every surface rather than on one of four.
   */
  /**
   * WHICH SAVES THIS CLAIM WAS READ FROM, when you arrived by asking.
   *
   * Founder: "how do we help the user deep dive into what inspirations led
   * to this top of mind?" — and, of a chat for it, "I feel like somehow
   * taking to the chat is the best but I don't know."
   *
   * The interpretive half went to a chat, which is right for "that's not
   * quite me". This is the other half, and it is the half a chat is wrong
   * for: WHICH saves a claim came from is a FACT, known exactly, sitting in
   * `claim.from`. A generated sentence about it can paraphrase or name the
   * wrong one, and the product's whole proposition is that its account of
   * you is checkable. It is also prose — you cannot open the four things
   * from a paragraph.
   *
   * So it is the archive, filtered. No new surface: this list already
   * scrolls, already groups by chapter, already opens a row into the whole
   * note. You land somewhere you know, holding exactly what made the
   * sentence.
   */
  focus?: { label: string; ids: readonly string[] } | null;
  onClearFocus?: () => void;
  /** THE "<" AND ESCAPE, ONE HANDLER (nav system R3): on the list it closes
      to home, or goes back to the chat it was opened from; on an open note
      it goes back to the list. */
  onBack: () => void;
  /** What the list's "<" does; an open note's is always Back. */
  backKind?: BackKind;
  /** The page's address, for the native back gestures. */
  gesture?: string | null;
}): JSX.Element {
  const say = useCallback((key: Parameters<typeof t>[1]) => t(locale, key), [locale]);
  /* A SHEET GOES BACK DOWN THE WAY IT CAME UP: its "<" and Escape drop it
     (`waka-sheet-drop`, ending on its `animationend`) and only then leave. Under reduced
     motion, or with no layout to animate, it leaves at once. */
  const sheetPage = useRef<HTMLDivElement>(null);
  /* The drop's timer is cleared if the sheet goes some other way first, and
     it calls the `onBack` of the moment it fires, never one captured before
     (code review, 2026-11-12: a press on the bar under a falling sheet). */
  const onBackNow = useRef(onBack); onBackNow.current = onBack;
  const dropTimer = useRef(0);
  const dragFrom = useRef<number | null>(null);
  /* IT RISES ONCE (founder, 2026-11-27: coming back from an inspiration, the
     list "animate[d] again bottom to top ... super motion sickness"). After
     its first rise the sheet comes back in place. */
  /* One piece of state, read by the guard below and by the class: risen
     when its rise has ENDED, not before (marking it early took the float
     off mid-way; code review, 2026-11-29). */
  const [risen, setRisen] = useState(false);
  const markRisen = useCallback(() => setRisen(true), []);
  useEffect(() => {
    if (!sheet || risen) return undefined;
    const node = sheetPage.current;
    const ended = (event: AnimationEvent) => { if (event.target === node && event.animationName === "waka-sheet-rise") markRisen(); };
    node?.addEventListener("animationend", ended);
    const id = window.setTimeout(markRisen, SHEET_RISE_MS);
    return () => { window.clearTimeout(id); node?.removeEventListener("animationend", ended); };
  }, [sheet, risen, markRisen]);
  /* Where the sheet was when the grabber was taken: mid-rise it is still
     below its mark, and the drag starts from there rather than jumping. */
  const dragBase = useRef(0);
  const dragMoved = useRef(false);
  useEffect(() => () => window.clearTimeout(dropTimer.current), []);
  const backOut = useCallback(() => {
    const node = sheetPage.current;
    if (!sheet || !node || typeof node.getAnimations !== "function") { onBackNow.current(); return; }
    if (node.dataset.leaving) return;
    node.dataset.leaving = "1";
    /* Under reduced motion it does not fall: it fades where it stands
       (`waka-soft-out`, `--dur-fade`), and leaves when that ends. */
    const still = prefersStillness();
    const outName = still ? "waka-soft-out" : "waka-sheet-drop";
    /* Leaves when the drop has ended, so it never vanishes mid-fall. */
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      window.clearTimeout(dropTimer.current);
      node.removeEventListener("animationend", ended);
      onBackNow.current();
    };
    const ended = (event: AnimationEvent) => { if (event.target === node && event.animationName === outName) leave(); };
    node.addEventListener("animationend", ended);
    dropTimer.current = window.setTimeout(leave, still ? SHEET_FADE_MS : SHEET_DROP_MS);
  }, [sheet]);
  /* THE ARCHIVE'S RECORDER, OWNED BY THE CALLER (L12), read from the
     provider `Home` mounts around its world (`ArchiveRecorderProvider`). It
     outlives this surface, so a clip still finishing when the archive closes
     or remounts is attached to the note it was made on, and a failure is
     reported by `Home`. This surface only shows it and presses it. */
  const recorder = useArchiveRecorderContext();
  /* Scoped to whose archive this is: being new to your own is not being new
     to your agent's. */
  const [rows, setRows] = useState<Inspiration[]>([]);
  const [archiveCursor, setArchiveCursor] = useState<string | undefined>();
  const [archiveCategories, setArchiveCategories] = useState<string[]>([]);
  const [archiveMoreBusy, setArchiveMoreBusy] = useState(false), [archiveMoreFailed, setArchiveMoreFailed] = useState(false);
  const archiveRequest = useRef<AbortController | null>(null), archivePaging = useRef(false);
  const [addressError, setAddressError] = useState(false), [addressAttempt, setAddressAttempt] = useState(0);
  const { query, setQuery, category, setCategory, onShelf, setOnShelf, memory, clearFilters } = useListFilters(viewState);
  const [hiddenSearchIds, setHiddenSearchIds] = useState(() => new Set<string>());
  const showSearchId = (id: string) => setHiddenSearchIds(previous => { const next = new Set(previous); next.delete(id); return next; });
  /* THE FIELD ITSELF, so the clear control can hand focus back to it.
     The reference library's text-input component anatomy defines the clear as the thing that "resets
     the value AND RETURNS FOCUS TO THE INPUT" — without the ref, pressing it
     would empty the field and leave the caret nowhere, so the next search
     costs a click the person should not have had to make. A ref rather than
     `autoFocus` or a `document.querySelector`: this surface can hold a second
     field once a note is open, and a lookup by selector would be a second way
     to name a thing we already have a handle on. */
  const field = useRef<HTMLInputElement | null>(null);
  /**
   * WHICH CATEGORY IS BEING LOOKED AT, with `null` meaning all of them.
   *
   * Founder: "for the inspirations that I saved, I want to add tabs. So it's
   * like all and then we create categories based on the inspirations."
   *
   * BASED ON THEM, NOT IMPOSED ON THEM. There is no folder to file a keep
   * into and no tag to remember to apply — saving must cost nothing, and a
   * taxonomy you maintain is a cost paid at exactly the moment the product
   * promises not to charge one. The category is read off what was saved,
   * the same way a claim is.
   *
   * THE ROW ONLY APPEARS WHEN IT DIVIDES SOMETHING. One tab is not a choice,
   * and two tabs where one holds everything is a control that looks like it
   * does something and does not. See `categories` below.
   */
  /* HOW MUCH IS BEHIND THIS DOOR. The archive's size was announced on the
     menu row that used to lead here; it is a fact about this page, so it
     moved onto it when the row stopped carrying one. `total` is what the
     archive holds, which is not the same as how many arrived — an older
     server omits it, and then the length of what came is the best there is. */
  const [total, setTotal] = useState<number | null>(null);
  /* THE WORDS BEING WRITTEN, which is every word on the open note — there is
     no "editing" flag any more because there is no mode to be in. `draft` is
     seeded when a note opens and written back when it closes. */
  const [draft, setDraft] = useState("");
  const editRevision = useRef<string | null>(null);
  const [editUnavailable, setEditUnavailable] = useState(false);
  const [editConflict, setEditConflict] = useState(false);
  const clearEdit = useCallback((id: string, revision: string | null) => {
    try { clearNoteEdit(scope, id, revision); } catch { /* keep recovery if cleanup fails */ }
  }, [scope]);
  useEffect(() => {
    if (!editUnavailable) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editUnavailable]);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [open, setOpen] = useState<Inspiration | null>(null);
  /* A sheet with no header still answers the system's back (Android's back,
     iOS's edge swipe), as its header did (audit, 2026-11-26). */
  useNativeBack(backOut, sheet && !open && !focus ? gesture : null);
  /* ═══ THE WORDS AS STORED, READ IN FULL BEFORE ANY OF THEM CAN BE WRITTEN ══
     P0, 2026-10-17: editing a long save from this list destroyed the rest of
     it. A row here is a LIST row — `textPreview` is cut at 220 characters on
     the server and ends in "…", and for a save with no words it is an
     attachment label ("Photo", a link's title) instead. The note used to seed
     its editor with that preview and PATCH it back on Save or on the way
     out, so typing one word into a 1,000-character save stored 220
     characters of it plus the word, and typing into a photo-only save stored
     "Photo" as its text.

     SO THE EDITOR IS SEEDED FROM THE DETAIL READ, and from nothing else.
     `stored.text` is `null` while it is in flight and after it fails; every
     write path below refuses to run until it is a string, and compares the
     draft against IT rather than against the preview. A failed read keeps
     the note read-only with Try again in the bar — never a save from what
     the list happened to show. */
  const [stored, setStored] = useState<{ id: string; text: string | null; failed: boolean } | null>(null);
  /* ONE PATH FOR NEW WORDS ON AN OPEN NOTE, typed or spoken: the draft, the
     failure line cleared, and the device copy that survives a reload. */
  const editOpenNote = (text: string) => {
    setDraft(text); setSaveFailed(false);
    if (!open) return;
    try {
      const saved = text.trim() === stored?.text?.trim()
        ? (clearNoteEdit(scope, open.id, editRevision.current), null)
        : writeNoteEdit(scope, open.id, stored?.text ?? '', text, editRevision.current);
      editRevision.current = saved?.revision ?? null;
      setEditUnavailable(false);
    } catch { setEditUnavailable(true); }
  };
  const draftNow = useRef(draft); draftNow.current = draft;
  const editNow = useRef(editOpenNote); editNow.current = editOpenNote;
  /* THE MIC WRITES INTO THE NOTE, as it does on the notepad and in a chat. */
  const dictation = useDictation(() => draftNow.current, (text) => editNow.current(text), locale);
  const abortDictation = dictation.abort;
  /* A NOTE THAT CLOSES TAKES ITS MICROPHONE WITH IT, by `abort` and not
     `stop` (review, 2026-11-09): stop asks the engine for one more final,
     which landed in the next note opened. The words already heard are in
     the draft, which is what leaving the note commits. */
  useEffect(() => () => abortDictation(), [open?.id, abortDictation]);
  const reading = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  /* ═══ DELETE AT ONCE, UNDO FOR A MOMENT, THE SHELF FOR A MONTH ═══════════
     Founder: "just delete when user clicks on this, but give option to undo
     it. also create option to see all deleted inspirations in the
     inspirations list."

     ONE PRESS DELETES FROM THE PAGE. The note leaves the list at once and
     the server is told only after `UNDO_MS`, so Undo is a local act that
     cannot race a write — no reading is unlearned and relearned for a
     press that was taken back. Leaving the page commits early: a pending
     delete never outlives the surface that can still undo it.

     AFTER THAT, THE SHELF. What the server deleted stays on
     `/inspirations/deleted` for a month (`db/schema-deleted.ts`), which is
     the "Deleted" tab below the search — the same list, the same rows. */
  const [restored, setRestored] = useState<string | null>(null);
  const [restoredOpenFailed, setRestoredOpenFailed] = useState(false);
  const [openingRestored, setOpeningRestored] = useState(false);
  const [shelf, setShelf] = useState<ApiDeletedInspiration[]>([]);
  const [shelfLoaded, setShelfLoaded] = useState(false);
  const searching = Boolean(query.trim() || category) && !(onShelf && (!shelfLoaded || shelf.length > 0)) && !focus;
  const search = useArchiveSearch(profileId, searching ? query.trim() : null, category, memory);
  const refreshSearch = search.refresh;
  const listScroll = useListScroll(memory, (searching ? search.phase === 'ready' : phase === 'ready') && !open && !noteAddress && (!onShelf || shelfLoaded), JSON.stringify([query, category, onShelf]), topRequest);
  const [forgetting, setForgetting] = useState<string | null>(null);
  const [shelfLoadFailed, setShelfLoadFailed] = useState(false);
  const [shelfBusy, setShelfBusy] = useState(false);
  const shelfRequest = useRef(0), shelfAction = useRef(false);
  const [shelfFailed, setShelfFailed] = useState(false);
  const [undoable, setUndoable] = useState<Inspiration | null>(null);
  /* WHERE FOCUS GOES WHEN A DELETE TAKES THE NOTE AWAY. The press that
     deleted it (the bar's trash, or the ⋯ menu's row) unmounts with the
     note, and focus fell to the page; the Undo line is the next thing a
     keyboard user needs, so a delete made on the note hands it focus — once,
     on that delete, and not on any other way the line appears. */
  const focusUndoNext = useRef(false);
  /* An immediate delete (an agent's archive, which has no Undo) hands focus
     to the list it returns to — its first row, or the search field. */
  const focusListNext = useRef(false);
  /* Armed delete on an archive with no shelf — see `onErase` below. */
  const [eraseFailed, setEraseFailed] = useState(false);
  const pendingErase = useRef<{ row: Inspiration; at: number; timer: number } | null>(null);
  const [shareOf, setShareOf] = useState<ShareTarget | null>(null);
  const mounted = useRef(true);
  /**
   * THE SAVE RULE'S ANSWER FOR THIS PAGE, HELD WHERE THE PRESS CAN REACH IT.
   *
   * `keepOpenNote` is declared above the recorder it has to ask about —
   * `recording` cannot exist until `attach` does, and `attach` is the
   * recorder's destination — so the readiness literal is built further down,
   * during render, and parked here. Exactly the seam `Home` uses for the
   * notepad (`keepReadinessRef`), for the same reason and with the same
   * guarantee: a ref assigned during render is assigned before any event of
   * that render can fire, so the press and the button read ONE object.
   *
   * `null` UNTIL THE FIRST RENDER FINISHES, rather than an eighth-field
   * literal meaning "nothing to keep". A second `KeepReadiness` literal in
   * this file — even a neutral one nobody reads — is the shape of the defect
   * this change removes, and `keepOpenNote` has to check `open` anyway.
   */
  const keepReady = useRef<KeepReadiness | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      archiveRequest.current?.abort();
    };
  }, []);

  const load = useCallback(async (refreshMatches = true) => {
    archiveRequest.current?.abort();
    const controller = new AbortController(); archiveRequest.current = controller;
    archivePaging.current = false; setArchiveMoreBusy(false); setArchiveMoreFailed(false);
    setPhase("loading");
    try {
      const { field, reconciled } = await readAfterInspirationDeletes(scope, async () => {
        if (focus) return loadInspirations(profileId ?? undefined, { signal: controller.signal });
        const first = await loadInspirations(profileId ?? undefined, { signal: controller.signal, page: { limit: 50 } });
        const combined = [...first.inspirations].reverse();
        let cursor = first.nextCursor, pages = 1;
        while (cursor && pages < (memory.archivePages ?? 1)) {
          const next = await loadInspirations(profileId ?? undefined, { signal: controller.signal, page: { limit: 50, cursor } });
          combined.push(...[...next.inspirations].reverse()); pages += 1;
          cursor = next.nextCursor === cursor ? undefined : next.nextCursor;
        }
        if (!controller.signal.aborted) memory.archivePages = pages;
        return { ...first, inspirations: [...new Map(combined.map(row => [row.id, row])).values()].reverse(), nextCursor: cursor };
      }, () => mounted.current && !controller.signal.aborted, !focus);
      if (!mounted.current || controller.signal.aborted) return [];
      setArchiveCursor(field.nextCursor); setArchiveCategories(field.categories ?? []);
      /* Newest first here: a grid is read from the top left, and the archive's
         own order is oldest first because the ground lays them down that way. */
      /* A delete still waiting on Undo is not back just because the list
         was read again: the server has not heard of it yet. */
      const waiting = pendingErase.current?.row.id;
      setRows([...field.inspirations].reverse().filter((row) => row.id !== waiting));
      /* NEVER A NUMBER SMALLER THAN WHAT IS ON SCREEN. A stale or wrong total
         coming back below the count of cards would print "4 of 2" — the page
         contradicting itself in one line, which is worse than saying nothing.
         `loadInspirations` already holds this; holding it here too means the
         page cannot be made to lie by a reader that stops holding it. */
      setTotal(Math.max(field.total, field.inspirations.length) - (waiting && field.inspirations.some((row) => row.id === waiting) ? 1 : 0));
      setPhase("ready");
      if (refreshMatches) refreshSearch();
      // The first shelf read may have raced the same keepalive delete.
      if (reconciled) void loadShelfAfterDelete.current();
      /* RETURNED, SO A CALLER CAN RE-POINT AT A ROW IT WAS HOLDING. `open`
         is a snapshot of one row taken when it was pressed; a reload
         replaces `rows` and leaves that snapshot stale, which is how the
         first attachment uploaded correctly and then did not appear — the
         note on screen was the row as it had been a second earlier. */
      return field.inspirations;
    } catch {
      if (!mounted.current || controller.signal.aborted) return [];
      setPhase("failed");
    }
    return [];
  }, [profileId, scope?.accountId, scope?.profileId, refreshSearch, memory, focus]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const moreArchive = async () => {
    if (!archiveCursor || archivePaging.current || phase !== 'ready') return;
    const controller = archiveRequest.current;
    archivePaging.current = true; setArchiveMoreBusy(true); setArchiveMoreFailed(false);
    try {
      const { field } = await readAfterInspirationDeletes(scope,
        () => loadInspirations(profileId ?? undefined, { signal: controller?.signal, page: { limit: 50, cursor: archiveCursor } }),
        () => mounted.current && !controller?.signal.aborted, true);
      if (!mounted.current || controller?.signal.aborted) return;
      setRows(all => [...new Map([...all, ...[...field.inspirations].reverse()].filter(row => row.id !== pendingErase.current?.row.id).map(row => [row.id, row])).values()]);
      setArchiveCursor(field.nextCursor === archiveCursor ? undefined : field.nextCursor);
      memory.archivePages = (memory.archivePages ?? 1) + 1;
    } catch { if (mounted.current && !controller?.signal.aborted) setArchiveMoreFailed(true); }
    finally { if (archiveRequest.current === controller) { archivePaging.current = false; setArchiveMoreBusy(false); } }
  };

  const loadShelf = useCallback(async () => {
    const request = ++shelfRequest.current;
    try {
      const deleted = await listDeletedInspirations(profileId ? { profile: profileId } : {});
      if (mounted.current && request === shelfRequest.current) { setShelf(deleted); setShelfLoadFailed(false); }
    } catch {
      if (mounted.current && request === shelfRequest.current) setShelfLoadFailed(true);
    } finally {
      if (mounted.current && request === shelfRequest.current) setShelfLoaded(true);
    }
  }, [profileId]);
  const loadShelfAfterDelete = useRef(loadShelf);
  loadShelfAfterDelete.current = loadShelf;
  useEffect(() => { setShelf([]); void loadShelf(); return () => { shelfRequest.current += 1; }; }, [loadShelf]);

  const forgetNote = recorder.forget, unforgetNote = recorder.unforget, markDeleting = recorder.setDeleting;
  /* A DELETE BEGINS: no clip is sent to the note until it is undone,
     refused or sent, and its lines say it was deleted (review, 2026-10-22). */
  const beginDelete = useCallback((id: string) => {
    markDeleting(id, profileId ?? null, true);
    forgetNote(id, profileId ?? null);
  }, [forgetNote, markDeleting, profileId]);
  const commitErase = useCallback((pending: { row: Inspiration; at: number }, leaving = false) => {
    beginDelete(pending.row.id);
    trackInspirationDelete(scope, pending.row.id);
    /* On an agent's archive the delete names the agent's profile; the
       request outlives the tab when it is sent as the page goes. */
    void deleteInspiration(pending.row.id, { ...(profileId ? { profile: profileId } : {}), ...(leaving ? { keepalive: true } : {}) })
      // The clip can land again once this profile restores its inspiration.
      .then(() => {
        finishInspirationDelete(scope, pending.row.id);
        markDeleting(pending.row.id, profileId ?? null, false);
        onArchiveChanged?.();
        refreshSearch();
        return loadShelf();
      })
      .catch(() => {
        finishInspirationDelete(scope, pending.row.id);
        /* refused: the note is still there, and so are its clips' chances */
        markDeleting(pending.row.id, profileId ?? null, false);
        unforgetNote(pending.row.id, profileId ?? null);
        if (!mounted.current) return;
        showSearchId(pending.row.id); refreshSearch();
        setRows((all) => all.some((row) => row.id === pending.row.id) ? all
          : [...all.slice(0, pending.at), pending.row, ...all.slice(pending.at)]);
        setTotal((count) => count === null ? count : count + 1);
        setEraseFailed(true);
      });
  }, [beginDelete, loadShelf, markDeleting, onArchiveChanged, profileId, scope?.accountId, scope?.profileId, unforgetNote]);

  const flushErase = useCallback((leaving = false) => {
    const pending = pendingErase.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingErase.current = null;
    /* The moment for Undo is over once the delete is sent. */
    if (mounted.current) setUndoable(null);
    commitErase(pending, leaving);
  }, [commitErase]);
  /* Leaving the page is leaving the undo: commit what was pending — when the
     surface closes, and when the tab itself goes (a refresh inside the six
     seconds used to bring the note back). */
  /* Flushed on the archive's REAL unmount only — the latest `flushErase`,
     through a ref, from an effect that never re-runs. */
  const flushNow = useRef(flushErase);
  flushNow.current = flushErase;
  useEffect(() => () => flushNow.current(), []);
  useEffect(() => {
    const leave = () => flushErase(true);
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [flushErase]);

  const eraseOpen = useCallback((row: Inspiration) => {
    flushErase();
    const at = Math.max(0, rows.findIndex((item) => item.id === row.id));
    setRows((all) => all.filter((item) => item.id !== row.id));
    setHiddenSearchIds(previous => new Set(previous).add(row.id));
    setTotal((count) => count === null ? count : Math.max(0, count - 1));
    setOpen(null);
    setEraseFailed(false);
    const timer = window.setTimeout(() => {
      if (mounted.current) setUndoable(null);
      flushErase();
    }, UNDO_MS);
    beginDelete(row.id);
    pendingErase.current = { row, at, timer };
    focusUndoNext.current = true;
    setUndoable(row);
  }, [beginDelete, flushErase, rows]);

  const bringBack = useCallback(async (item: ApiDeletedInspiration) => {
    if (shelfAction.current) return;
    shelfAction.current = true; setShelfBusy(true);
    setShelfFailed(false);
    try {
      await restoreInspiration(item.id, profileId ? { profile: profileId } : {});
      onArchiveChanged?.();
      /* back from the shelf under the same id: its clips can land again */
      unforgetNote(item.id, profileId ?? null);
      if (!mounted.current) return;
      setShelf((all) => all.filter((row) => row.id !== item.id));
      showSearchId(item.id);
      setRestored(item.id); setRestoredOpenFailed(false);
      void load();
    } catch {
      if (mounted.current) setShelfFailed(true);
    } finally { shelfAction.current = false; if (mounted.current) setShelfBusy(false); }
  }, [load, onArchiveChanged, profileId, unforgetNote]);

  const dropNote = recorder.drop;
  const forget = useCallback(async (item: ApiDeletedInspiration) => {
    if (forgetting !== item.id) { setForgetting(item.id); return; }
    if (shelfAction.current) return;
    shelfAction.current = true; setShelfBusy(true);
    setForgetting(null);
    setShelfFailed(false);
    try {
      await forgetDeletedInspiration(item.id, profileId ? { profile: profileId } : {});
      /* gone for good: now, and only now, its clips cannot be kept */
      dropNote(item.id, profileId ?? null);
      if (mounted.current) setShelf((all) => all.filter((row) => row.id !== item.id));
    } catch {
      if (mounted.current) setShelfFailed(true);
    } finally { shelfAction.current = false; if (mounted.current) setShelfBusy(false); }
  }, [dropNote, forgetting, profileId]);

  /**
   * LEAVING THE NOTE IS WHAT SAVES IT.
   *
   * Founder: "just let the user edit it directly and then just going back
   * saves it automatically like Apple Notes does."
   *
   * NOT ON A TIMER, and that is the whole of why this is honest. A
   * keystroke-debounced write puts a round trip behind every pause in
   * somebody's thinking, and then it has to SAY so — a spinner, a "saved"
   * receipt — which is more chrome than the Save button it replaced. The
   * chevron is a moment a person chose; committing there needs no
   * announcement because the act already has one.
   *
   * A FAILED WRITE DOES NOT LET GO. The note stays open with the words
   * still in it and says what happened, because the alternative is closing
   * a surface and silently discarding what somebody just wrote — which is
   * the one thing this product is for.
   *
   * Unchanged words close immediately: there is nothing to send, and a
   * round trip to write what is already there would make reading a note
   * cost the same as editing one.
   */
  /* AND THE WAY OUT IS NOT THE SAVE RULE'S SUBJECT — said here because the
     next reader will wonder why `keepOpenNote` below asks `canKeep` and this
     does not. This is a DOOR that happens to commit on its way through, and
     `keep-ready.ts` answers one question: may this press write. A door that
     refused to open because a recording was running would trap somebody on a
     note to make a point about tidiness, and the clip is attached by the
     recorder itself either way. What the two DO share is the trimmed
     comparison, for the same reason: unchanged words close the note instead
     of writing it. */
  const leaveNote = useCallback(async () => {
    const note = open;
    const words = draft.trim();
    if (!note || saving) return;
    if (editConflict) { setOpen(null); return; }
    /* Not read yet (or the read failed): nothing typed can have reached the
       draft, and the preview is not the note — so leaving writes nothing. */
    const base = stored && stored.id === note.id ? stored.text : null;
    /* CLEARED WORDS ARE AN EDIT ONCE THE WHOLE TEXT IS HERE — when the note
       still holds an attachment, which is the create rule: a save may have
       no words beside a photo or a file. A note that would end with neither
       is not written (the server refuses it too); its stored words stay, and
       the page said so while it was empty (`placeholder` below). */
    if (base === null || words === base.trim() || !wordsCanStand(words, note.attachments.length)) { setOpen(null); return; }
    const revision = editRevision.current;
    setSaving(true);
    setSaveFailed(false);
    try {
      await updateInspiration(note.id, { text: words }, profileId ? { profile: profileId } : {});
      clearEdit(note.id, revision);
      editRevision.current = null;
      if (!mounted.current) return;
      /* The list holds what the page loaded, so it has to agree without a
         refetch — otherwise going back reveals the old first line. */
      setRows((all) => all.map((row) => (row.id === note.id ? { ...row, preview: inspirationPreview(words, row.attachments) } : row)));
      refreshSearch();
      setOpen(null);
    } catch {
      if (mounted.current) setSaveFailed(true);
    } finally {
      if (mounted.current) setSaving(false);
    }
  }, [draft, open, saving, stored, profileId, editConflict, clearEdit]);

  /**
   * ═══ AND NOW THERE IS A SAVE TO PRESS, WITH THE NET STILL UNDER IT ═════
   *
   * Founder: "this button should appear when I'm editing old inspirations as
   * well. So when I'm looking at past saved inspirations, as soon as I start
   * typing, then that save button should be enabled."
   *
   * THE AUTOSAVE STAYS, AND IS NOT WHAT THIS REPLACES. `leaveNote` above is
   * still what the chevron and the dock's other exits call, and the long
   * note there is still right about why it fires on the way OUT rather than
   * on a timer. What it was wrong about is the sentence "there is nothing
   * for a button to disambiguate". There is one thing, and it is the only
   * thing a person actually wants to know while editing something they wrote
   * months ago: HAS IT TAKEN. An autosave that is correct and silent is
   * indistinguishable, from the chair, from an edit that is about to be
   * lost — and this is a product whose whole claim is that its account of
   * you is checkable. A control that brightens when there is an unsaved
   * change answers that without a spinner, a receipt or a timer.
   *
   * SO ITS DISABLED STATE IS THE RECEIPT. This writes and then re-points
   * `open` at the words it just stored, which makes `draft` equal
   * `open.preview` again, which dims the button. Nothing has to say "saved":
   * the control that was lit is not lit any more, and that is the same
   * single channel — light — the rest of this product reports with. It is
   * also why this does NOT close the note. Closing would make Save a second
   * way out standing beside the chevron, which is the "Save / Save as draft"
   * pair the founder already rejected once ("this is so confusing"); staying
   * put makes it a statement about the words instead of a door.
   *
   * THE SAME PREDICATE THE WRITE USES, and it is now `keep-ready.ts`'s. The
   * obvious enablement test is `draft !== open.preview`, and it is subtly
   * wrong: trailing whitespace makes those differ while the write below trims
   * and returns early, so a single typed space would light the button and
   * pressing it would do nothing. That exact failure — a control that looks
   * pressable and silently refuses — is the one `whyNoSend` was written for
   * on the chat composer and `keep-ready.ts` for the notepad.
   *
   * SO THIS GUARD IS `canKeep`, NOT A RE-TYPED COPY OF IT. It used to read
   * `saving || !words || words === note.preview`, which is three of the
   * eight fields that function asks about, written out here — the fourth
   * copy of a rule whose own file header spends thirty lines on the three
   * that came before it, and the one copy that sat on the page the founder
   * said must be the same page: "make sure that when I'm entering from create
   * new inspiration or my past inspiration, it's using the exact same
   * component." See `keepReady` below for which inputs this page answers
   * differently and why.
   *
   * IT DOES NOT RE-ASK WITH FRESHER FIELDS, which is the one way this
   * differs from `keepIt` in `Home`. There the press re-reads the draft
   * STORE, because a background flush or another tab can move it under the
   * last render. Here the words are React state in this component and the
   * ref was assigned in the same render that drew the button, so re-reading
   * would re-read the same values. `words` is still taken from `draft` for
   * the WRITE — the rule says whether, the draft says what.
   *
   * A FAILED WRITE KEEPS EVERYTHING, like `leaveNote`: the words stay, the
   * note stays open, the bar says what happened through `saveFailed`, and
   * the button stays lit because there is still an unsaved change. Pressing
   * again retries, which is the whole recovery.
   */
  const keepOpenNote = useCallback(async () => {
    const note = open;
    const words = draft.trim();
    const state = keepReady.current;
    if (!note || !state || !canKeep(state)) return;
    /* `canKeep` already refuses an unread note through `hasWords`; this is
       the same fact asked at the write, so no future change to that field can
       make a preview reach the server. */
    if (!stored || stored.id !== note.id || stored.text === null) return;
    const revision = editRevision.current;
    setSaving(true);
    setSaveFailed(false);
    try {
      await updateInspiration(note.id, { text: words }, profileId ? { profile: profileId } : {});
      clearEdit(note.id, revision);
      editRevision.current = null;
      if (!mounted.current) return;
      /* Both copies, for the reason `leaveNote` gives about the list and the
         reason `attach` gives about the snapshot: the grid behind must not
         show the old first line, and the note in front must agree that it is
         saved or the button never dims. */
      setRows((all) => all.map((row) => (row.id === note.id ? { ...row, preview: inspirationPreview(words, row.attachments) } : row)));
      refreshSearch();
      setOpen((card) => (card && card.id === note.id ? { ...card, preview: inspirationPreview(words, card.attachments) } : card));
      /* What is stored now, which is what dims the button again. */
      setStored((held) => (held && held.id === note.id ? { ...held, text: words } : held));
      setEditConflict(false);
      setEditUnavailable(false);
    } catch {
      if (mounted.current) setSaveFailed(true);
    } finally {
      if (mounted.current) setSaving(false);
    }
  }, [draft, open, saving, stored, profileId, editConflict, clearEdit]);

  /* Whether the address has left the open note since it first named it
     (see "WHETHER THE ADDRESS HAS LEFT THE OPEN NOTE" below). */
  const addressFor = useRef<{ id: string; named: boolean; left: boolean } | null>(null);
  /* READ ONE NOTE IN FULL. A newer read (another note, or Try again) aborts
     the older, and a reply for a note no longer open is dropped by id — so a
     slow answer can never seed the wrong page. */
  const readNote = useCallback((id: string) => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setStored({ id, text: null, failed: false });
    /* BOUNDED: a read that never answers ends as a failed read (Try again),
       never an editor stuck "Opening…" */
    const limit = window.setTimeout(() => {
      if (reading.current !== controller) return;
      setStored((held) => (held && held.id === id && held.text === null ? { id, text: null, failed: true } : held));
      controller.abort();
    }, NOTE_READ_LIMIT_MS);
    loadInspiration(id, profileId ?? undefined, controller.signal)
      .finally(() => window.clearTimeout(limit))
      .then((detail) => {
        if (!mounted.current || controller.signal.aborted) return;
        setStored((held) => (held && held.id === id ? { id, text: detail.text, failed: false } : held));
        const recovered = readNoteEdit(scope, id);
        editRevision.current = recovered?.revision ?? null;
        setDraft(recovered?.text ?? detail.text);
        setEditConflict(Boolean(recovered && recovered.base !== detail.text && recovered.text !== detail.text));
        setEditUnavailable(false);
      })
      .catch(() => {
        if (!mounted.current || controller.signal.aborted) return;
        setStored((held) => (held && held.id === id ? { id, text: null, failed: true } : held));
      });
  }, [profileId, scope]);
  const openNote = useCallback((row: Inspiration) => {
    /* Opened fresh, by a press or by its address: no departure yet. */
    addressFor.current = { id: row.id, named: false, left: false };
    setOpen(row);
    setDraft("");
    setSaveFailed(false);
    readNote(row.id);
  }, [readNote]);
  /* Closed, by any route: the read in flight has no page to land on. */
  useEffect(() => {
    if (open) return;
    reading.current?.abort();
    reading.current = null;
    setStored(null);
  }, [open]);
  useEffect(() => () => reading.current?.abort(), []);


  /**
   * ═══ A SAVED THOUGHT CAN STILL TAKE A RECORDING OR A PICTURE ═══════════
   *
   * Founder, looking at an opened note: "where did mic and image attachment
   * buttons go?"
   *
   * They had never been here. The notepad — the page you write a NEW thought
   * on — keeps record and photo in its bottom-left corner, and this page,
   * which is the same page for a thought you wrote earlier, had nothing
   * there. For a while it had DELETE there instead, which is how the
   * question got asked: the same corner meaning "add something" on one note
   * page and "destroy this" on the other.
   *
   * NONE OF THIS IS NEW MACHINERY, which is worth saying because it looked
   * like backend work and is not. `presign → upload → finalize` with an
   * `inspirationId` has existed and been in use all along — the world's own
   * memory panel attaches to an already-saved capture with exactly these
   * three calls. What was missing was a door.
   *
   * THE WRITE IS INDEPENDENT OF THE NOTE'S WORDS. An attachment lands on the
   * row immediately rather than waiting for the autosave on the way out: it
   * is a file that has already been uploaded, there is nothing to batch it
   * with, and holding it until somebody presses back would mean a photo
   * could be lost by closing a tab. The text keeps its own rule.
   */
  /* KEYED BY THE NOTE THE UPLOAD BELONGS TO (review, 2026-10-17). A clip
     can now finish uploading to the note it was recorded on after that note
     is left, so "Uploading…", the failure line and the disabled tools are
     that note's — another open note never shows or is disabled by them. */
  const [attachingFor, setAttachingFor] = useState<string | null>(null);
  const [attachFailedFor, setAttachFailedFor] = useState<string | null>(null);
  const attaching = Boolean(open) && (attachingFor === open?.id
    || (open ? recorder.isSending(open.id, profileId ?? null) : false));
  const attachFailed = Boolean(open) && attachFailedFor === open?.id;
  /* THE ORIGINAL'S DOWNLOAD, from the ⋯ (`lib/picture-download.ts`). Its
     failure is said in the bar with every other, and only on its own note. */
  const [downloadFailedFor, setDownloadFailedFor] = useState<string | null>(null);
  const downloadFailed = Boolean(open) && downloadFailedFor === open?.id;
  /* A PASSING LINE (code review, 2026-11-28): it goes after a few seconds
     and with the note, and every save or draft failure outranks it in the
     bar, because those are about the words. */
  useEffect(() => {
    if (!downloadFailedFor) return;
    const id = window.setTimeout(() => setDownloadFailedFor(null), DOWNLOAD_SAID_MS);
    return () => window.clearTimeout(id);
  }, [downloadFailedFor]);
  useEffect(() => { if (!open) setDownloadFailedFor(null); }, [open]);
  /* ONE PICTURE, ONE PRESS (code review, 2026-11-28): a loop of downloads
     after an await trips popup blockers, so the ⋯ offers it only when the
     inspiration holds one picture; each picture's whole view has its own. */
  const openPictures = open?.attachments.filter(item => item.type === "image") ?? [];
  const downloadPicture = (note: Inspiration) => {
    const picture = note.attachments.find(each => each.type === "image");
    if (!picture) return;
    setDownloadFailedFor(null);
    /* called inside the press: `downloadOriginal` opens a tab synchronously
       when it must */
    void downloadOriginal(picture.id, picture.label).then(ok => { if (!ok) setDownloadFailedFor(note.id); });
  };
  /* THE FILE INPUT WENT WITH THE CORNER IT LIVED IN. It belongs beside
     the button that opens it, and that button is in the bar now — see
     `NoteTools`, which owns both. */
  const attach = useCallback(async (chosen: File, came: "photo" | "file" = "photo") => {
    /* A RECORDING DOES NOT COME THROUGH HERE ANY MORE (L12): the caller's
       recorder attaches its own clip (`lib/archive-recorder.ts`), because it
       outlives this surface and this callback does not. */
    const note = open;
    if (!note) return;
    setAttachingFor(note.id);
    setAttachFailedFor((was) => (was === note.id ? null : was));
    try {
      /* ═══ A PHOTO IS READ BEFORE IT IS SENT; A RECORDING IS NOT A FILE ═══
         This path used to classify from `file.type.startsWith("image/")` and
         upload whatever arrived. `file.type` is the operating system's guess
         from the extension — it is not read from the bytes, and in the drag
         and paste paths the person handing it over chooses it. So a renamed
         executable was trusted on its name, stored as an image, and sent
         with no size bound at all.

         WHY THE SNIFFER COULD NOT SIMPLY BE DROPPED IN HERE, which is why
         this path outlived the three that were fixed first: `attach` has
         two callers. One is the photo input in the bar; the other is
         `useAudioRecording` below, handing over a clip this product just
         made. Running `inspectInspirationPhoto` over both would refuse the
         recorder's own `audio/webm` as "not a photo" — correctly, and
         uselessly.

         SO THE DOOR IS NAMED RATHER THAN GUESSED. The caller says which it
         is, because the caller is the only thing that knows: a recording is
         a `Blob` this code built from a `MediaRecorder` a moment ago and
         never left the machine, while a photo is a file a person chose and
         is therefore exactly as trustworthy as its bytes. `Home`'s notepad
         already splits the two this way — see `onRecorded` there — so this
         is the archive catching up to its twin rather than a new idea.

         THE DEFAULT IS THE SAFE SIDE. `came` defaults to "photo", so a
         future caller that forgets the argument gets sniffed and refused
         rather than trusted. */
      /* ═══ AND A THIRD DOOR: "ADD FILE" (2026-10-16) ══════════════════════
         The ＋'s second row. `inspectAttachmentFile` is its lock — the
         server's list and the 25 MB cap, read before anything is sent — and
         its verdict's type is the one every later step uses, so the blob is
         re-wrapped with it (a `.md` arrives with no type at all). A photo
         chosen through "Add file" is still a photo and goes through the
         sniffer like any other. `POST /attachments` with an `inspirationId`
         takes `type: "file"`; nothing on the server is new for this. */
      const verdict = came === "file" ? inspectAttachmentFile(chosen) : null;
      const asFile = verdict?.kind === "file";
      const file = verdict && asFile
        ? (chosen.type === verdict.contentType ? chosen : new File([chosen], chosen.name, { type: verdict.contentType, lastModified: chosen.lastModified }))
        : await inspectInspirationPhoto(chosen);
      await attachToNote(file, {
        noteId: note.id,
        profileId: profileId ?? null,
        /* A STATEMENT ABOUT BYTES THAT WERE READ, on the photo side: the
           sniffer returns one of seven image types or throws, so there is
           no third answer left to guess at. */
        type: asFile ? "file" : "image",
      });
      if (!mounted.current) return;
      /* The open note is a snapshot, so it is re-pointed at the row that
         now carries the attachment — otherwise the upload lands, the list
         knows, and the page somebody is looking at does not. */
      const rowsNow = await load();
      const fresh = rowsNow.find(row => row.id === note.id) ?? await loadInspiration(note.id, profileId ?? undefined);
      if (!mounted.current) return;
      setOpen(card => card?.id === fresh.id ? fresh : card);
    } catch {
      if (mounted.current) setAttachFailedFor(note.id);
    } finally {
      if (mounted.current) setAttachingFor((was) => (was === note.id ? null : was));
    }
  }, [load, open, profileId]);
  /* ═══ A RECORDING IS BOUND TO THE NOTE IT STARTED ON (review, 2026-10-17)
     The recorder used to hand its clip to whatever note was open when it
     stopped — so recording on one note, leaving it, and opening another put
     the first note's clip on the second. The note (and this archive's
     owner) is handed to the recorder when the recording starts, and leaving
     that note (Back, Close, or opening another) stops the recording there
     and then, so it is attached to the note it was made on.

     THE RECORDER IS THE CALLER'S (L12, 2026-10-21). It lived here, and
     closing or remounting the archive mid-recording unmounted it before the
     browser delivered `stop`, so the clip was refused. It lives in `Home`
     now; this surface stops it on the way out (below), and the clip lands
     in `Home`, which attaches it and reports a failure itself. */
  const recordingPhase = recorder.phase;
  const recordingOn = recorder.forNote?.noteId ?? null;
  /* `NoteTools` presses `start()` with no note; this one names the note it
     is pressed on, inside the tap (no await before the microphone). */
  const recording = useMemo(() => ({
    ...recorder,
    start: async () => { if (open) await recorder.start(open, profileId ?? null); },
  }), [recorder, open, profileId]);
  const stopRecording = recorder.stop;
  useEffect(() => {
    if (recordingOn && recordingOn !== open?.id && recordingPhase !== "idle") void stopRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id]);
  /* NEVER A LIVE MICROPHONE WITH NO STOP. The Stop is in this surface's
     bar, so however the archive is left — Close, Escape, the top-of-mind
     row, Back, a cold link's close, a wall switch remounting it by key —
     the recording stops here, and the caller attaches what was recorded.

     DECIDED BY THE RECORDER, NOT BY THIS SURFACE'S LAST RENDER (review,
     2026-10-21). Record pressed and the archive closed before the next
     render committed read the old "idle" here, so nothing was stopped and
     the microphone arrived with no Stop on screen. `stopIfLive` reads a
     mark the press itself sets. */
  const stopIfLive = recorder.stopIfLive;
  const leaving = useRef(stopIfLive);
  leaving.current = stopIfLive;
  useEffect(() => () => leaving.current(), []);
  /* A CLIP THAT LANDED ON A NOTE IN THIS ARCHIVE is shown on it: the list
     is read again and the open note re-pointed at the row that now carries
     it. Only a landing after this surface mounted — its own first read
     already holds anything earlier. And ONLY THAT NOTE is re-pointed
     (review, 2026-10-21): a clip for one note landing while another is open
     must not swap the open note's card for the list's copy of it. */
  /* EVERY LANDING SINCE THE LAST LOOK (review, 2026-10-22), not only the
     latest: two clips landing in one render — the open note's, then
     another's — used to leave the open note stale. */
  const landings = recorder.landed;
  const latestLanding = landings.length ? landings[landings.length - 1]!.seq : 0;
  const seenLanded = useRef(latestLanding);
  useEffect(() => {
    const fresh = landings.filter((item) => item.seq > seenLanded.current);
    seenLanded.current = latestLanding;
    const here = new Set(fresh
      .filter((item) => (item.target.profileId ?? null) === (profileId ?? null))
      .map((item) => item.target.noteId));
    if (here.size === 0) return;
    void load().then((rowsNow) => {
      if (!mounted.current || !rowsNow) return;
      if (open && here.has(open.id)) {
        const fresh = rowsNow.find(row => row.id === open.id);
        if (fresh) setOpen(card => card?.id === fresh.id ? fresh : card);
        else void loadInspiration(open.id, profileId ?? undefined)
          .then(detail => { if (mounted.current) setOpen(card => card?.id === detail.id ? detail : card); })
          .catch(() => { if (mounted.current) setAttachFailedFor(open.id); });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestLanding]);
  /* ONE NOTE'S FAILURE IS NOT ANOTHER'S. Opening a different note clears the
     last one's upload failure and the recorder's error line. */
  const clearRecording = recorder.clear;
  useEffect(() => {
    /* an upload failure is keyed by its note (`attachFailedFor`): it is
       still said when that note is opened again, and never on another */
    clearRecording();
  }, [open?.id, clearRecording]);
  /* WHICH NOTE THIS SURFACE IS SHOWING, told to the recorder, so a
     recording's own failure on any other note — or after this surface has
     gone — is said on `Home`'s line rather than nowhere. Clearing the
     recorder's line above never touches that one: it is `Home`'s. */
  const setViewing = recorder.setViewing;
  const viewingId = open?.id ?? null;
  useEffect(() => {
    setViewing(viewingId === null ? null : { noteId: viewingId, profileId: profileId ?? null });
    return () => setViewing(null);
  }, [viewingId, profileId, setViewing]);


  /**
   * ═══ WHETHER THIS NOTE'S SAVE CAN BE PRESSED — ASKED, NOT RESTATED ══════
   *
   * Founder, of these two pages: "just make sure that when I'm entering from
   * create new inspiration or my past inspiration, it's using the exact same
   * component." `NoteTools` is that component for the bar, and until this
   * change the two notes handed it two different questions. The notepad built
   * a `KeepReadiness` and asked `canKeep` over eight fields; this page passed
   * `canKeepOpenNote`, a four-term expression written here — same CSS class,
   * same dock slot, same glyph, same prop name, different rule. `NoteTools`
   * even reasoned about the prop as though it were this function's ("the
   * caller's own `canKeep` already folds in `saving`"), which was true of the
   * old expression by luck.
   *
   * THE DIVERGENCE WAS REACHABLE, NOT THEORETICAL. `NoteTools` renders Record
   * on a saved note, so a recording can be running on this page — and the old
   * predicate did not look at it, while `whyNotKept` returns
   * `worldComposerFinishRecording` for it FIRST, before anything else,
   * because "a recording that is still running is the thing to stop before
   * thinking about anything else". Press Save mid-clip here and the write
   * went through under a recorder that was about to attach to the same row.
   *
   * ── AND THE FIELDS THAT GENUINELY DIFFER, EACH WITH ITS REASON ──────────
   *
   * Some of the eight have no subject on a saved note. The defect the review
   * named was not that they differ; it was that nothing said WHICH, or why.
   * They are passed as their neutral value with the argument written beside
   * them, so the next person reads a decision rather than guessing at an
   * omission — and so that a field added to `KeepReadiness` tomorrow is a
   * type error here rather than a second opinion.
   */
  /* The full text is in the editor — the one condition for writing it. */
  const loaded = Boolean(open) && stored?.id === open?.id && typeof stored?.text === "string";
  const keepState: KeepReadiness = {
    /* `hasWords` MEANS "THERE IS SOMETHING TO KEEP", and on a note that is
       already stored that means the words have CHANGED. An unchanged note has
       nothing to write, exactly as a blank notepad does — and `whyNotKept`
       returns `null` rather than a complaint for both, which is right: there
       is nothing wrong with a note you have not edited.

       TRIMMED ON BOTH SIDES OF THE COMPARISON, which is the whole subject of
       the comment above `keepOpenNote`: a typed trailing space must not light
       a button whose write would then return early. */
    hasWords: loaded && draft.trim() !== (stored?.text ?? "").trim()
      /* Empty is something to keep only beside an attachment — the one rule
         both doors ask (`lib/note-words.ts`). */
      && wordsCanStand(draft, open?.attachments.length ?? 0),
    // Saved-note recovery writes synchronously. A failed local write must
    // not prevent saving to the server; hasWords requires the full note.
    ready: true,
    saving,
    /* UPLOADING IS NOT A SAVE CONFLICT HERE, and this is the one field where
       the two pages genuinely disagree rather than one of them simply not
       having the subject. On the notepad an upload in flight IS the save —
       the files and the words leave together. On a saved note `attach`
       writes immediately and on its own: "the write is independent of the
       note's words ... it is a file that has already been uploaded, there is
       nothing to batch it with." Folding `attaching` in here would dim Save
       while a photo goes up and silently discard an edit made during the
       wait, for a conflict that does not exist. `NoteTools` says the same
       thing from the other side: busy disables the mic and the camera and
       deliberately not this. */
    uploading: false,
    /* THE REAL FIX. A recording is running on THIS page too, and a note saved
       mid-clip is the unfinished state `keep-ready.ts` puts first in its
       order. No `dictation.listening` term beside it: speech-to-text is wired
       into the notepad only, so there is no second microphone on this page to
       ask about. If dictation ever reaches a saved note, this is the line that
       has to grow — and `whyNotKept`'s ordering already knows what to say. */
    recording: recording.phase !== "idle",
    /* TWO RECORDINGS AND NOBODY SAYING WHICH ONE TO KEEP is a notepad state:
       its recorder hands the clip to a DRAFT, which can already hold one, so
       the second arrival has to be chosen between. Here the recorder's
       destination is `attach` — a clip becomes an attachment on the row the
       moment it stops, so there is never an undecided pair. */
    undecidedRecording: false,
    /* NO DRAFT MEDIA LIST, SO NEITHER OF THESE HAS A SUBJECT. `invalidFiles`
       counts attachments carrying a validation error of their own and `files`
       feeds `KEEP_FILE_LIMIT`; both are about the pile a notepad is holding
       before it leaves. An attachment on a saved note has already been
       presigned, uploaded and finalized against the row — it is stored, not
       pending, and the server has already accepted or refused it. Counting
       the row's stored attachments here would mean the sixth photo on an old
       inspiration blocked editing its SENTENCE, which is the limit enforced
       against the wrong act. */
    invalidFiles: 0,
    files: 0,
  };
  keepReady.current = keepState;
  /* ONE OBJECT, READ TWICE — the button here, the press through the ref. */
  const canKeepOpenNote = canKeep(keepState);

  /* TELL THE BAR, AND UNTELL IT ON THE WAY OUT. The cleanup matters more
     than the call: an archive unmounted with a note open would leave the
     dock holding a mic — and a way out — for a page that is no longer on
     screen.

     IT RE-RUNS WHEN `leaveNote` CHANGES, which is on every keystroke,
     because that callback closes over the draft. That is the point rather
     than a cost: the bar must hold the CURRENT closer, or pressing
     Inspirations would commit the words as they were when the note opened. */
  useEffect(() => {
    if (open || !focusListNext.current) return;
    focusListNext.current = false;
    (document.querySelector<HTMLElement>(".waka-list-row") ?? field.current)?.focus({ preventScroll: true });
  }, [open, rows]);
  useEffect(() => {
    if (!undoable || open || !focusUndoNext.current) return;
    focusUndoNext.current = false;
    /* The Undo line is gone (2026-11-26): after a delete, focus goes back
       to the list, not to the page body. */
    (document.querySelector<HTMLElement>(".waka-list-row") ?? field.current)?.focus({ preventScroll: true });
  }, [undoable, open]);

  const openId = open?.id ?? null;
  useEffect(() => {
    onNoteOpen?.(openId === null ? null : () => void leaveNote());
    return () => onNoteOpen?.(null);
  }, [openId, onNoteOpen, leaveNote]);

  /* ═══ THE NOTE AND ITS ADDRESS AGREE ═══════════════════════════════════
     Two directions, and one guard between them. A note let go of on screen
     asks for its address back; until the address has moved, the address
     still names it, and without `letGo` the second effect would read that as
     "open this note" and reopen what was just closed. */
  const addressed = onNoteAddress !== undefined;
  const tellAddress = useRef(onNoteAddress); tellAddress.current = onNoteAddress;
  const letGo = useRef<string | null>(null);
  const wasOpen = useRef<string | null>(null);
  /* WHETHER THE ADDRESS HAS LEFT THE OPEN NOTE since it first named it — a
     Back while the note's save is still running. Letting go of that note
     afterwards is the save finishing, not a close on screen, even if a
     Forward has brought the address back to it by then: closing would step
     back out of the note the person just walked forward into. The note then
     reopens from its address like any Forward. */
  useEffect(() => {
    if (!openId) return;
    if (addressFor.current?.id !== openId) addressFor.current = { id: openId, named: false, left: false };
    if (noteAddress === openId) addressFor.current.named = true;
    else if (addressFor.current.named) addressFor.current.left = true;
  }, [openId, noteAddress]);
  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = openId;
    if (!addressed || !was || openId === was) return;
    const left = addressFor.current?.id === was && addressFor.current.left;
    /* The note has let go: its departure record ends with it, so a later
       opening of the same note starts clean (and can be closed on screen). */
    if (!openId) addressFor.current = null;
    if (noteAddress === was && !left) { letGo.current = was; tellAddress.current?.("close", was); }
  }, [openId, addressed, noteAddress]);
  useEffect(() => {
    if (!addressed) return;
    if (letGo.current !== null && letGo.current !== noteAddress) letGo.current = null;
    if (!noteAddress || open || letGo.current === noteAddress) return;
    const row = rows.find((item) => item.id === noteAddress) ?? (searching ? search.rows.find(item => item.id === noteAddress) : undefined);
    if (row) { openNote(row); return; }
    /* Not in this archive (deleted, another owner's, a stale link): the
       address stops naming it rather than promising a page it cannot open. */
    if (phase !== 'ready' || searching && search.phase !== 'ready') return;
    if (!archiveCursor && (total ?? rows.length) <= rows.length) { tellAddress.current?.('missing', noteAddress); return; }
    let active = true;
    setAddressError(false);
    void loadInspiration(noteAddress, profileId ?? undefined).then(detail => {
      if (active) openNote(detail);
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && [403, 404].includes(error.status)) tellAddress.current?.('missing', noteAddress);
      else setAddressError(true);
    });
    return () => { active = false; };
  }, [addressed, noteAddress, open, rows, phase, openNote, searching, search.rows, search.phase, profileId, addressAttempt, archiveCursor, total]);
  /** A row press: the note opens here and now, and its address is pushed. */
  const pressNote = useCallback((row: Inspiration) => {
    openNote(row);
    tellAddress.current?.("open", row.id);
  }, [openNote]);

  // Deleted items and an explicitly scoped evidence list remain local views.
  // The main archive uses server search over complete owned material.
  const needle = query.trim().toLowerCase();

  /* Ordered by how much each holds, largest first: the tab you are most
     likely to want is the one with the most behind it, and an alphabetical
     row would put that wherever its first letter happened to fall. */
  const categories = (() => {
    const counts = new Map<string, number>(archiveCategories.map((name, at) => [name, archiveCategories.length - at]));
    for (const row of rows) if (row.category) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    for (const row of search.rows) if (row.category && !counts.has(row.category)) counts.set(row.category, 1);
    if (category && searching && !counts.has(category)) counts.set(category, 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  })();

  /* A chosen category that no longer exists — the last keep in it was edited
     or deleted — shows everything rather than an empty grid under a tab that
     is no longer in the row to press again. */
  const active = category && categories.includes(category) ? category : null;

  /* A shelf emptied by bringing everything back is not a tab to stand under. */
  /* Trash is reached from Settings now, so it shows even when empty: an
     empty Trash is a page that says so, not a fall back to the list. */
  const shelfOn = onShelf && !focus;
  const shelfShown = shelf.filter((item) => !needle || [item.text, item.attachmentName ?? ''].join(' ').toLowerCase().includes(needle));
  const focused = focus ? new Set(focus.ids) : null;
  const shown = searching ? search.rows.filter(row => !hiddenSearchIds.has(row.id)) : rows.filter(
    (row) =>
      (!needle || row.preview.toLowerCase().includes(needle)) &&
      (!active || row.category === active) &&
      (!focused || focused.has(row.id)),
  );
  const resultTotal = searching ? search.total === undefined ? undefined : Math.max(0, search.total - search.rows.filter(row => hiddenSearchIds.has(row.id)).length) : total;
  const resetFilters = () => { clearFilters(); onClearFocus?.(); field.current?.focus({ preventScroll: true }); };
  /* Newest first, so the first row carries the largest number — the archive
     counts up as it grows, the way a person counts their own. Built from the
     unfiltered list so a search never renames anything. */
  const ordinals = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((row, at) => map.set(row.id, (total ?? rows.length) - at));
    return map;
  }, [rows, total]);

  /**
   * NOW, READ ONCE PER LOAD RATHER THAN PER ROW.
   *
   * Every chapter heading and every date is relative to a single moment. Read
   * fresh inside the loop, a list straddling a midnight or a seven-day
   * boundary could put the same save in two chapters, or date two neighbours
   * from two different "today"s. One clock for the whole render.
   */
  const now = useMemo(() => Date.now(), [rows]);

  /* BY AGE, IN THE ORDER THE ROWS ALREADY HAVE. `rows` is newest first, so
     walking it in order produces the chapters in order too — no sort, and no
     second opinion about which of two saves is more recent. */
  const chapters = useMemo(() => {
    const out: Array<{ key: string; words: string; rows: Inspiration[] }> = [];
    for (const row of shown) {
      const chapter = archiveChapter(row.capturedMs, now, locale);
      const last = out[out.length - 1];
      if (last && last.key === chapter.key) last.rows.push(row);
      else out.push({ ...chapter, rows: [row] });
    }
    return out;
  }, [shown, now, locale]);

  return (
    /* THE PAGE STOPS RESERVING THE CORNER ROW WHILE A NOTE IS OPEN.
       `.waka-page` holds 60px at the top for `ME / MY AGENT` and the gear,
       which are fixed to the viewport and would otherwise sit on the
       archive's title. At this depth those corners are HIDDEN — the notepad
       hides them too, and `Home` is told through `onNoteOpen` — so the
       reserve is holding room for nothing, and holding it was the last 60px
       between this page and the one the founder prefers. */
    <>
      {/* THE DIM ABOVE A SHEET CLOSES IT (iOS sheets; audit, 2026-11-26). */}
      {sheet && !open ? <button type="button" className="waka-sheet-scrim" tabIndex={-1} aria-hidden="true" onClick={backOut} /> : null}
    <div ref={sheetPage} className={`waka-page${open ? " waka-page--note" : sheet ? ` waka-page--sheet${risen ? " waka-page--sheet-risen" : ""}` : ""}`}>
      {/* THE GRABBER IS THE WAY DOWN (founder, 2026-11-26: "to pull the
          sheet down, let user use the - button. remove the x"). A tap closes
          it; a drag past `SHEET_DRAG_CLOSE_PX` sends it down from where the
          finger left it, and short of that it settles. Escape still closes. */}
      {sheet && !open ? <button type="button" className="waka-sheet-grab" aria-label={say("worldClose")}
        onClick={() => { if (dragMoved.current) { dragMoved.current = false; return; } backOut(); }}
        onPointerDown={e => {
          dragFrom.current = e.clientY; dragMoved.current = false; e.currentTarget.setPointerCapture?.(e.pointerId);
          /* TAKEN MID-RISE, IT STAYS WHERE IT IS: the rise's own position
             is held inline before the rise is taken off, so there is no
             one-frame jump, and the drag carries on from there. */
          dragBase.current = sheetPage.current ? heldAt(sheetPage.current) : 0;
          /* Only the RISE comes off (`data-held`, which the stylesheet
             answers with the clear alone): the sheet's fade and blur carry on
             to their own end. It does not rise again after this. */
          if (sheetPage.current) { sheetPage.current.dataset.held = "1"; sheetPage.current.dataset.dragging = "1"; }
        }}
        onPointerMove={e => {
          if (dragFrom.current === null || !sheetPage.current) return;
          if (Math.abs(e.clientY - dragFrom.current) > 4) dragMoved.current = true;
          sheetPage.current.style.translate = `0 ${Math.max(0, dragBase.current + e.clientY - dragFrom.current)}px`;
        }}
        onPointerUp={e => {
          const node = sheetPage.current; const from = dragFrom.current; dragFrom.current = null;
          if (!node || from === null) return;
          delete node.dataset.dragging;
          if (e.clientY - from > SHEET_DRAG_CLOSE_PX) { backOut(); return; }
          settleBack(node);
        }}
        onPointerCancel={() => { dragFrom.current = null; if (sheetPage.current) { delete sheetPage.current.dataset.dragging; settleBack(sheetPage.current); } }} /> : null}
      <DialogSurface
        {...listScroll}
        /* ═══ AN OPEN NOTE IS A PAGE, NOT A COLUMN IN THE ARCHIVE ════════
           Founder: "it should go to the same exact UI as when I'm creating
           a new inspiration."

           `NotePage` made the two tops identical and that was not enough:
           the archive is a 650px column — the reading measure a list of
           sentences wants — and the notepad is the whole window with its
           words in a 34rem column inside it. So the chevron sat 300px in
           from the left on one and at the page's margin on the other, and
           the words started at two different x. Same component, two boxes.

           The modifier gives this depth the notepad's geometry. The archive
           keeps its own at the list depth, where it is right. */
        className={`waka-over${open ? " waka-over--note" : " waka-over--archive"}`}
        aria-label={title}
        /* ═══ A PAGE, NOT A DIALOG ══════════════════════════════════════
           This surface is the one the audit names: "A keyboard user
           standing in the inspirations archive cannot Tab to the dock —
           and the dock is the documented way out." It was `role="dialog"`
           with `aria-modal` and a Tab trap, while `claims.css` said the
           dock "is how you leave one" and `test/way-out.test.ts` excused
           this file from Law 2 on exactly that ground. Both could not be
           true, and the one that was false was the one a keyboard meets.

           Measured here before the change: open the archive from the bar
           with the keys, then press Tab sixty times and Shift+Tab sixty
           times. The bar was never reached once. `modal={false}` is the
           whole fix — see `DialogSurface`'s header for what a page keeps
           (focus on arrival, focus return, Escape) and what it gives up
           (the trap, and `aria-modal`'s claim that nothing else exists).

           IT IS THE BIGGEST SURFACE IN THE PRODUCT, which is why it is
           also the worst place to be held: a search field, a category
           row and a chapter-grouped list of everything you have ever
           kept, and the way out of all of it was a key nobody can see. */
        motion={sheet && !open ? undefined : "modal"}
        modal={false}
        escapeLeavesAsModal={false}
        onClose={open ? onBack : backOut}
        >
        {/* THE SHEET NEEDS NO HEADER (founder, 2026-11-26: "get rid of
            inspirations (2) here"): the grabber closes it and what it holds
            is plain. It keeps one while narrowed to a reading's saves or
            showing Deleted, where the title says what you are looking at. */}
        {open || (sheet && !focus && !shelfOn) ? null : <SurfaceHeader locale={locale} gesture={gesture}
          /* TRASH CLOSES IN ONE PRESS (founder, 2026-11-27: "from the trash
             when you go to the back button it goes to inspirations and then
             only you can close it ... You need to be able to just close it
             immediately"). It is reached from Settings, not from the list. */
          /* ...and its "<" goes back to Settings, where it was opened
             (founder, 2026-11-27: "always have a place to come back to"). */
          back={shelfOn ? { kind: "back", onBack: backOut } : { kind: backKind, onBack: backOut }}
          /* THE NAME, THEN HOW MANY (nav system R4): "Kept (36)" centred in the
             one header, the count counting what is on screen (`shown`), and
             under a claim's filter the claim's own words. */
          title={<>{shelfOn ? say("worldDeletedShelf") : focus ? focus.label : title}{focus || shelfOn ? null : <>{" "}{resultTotal != null && (!searching || search.phase === 'ready') ? (
              <span className="waka-over-count jar-saved-count">
                {shown.length < resultTotal ? `(${shown.length}/${resultTotal})` : `(${resultTotal})`}
              </span>
            ) : null}</>}</>}
          /* THE WAY OUT OF THE FILTER, WHICH IS NOT THE WAY OUT OF THE PAGE:
             "See all" is the header's one right-hand word while a claim's
             filter is on. "New inspiration" stood here otherwise and went:
             the bar's Save is the one way to save (founder meeting,
             2026-11-20). */
          right={focus && onClearFocus ? (
            <button type="button" className="waka-over-unfocus" onClick={onClearFocus}>{say("worldBubbleSeeAll")}</button>
          ) : undefined} />}
        {/* THE TWO FACTS A GRID NEEDS BEFORE IT CAN BE SEARCHED: how much is
            behind it, and a way to narrow it. Both were in the page's header
            and both still belong together — the count tells you whether
            searching is worth it, and the field is the thing you search with.

            FINDING IS A THING YOU DO TO YOUR INSPIRATIONS, so it lives on the
            surface that holds them rather than as a destination of its own.
            It was once a row in the menu — a verb among places, and the only
            entry there that did not go anywhere. Search now reads complete
            material on the server, beyond the initial archive window. */}
        {/* ═══ WHAT THIS PLACE IS, SAID ONCE ══════════════════════════
            Founder: "how to add the descriptions for like this without
            overwhelming the space we have?"

            The answer is not to find room for it. A description is read
            ONCE, by one person, on one visit, and then stepped over by
            every eye afterwards — including theirs, which is why the three
            permanent explainer paragraphs went out earlier under "only the
            most absolutely necessary things should be shown".

            So it is temporal rather than spatial. The line is here the
            first time you open this place and never again; nothing has to
            be dismissed, and the space it occupies is borrowed for one
            visit rather than spent forever. `firstVisit` writes the flag
            on mount, so it is one visit and not one render.

            IT IS NOT A TOUR. One line, on the surface it describes, at the
            moment somebody is standing on it and might wonder — which is
            the same argument that moved it off the switcher originally:
            three info icons answered the question "in the one place it is
            least useful, before you arrive, about a thing you have not
            seen". */}
        {/* Search stays in the same place even in a small archive. */}
        {/* ═══ THE FIELD IS A SURFACE WITH THINGS IN IT, NOT A BARE INPUT ══
            Founder, pointing at this field: "search bar can also utilize some
            reference from [a design system]." Its text-input page lists the anatomy a text field is allowed to have
            — Label, Description, Start icon, Placeholder, Clear button,
            Spinner, Status icon — and two of its rules name this exact field:

              "Always provide a visible label so users know what the field is
              for. Only hide the label when surrounding context makes it
              obvious, LIKE A SEARCH BAR WITH A MAGNIFYING-GLASS ICON."

              "Add a clear button for search and filter inputs so users can
              quickly reset without selecting all text."

            And its `CommandPalette` — the one component in that system that
            exists only to search — marks the glyph *Required*: "Search glyph:
            Required: Search symbol rendered by Icon in the default Input."

            WHAT THIS FIELD WAS DOING WRONG, in those terms. It had a hidden
            label and no icon, which means its entire claim to being a search
            box was the placeholder — and the placeholder is the one part of
            the anatomy that DISAPPEARS ON FOCUS. The moment you clicked it to
            type, the only thing on screen saying what it was went away, and
            what was left was an empty rounded box above a list. The reference states
            the prohibition directly: "Don't use placeholder text as a
            replacement for a label."

            So the box becomes the painted surface and the input moves inside
            it — which is the reference library's own typeahead anatomy, where the "Input
            surface" is the "Painted control surface containing the editable
            input" and the glyph and the clear sit on that surface rather than
            on the input. The border, the corner and the focus edge all move
            up to the wrapper; the input keeps only the typing.

            THE GLYPH IS NOT AN ICON FILE. This product has one typeface, no
            accent colour, and light as its only meaning channel — an imported
            icon set would be a second material (Law 5). It is a circle and a
            stem drawn in CSS out of the ink already on this surface, at the
            muted tier the placeholder uses, so it reads as the same breath as
            the words beside it.

            WHAT WAS NOT ADOPTED, and why, so the next person does not add it:
            Description (the founder removed the permanent explainers from
            this surface under "only the most absolutely necessary things
            should be shown", and the one line that survived is `newHere`
            above, shown once); a separate Spinner (the results area already
            announces loading); Status icon
            (a search query cannot be invalid, and the error/warning tiers are
            built on a red this product does not have). */}
        {!open ? (
          <div className="waka-over-find">
            {/* Decorative in the exact sense `aria-hidden` is for: it says
                "search", and `aria-label` on the input below already says
                "search" to anyone who cannot see it. Announcing it twice is
                the duplication Law 4 is about. */}
            <span className="waka-over-find-glyph" aria-hidden="true" />
            <input
              ref={field}
              type="search"
              className="waka-over-search"
              value={query}
              placeholder={say("worldInspirationsSearch")}
              aria-label={say("worldInspirationsSearch")}
              onChange={(event) => setQuery(event.target.value)}
            />
            {/* ═══ THE WAY OUT OF A SEARCH, AT ONE PRESS ═══════════════════
                Law 2: "every surface you can enter has a visible way out, and
                it costs one press." Typing here enters a filtered archive, and
                until now the only way back to the whole of it was to select
                the text and delete it — a two-handed act with no affordance on
                screen pointing at it. The header's `(3/36)` tells you a filter
                is on; it is a fact, not a door.

                IT IS ONLY HERE WHILE THERE IS SOMETHING TO CLEAR, which is
                what keeps it inside the founder's standing rule — "only the
                most absolutely necessary things should be shown. minimalistic
                and simplism is the key to our design principle." The resting
                field gains nothing at all; the control appears as a
                consequence of something the person did and leaves with it.
                `query` rather than `needle`, so a field holding only spaces
                can still be emptied — `needle` trims, and a space you cannot
                see is still a value you have to get rid of.

                AND IT RETURNS FOCUS, which is the reference library's wording and not a
                flourish: "a trailing × button that RESETS THE VALUE AND
                RETURNS FOCUS TO THE INPUT." Clearing is almost always the
                start of a different search, and a cleared field you then have
                to click again is a second press for the same intent. */}
            {query ? (
              <button
                type="button"
                className="waka-over-find-clear"
                aria-label={say("worldInspirationsSearchClear")}
                onClick={() => {
                  setQuery("");
                  field.current?.focus();
                }}
              />
            ) : null}
          </div>
        ) : null}

        {!open && restored ? <div className="waka-restore-notice">
          <span role="status">{say('worldInspirationRestored')}</span>
          <button type="button" disabled={openingRestored} onClick={() => {
            setOpeningRestored(true); setRestoredOpenFailed(false);
            void loadInspiration(restored, profileId ?? undefined).then(detail => {
              if (!mounted.current) return;
              setQuery(''); setCategory(null); setOnShelf(false);
              setRows(all => all.some(row => row.id === detail.id) ? all : [...all, detail]);
              pressNote(detail); setRestored(null);
            }).catch(() => { if (mounted.current) setRestoredOpenFailed(true); })
              .finally(() => { if (mounted.current) setOpeningRestored(false); });
          }}>{say('worldOpenRestored')}</button>
          {restoredOpenFailed ? <span role="alert">{say('worldNoteOpenFailed')}</span> : null}
        </div> : null}
        {!open && shelfLoadFailed ? <p className="waka-over-status" role="alert">{say('worldDeletedLoadFailed')} <button type="button" onClick={() => void loadShelf()}>{say('worldRetry')}</button></p> : null}
        {/* The row divides nothing until there are two things to divide into. */}
        {/* NO ALL / DELETED TABS (founder, 2026-11-26: "i dont like all and
            deleted as categories like this ... taking up so much space").
            Trash is a row at the list's end; tabs stand only for real
            categories, and only while there are two. */}
        {!open && !shelfOn && phase === "ready" && categories.length > 1 ? (
          <div className="waka-tabs" role="tablist" aria-label={say("worldInspirationsCategories")}>
            <button
              type="button"
              role="tab"
              aria-selected={!shelfOn && active === null}
              className={`waka-tab${!shelfOn && active === null ? " waka-tab--on" : ""}`}
              onClick={() => { setCategory(null); setOnShelf(false); }}
            >
              {say("worldInspirationsAll")}
            </button>
            {categories.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={!shelfOn && active === name}
                className={`waka-tab${!shelfOn && active === name ? " waka-tab--on" : ""}`}
                onClick={() => { setCategory(name); setOnShelf(false); }}
              >
                {name}
              </button>
            ))}
          </div>
        ) : null}

        {open ? (
          /* ═══ IT IS A NOTE, NOT A RECORD WITH AN EDIT MODE ═══════════════
             Founder: "when looking at an inspiration, don't have a separate
             button that says edit, just let the user edit it directly and
             then just going back saves it automatically like Apple Notes
             does, but there should be an option to delete an inspiration."

             WHAT WENT. An `Edit wording` button, a `Save`, a `Cancel`, and a
             mode the surface could be in. Four controls and a state machine
             for the act of changing your own sentence — on a product whose
             composer is a blank page with no Save on it until there is
             something to keep. The archive and the notepad disagreed about
             what writing is, and the notepad was right.

             WHY "SAVING" CAN STOP BEING A CONTROL. The write is idempotent
             and already scoped to one row, the words are on screen the whole
             time, and leaving is the only exit — so the moment to commit is
             unambiguous and there is nothing for a button to disambiguate.
             A Save here was asking a person to confirm a decision they had
             already finished making.

             AND IT IS AN HONEST AUTOSAVE, which is the part that is easy to
             get wrong. It fires on the way OUT rather than on a timer: a
             keystroke-debounced write would put a round trip behind every
             pause in somebody's thinking and would have to say so, and a
             product whose whole claim is that its account of you is
             checkable cannot have a save that happens at a moment nobody can
             name. If the write fails the surface says so and keeps you on
             the note with your words — see `saveFailed`.

             DELETE IS ONE PRESS WITH AN UNDO (2026-10-15), and a month on
             the deleted shelf after that — see `eraseOpen`. It used to ask
             first, because it could not be taken back; it can now. */
          <article className="waka-over-one">
            {/* ═══ THE SAME PAGE A NEW NOTE IS ═════════════════════════════
                Founder: "when clicking on a saved inspiration, it should go
                to the same exact UI as when I'm creating a new inspiration
                ... the title should be the same position at like middle
                center ... and the bottom bar should also change ... make
                sure it's using the exact same component, and I'm liking the
                new inspiration component a lot more."

                `NotePage` is that component. What it took over from here:

                  THE WAY BACK, which was in the archive's header above this
                  article rather than on the note — so an opened note read as
                  a page of the list instead of as a note.

                  WHEN IT IS, which was left-aligned in a row shared with
                  Delete. It is centred now, which is where the page the
                  founder prefers puts it.

                  THE ATTACH CORNER, which is the half of this that was an
                  actual bug. The notepad's mic-and-photo pair moved into the
                  dock in an earlier pass — founder, of that corner, "I don't
                  like this thing on the left", and of the bottom of the
                  screen, "this double layer is so weird" — and this page,
                  being a second copy of the same layout, kept its pair. The
                  founder photographed it as a stray pair floating beside the
                  bar and read it as a duplicate, which it was. Two layouts
                  for one object is how that happens; there is one now.

                DELETE IS THE TRAILING VERB, which is the slot `NotePage`
                reserves for a verb ABOUT the note. One press, with Undo
                after — see `eraseOpen`. */}
            <NotePage
              locale={locale}
              whenMs={open.capturedMs}
              back={{ kind: "back", onBack }}
              gesture={gesture}
              trailing={<span id={NOTE_ACTIONS_SLOT} className="jar-note-verb" />}
              /* ALREADY KEPT, SO NOT "SAVING TO": the owner and the moment. */
              owner={ownerName}
            >
              {canReview&&profileId&&loaded?<InspirationRelevanceControl key={open.id} id={open.id} profileId={profileId} locale={locale} onChanged={onRelevanceChanged}/>:null}
              {/* ═══ THE PICTURE IS THE PAGE (founder, 2026-11-27, approving
                  the picture-saves board) ═══ Each picture at the column's
                  full width, trimmed of the other phone, a tap to see it
                  whole (`NotePicture`); under it, "THE WORDS I READ" (design
                  E3/E3′), read off it by the server after the save and quoted
                  with Fix. The server says who may edit (`canEdit`). A
                  picture with no readable words stands alone, and nothing is
                  said about it. */}
              {open.attachments.filter(item => item.type === "image").map(item => (
                <Fragment key={item.id}>
                  <NotePicture id={item.id} label={item.label} locale={locale} />
                  <SavedImageWords attachmentId={item.id} locale={locale} inline={item.words} />
                </Fragment>
              ))}
              <InspirationAttachments items={open.attachments.filter(item => item.type !== "link" && item.type !== "image")} locale={locale} quiet />

              {/* THE WORDS ARE THE PAGE. No border, no fill, no label — the
                  same blank-page treatment the notepad gives a new one, so a
                  thing you wrote reads the same whether it is ten seconds or
                  ten months old. */}
              {/* SPEECH HAS ITS OWN VIEW HERE TOO (founder, 2026-11-08): the
                  mic on a saved note writes what you say into its words,
                  in the listening view the notepad and a chat use, and Done
                  drops them into the page as text. */}
              {dictation.active ? <ListeningView locale={locale} words={draft}
                onDone={() => dictation.stop()} dictation={dictation} />
                /* LOADING, NOT A PREVIEW THAT RESHAPES (founder, 2026-11-27:
                   "it loads only the first four lines with dot dot dot and
                   then it loads the full thing ... the whole thing changes
                   ... we should just show loading"). A failed read still
                   falls back to the preview below. */
                : !loaded && !stored?.failed ? <p className="waka-note-loading" role="status">{say("worldInspirationsLoad")}</p>
                : <textarea
                className="jar-panel-text waka-note-page"
                /* UNTIL THE FULL TEXT ARRIVES the list's preview stands in,
                   read-only, so the page does not open blank — and nothing
                   typed can land in it, because there is no draft yet. */
                value={loaded ? draft : open.preview}
                readOnly={saving || !loaded}
                /* THE EMPTY INSPIRATION SAYS WHAT IT NEEDS: with nothing
                   attached and no words it cannot be saved, so Save stays dim
                   and this line says words or a photo will do. */
                placeholder={loaded && open.attachments.length === 0 ? say("worldNoteNeedsSomething") : undefined}
                aria-busy={!loaded && !stored?.failed}
                aria-label={say("worldCaptureInspiration")}
                onChange={(event) => editOpenNote(event.target.value)}
              />}

              {/* WHAT YOU KEPT IT FROM. A saved link reached this page as a
                  note with the link nowhere on it — the row carried the
                  attachment and the page drew only images and words, so a
                  note about an essay had lost the essay (screenshot check,
                  2026-10-16). The link's own card, the one the field panel
                  already shows, sits under the words it prompted. */}
              {open.attachments.filter((item) => item.type === "link").map((item) => (
                <AttachmentPreview key={item.id} item={item} locale={locale} quiet />
              ))}

              {/* ═══ AND ITS STATE GOES TO THE BAR WITH EVERYTHING ELSE'S ══
                  Founder: "states should show and disappear in the bottom
                  bar only." They are in the bar below, beside the tools
                  they belong to, rather than in the middle of the words. */}
            </NotePage>
            {/* THE NOTE BAR, THE SAME PILL THE NOTEPAD AND A CHAT WRITE INTO
                (nav system R7): `NoteTools` renders `NoteBar`. */}
            <NoteTools
          attaching={attaching}
          saving={saving}
          recording={recording}
          /* the notepad's recorder is running under this page: one
             microphone at a time */
          recordDisabled={recorder.blocked}
          failed={attachFailed ? say("worldComposerUploadFailed") : saveFailed ? say("worldClaimCorrectFailed") : recording.error ? say(recording.error) : dictation.error === 'dictation-denied' ? say("worldComposerDictateDenied") : dictation.error === 'dictation-failed' ? say("worldComposerDictateFailed") : editUnavailable ? say("worldNoteDraftUnavailable") : editConflict ? say("worldNoteDraftConflict") : downloadFailed ? say("worldPictureDownloadFailed") : ""}
          /* STRIPPED: the idle "Saved" status; only a change in progress
             or unsaved speaks. Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */
          status={saving ? say("worldSaving") : loaded && draft.trim() !== stored?.text?.trim() ? say("worldDraftWord") : ""}
          /* THE FULL-TEXT READ'S TWO STATES, in the bar with every other
             state (founder: "states should show and disappear in the bottom
             bar only"). See `stored`. */
          reading={!loaded && !stored?.failed ? say("worldNoteOpening") : ""}
          readFailed={stored?.failed ? say("worldNoteOpenFailed") : ""}
          retryLabel={say("surfaceUnavailableRetry")}
          onRetry={() => readNote(open.id)}
          moreLabel={say("worldMoreActions")}
          uploading={say("worldComposerUploading")}
          recordLabel={say("worldComposerRecord")}
          dictate={dictationAvailable() && loaded ? { start: () => dictation.start(), listening: dictation.listening } : undefined}
          stopLabel={say("worldComposerStop")}
          recordingLabel={say("worldComposerRecordingNow")}
          addLabel={say("worldAddMenu")}
          photoLabel={say("worldAddPhoto")}
          fileLabel={say("worldAddFile")}
          /* THE NOTEPAD'S OWN WORDS, not a second string meaning the same
             thing. One act, one name — and `worldSaveInspiration` is already
             what a screen reader hears for this on the other note page. A
             separate "Save changes" here would be the product admitting the
             two pages are two pages. */
          keepLabel={say("worldSave")}
          canKeep={canKeepOpenNote}
          onKeep={() => { void keepOpenNote(); }}
          eraseLabel={say("worldDelete")}
          /* Every owned profile gets Undo, then thirty-day recovery. */
          /* NOT WHILE ITS CLIP IS ON ITS WAY (review, 2026-10-22): deleting
             the note mid-upload leaves the clip nowhere to land */
          eraseDisabled={recorder.isSending(open.id, profileId ?? null)}
          onErase={() => {
            /* NEVER A LIVE MICROPHONE WITH NO STOP: the recording belongs to
               the note being deleted, so it is cancelled with it (review,
               2026-10-17). Every owned profile uses the same Undo and recovery. */
            /* ONLY A RECORDING MADE ON THIS NOTE (review, 2026-10-22): the
               recorder is shared, and another note's clip still being handed
               over is that note's, not this delete's. */
            const recordingHere = recorder.forNote?.noteId === open.id && (recorder.forNote?.profileId ?? null) === (profileId ?? null);
            const silence = () => { if (recording.phase !== "idle" && recordingHere) void recording.cancel(); };
            silence(); eraseOpen(open);
          }}
          /* Only a note with words has a card to make. */
          /* Only a note with words has a card to make — its own words, read
             in full, never the list's cut of them. */
          shareLabel={loaded && draft.trim() ? say("worldShareInspirationTitle") : undefined}
          onShare={() => setShareOf(inspirationShareTarget(locale, { text: draft.trim(), capturedMs: open.capturedMs, attachments: open.attachments }))}
          /* The original of each picture it holds, untrimmed. */
          downloadLabel={openPictures.length === 1 ? say("worldPictureDownload") : undefined}
          onDownload={() => downloadPicture(open)}
          onFile={(file, door) => void attach(file, door)}
            />
          </article>
        ) : shelfOn ? (
          <div className="waka-list waka-shelf">
            <p className="waka-over-what">{say("worldDeletedKeptFor")}</p>
            {shelfFailed ? <p className="waka-over-status" role="alert">{say("worldDeletedBackFailed")}</p> : null}
            {shelfShown.length === 0 && !shelf.length ? null : shelfShown.length === 0 ? (
              <p className="waka-over-status">{say("worldInspirationsNoHits")} <button type="button" className="waka-over-retry" onClick={resetFilters}>{say('worldClearFilters')}</button></p>
            ) : (
              <ul className="waka-list-rows">
                {shelfShown.map((item) => {
                  const words = item.text.trim();
                  const breakAt = words.indexOf("\n");
                  const lead = (breakAt > 0 ? words.slice(0, breakAt) : words).trim();
                  return (
                    <li key={item.id} className="waka-shelf-row">
                      <span className="waka-shelf-words">
                        <span className="waka-list-lead" lang={textLang(lead)}>{lead || item.attachmentName || say("worldDeletedAttachmentOnly")}</span>
                        <span className="waka-list-meta">
                          <span className="waka-list-date">
                            {formatMessage(locale, "worldDeletedWhen", { date: dateWords(Date.parse(item.deletedAt), now, locale) })}
                          </span>
                          {/* Legacy copies predate attachment retention. */}
                          {item.hadPhoto && !item.attachmentCount ? <span className="waka-list-rest">{say("worldDeletedAttachmentsGone")}</span> : null}
                        </span>
                      </span>
                      {/* AN UNRECOVERABLE ACT ASKS IN PLACE: the question, then
                          its verb and Cancel. It used to turn the button into
                          "Sure? Delete for good", a question you answered by
                          pressing the same spot twice. */}
                      {forgetting === item.id ? (
                        <span className="waka-shelf-acts" role="group" aria-label={say("worldDeletedForgetSure")}>
                          <span className="waka-shelf-ask">{say("worldDeletedForgetSure")}</span>
                          <button type="button" className="waka-shelf-back" disabled={shelfBusy} onClick={() => setForgetting(null)}>
                            {say("worldCancel")}
                          </button>
                          <button type="button" className="waka-shelf-forget waka-shelf-forget--armed"
                            disabled={shelfBusy} onClick={() => void forget(item)}>
                            {say("worldDelete")}
                          </button>
                        </span>
                      ) : (
                        <span className="waka-shelf-acts">
                          <button type="button" className="waka-shelf-back" disabled={shelfBusy} onClick={() => void bringBack(item)}>
                            {say("worldDeletedBringBack")}
                          </button>
                          <button type="button" className="waka-shelf-forget"
                            disabled={shelfBusy} onClick={() => void forget(item)}>
                            {say("worldDeletedForget")}
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (searching ? search.phase : phase) === "loading" ? (
          <p className="waka-over-status" role="status">
            {say(searching ? 'worldSearchingInspirations' : "worldInspirationsLoad")}
          </p>
        ) : (searching ? search.phase : phase) === "failed" ? (
          <>
            <p className="waka-over-status" role="alert">
              {say(searching ? 'worldSearchFailed' : "worldInspirationsFail")}
            </p>
            <button type="button" className="waka-over-retry" onClick={() => searching ? refreshSearch() : void load()}>
              {say("worldRetry")}
            </button>
          </>
        ) : !searching && rows.length === 0 ? (
          <p className="waka-over-status">{say("worldInspirationsEmpty")}</p>
        ) : shown.length === 0 ? (
          /* A FILTER MUST NOT BE A TRAP — this file's own standing rule, one
             block up: "a chosen category that no longer exists shows
             everything rather than an empty grid under a tab that is no
             longer in the row to press again". A claim's saves are the one
             filter that cannot fall back that way, because falling back
             would silently answer a different question from the one asked.
             So it says what happened, and the way out of the filter is in
             the header where it always is. */
          <p className="waka-over-status">
            {say(focus ? "worldClaimFromGone" : "worldInspirationsNoHits")}
            {/* A search alone is cleared as a search, in plain words on the
                sentence's line (audit, 2026-11-26: "Clear filters" with no
                filters, as an outlined pill). */}
            {(query || category || focus) ? <> <button type="button" className="waka-over-clear" onClick={resetFilters}>{say(query && !category && !focus ? 'worldClearSearch' : 'worldClearFilters')}</button></> : null}
          </p>
        ) : (
          /* ═══ THE ARCHIVE READS AS A NOTES LIST ════════════════════════
             Founder, with the Apple Notes list on screen: "copy this for
             saved inspirations."

             WHAT THAT LIST ACTUALLY DOES, and all three parts matter:

               IT BREAKS INTO CHAPTERS BY AGE — Previous 7 Days, Previous 30
               Days, then a heading per month. A long archive becomes readable
               without a single row having to be compared against its
               neighbour, and the break is coarse on purpose: recent things
               are remembered by how long ago, older ones by which month.

               EACH CHAPTER IS ONE ROUNDED GROUP, with hairlines between its
               rows rather than around them. The group is the object; the rows
               are inside it. A list of separately-bordered cards is the
               wireframe look this product keeps removing.

               A ROW IS A LEAD LINE AND THEN ITS META. The first line of what
               you wrote is the title you never had to give it, and under it
               sit the ordinal, the date and the rest of the words — the
               second line is the one that tells you whether this is the one
               you are looking for.

             THE PICTURE GOES WITH THE GRID. A tile wall needed a thumbnail to
             be scannable; a list of lead lines does not, and an image column
             would make every text-only save look like a row with something
             missing. An attachment still opens with its keep. */
          <div className="waka-list">
            {chapters.map((chapter) => (
              <section key={chapter.key} className="waka-list-chapter">
                <h3 className="waka-list-when">{chapter.words}</h3>
                <ul className="waka-list-rows">
                  {chapter.rows.map((row) => {
                    const words = row.preview.trim();
                    const breakAt = words.indexOf("\n");
                    const lead = (breakAt > 0 ? words.slice(0, breakAt) : words).trim();
                    const rest = (breakAt > 0 ? words.slice(breakAt + 1) : "").trim();
                    /* A PICTURE SHOWS AS THE PICTURE (founder, 2026-11-12:
                       rows reading "Photo", "Photo", "Photo"). */
                    /* ═══ AND THE ROW LEADS WITH IT (founder, 2026-11-27,
                       approving "Inspirations, led by pictures") ═══ The
                       picture stands at the row's start, tall enough to
                       recognise, and a save that is only pictures leads with
                       the first line read from it, never an empty row. With
                       no readable words it is the picture and the date and
                       nothing else: no scene description. Its name stays for
                       a screen reader. No grid: that tile wall was not
                       approved. */
                    const picture = leadPicture(row.attachments);
                    const photo = picture?.id ?? null;
                    const wordless = onlyAttachments(row.preview, row.attachments);
                    const shown = wordless ? picture?.line ?? null : lead;
                    const body = <>
                          {shown ? <span className="waka-list-lead" lang={textLang(shown)}>{shown}</span> : <span className="sr-only">{lead}</span>}
                          <span className="waka-list-meta">
                            {/* WHICH ONE THIS IS, AND IT IS A NAME RATHER THAN
                                A MEASUREMENT. Founder, on the reference's
                                numbered list: "it works well with ours too
                                because it's like your fifth inspiration, your
                                100th inspiration."

                                That is why it survives "states render,
                                numerals never". The ruling is against METRICS
                                — a score, a count, a progress number, anything
                                that invites a person to perform against it. An
                                ordinal does not measure the thing it sits
                                beside; it NAMES it, and you cannot do better
                                or worse at having a hundredth inspiration.

                                FROM THE WHOLE ARCHIVE, NOT THE VISIBLE LIST,
                                so a search never renames anything. */}
                            {/* WITH A HASH. Founder, pointing at the bare
                                "36" beside a date: "add # in front."

                                It is the mark that turns a figure into a
                                NAME, which is the whole argument for this
                                number surviving "states render, numerals
                                never" — see the note above. Beside "Oct 8",
                                a bare 36 reads as another measurement of
                                the same kind; "#36" reads as which one this
                                is. */}
                            {ordinals.has(row.id) ? <span className="waka-list-index" aria-hidden="true">
                              #{ordinals.get(row.id)}
                            </span> : null}
                            <span className="waka-list-date">{dateWords(row.capturedMs, now, locale)}</span>
                            {rest ? <span className="waka-list-rest">{rest}</span> : null}
                          </span>
                    </>;
                    return (
                      <li key={row.id}>
                        <button type="button" className="waka-list-row"
                          onClick={() => pressNote(row)}>
                          {photo ? <>
                            <SavedPhoto id={photo} className="waka-list-photo" />
                            <span className="waka-list-words">{body}</span>
                          </> : body}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}

        {!open && addressError ? <p className="waka-over-status" role="alert">{say('worldNoteOpenFailed')} <button type="button" onClick={() => setAddressAttempt(value => value + 1)}>{say('worldRetry')}</button></p> : null}
        {!open && searching && search.refreshFailed ? <p className="waka-over-status" role="status">{say('worldSearchRefreshFailed')} <button type="button" onClick={refreshSearch}>{say('worldRetry')}</button></p> : null}
        {!open && !searching && !shelfOn && !focus && archiveCursor && phase === 'ready' ? <div className="waka-search-more">
          {archiveMoreFailed ? <p role="alert">{say('worldInspirationsFail')}</p> : null}
          <button type="button" className="waka-over-retry" disabled={archiveMoreBusy} onClick={() => void moreArchive()}>
            {say(archiveMoreBusy ? 'worldInspirationsLoad' : archiveMoreFailed ? 'worldRetry' : 'worldMoreInspirations')}
          </button>
        </div> : null}

        {!open && searching && search.phase === 'ready' && search.cursor ? <div className="waka-search-more">
          {search.moreFailed ? <p role="alert">{say('worldSearchFailed')}</p> : null}
          <button type="button" className="waka-over-retry" disabled={search.moreBusy || search.refreshing} onClick={() => void search.more()}>
            {say(search.moreBusy ? 'worldSearchingInspirations' : search.moreFailed ? 'worldRetry' : 'worldMoreResults')}
          </button>
        </div> : null}

        {/* ONE SURFACE, TWO STATES — NOT A SHEET OVER A SHEET.
            Founder: "modal and a modal is bad, so when user clicks on a box,
            then switch this whole page to that inspiration with a button to
            go back to all."

            Right, and the second layer was never earning its separateness. A
            dialog inside a dialog has two scrims, two Escapes and two ways
            out, and a person who presses Escape has to know which of the two
            they are dismissing — the cost of a stack is paid every time, by
            everyone, for a depth nobody asked for. The archive and one kept
            thing are the same surface at two depths, so the surface simply
            goes to that depth and offers the way back.

            The grid keeps its scroll position because it is not unmounted —
            `open` only decides which half renders — so coming back lands you
            where you were rather than at the top of a reloaded page. */}
        {/* THE MOMENT JUST AFTER A DELETE. A line at the foot of the list,
            in the same type the bar's states use, with the way back beside
            it — the bar itself only exists while a note is open, and the
            note is what just went. */}
        {/* NO UNDO TOAST (founder, 2026-11-26: "lets not have deleted undo.
            instead lets have a trash place and it is truly gone after 30
            days"): a delete goes to Trash, where Restore is. */}
        {!open && eraseFailed ? (
          <p className="waka-over-undo" role="alert">{say("worldDeleteFailed")}</p>
        ) : null}
      </DialogSurface>
      {shareOf ? <ShareSheet target={shareOf} locale={locale} onClose={() => setShareOf(null)} /> : null}
    </div>
    </>
  );
}
