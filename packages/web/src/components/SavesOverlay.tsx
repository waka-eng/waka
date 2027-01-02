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
import { useAgainByItself } from "../lib/again-by-itself";
import { InspirationRelevanceControl } from "./InspirationRelevanceControl";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";

import { ArchiveDays, NearRows, DaysPin, daysMonths, useHeldGround, useObservedHeight } from "./ArchiveDays";
import { SettingsFrame } from "./SettingsFrame";
import { TrashGroups, useTrash } from "./SettingsTrash";
import { DialogSurface } from "./DialogSurface";
import { NotePage } from "./NotePage";
import { PublicSave } from "./PublicSave";
import type { CohortSeat } from "../lib/cohort-membership";
import { SurfaceHeader, useNativeBack } from "./SurfaceHeader";
import { flushSync } from "react-dom";
import { DUR, prefersStillness, scriptEasing } from "../lib/motion";
import { AttachmentPreview, httpUrl } from "./AttachmentPreview";
import { InspirationAttachments } from "./InspirationAttachments";
import { shownAttachmentLabel } from "../lib/attachment-label";
import { NotePicture } from "./NotePicture";
import { carryToSave, lowerSheet } from "../lib/carry";
import { downloadOriginal } from "../lib/picture-download";
import { NoteTools } from "./NoteTools";
import {
  ApiError,
  deleteInspiration,
  updateInspiration,
} from "../lib/api";
import { markListOpened, type ApiProgramLine } from "../lib/api/lists";
import { firstOpen, programMonths } from "../lib/program-days";
import { useProgramLines } from "../lib/use-program-lines";
import { ProgramDays, closedDayOf, wholeOf } from "./ProgramDays";
import { attachToNote } from "../lib/attach-to-note";
import { useArchiveRecorderContext } from "../lib/archive-recorder";
import { canKeep, KEEP_WORDS_LIMIT, whyNotKept, type KeepReadiness } from "../lib/keep-ready";
import { recentPress } from "../lib/press-origin";
import { byTime } from "../lib/archive-days";
import { useMediaQuery } from "../lib/use-media-query";
import { ShareSheet } from "./ShareSheet";
import { inspirationShareTarget, type ShareTarget } from "../lib/share-target";
/* THE SAME DOOR THE WORLD USES. `loadInspirations` is the archive's own
   reader — it pages, it carries the total the server reports, and it holds
   the invariant that a total is never smaller than what arrived. Reaching
   past it to the HTTP layer would have been a second way to read one thing,
   with its own pagination and its own idea of what the archive holds. */
import { loadInspiration, loadInspirations, toAttachmentSummary, type Inspiration } from "../lib/data";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { dictationAvailable, dictationErrorKey, useDictation } from "../lib/use-dictation";
import { useFieldGrows } from "../lib/use-field-grows";
import { DictationRecoveryBar, ListeningView } from "./ListeningView";
import { inspectInspirationPhoto } from "../lib/inspiration-photo";
import { inspectAttachmentFile } from "../lib/api/file-accept";
import { onlyLinks } from "../lib/inspiration-input";
import { besideAddress, calledOnList, inspirationPreview, momentCalled } from "../lib/inspiration-preview";
import { readNoteEdit, writeNoteEdit, clearNoteEdit, bothEdits, editMayStillGo, editNeedsLook, editedNoteGone, saveEditAsNew, sendNoteEditLater } from "../lib/note-edit-drafts";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { anotherAccountHere } from "../lib/whose-session";
import { finishInspirationDelete, readAfterInspirationDeletes, trackInspirationDelete } from '../lib/pending-inspiration-deletes';
import { textLang } from "../lib/text-lang";
import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { HelpHere, useHelpOver } from "./HelpHere";
import { wordsCanStand } from "../lib/note-words";
import { useListFilters, useListScroll, useNothingFound, type ListViewState } from '../lib/list-view-state';
import { forgetFilmPick, useFilmIsThere } from '../lib/season-film';
import { forgetCardLine } from '../lib/waka-card';
import { useArchiveSearch } from '../lib/use-archive-search';
import { SaveBecame, type Has } from "./SaveBecame";

type Phase = "loading" | "ready" | "failed";
/** How long a note's full-text read may take before it is a failed read. */
const NOTE_READ_LIMIT_MS = 20_000;

/** How long "Couldn't download the picture." stays in the bar. */
const DOWNLOAD_SAID_MS = 5000;

/* ═══ IT OPENS OUT OF WHAT OPENED IT, AND GOES BACK INTO IT ═════════════
   Founder law: motion explains, never decorates. The card grows from the
   control that was pressed (the bar's handle, a reading's "From N
   inspirations") so the motion says where it came from, and on the way out
   it shrinks back there, so the motion says where you are going. With no
   press to come from (a cold link) it only clears into view. Under reduced
   motion it is simply there, and simply gone. The world stays behind it,
   dimmed, so the days fade in over home rather than cutting to black. */
/** The offset and scale that put `card` over `from`, for a transform. */
function towards(card: HTMLElement, from: DOMRect): string {
  const to = card.getBoundingClientRect();
  if (!to.width || !to.height) return "none";
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const scale = Math.min(1, Math.max(0.06, Math.max(from.width / to.width, from.height / to.height)));
  return `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${scale.toFixed(3)})`;
}
/** The fallback if a leave's animation never reports its end (a tab in the
    background, an engine that skips it). */
const LEAVE_SLACK_MS = 120;

/**
 * THE PLACES BESIDE THEIR OWN SAVES (founder, 2026-12-30): one for each program
 * they are in, by the program's own name. "remove all the categories for
 * inspirations today and then just have your inspirations and from SNUTI
 * 2027". Saved, Shared and Archived were three words for one thing in three
 * states; what was passed over is simply still there, in its session. No
 * program, no names at the top at all.
 */
export interface SavesPrograms {
  seats: readonly CohortSeat[];
  /** The server has said which: with none, a shared list they were sent cannot be opened. */
  asked: boolean;
  /** The shared list this was opened for (`/lists/:id`): its session stands open and in view. */
  list: string | null;
  onAdded: (itemId: string) => void;
}
const OWN = "";
const BACK_HERE = { fromPlace: true };

/** How long a picture waits to know its room, and what an older one and a thought of two lines each take of it. */
const SPACE_WAIT_MS = 700, SPACE_FOR_WAKA = 340, SPACE_FOR_WORDS = 64;

export function SavesOverlay({ cohort, programs, returned = false, canReview, onRelevanceChanged, onArchiveChanged, onNoteEdited, locale, profileId, scope = null, ownerName, title, onNoteOpen, onBack, gesture = null, note: noteAddress, onNoteAddress, viewState, topRequest, onNewSave, onFilm, onCard, onWaka }: {
  /** The person's cohort seats, on their own archive only: an opened inspiration can be put in any cohort or taken out. */
  cohort?: { seat: CohortSeat; seats?: CohortSeat[]; scope: ProfileStorageScope };
  programs?: SavesPrograms;
  /** Come back to with a step back: the place is as it was left, not opened again. */
  returned?: boolean;
  /** What can be done with what WAKA says of an opened inspiration: the chat its next question begins. Only on the person's own. */
  onWaka?: { /** To the page of who answers day and night. `now`: something was just done. */ somebody?: (now: boolean) => void; /** Absent with no connection: nothing that would do nothing is drawn. */ ask?: (of: { id: string; text: string; sentence: string; asks: readonly string[] }) => void;
    /** "Not quite" about what WAKA says of it (`SaveBecame`): asked on home, as for every other line. */ notQuite?: (of: { id: string; line: string }) => void };
  canReview?:boolean; onRelevanceChanged?:()=>void;
  /** The server has confirmed a change to the live archive. */
  /** The saves changed on the server; `erased` is the one a delete just took. */
  onArchiveChanged?: (erased?: string) => void;
  /** A note has new words on the server: what was said of the old ones may no longer hold. */
  onNoteEdited?: (id: string) => void;
  topRequest?: number;
  /** The one step an empty list offers: the notepad, ready to write in.
      Absent for a list that is not the reader's own to add to. */
  /** Their season, watched back: a word on the list's own line. Only on the person's own, and only where it is open. */
  onFilm?: () => void;
  /** Their card, to hand to somebody: a word on the same line. */
  onCard?: () => void;
  onNewSave?: (/** What they searched for and did not find: written in, so it is not typed twice. */ words?: string) => void;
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
  /** THE "<" AND ESCAPE, ONE HANDLER (nav system R3): on the list it closes
      to home, or goes back to the chat it was opened from; on an open note
      it goes back to the list. */
  onBack: () => void;
  /** The page's address, for the native back gestures. */
  gesture?: string | null;
}): JSX.Element {
  const say = useCallback((key: Parameters<typeof t>[1]) => t(locale, key), [locale]);
  const filmThere = useFilmIsThere(Boolean(onFilm), profileId ?? undefined);
  /* THE CLOSE CALLS THE `onBack` OF THE MOMENT IT LANDS, never one captured
     before (code review, 2026-11-12: a press on the bar under a leaving
     sheet). */
  const onBackNow = useRef(onBack); onBackNow.current = onBack;
  const leaveTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  /* WHAT OPENED IT, read once while this first renders: the press that did
     it (`recentPress`), or what held focus. Its place on screen is where the
     card grows from and shrinks back to, and it is where focus goes home to
     when the archive closes, even after a note has been opened and closed
     inside it in between. */
  /** WAKA's sentence on the open one, as it stands on the page. */
  const [wakaSays, setWakaSays] = useState<string | null>(null);
  const [opener] = useState<Element | null>(() => {
    const pressed = recentPress();
    if (pressed) return pressed;
    const held = typeof document === "undefined" ? null : document.activeElement;
    return held && held !== document.body ? held : null;
  });
  const openerRect = useRef<DOMRect | null>(null);
  if (openerRect.current === null && opener?.isConnected && typeof opener.getBoundingClientRect === "function") {
    const rect = opener.getBoundingClientRect();
    if (rect.width || rect.height) openerRect.current = rect;
  }
  useLayoutEffect(() => () => {
    /* After the commit that removed the card, so "where focus is" is read
       once the card is gone rather than while it is going. */
    queueMicrotask(() => {
      const here = document.activeElement;
      if (opener instanceof HTMLElement && opener.isConnected && (!here || here === document.body || !here.isConnected)) {
        opener.focus({ preventScroll: true });
      }
    });
  }, [opener]);
  /* The dim and the card, found from the dim: the card's own ref is the
     list's scroll memory (`useListScroll`), declared further down. */
  const scrim = useRef<HTMLButtonElement>(null);
  const cardNode = () => scrim.current?.nextElementSibling?.querySelector<HTMLElement>(".waka-days-card") ?? null;
  /* IT ARRIVES ONCE. Back from a note the card is simply there again, where
     it was (founder, 2026-11-27, of the drawer re-rising: "super motion
     sickness"). */
  /* Mounted straight onto a note (a deep link, a reload), the overlay has
     already arrived: closing the note shows the card where it is. */
  const arrived = useRef(Boolean(noteAddress));
  /* THE SAVE THIS PLACE WAS OPENED FOR (a press on home's bubble, a link):
     while the address names it, it is the page, and the list is never drawn
     under it, coming or going. */
  const cameFor = useRef<string | null>(noteAddress ?? null);
  if (cameFor.current !== null && cameFor.current !== noteAddress) cameFor.current = null;
  const onItsWay = useRef<string | null>(null);
  const closing = useRef(false);
  useLayoutEffect(() => {
    const card = cardNode();
    if (arrived.current) return;
    arrived.current = true;
    if (!card) return;
    if (typeof card.animate !== "function") return;
    /* Under reduced motion it is simply there (founder, 2026-11-30). */
    if (prefersStillness()) return;
    const from = openerRect.current;
    card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR.fade, easing: scriptEasing("settle") });
    if (from) card.animate([{ transform: towards(card, from) }, { transform: "none" }], { duration: DUR.glide, easing: scriptEasing("float") });
  });
  /* Trash entered from the list's own last word: its "<", Escape and the
     system's back all return to the list, not out of the sheet (DEL-01). */
  const toList = useRef<(() => void) | null>(null);
  const backOut = useCallback(() => {
    if (toList.current) { toList.current(); return; }
    const card = cardNode();
    if (!card || typeof card.animate !== "function") { onBackNow.current(); return; }
    if (closing.current) return;
    closing.current = true;
    card.dataset.leaving = "1";
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      window.clearTimeout(leaveTimer.current);
      onBackNow.current();
      /* A close that stayed (its handler kept the archive up) brings the
         card back rather than leaving it invisible and unpressable. */
      window.setTimeout(() => {
        if (!card.isConnected) return;
        card.getAnimations?.().forEach((one) => one.cancel());
        scrim.current?.getAnimations?.().forEach((one) => one.cancel());
        delete card.dataset.leaving; closing.current = false;
      }, 1500);
    };
    const still = prefersStillness();
    /* Under reduced motion it is simply gone. */
    if (still) {
      /* Closing until it is gone: a second press is not a second close. A
         close that stayed (its handler kept the archive up) frees it again. */
      card.dataset.leaving = "1";
      onBackNow.current();
      leaveTimer.current = window.setTimeout(() => { if (card.isConnected) { delete card.dataset.leaving; closing.current = false; } }, 1500);
      return;
    }
    const ms = DUR.close;
    const from = opener?.isConnected ? opener.getBoundingClientRect() : openerRect.current;
    /* Home is there under it as it goes, where the platform can (`lib/carry`). */
    if (lowerSheet(card, from && (from.width || from.height) ? towards(card, from) : "none", leave)) return;
    const fade = card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: scriptEasing("settle"), fill: "forwards" });
    if (from && (from.width || from.height)) {
      card.animate([{ transform: "none" }, { transform: towards(card, from) }], { duration: ms, easing: scriptEasing("settle"), fill: "forwards" });
    }
    scrim.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: scriptEasing("settle"), fill: "forwards" });
    fade.addEventListener?.("finish", leave);
    leaveTimer.current = window.setTimeout(leave, ms + LEAVE_SLACK_MS);
  }, [opener]);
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
  const [archiveMoreBusy, setArchiveMoreBusy] = useState(false), [archiveMoreFailed, setArchiveMoreFailed] = useState(false);
  const archiveRequest = useRef<AbortController | null>(null), archivePaging = useRef(false);
  const [addressError, setAddressError] = useState(false), [addressAttempt, setAddressAttempt] = useState(0);
  const { query, setQuery, memory } = useListFilters(viewState);
  const seats = useMemo(() => programs?.seats ?? [], [programs?.seats]);
  /* Which place is on the page: a program's id, or their own. */
  const [shelf, setShelf] = useState<string>(() => (seats.some((seat) => seat.id === memory.place) ? memory.place! : OWN));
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
  /* A phone's days card pins its top; see `pinned` below. MEASURED at
     900px: the 820px card's month, lights and chips scroll away with the
     thread on anything narrower, and the founder's phone board pins them. */
  const narrow = useMediaQuery("(max-width: 900px)");
  const [finding, setFinding] = useState(() => Boolean(memory.findOnOpen));
  useEffect(() => { memory.findOnOpen = false; }, [memory]);
  /* Left by Escape: focus goes back to the glass the search opened from. */
  const leftFind = useRef(false);
  const [activeMonth, setActiveMonth] = useState<string | null>(null);
  /* The glyph opened the field: the caret goes into it. */
  useEffect(() => { if (finding) field.current?.focus({ preventScroll: true }); }, [finding]);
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
  /* The note whose words are being written in, from the first press into them until it closes (`resting`). */
  const [writing, setWriting] = useState<string | null>(null);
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
  /* BY THE NOTE BEING SENT, never by the page (2026-12-29): a note can be left
     while its save is still going, and the next one opened was shut, "Saving",
     until the first had its answer. */
  const [sending, setSending] = useState<ReadonlySet<string>>(() => new Set());
  const nowSending = useCallback((id: string, on: boolean) => setSending((all) => { const next = new Set(all); if (on) next.add(id); else next.delete(id); return next; }), []);
  const [saveFailed, setSaveFailed] = useState(false);
  /* It could not go and goes again by itself (`lib/note-edit-drafts`), here and after this page is left. */
  const [saveWaits, setSaveWaits] = useState(false);
  const [open, setOpen] = useState<Inspiration | null>(null);
  const saving = Boolean(open && sending.has(open.id));
  /* ═══ AN ANSWER TOUCHES THE PAGE ONLY WHILE IT IS THE SAME PAGE (2026-12-29)
     ═══ Everything asked for on a note may be answered after it was left, and
     another opened. The late answer closed that other note, stopped its letters
     being kept, or put its words in the first one's draft. Each opening has a
     number, taken before the asking and compared after it. */
  const openNow = useRef(open); openNow.current = open;
  const opened = useRef(0);
  const [cohortFailed, setCohortFailed] = useState<{ id: string; said: string } | null>(null);
  /* A sheet with no header still answers the system's back (Android's back,
     iOS's edge swipe), as its header did (audit, 2026-11-26). */
  useNativeBack(backOut, !open ? gesture : null);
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
    setDraft(text); setSaveFailed(false); setSaveWaits(false);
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
  const dictation = useDictation(
    () => draftNow.current,
    (text) => { draftNow.current = text; editNow.current(text); },
    locale,
    {
      scope,
      surface: open ? `note:${open.id}` : undefined,
      onKeepAudio: async (file) => {
        const current = openNow.current;
        if (!current) return false;
        return recorder.attach(file, {
          noteId: current.id,
          label: current.preview || draftNow.current.slice(0, 80),
          profileId: profileId ?? null,
        });
      },
    },
  );
  const abortDictation = dictation.abort;
  /* A NOTE THAT CLOSES TAKES ITS MICROPHONE WITH IT, by `abort` and not
     `stop` (review, 2026-11-09): stop asks the engine for one more final,
     which landed in the next note opened. The words already heard are in
     the draft, which is what leaving the note commits. */
  useEffect(() => () => abortDictation(), [open?.id, abortDictation]);
  const reading = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  /* ═══ DELETE AT ONCE, TRASH FOR A MONTH ═══════════════════════════════
     Founder, 2026-11-26: "lets not have deleted undo. instead lets have a
     trash place". The Undo line went then, and its six second wait stayed:
     a save deleted by mistake was in no list and not yet in Trash
     (2026-12-28). The server is told with the press now. */
  const trash = useTrash(profileId ?? undefined, true);
  /* TRASH IS THE ONE PAGE SETTINGS SHOWS (2026-12-28), opened over the list;
     its "<", Escape and the system's back all return to the list. */
  const [inTrash, setInTrash] = useState(false);
  const inTrashNow = useRef(inTrash); inTrashNow.current = inTrash;
  const searching = shelf === OWN && Boolean(query.trim());
  const search = useArchiveSearch(profileId, searching ? query.trim() : null, null, memory);
  const refreshSearch = search.refresh;
  const listScroll = useListScroll(memory, (searching ? search.phase === 'ready' : phase === 'ready') && !open && !noteAddress && !inTrash, JSON.stringify([query, shelf]), topRequest);
  /* WHERE FOCUS GOES WHEN A DELETE TAKES THE NOTE AWAY: the press that
     deleted it goes with the note, so the list it returns to takes it. */
  const focusListNext = useRef(false);
  /* Armed delete on an archive with no shelf — see `onErase` below. */
  const [eraseFailed, setEraseFailed] = useState(false);
  /* ═══ AN ADDRESS THAT LEADS NOWHERE SAYS SO (audit TRB-02, 2026-12-27) ═══
     "nothing is said. The list simply shows." A link to a save that is not
     in this archive (deleted, another owner's, stale) dropped the person on
     the list without a word. One line now, where the list begins; it goes
     when a save is opened. */
  const [noteGone, setNoteGone] = useState<boolean | "kept">(false);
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

  const load = useCallback(async (refreshMatches = true, quiet = false) => {
    archiveRequest.current?.abort();
    const controller = new AbortController(); archiveRequest.current = controller;
    archivePaging.current = false; setArchiveMoreBusy(false); setArchiveMoreFailed(false);
    if (!quiet) setPhase("loading");
    try {
      const { field, reconciled } = await readAfterInspirationDeletes(scope, async () => {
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
      }, () => mounted.current && !controller.signal.aborted, true);
      if (!mounted.current || controller.signal.aborted) return [];
      setArchiveCursor(field.nextCursor);
      /* Newest first here: a grid is read from the top left, and the archive's
         own order is oldest first because the ground lays them down that way. */
      setRows([...field.inspirations].reverse());
      /* NEVER A NUMBER SMALLER THAN WHAT IS ON SCREEN. A stale or wrong total
         coming back below the count of cards would print "4 of 2" — the page
         contradicting itself in one line, which is worse than saying nothing.
         `loadInspirations` already holds this; holding it here too means the
         page cannot be made to lie by a reader that stops holding it. */
      setTotal(Math.max(field.total, field.inspirations.length));
      setPhase("ready");
      if (refreshMatches) refreshSearch();
      // The first read of Trash may have raced the same keepalive delete.
      if (reconciled) void loadTrashAfterDelete.current();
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
  }, [profileId, scope?.accountId, scope?.profileId, refreshSearch, memory]);

  useEffect(() => {
    void load(false);
  }, [load]);
  useAgainByItself(phase === "failed", () => load(true, true));
  useAgainByItself(addressError, () => setAddressAttempt((value) => value + 1));

  const moreArchive = async () => {
    if (!archiveCursor || archivePaging.current || phase !== 'ready') return;
    const controller = archiveRequest.current;
    archivePaging.current = true; setArchiveMoreBusy(true); setArchiveMoreFailed(false);
    try {
      const { field } = await readAfterInspirationDeletes(scope,
        () => loadInspirations(profileId ?? undefined, { signal: controller?.signal, page: { limit: 50, cursor: archiveCursor } }),
        () => mounted.current && !controller?.signal.aborted, true);
      if (!mounted.current || controller?.signal.aborted) return;
      setRows(all => [...new Map([...all, ...[...field.inspirations].reverse()].map(row => [row.id, row])).values()]);
      setArchiveCursor(field.nextCursor === archiveCursor ? undefined : field.nextCursor);
      memory.archivePages = (memory.archivePages ?? 1) + 1;
    } catch { if (mounted.current && !controller?.signal.aborted) setArchiveMoreFailed(true); }
    finally { if (archiveRequest.current === controller) { archivePaging.current = false; setArchiveMoreBusy(false); } }
  };

  const loadTrash = trash.load;
  const loadTrashAfterDelete = useRef(loadTrash);
  loadTrashAfterDelete.current = loadTrash;

  const forgetNote = recorder.forget, unforgetNote = recorder.unforget, markDeleting = recorder.setDeleting;
  /* A DELETE BEGINS: no clip is sent to the note until it is refused or
     sent, and its lines say it was deleted (review, 2026-10-22). */
  const beginDelete = useCallback((id: string) => {
    markDeleting(id, profileId ?? null, true);
    forgetNote(id, profileId ?? null);
  }, [forgetNote, markDeleting, profileId]);
  const commitErase = useCallback((pending: { row: Inspiration; at: number }) => {
    beginDelete(pending.row.id);
    trackInspirationDelete(scope, pending.row.id);
    /* On an agent's archive the delete names the agent's profile; the
       request outlives the tab, so a close right after the press loses nothing. */
    void deleteInspiration(pending.row.id, { ...(profileId ? { profile: profileId } : {}), keepalive: true })
      // The clip can land again once this profile restores its inspiration.
      .then(() => {
        finishInspirationDelete(scope, pending.row.id);
        forgetFilmPick(scope, pending.row.id);
        forgetCardLine(scope, pending.row.id);
        /* an edit still waiting for it goes with it, or it would come back as a new one */
        try { clearNoteEdit(scope, pending.row.id, readNoteEdit(scope, pending.row.id)?.revision ?? null); } catch { /* storage refused */ }
        markDeleting(pending.row.id, profileId ?? null, false);
        onArchiveChanged?.(pending.row.id);
        refreshSearch();
        return loadTrash();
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
  }, [beginDelete, loadTrash, markDeleting, onArchiveChanged, profileId, scope?.accountId, scope?.profileId, unforgetNote]);

  const eraseOpen = useCallback((row: Inspiration) => {
    const at = Math.max(0, rows.findIndex((item) => item.id === row.id));
    setRows((all) => all.filter((item) => item.id !== row.id));
    setHiddenSearchIds(previous => new Set(previous).add(row.id));
    setTotal((count) => count === null ? count : Math.max(0, count - 1));
    setOpen(null);
    setEraseFailed(false);
    focusListNext.current = true;
    commitErase({ row, at });
  }, [commitErase, rows]);

  /** Something came back from Trash: the list under it has it again. */
  const cameBack = (id: string) => {
    onArchiveChanged?.();
    showSearchId(id);
    void load();
  };
  const openRestored = async (id: string) => {
    const at = opened.current, detail = await loadInspiration(id, profileId ?? undefined);
    /* they have opened something else, or left Trash, since */
    if (!mounted.current || opened.current !== at || !inTrashNow.current) return;
    setQuery(''); setShelf(OWN); memory.place = undefined; setInTrash(false);
    setRows(all => byTime(all, detail));
    pressNote(detail);
  };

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
  /* TWO DEVICES (2026-12-29). Changed on another one since it was opened here:
     nothing was written, so it is read again, and both versions stand in the
     field. A save that could not go waits and is sent by itself. */
  const readAgain = useRef<(id: string, mine?: string) => void>(() => undefined);
  const notSaved = useCallback((id: string, at: number, revision: string | null, error: unknown) => {
    const waits = editMayStillGo(error) && sendNoteEditLater(scope, id, revision);
    /* WHOEVER IS ON THE PAGE NOW, the words that were sent are kept first: to
       go by themselves, or for a look, which home points to. */
    if (!waits) editNeedsLook(scope, id, revision);
    const same = () => mounted.current && opened.current === at && openNow.current?.id === id;
    if (error instanceof ApiError && error.code === 'changed_elsewhere') {
      if (same()) readAgain.current(id, draftNow.current);
      /* left, and opened again before the answer: what was sent is on the device */
      else if (mounted.current && openNow.current?.id === id) readAgain.current(id);
      return;
    }
    const failed = () => { if (!same()) return; setSaveWaits(waits); setSaveFailed(true); };
    if (editedNoteGone(error)) {
      /* Deleted on another device: the words go on as a note of their own. */
      void (async () => {
        /* Or somebody else is signed in, and it is not theirs to see: it waits for its writer. */
        if (scope && await anotherAccountHere(scope.accountId)) { const later = sendNoteEditLater(scope, id, revision); if (same()) { setSaveWaits(later); setSaveFailed(true); } return null; }
        return saveEditAsNew(scope, id);
      })().then((kept) => {
        if (kept === null || !mounted.current) return;
        if (!kept) { failed(); return; }
        setRows((all) => all.filter((row) => row.id !== id));
        if (openNow.current && openNow.current.id !== id) return;
        setOpen(null); setNoteGone("kept"); tellAddress.current?.("missing", id);
      });
      return;
    }
    failed();
  }, [scope]);
  /** What was sent is what is stored now, on whichever page that note stands. */
  /* How many times the open one's words were changed here: what WAKA said of the old ones is not said of the new. */
  const [rewritten, setRewritten] = useState({ visit: -1, times: 0 });
  const nowStored = useCallback((id: string, at: number, revision: string | null, was: string, words: string) => {
    clearEdit(id, revision);
    /* left and opened again meanwhile: read again, nothing can be written in it until now */
    if (opened.current !== at) { if (openNow.current?.id === id) readAgain.current(id); return; }
    editRevision.current = null;
    setStored((held) => (held && held.id === id && held.text === was ? { ...held, text: words } : held));
    if (words.trim() !== was.trim()) setRewritten(was => ({ visit: at, times: was.times + 1 }));
  }, [clearEdit]);
  /* CHANGED, AND LEFT BY "<" (2026-12-31): the page that would have had the way to somebody is gone, so it stands on the list. */
  /* With no network the page of this inspiration could not be read again: who answers lies over it. */
  const [helpOver, helpPage] = useHelpOver(locale);
  const [leftHelp, setLeftHelp] = useState<Help | null>(null);
  const leaveNote = useCallback(async () => {
    const note = open;
    const words = draft.trim();
    if (!note) return;
    if (stored?.id === note.id && stored.text !== null && words !== stored.text.trim()) { const heard = helpIn(words); if (heard) setLeftHelp(was => orHeard(was, heard)); }
    /* Pressed while it is still being sent: it is on its way, and if it does
       not arrive it goes by itself. A dead network held the page for a minute. */
    if (saving) { if (sendNoteEditLater(scope, note.id, editRevision.current)) setOpen(null); return; }
    if (editConflict) { setOpen(null); return; }
    /* Not read yet (or the read failed): nothing typed can have reached the
       draft, and the preview is not the note — so leaving writes nothing. */
    const base = stored && stored.id === note.id ? stored.text : null;
    /* CLEARED WORDS ARE AN EDIT ONCE THE WHOLE TEXT IS HERE — when the note
       still holds an attachment, which is the create rule: a save may have
       no words beside a photo or a file. A note that would end with neither
       is not written (the server refuses it too); its stored words stay, and
       the page said so while it was empty (`placeholder` below). */
    /* Too long to be one note (the bar says so): it stays as this device's edit, and nobody is held here. */
    if (base === null || words.length > KEEP_WORDS_LIMIT || words === base.trim() || !wordsCanStand(words, note.attachments.length)) { setOpen(null); return; }
    const revision = editRevision.current, at = opened.current;
    /* It has been said that it goes by itself, so nobody is held on the page. */
    if (saveWaits) { setOpen(null); return; }
    nowSending(note.id, true);
    setSaveFailed(false);
    try {
      await updateInspiration(note.id, { text: words, was: base.trim() }, profileId ? { profile: profileId } : {});
      onNoteEdited?.(note.id);
      if (!mounted.current) { clearEdit(note.id, revision); return; }
      nowStored(note.id, at, revision, base, words);
      /* The list holds what the page loaded, so it has to agree without a
         refetch — otherwise going back reveals the old first line. */
      setRows((all) => all.map((row) => (row.id === note.id ? { ...row, preview: inspirationPreview(words, row.attachments) } : row)));
      refreshSearch();
      if (opened.current === at) setOpen(null);
    } catch (error) {
      notSaved(note.id, at, revision, error);
    } finally {
      if (mounted.current) nowSending(note.id, false);
    }
  }, [draft, open, saving, stored, profileId, editConflict, saveWaits, scope, clearEdit, nowSending, nowStored, notSaved, onNoteEdited]);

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
  const keepOpenNote = useCallback(async (quiet = false) => {
    const note = open;
    const words = draft.trim();
    const state = keepReady.current;
    if (!note || !state || !canKeep(state)) return;
    /* `canKeep` already refuses an unread note through `hasWords`; this is
       the same fact asked at the write, so no future change to that field can
       make a preview reach the server. */
    if (!stored || stored.id !== note.id || stored.text === null) return;
    const revision = editRevision.current, at = opened.current, was = stored.text;
    nowSending(note.id, true);
    if (!quiet) setSaveFailed(false);
    try {
      await updateInspiration(note.id, { text: words, was: was.trim() }, profileId ? { profile: profileId } : {});
      onNoteEdited?.(note.id);
      if (!mounted.current) { clearEdit(note.id, revision); return; }
      /* What is stored now, which is what dims the button again. */
      nowStored(note.id, at, revision, was, words);
      /* Saved by hand, it is read again. */
      if (!quiet) {
        setWriting(at => at === note.id ? null : at);
        /* And the caret goes with it: a letter typed into words that are only being read was lost. */
        if (document.activeElement === page.current) page.current?.blur();
      }
      /* Both copies, for the reason `leaveNote` gives about the list and the
         reason `attach` gives about the snapshot: the grid behind must not
         show the old first line, and the note in front must agree that it is
         saved or the button never dims. */
      setRows((all) => all.map((row) => (row.id === note.id ? { ...row, preview: inspirationPreview(words, row.attachments) } : row)));
      refreshSearch();
      setOpen((card) => (card && card.id === note.id ? { ...card, preview: inspirationPreview(words, card.attachments) } : card));
      if (opened.current !== at) return;
      setEditConflict(false); setSaveWaits(false); setSaveFailed(false);
      setEditUnavailable(false);
    } catch (error) {
      notSaved(note.id, at, revision, error);
    } finally {
      if (mounted.current) nowSending(note.id, false);
    }
  }, [draft, open, saving, stored, profileId, editConflict, clearEdit, nowSending, nowStored, notSaved, onNoteEdited]);
  useAgainByItself(saveWaits && Boolean(open), () => keepOpenNote(true));

  /* Whether the address has left the open note since it first named it
     (see "WHETHER THE ADDRESS HAS LEFT THE OPEN NOTE" below). */
  const addressFor = useRef<{ id: string; named: boolean; left: boolean } | null>(null);
  // The archive intentionally caps each list row at three attachments.
  // The opened note uses the full, already authorized response instead.
  // A refresh after an upload can overtake the original note read; only the
  // latest completed attachment read for this visit may replace its list.
  const attachmentRead = useRef(0), attachmentApplied = useRef(0);
  // A successful finalize already names the stored file. Show it immediately,
  // even if a subsequent read is slow, offline, or an older snapshot.
  const confirmedAttachments = useRef(new Map<string, Inspiration["attachments"][number]>());
  const showConfirmedAttachment = useCallback((id: string, attachment: Awaited<ReturnType<typeof attachToNote>>) => {
    if (!mounted.current || openNow.current?.id !== id || attachment?.inspirationId !== id) return;
    const item = toAttachmentSummary(attachment);
    confirmedAttachments.current.set(item.id, item);
    setOpen(card => card?.id === id && !card.attachments.some(each => each.id === item.id)
      ? { ...card, attachments: [...card.attachments, item] } : card);
  }, []);
  const applyFullAttachments = useCallback((detail: Inspiration, visit: number, serial: number) => {
    if (!mounted.current || opened.current !== visit || serial < attachmentApplied.current || !Array.isArray(detail.attachments)) return;
    attachmentApplied.current = serial;
    for (const item of detail.attachments) confirmedAttachments.current.delete(item.id);
    const stillConfirmed = [...confirmedAttachments.current.values()];
    setOpen(card => {
      if (card?.id !== detail.id) return card;
      const prior = new Map(card.attachments.map(item => [item.id, item]));
      return { ...card, attachments: [...detail.attachments.map(item =>
        item.type === "link" && prior.has(item.id) ? { ...item, label: prior.get(item.id)!.label } : item), ...stillConfirmed] };
    });
  }, []);
  const refreshOpenAttachments = useCallback(async (id: string) => {
    if (openNow.current?.id !== id) return;
    const visit = opened.current, serial = ++attachmentRead.current;
    const detail = await loadInspiration(id, profileId ?? undefined);
    applyFullAttachments(detail, visit, serial);
  }, [profileId, applyFullAttachments]);
  /* READ ONE NOTE IN FULL. A newer read (another note, or Try again) aborts
     the older, and a reply for a note no longer open is dropped by id — so a
     slow answer can never seed the wrong page. */
  const readNote = useCallback((id: string, held?: Inspiration & { text: string }, mine?: string) => {
    reading.current?.abort();
    const controller = new AbortController();
    const visit = opened.current, serial = ++attachmentRead.current;
    reading.current = controller;
    setStored({ id, text: null, failed: false });
    /* BOUNDED: a read that never answers ends as a failed read (Try again),
       never an editor stuck "Opening…" */
    const limit = window.setTimeout(() => {
      if (reading.current !== controller) return;
      setStored((held) => (held && held.id === id && held.text === null ? { id, text: null, failed: true } : held));
      controller.abort();
    }, NOTE_READ_LIMIT_MS);
    /* already read whole on its way here: not asked for twice */
    (held ? Promise.resolve(held) : loadInspiration(id, profileId ?? undefined, controller.signal))
      .finally(() => window.clearTimeout(limit))
      .then((detail) => {
        if (!mounted.current || controller.signal.aborted) return;
        setStored((held) => (held && held.id === id ? { id, text: detail.text, failed: false } : held));
        applyFullAttachments(detail, visit, serial);
        const recovered = readNoteEdit(scope, id);
        editRevision.current = recovered?.revision ?? null;
        const here = mine ?? recovered?.text;
        const apart = here !== undefined && here.trim() !== detail.text.trim() && (mine !== undefined || recovered!.base.trim() !== detail.text.trim());
        const words = here === undefined ? detail.text : apart ? bothEdits(here, detail.text) : here;
        setDraft(words);
        setEditConflict(apart);
        /* What stands in the field is what the device keeps, over the words it was joined with. */
        if (apart) try { editRevision.current = writeNoteEdit(scope, id, detail.text, words, editRevision.current)?.revision ?? null; } catch { /* the field still holds it */ }
        setEditUnavailable(false);
      })
      .catch(() => {
        if (!mounted.current || controller.signal.aborted) return;
        setStored((held) => (held && held.id === id ? { id, text: null, failed: true } : held));
      });
  }, [profileId, scope, applyFullAttachments]);
  readAgain.current = (id, mine) => readNote(id, undefined, mine);
  const openNote = useCallback((row: Inspiration, whole?: Inspiration & { text: string }) => {
    /* Opened fresh, by a press or by its address: no departure yet. */
    addressFor.current = { id: row.id, named: false, left: false };
    opened.current += 1;
    confirmedAttachments.current.clear();
    setOpen(row);
    setDraft(""); setWriting(null);
    setSaveFailed(false); setSaveWaits(false);
    readNote(row.id, whole);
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
  /* WHAT IT WAS KEPT FROM: a link's own card, under the words it prompted; over
     them when they are only its address (2026-12-29: a bare address was the
     first thing read, over the title that says what it is). By the words as
     saved, so nothing changes place while they type. */
  const cardFirst = Boolean(open && onlyLinks(stored?.text ?? open.preview, open.attachments));
  const linkCards = open?.attachments.filter(item => item.type === "link").map(item => <AttachmentPreview key={item.id} item={item} locale={locale} quiet />);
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
      const attachment = await attachToNote(file, {
        noteId: note.id,
        profileId: profileId ?? null,
        /* A STATEMENT ABOUT BYTES THAT WERE READ, on the photo side: the
           sniffer returns one of seven image types or throws, so there is
           no third answer left to guess at. */
        type: asFile ? "file" : "image",
      });
      if (!mounted.current) return;
      // Finalize succeeded; a failed read is not a failed upload.
      showConfirmedAttachment(note.id, attachment);
      void load(true, true);
      void refreshOpenAttachments(note.id).catch(() => undefined);
    } catch {
      if (mounted.current) setAttachFailedFor(note.id);
    } finally {
      if (mounted.current) setAttachingFor((was) => (was === note.id ? null : was));
    }
  }, [load, open, profileId, refreshOpenAttachments, showConfirmedAttachment]);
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
    void load(true, true);
    const id = openNow.current?.id;
    if (id && here.has(id)) {
      for (const item of fresh) {
        if (item.target.noteId === id && (item.target.profileId ?? null) === (profileId ?? null)) {
          showConfirmedAttachment(id, item.attachment);
        }
      }
      void refreshOpenAttachments(id).catch(() => undefined);
    }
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
  /* READ, THEIR WORDS; WRITTEN IN, ALL THEY KEPT (2026-12-28): an address
     pasted beside the words has its own card under them, so it stands in the
     field only once the field is pressed. With no card it is never left out. */
  const resting = loaded && writing !== open?.id && draft === stored?.text && Boolean(open?.attachments.some(item => item.type === "link"));
  /* READ OR WRITTEN IN (founder, 2026-12-30, of a page where most of what could be pressed was
     about adding: "못생겼고 헷갈림"). Read, the foot is "<" and ⋯, as on every page somebody
     only looks at; the tools and Save come with the first press into the words, with an edit
     that was not saved, and with anything on its way. */
  const looking = loaded && writing !== open?.id && draft === stored?.text && !dictation.active && !recording.error;
  /* A picture, a link or a recording with no words has no empty field under it: the ⋯ adds some. */
  // A URL by itself is one actionable card, not a card plus a duplicate
  // editable address. Edit in the note menu still reveals the exact words.
  // Keep the text visible for an unverified address or a note with other media.
  const linkOnlyReading = looking && cardFirst && !open?.fromProgram && Boolean(open?.attachments.length)
    && open!.attachments.every(item => item.type === "link" && Boolean(httpUrl(item.url)));
  const wordless = (stored?.failed ? open?.preview === inspirationPreview("", open?.attachments) : looking && !draft.trim()) && Boolean(open?.attachments.length);
  const write = () => { if (!open) return; flushSync(() => setWriting(open.id)); const field = page.current; field?.focus(); field?.setSelectionRange(field.value.length, field.value.length); };
  /* A few words stand at the middle, as everything on WAKA's night does; a longer text is read from its
     edge. By what is kept, never by what is being typed: nothing moves under the caret. */
  const brief = (stored?.text ?? open?.preview ?? "").length <= 140;
  /* And as WAKA's words are, their lines are even, until a letter is changed: then they stay where they are typed. */
  const even = brief && (!loaded || draft === stored?.text);
  /* THE ROOM A PICTURE HAS is known before it is drawn, and never changes under it: what WAKA has
     to say of it is read beside it, and is given a second; later than that, its room is kept free. */
  const openIs = open?.id ?? null;
  const [read, setRead] = useState<{ id: string; has: Has } | null>(null);
  const [space, setSpace] = useState<{ id: string; has: Has | "late" } | null>(null);
  const spaceRead = useCallback((has: Has) => { if (openIs) setRead({ id: openIs, has }); }, [openIs]);
  /* From the press, whatever is slow: their words, or what WAKA has to say. And a picture that stands is never taken away
     again: not when the words are read a second time, nor when they could not be read at all (2026-12-30). */
  useEffect(() => {
    if (!openIs) return;
    const late = window.setTimeout(() => setSpace(was => was?.id === openIs ? was : { id: openIs, has: "late" }), SPACE_WAIT_MS);
    return () => { window.clearTimeout(late); setSpace(null); setRead(null); };
  }, [openIs]);
  const known = stored?.failed ? "none" as const : loaded && read?.id === openIs ? read?.has : undefined;
  if (openIs && known && space?.id !== openIs) setSpace({ id: openIs, has: known });
  const article = useRef<HTMLElement>(null), pictured = openPictures.length === 1;
  const spaceIs = space?.id === openIs ? space?.has : undefined;
  const [across, setAcross] = useState(() => window.innerWidth);
  useEffect(() => {
    const turned = () => setAcross(window.innerWidth);
    window.addEventListener("resize", turned);
    return () => window.removeEventListener("resize", turned);
  }, []);
  /* Measured before it is seen, and again only when the phone is turned: a word added or the
     close ones opened leave the picture as it was. */
  useLayoutEffect(() => {
    const page = article.current, picture = page?.querySelector<HTMLElement>(".waka-note-seen > .waka-note-picture");
    if (!page || !picture || !spaceIs || !pictured) return;
    /* The close ones are out while it is measured, and a page that short goes to its top. */
    const scroller = page.closest<HTMLElement>(".waka-over--note"), at = scroller?.scrollTop ?? 0;
    page.dataset.measuring = "";
    const left = picture.getBoundingClientRect().height - (spaceIs !== "late" ? 0 : loaded || !open?.preview.trim() ? SPACE_FOR_WAKA : SPACE_FOR_WAKA + SPACE_FOR_WORDS);
    delete page.dataset.measuring;
    /* With no room left at all it is as small as it goes: unset, it was as large as with nothing under it (MEASURED at 320x568). */
    page.style.setProperty("--held", `${Math.max(0, Math.floor(left))}px`);
    if (scroller && at) scroller.scrollTop = at;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: their words arriving later leave it as it stands
  }, [spaceIs, pictured, across, openIs]);
  const page = useRef<HTMLTextAreaElement>(null);
  const pageWords = !open ? "" : resting ? besideAddress(draft) : loaded ? draft : calledOnList(locale, open, true);
  /* A moment of a talk has no words of its own: its page says which moment it is (2026-12-31; it said only what it lacked). */
  const moment = loaded ? momentCalled(locale, open?.fromProgram) : null;
  useFieldGrows(page, pageWords, `${open?.id} ${loaded} ${stored?.failed} ${dictation.active} ${linkOnlyReading}`);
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
    recording: recording.phase !== "idle" || dictation.listening || dictation.transcribing,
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
    letters: draft.trim().length,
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
    if (open || inTrash || !focusListNext.current) return;
    focusListNext.current = false;
    (document.querySelector<HTMLElement>(".waka-list-row") ?? field.current)?.focus({ preventScroll: true });
  }, [open, rows]);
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
  /* An edit that needed a look, and the inspiration it was of is gone: the
     words go on as a new one, as they do when that is met on the page. */
  const noteLost = useRef<(id: string) => void>(() => undefined);
  noteLost.current = (id) => {
    setNoteGone(true); tellAddress.current?.('missing', id);
    if (scope && readNoteEdit(scope, id)?.look) void anotherAccountHere(scope.accountId).then((other) => !other && saveEditAsNew(scope, id)).then((kept) => { if (kept && mounted.current) setNoteGone("kept"); });
  };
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
    /* ANOTHER SAVE TOOK ITS PLACE (a connection pressed): that press pushes
       its own address, and a close of the first here stepped straight back
       out of it, onto the list (2026-12-28, seen in a browser). */
    if (openId) return;
    const left = addressFor.current?.id === was && addressFor.current.left;
    /* The note has let go: its departure record ends with it, so a later
       opening of the same note starts clean (and can be closed on screen). */
    addressFor.current = null;
    if (noteAddress === was && !left) { letGo.current = was; tellAddress.current?.("close", was); }
  }, [openId, addressed, noteAddress]);
  useEffect(() => {
    if (!addressed) return;
    if (letGo.current !== null && letGo.current !== noteAddress) letGo.current = null;
    if (!noteAddress || open || letGo.current === noteAddress) return;
    /* THE SAVE THIS PLACE WAS OPENED FOR IS READ BY ITS ID, ONCE, and the
       list landing meanwhile neither restarts nor replaces that read. */
    const straight = cameFor.current === noteAddress;
    if (straight && onItsWay.current === noteAddress) return;
    const row = rows.find((item) => item.id === noteAddress) ?? (searching ? search.rows.find(item => item.id === noteAddress) : undefined);
    if (row) { openNote(row); return; }
    /* Not in this archive (deleted, another owner's, a stale link): the
       address stops naming it rather than promising a page it cannot open. */
    if (!straight && (phase !== 'ready' || searching && search.phase !== 'ready')) return;
    if (!straight && !archiveCursor && (total ?? rows.length) <= rows.length) { noteLost.current(noteAddress); return; }
    let active = true;
    const wanted = () => straight ? mounted.current && cameFor.current === noteAddress : active;
    if (straight) onItsWay.current = noteAddress;
    setAddressError(false);
    void loadInspiration(noteAddress, profileId ?? undefined).finally(() => { if (onItsWay.current === noteAddress) onItsWay.current = null; }).then(detail => {
      if (wanted() && !openNow.current) openNote(detail, detail);
    }).catch(error => {
      if (!wanted()) return;
      if (error instanceof ApiError && [403, 404].includes(error.status)) noteLost.current(noteAddress);
      else setAddressError(true);
    });
    return () => { active = false; };
  }, [addressed, noteAddress, open, rows, phase, openNote, searching, search.rows, search.phase, profileId, addressAttempt, archiveCursor, total]);
  /** A row press: the note opens here and now, and its address is pushed. */
  /* THE ROW A NOTE WAS OPENED FROM takes focus back when the note closes,
     at the scroll it was left at, rather than the card's first control. */
  const cameFrom = useRef<string | null>(memory.from ?? null);
  const pressNote = useCallback((row: Inspiration, /** A save beside the open one: the list still returns to its own row. */ beside = false) => {
    carryToSave(row.id, () => {
      cameFrom.current = row.id;
      if (!beside) { memory.from = row.id; memory.keep?.(); }
      setNoteGone(false);
      openNote(row);
      tellAddress.current?.("open", row.id);
    });
  }, [openNote, memory]);
  /* A save the open one is close to, opened in its place: from the list if it
     is there, else read by its id. A failed read stays on this note. */
  const toConnected = useCallback((id: string) => {
    const listed = rows.find(row => row.id === id) ?? search.rows.find(row => row.id === id);
    if (listed) { pressNote(listed, true); return; }
    /* Read first, so asked again on arrival: another may be open by then, or this one written in. */
    const at = opened.current, words = draftNow.current;
    void loadInspiration(id, profileId ?? undefined).then(detail => { if (mounted.current && opened.current === at && openNow.current && draftNow.current === words) pressNote(detail, true); }).catch(() => undefined);
  }, [rows, search.rows, pressNote, profileId]);

  // Deleted items and an explicitly scoped evidence list remain local views.
  // The main archive uses server search over complete owned material.
  const needle = query.trim().toLowerCase();

  const listPhase = searching ? search.phase : phase;
  const shown = useMemo(() => {
    if (searching) return search.rows.filter(row => !hiddenSearchIds.has(row.id));
    return rows.filter((row) => !needle || row.preview.toLowerCase().includes(needle));
  }, [searching, search.rows, hiddenSearchIds, rows, needle]);
  useNothingFound(memory, searching && search.phase === 'ready' && shown.length === 0);
  const foundRows = useMemo(() => {
    const near = new Set(search.meaning), of = (how: 'time' | 'words' | undefined) => shown.filter(row => row.foundBy === how && !near.has(row.id));
    const byId = new Map(shown.map(row => [row.id, row]));
    return { time: of('time'), phrase: of(undefined), words: of('words'), near: search.meaning.map(id => byId.get(id)).filter((row): row is Inspiration => Boolean(row)) };
  }, [shown, search.meaning]);

  /**
   * NOW, ONE CLOCK FOR THE WHOLE RENDER RATHER THAN ONE PER ROW.
   *
   * Every month, day and light is relative to a single moment. Read
   * fresh inside the loop, a list straddling a midnight or a seven-day
   * boundary could light today on one strip and not the next, or date two neighbours
   * from two different "today"s. One clock for the whole render.
   */
  /* AND IT MOVES WITH THE CLOCK: re-read each minute and whenever the page
     comes back into view, so a card left open across midnight lights the
     new today. A save stamped after it is filed as today (`archiveMonths`). */
  const [now, setNow] = useState(() => Date.now());
  /* By the day each was deleted, newest first: the thread the saves are. */
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 60_000);
    const seen = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", seen);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", seen); };
  }, []);

  /* More of the archive is behind the server's cursor: the end of the
     thread reads it as it scrolls near (founder, 2026-11-30, dropping
     "Earlier months": "let the user scroll"). */
  const earlierArchive = !searching && Boolean(archiveCursor) && phase === 'ready';
  /* THE END OF THE THREAD READS THE NEXT PAGE as it scrolls into view, the
     button beside it staying for a keyboard and for a read that failed. */
  const endOfList = useRef<HTMLDivElement | null>(null);
  const readOn = useRef<() => void>(() => undefined);
  readOn.current = () => {
    if (open || inTrash) return;
    if (searching) { if (search.phase === 'ready' && search.cursor && !search.moreBusy && !search.moreFailed && !search.refreshing) void search.more(); return; }
    if (earlierArchive && !archiveMoreBusy && !archiveMoreFailed) void moreArchive();
  };
  const endWatch = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    const node = endOfList.current, scroller = listScroll.ref.current;
    if (!node || !scroller || typeof IntersectionObserver !== 'function') return undefined;
    const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) readOn.current(); }, { root: scroller, rootMargin: '0px 0px 240px 0px' });
    watch.observe(node);
    endWatch.current = watch;
    return () => { watch.disconnect(); if (endWatch.current === watch) endWatch.current = null; };
    /* The end and its scroller are new nodes whenever the card remounts (a
       note opened and closed) or the list gives way to Trash. */
  }, [open, inTrash, listScroll.ref]);
  /* AN END STILL IN VIEW KEEPS READING (code review, 2026-11-30). The
     observer only speaks when the end CROSSES its margin, so a tall window
     over a short page, or a tag that hides most of a page, left the end
     sitting in view with nothing to say, and the older months never came.
     Each time a page lands, the read settles or the filter changes, the end
     is looked at again (observing anew reports where it is now), and reading
     goes on until the end is out of reach or there is nothing more. */
  useEffect(() => {
    const watch = endWatch.current, node = endOfList.current;
    if (!watch || !node) return;
    watch.unobserve(node);
    watch.observe(node);
  }, [rows.length, shown.length, phase, archiveCursor, archiveMoreBusy, search.phase, search.cursor, search.moreBusy, query, shelf]);

  useLayoutEffect(() => {
    if (open || noteAddress || !cameFrom.current) return;
    const row = listScroll.ref.current?.querySelector<HTMLElement>(`[data-save="${cameFrom.current}"]`);
    /* Gone (deleted from the note): nothing to come back to. */
    if (!row) { if (phase === 'ready') { cameFrom.current = null; memory.from = undefined; } return; }
    cameFrom.current = null; memory.from = undefined; memory.keep?.();
    row.focus({ preventScroll: true });
    /* Back where it was, unless that is under the held top: then just far
       enough to be seen (the scroller's padding is the held top's height). */
    row.scrollIntoView?.({ block: 'nearest' });
  });

  /* ═══ ON A PHONE (≤900px), THE TOP IS PINNED (founder's phone board,
     2026-11-30): the month the thread is showing, its lights and the tag
     chips stay while the thread scrolls; search is a glyph that opens into
     the field, and closes again when it is left empty. */
  const pinned = narrow;
  /* ── A PROGRAM'S PLACE ── */
  const told = useRef(programs?.onAdded); told.current = programs?.onAdded;
  const lineAdded = useCallback((line: ApiProgramLine) => { told.current?.(line.id); void load(false, true); }, [load]);
  const program = useProgramLines(scope, seats.length > 0, lineAdded);
  const seat = seats.find((one) => one.id === shelf) ?? null;
  const months = useMemo(() => (seat ? programMonths(seat, program.lines, now) : []), [seat, program.lines, now]);
  /* Back from a talk's page: as it was left, and as far down. Read once, as it opens. */
  const leftAt = useRef(returned && memory.place ? memory.scrollTop : null);
  const [openSessions, setOpenSessions] = useState<ReadonlySet<string>>(() => new Set(memory.openSessions ?? []));
  const standing = useRef(new Map<string, number>());
  const goTo = useCallback((place: string) => {
    if (place === shelf) return;
    /* Each place is come back to where it was left. */
    standing.current.set(shelf, memory.scrollTop);
    memory.scrollTop = standing.current.get(place) ?? 0;
    memory.place = place || undefined;
    setShelf(place);
  }, [shelf, memory]);
  /* Their programs can be known a moment after the page is, on a reload above all: the place they chose is theirs then. */
  useLayoutEffect(() => {
    if (shelf === OWN && seats.some((one) => one.id === memory.place)) setShelf(memory.place!);
  }, [seats, shelf, memory]);
  /* Left the program, or it ended for them: the place goes, theirs stays. */
  useEffect(() => { if (shelf !== OWN && !seats.some((one) => one.id === shelf)) goTo(OWN); }, [seats, shelf, goTo]);
  const unfold = useCallback((keys: readonly string[], revealDate?: string) => setOpenSessions((was) => {
    if (keys.every((key) => was.has(key)) && (!revealDate || !was.has(revealDate))) return was;
    const next = new Set([...was, ...keys]);
    if (revealDate) next.delete(revealDate);
    memory.openSessions = [...next]; return next;
  }), [memory]);
  const toggleSession = useCallback((key: string) => setOpenSessions(was => {
    const next = new Set(was);
    if (next.has(key)) next.delete(key); else next.add(key);
    memory.openSessions = [...next];
    return next;
  }), [memory]);
  /* THE NEWEST DAY STANDS OPEN, and the session a list was opened for. Once for
     each time the place is opened, so a day that arrives later moves nothing. */
  const openedFor = useRef<string | null>(null);
  const wanted = programs?.list ?? null;
  useEffect(() => { openedFor.current = null; }, [wanted]);
  const askedLine = wanted && program.phase === "ready" ? program.lines.find((line) => line.listId === wanted) : undefined;
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!askedLine || asked.current === wanted) return;
    asked.current = wanted;
    if (leftAt.current !== null && memory.place) return;
    if (seats.some((one) => one.id === askedLine.groupId)) goTo(askedLine.groupId);
  }, [askedLine, wanted, shelf, seats, goTo]);
  const listGone = Boolean(wanted) && (seats.length ? program.phase === "ready" && !askedLine : programs?.asked === true);
  useLayoutEffect(() => {
    if (!seat || program.phase !== "ready" || !months.length || openedFor.current === seat.id) return;
    openedFor.current = seat.id;
    if (leftAt.current !== null) {
      const down = leftAt.current; leftAt.current = null;
      if (memory.openSessions !== undefined) { requestAnimationFrame(() => { if (listScroll.ref.current) listScroll.ref.current.scrollTop = down; }); return; }
    }
    const mine = askedLine?.groupId === seat.id ? wanted : null;
    const day = mine ? months.flatMap(month => month.days).find(day => day.sessions.some(one => one.lines.some(line => line.listId === mine))) : undefined;
    unfold(firstOpen(months, mine), day ? closedDayOf(seat.id, day.key) : undefined);
    const session = day?.sessions.find(one => one.lines.some(line => line.listId === mine));
    if (session) requestAnimationFrame(() => document.querySelector(`[data-session="${session.key}"]`)?.scrollIntoView({ block: "start" }));
  }, [seat, program.phase, months, askedLine, wanted, unfold, memory, listScroll.ref]);
  const seenLists = useRef(new Set<string>());
  const listsSeen = useCallback((ids: string[]) => {
    for (const id of ids) if (!seenLists.current.has(id)) { seenLists.current.add(id); void markListOpened(id).catch(() => seenLists.current.delete(id)); }
  }, []);
  /** Their own copy of a line they added. */
  const openAdded = useCallback((id: string) => {
    const listed = rows.find((row) => row.id === id);
    if (listed) { pressNote(listed); return; }
    void loadInspiration(id, profileId ?? undefined).then((detail) => { if (mounted.current && !openNow.current) pressNote(detail); }).catch(() => program.again());
  }, [rows, pressNote, profileId, program.again]);
  /* A copy deleted from its own page can be added again. */
  const noteStands = Boolean(open), noteStood = useRef(false);
  useEffect(() => { if (!noteStands && noteStood.current && seats.length) program.again(); noteStood.current = noteStands; }, [noteStands]);
  /* SEARCH IS A GLYPH UNTIL IT IS ASKED FOR, ON A DESK TOO (2026-12-27; the
     past-chats list's rule, written for both). On a desk the field stood
     open over the whole column, the heaviest thing on a sheet of five
     saves; it is the phone's glyph now, at the end of the top's line, and
     opens into the field in that same line, so nothing under it moves.
     Replaces, for the field only, "on a desk it is search and the chips"
     (2026-11-30). */
  const findOpen = finding || Boolean(query);
  /* NOTHING SAVED, NOTHING TO SEARCH AND NO MONTH TO NAME (2026-12-28): the
     empty list is its one sentence and its one step. */
  const trashHolds = Boolean(trash.items?.length);
  const nothingYet = !searching && phase === "ready" && rows.length === 0 && !seats.length;
  toList.current = inTrash ? () => { focusListNext.current = true; setInTrash(false); } : null;
  const pinMonths = useMemo(() => daysMonths(shown, now), [shown, now]);
  /* With two names at the top there is no third word there: the month stands in the list. */
  const pinMonth = !seats.length ? (pinMonths.find(month => month.key === activeMonth) ?? pinMonths[0]!) : undefined;
  /* Held on a desk too, but never in Trash, whose own head is held. */
  const held = !narrow;
  const [heldTop, setHeldTop] = useState<HTMLDivElement | null>(null);
  useObservedHeight(pinned || held ? heldTop : null, "--days-top-h", ".waka-days-card");
  const heldKey = `${shown.length}|${query}|${shelf}|${inTrash}|${program.lines.length}|${openSessions.size}`;
  useHeldGround(pinned || held ? heldTop : null, "top", heldKey);
  const findField = (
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
                    onBlur={() => { if (!query.trim()) setFinding(false); }}
                    /* Escape leaves the search, not the list; a second one leaves the list. */
                    onKeyDown={(event) => {
                      if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
                      event.preventDefault(); event.stopPropagation();
                      leftFind.current = true; setQuery(""); setFinding(false);
                    }}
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
                      aria-label={say("worldInspirationsSearchClear")} title={say("worldInspirationsSearchClear")}
                      onClick={() => {
                        setQuery("");
                        setFinding(true);
                        field.current?.focus();
                      }}
                    />
                  ) : null}
                </div>
  );
  /* The words on the top's line: they stay while the field is open at the foot. */
  const topWords = <>
    {onCard ? <button type="button" className="waka-days-trash" data-act="card" onClick={onCard}>{say("handCardOpen")}</button> : null}
    {filmThere ? <button type="button" className="waka-days-trash" data-act="film" onClick={onFilm}>{say("filmOpen")}</button> : null}
    {trashHolds ? <button type="button" className="waka-days-trash" onClick={() => setInTrash(true)}>{say("worldDeletedShelf")}</button> : null}
  </>;
  const chips = seats.length ? (
                <div className="waka-tabs" role="tablist" aria-label={say("worldInspirationsShelves")}>
                  {[{ id: OWN, name: say("worldMenuField") }, ...seats].map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      role="tab"
                      data-shelf={place.id || "own"}
                      aria-selected={shelf === place.id}
                      className={`waka-tab${shelf === place.id ? " waka-tab--on" : ""}`}
                      lang={textLang(place.name)}
                      onClick={() => {
                        goTo(place.id);
                        if (place.id !== OWN) {
                          setQuery("");
                          setFinding(false);
                        }
                      }}
                    >
                      <span>{place.name || say("togetherDoor")}</span>
                    </button>
                  ))}
                </div>
  ) : null;


  /* ON ITS WAY, IT IS ALREADY ITS OWN PAGE (founder, 2026-12-28): the lights
     in the words' column with the bar's place kept, not an empty list. */
  const opening = !open && noteAddress && cameFor.current === noteAddress && !noteGone && !addressError;
  if (opening) return (
    <div className="waka-page waka-page--note">
      <DialogSurface className="waka-over waka-over--note" aria-label={title} motion="modal" modal={false} escapeLeavesAsModal={false} onClose={onBack}>
        <article className="waka-over-one">
          <p className="waka-note-loading" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say("worldInspirationsLoad")}</span></p>
        </article>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} srTitle={title} />
      </DialogSurface>
    </div>
  );
  return (
    <>
      {helpPage}
      {open ? (
        /* ═══ AN OPEN NOTE IS A PAGE, NOT A COLUMN IN THE ARCHIVE ═════════
           Founder: "it should go to the same exact UI as when I'm creating a
           new inspiration." The note keeps the notepad's own geometry and is
           left the notepad's way, by its "<" and by the bar; the days card
           comes back exactly where it was when the note closes. */
        <div className="waka-page waka-page--note">
          <DialogSurface
            className="waka-over waka-over--note"
            aria-label={title}
            motion="modal"
            /* A page, reached from a bar that stays: Tab walks out into it
               (see `DialogSurface`'s header). */
            modal={false}
            escapeLeavesAsModal={false}
            onClose={onBack}
          >
            {/* ═══ IT IS A NOTE, NOT A RECORD WITH AN EDIT MODE ═══════════════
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

               DELETE IS ONE PRESS, and a month in Trash (`eraseOpen`). It used
               to ask first, because it could not be taken back; it can now. */}
            <article key={open.id} ref={article} className="waka-over-one" data-note={open.id} data-brief={brief ? (even ? "even" : "") : undefined} data-has={spaceIs} data-beside={open.attachments.some(item => item.type === "image") ? "" : undefined}>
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
                  reserves for a verb ABOUT the note. One press, then Trash
                  — see `eraseOpen`. */}
              <NotePage
                locale={locale}
                whenMs={open.capturedMs}
                back={{ kind: "back", onBack }}
                gesture={gesture}
                /* ALREADY KEPT, SO NOT "SAVING TO": the owner and the moment. */
                owner={ownerName}
                aside={cohort ? <PublicSave key={open.id} id={open.id} savedMs={open.capturedMs} scope={cohort.scope} seat={cohort.seat} seats={cohort.seats} locale={locale} onFailed={(said) => setCohortFailed({ id: open.id, said })} /> : undefined}
              >
                {canReview&&profileId&&loaded?<InspirationRelevanceControl key={open.id} id={open.id} profileId={profileId} locale={locale} onChanged={onRelevanceChanged}/>:null}
                {/* ═══ THE PICTURE IS THE PAGE (founder, 2026-11-27, approving
                    the picture-saves board) ═══ Each picture at the column's
                    full width, trimmed of the other phone, a tap to see it
                    whole (`NotePicture`), and nothing under it repeats it
                    (founder, 2026-12-30: what WAKA reads off a screenshot is
                    for WAKA). Somebody who cannot see it hears the words as
                    the picture's description. */}
                <div className="waka-note-two">
                <div className="waka-note-seen" data-many={openPictures.length > 1 ? "" : undefined}>
                {open.attachments.filter(item => item.type === "image").map(item => (
                  <NotePicture key={item.id} id={item.id} label={shownAttachmentLabel(locale, item)} says={item.words?.text} locale={locale} size={item.size} />
                ))}
                </div>
                <div className="waka-note-said">
                <InspirationAttachments items={open.attachments.filter(item => item.type !== "link" && item.type !== "image")} locale={locale} quiet alone={loaded && !(stored?.text ?? "").trim() && open.attachments.length === 1} />

                {cardFirst ? linkCards : null}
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
                  : !loaded && !stored?.failed ? <p className="waka-note-loading" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say("worldInspirationsLoad")}</span></p>
                  : wordless || linkOnlyReading ? null : <>{moment ? <p className="waka-note-moment" lang={textLang(moment)}>{moment}</p> : null}<textarea ref={page}
                  className="jar-panel-text waka-note-page" dir="auto" lang={textLang(pageWords)}
                  /* UNTIL THE FULL TEXT ARRIVES the list's preview stands in,
                     read-only, so the page does not open blank — and nothing
                     typed can land in it, because there is no draft yet. */
                  value={pageWords}
                  onFocus={() => setWriting(open.id)}
                  readOnly={saving || !loaded}
                  {...(onlyLinks(loaded ? draft : open.preview, open.attachments) ? { "data-only-link": "" } : {})}
                  /* THE EMPTY INSPIRATION SAYS WHAT IT NEEDS: with nothing
                     attached and no words it cannot be saved, so Save stays dim
                     and this line says words or a photo will do. */
                  /* AND A PICTURE'S EMPTY LINE IS THE NOTEPAD'S (2026-12-29): it was
                     there and could be written on, and nothing showed it. */
                  placeholder={!loaded ? undefined : open.attachments.length === 0 && !moment ? say("worldNoteNeedsSomething") : moment || openPictures.length ? say("worldComposeLeadPlaceholder") : undefined}
                  aria-busy={!loaded && !stored?.failed}
                  /* what it holds, not the act of saving another (2026-12-29) */
                  aria-label={say("worldWordsOfThisInspiration")}
                  /* Never written from the resting words: they are not the whole text. */
                  onChange={(event) => { if (resting) setWriting(open.id); else editOpenNote(event.target.value); }}
                /></>}

                {cardFirst ? null : linkCards}
                {!dictation.active && dictation.hasSavedClip ? <DictationRecoveryBar locale={locale} dictation={dictation} /> : null}

                {/* WHAT IT BECAME: its line, the saves it is close to and the
                    readings it feeds (`SaveBecame`). Its saves open in place
                    only while no unsaved word could be left behind. Its reads
                    begin with the press; it stands once the words do. What it said of
                    the old words goes when the new ones are saved, and is asked again. */}
                {!stored?.failed ? <SaveBecame key={`became-${open.id}-${rewritten.times}`} saved={rewritten.visit === opened.current} waits={saveWaits ? draft : undefined} onSomebody={saveWaits ? helpOver : onWaka?.somebody} onSaid={setWakaSays} onRead={spaceRead} stands={loaded} theirs={stored?.text ?? open.preview} id={open.id} profileId={profileId ?? null} locale={locale}
                  onAsk={onWaka?.ask ? (sentence, asks) => onWaka.ask?.({ id: open.id, text: (stored?.text ?? "").trim(), sentence, asks }) : undefined}
                  onOpen={saving || draft.trim() !== (stored?.text ?? "").trim() ? undefined : toConnected} /> : null}
                </div>
                </div>

                {/* ═══ AND ITS STATE GOES TO THE BAR WITH EVERYTHING ELSE'S ══
                    Founder: "states should show and disappear in the bottom
                    bar only." They are in the bar below, beside the tools
                    they belong to, rather than in the middle of the words. */}
              </NotePage>
              {/* THE NOTE BAR, THE SAME PILL THE NOTEPAD AND A CHAT WRITE INTO
                  (nav system R7): `NoteTools` renders `NoteBar`. */}
              <NoteTools
            looking={looking ? { label: say(draft.trim() ? "worldEditWording" : "worldAddAWord"), write } : undefined}
            /* Back, the one way out, in the bar as on the save page */
            backLabel={say("worldGoBack")}
            onBack={onBack}
            attaching={attaching}
            saving={saving}
            recording={recording}
            /* the notepad's recorder is running under this page: one
               microphone at a time */
            recordDisabled={recorder.blocked}
            failed={cohortFailed?.id === open.id && cohortFailed.said ? cohortFailed.said : attachFailed ? say("worldComposerUploadFailed") : whyNotKept(keepState) === "worldComposerTooLong" ? say("worldComposerTooLong") : saveFailed ? say(saveWaits ? "worldSendsItself" : "worldClaimCorrectFailed") : recording.error ? say(recording.error) : dictation.keptAsAudio ? say("worldComposerDictateKeptAudio") : dictationErrorKey(dictation.error, { engineRefused: dictation.engineRefused }) ? say(dictationErrorKey(dictation.error, { engineRefused: dictation.engineRefused })!) : editUnavailable ? say("worldNoteDraftUnavailable") : editConflict ? say("worldNoteDraftConflict") : downloadFailed ? say("worldPictureDownloadFailed") : ""}
            /* STRIPPED: the idle "Saved" status. Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience".
               AND "UNSAVED CHANGES" (2026-12-28): Save in full ink says it.
               It went from the notepad's bar for that on 2026-11-08 and was
               missed here, where a phone cut it to "아직 저…". */
            status={saving ? say("worldSaving") : ""}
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
            fileWord={say("worldComposeSlashFile")}
            /* THE NOTEPAD'S OWN WORDS, not a second string meaning the same
               thing. One act, one name — and `worldSaveInspiration` is already
               what a screen reader hears for this on the other note page. A
               separate "Save changes" here would be the product admitting the
               two pages are two pages. */
            /* the button that did not save is the one that tries again, as on the notepad (2026-12-28) */
            keepLabel={say(saveFailed && !saving ? "worldRetry" : "worldSave")}
            canKeep={canKeepOpenNote}
            onKeep={() => { void keepOpenNote(); }}
            eraseLabel={say("worldDelete")}
            /* Every owned profile gets thirty-day recovery. */
            /* NOT WHILE ITS CLIP IS ON ITS WAY (review, 2026-10-22): deleting
               the note mid-upload leaves the clip nowhere to land */
            eraseDisabled={recorder.isSending(open.id, profileId ?? null)}
            onErase={() => {
              /* NEVER A LIVE MICROPHONE WITH NO STOP: the recording belongs to
                 the note being deleted, so it is cancelled with it (review,
                 2026-10-17). Every owned profile uses the same recovery. */
              /* ONLY A RECORDING MADE ON THIS NOTE (review, 2026-10-22): the
                 recorder is shared, and another note's clip still being handed
                 over is that note's, not this delete's. */
              const recordingHere = recorder.forNote?.noteId === open.id && (recorder.forNote?.profileId ?? null) === (profileId ?? null);
              const silence = () => { if (recording.phase !== "idle" && recordingHere) void recording.cancel(); };
              silence(); eraseOpen(open);
            }}
            /* A screenshot is already something worth sharing, with or without words. */
            shareLabel={loaded && (draft.trim() || openPictures.length) ? say("worldShareInspirationTitle") : undefined}
            notQuiteLabel={onWaka?.notQuite && wakaSays && !saving && draft.trim() === (stored?.text ?? "").trim() ? say("worldReadingNotQuite") : undefined}
            onNotQuite={() => { if (wakaSays) onWaka?.notQuite?.({ id: open.id, line: wakaSays }); }}
            onShare={() => setShareOf(inspirationShareTarget(locale, { text: draft.trim(), capturedMs: open.capturedMs, attachments: open.attachments }))}
            /* The original of each picture it holds, untrimmed. */
            downloadLabel={openPictures.length === 1 ? say("worldPictureDownload") : undefined}
            onDownload={() => downloadPicture(open)}
            onFile={(file, door) => void attach(file, door)}
              />
            </article>
          </DialogSurface>
        </div>
      ) : inTrash ? (
        /* ═══ ONE TRASH (2026-12-28) ═══ It was drawn twice: here as the
           saves' thread with a ⋯ on each row, in Settings as rows that open
           in place. It is Settings' own page in both now. Replaces "TRASH IS
           THE SAVES' OWN ROWS" (audit TRASH-01, 2026-12-27) and `TrashRow`. */
        <DialogSurface className="waka-account" aria-label={say("worldDeletedShelf")} escapeLeavesAsModal={false} focusFirst={false} onClose={backOut}>
          <SettingsFrame locale={locale} title={say("worldDeletedShelf")} back={{ kind: "back", onBack: backOut }}
            line={trashHolds ? <p className="waka-settings-note">{say("worldDeletedKeptFor")}</p> : null}>
            <TrashGroups locale={locale} profileId={profileId ?? undefined} trash={trash} onRestored={cameBack} onOpen={openRestored} />
          </SettingsFrame>
        </DialogSurface>
      ) : (
        <>
          {/* THE DIM UNDER IT, while it grows out of what opened it and
              shrinks back. Now the days fill the whole window on a desk as on
              a phone (founder, 2026-11-30), nothing of the home is left
              uncovered to press, so the way out is never a press outside:
              it is "Back", Escape and the platform's back. Hidden from
              a screen reader; a scrim is not a control. */}
          <button type="button" ref={scrim} className="waka-days-scrim" tabIndex={-1} aria-hidden="true" onClick={backOut} />
          <div className="waka-page waka-page--days">
            {/* ═══ THE WHOLE WINDOW, NOT A CARD (founder, 2026-11-30, of the
                820 by 704 card on a desk: "Just make it fill the whole page.
                This box makes it very 답답해."). The chosen design is still
                "C · Days": the archive read by month and day, a strip of day
                lights, a thread, now on the night itself in a centred column.
                It is a real dialog: focus is held inside, Escape and "Back to
                now" close it, and focus goes back to what opened it. No X in
                a corner. */}
            <DialogSurface
              {...listScroll}
              className="waka-over waka-over--archive waka-days-card"
              aria-label={title}
              escapeLeavesAsModal={false}
              onClose={backOut}
            >
              {/* ═══ THE SAVES LEAVE THE WAY EVERY PAGE LEAVES (the second look,
                  2026-12-28; founder: "이거 뒤로 못 돌아가는거 별로인디") ═══ The
                  list was the last place still wearing the grabber: a bar of
                  light at the very top, on a sheet of its own grey, while the
                  past chats, a chat, an opened save, Principles, Settings and
                  Trash all leave by the "<" at the left end of the bar's line.
                  It is that "<" now, on every width (`SurfaceHeader`'s foot),
                  and the list stands on the night like the rest. Its month is
                  its title, so the header's own is for a reader only.
                  REPLACES "THE GRABBER, the place's way out" (2026-12-06) and
                  "SAVES ON A PHONE IS A SHEET" (2026-12-06).
                  TRASH IS REACHED FROM SETTINGS and its "<" goes back there
                  (founder, 2026-11-27: "always have a place to come back to"). */}
              <SurfaceHeader locale={locale} className="waka-days-head"
                back={{ kind: "close", onBack: backOut }}
                srTitle={title} />
              {/* ═══ THE TOP, HELD WHILE THE THREAD SCROLLS (founder, 2026-11-30).
                  On a phone it is the pin: the month the thread is in, a search
                  glyph that opens into the field, the lights and the chips. On a
                  desk ("Just make it fill the whole page. This box makes it very
                  답답해.") it is search and the chips, with each month's name and
                  lights held just under them (`ArchiveDays`).
                  ONE ELEMENT IN EVERY LAYOUT, its class switched, and the field
                  always its first child, so crossing the phone width while
                  typing never remounts the input (code review, 2026-11-30). */}
              <div ref={setHeldTop} className={`waka-days-top${pinned ? " waka-days-pin" : held ? " waka-days-top--held" : ""}`}>
                {nothingYet ? null : shelf !== OWN ? (
                  <span className="waka-days-tools" aria-hidden="true" />
                ) : findOpen ? <>{findField}{pinned && (onCard || filmThere || trashHolds) ? <span className="waka-days-tools">{topWords}</span> : null}</> : (
                  <span className="waka-days-tools">
                  {/* WHERE A DELETED SAVE WENT, SAID ON THE LINE A DELETE COMES BACK
                      TO (2026-12-28). It was the list's last word (audit DEL-01,
                      2026-12-27): months of saves had to be scrolled past, and
                      read on, before it was there. A word, not a can: beside a
                      search glyph a bare can says "delete". Nothing in Trash, no word. */}
                  {topWords}
                  <button type="button" ref={(node) => { if (node && leftFind.current) { leftFind.current = false; node.focus({ preventScroll: true }); } }} className="waka-days-find-open" aria-label={say("worldInspirationsSearch")} title={say("worldInspirationsSearch")} onClick={() => setFinding(true)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                  </button>
                  </span>
                )}
                {nothingYet ? null : pinned ? (
                  <DaysPin month={pinMonth} now={now} locale={locale} chips={chips} finding={searching} />
                ) : chips}
              </div>
              {listGone ? <p className="waka-over-status" data-list-gone role="status">{say("listUnavailable")}</p> : null}
              {noteGone ? <p className="waka-over-status" role="alert">{say(noteGone === "kept" ? "worldNoteGoneKept" : "worldNoteGone")}</p> : null}
              {leftHelp ? <HelpHere help={leftHelp} locale={locale} /> : null}
              {eraseFailed ? <p className="waka-over-status" role="alert">{say("worldDeleteFailed")}</p> : null}

              {seat ? (
                program.phase === "loading" ? (
                  <p className="waka-over-status waka-over-wait" role="status">
                    <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span className="sr-only">{say("worldInspirationsLoad")}</span>
                  </p>
                ) : program.phase === "failed" ? (
                  <p className="waka-over-status waka-over-empty" role="alert">{say("worldInspirationsFail")} <button type="button" onClick={program.again}>{say("worldRetry")}</button></p>
                ) : months.length ? (
                  <ProgramDays programId={seat.id} timezone={seat.timezone} months={months} now={now} locale={locale}
                    added={program.added} refused={program.refused} open={openSessions} pinned={pinned}
                    onToggleSession={toggleSession} onWhole={(key) => unfold([wholeOf(key)])}
                    onAdd={(line) => void program.add(line)} onOpenSave={openAdded} onSeen={listsSeen} onLeave={() => memory.keep?.()} talkState={BACK_HERE} />
                ) : <p className="waka-over-status waka-over-empty" data-program-empty>{say("programPlaceEmpty")}</p>
              ) : listPhase === "loading" ? (
                /* WAITING IS THE APP'S THREE LIGHTS, NOT A SENTENCE (founder,
                   2026-12-26, of "Searching…" alone on this sheet: "off").
                   The words stay for a screen reader. */
                <p className="waka-over-status waka-over-wait" role="status">
                  <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                  <span className="sr-only">{say(searching ? 'worldSearchingInspirations' : "worldInspirationsLoad")}</span>
                </p>
              ) : listPhase === "failed" ? (
                /* ONE WAY TO SAY "TRY AGAIN" ON A SHEET (2026-12-26): the sentence
                   and its quiet word on one line, as every other trouble on
                   this sheet and in the chat already says it. The boxed
                   button under it was this state's alone. */
                <p className={`waka-over-status${searching ? "" : " waka-over-empty"}`} role="alert">
                  {say(searching ? 'worldSearchFailed' : "worldInspirationsFail")} <button type="button" onClick={() => searching ? refreshSearch() : void load()}>{say("worldRetry")}</button>
                </p>
              ) : !searching && rows.length === 0 ? (
                /* AN EMPTY PLACE IS SAID ONCE, ON THE CENTRE LINE (audit SAV-05,
                   2026-12-27: "one 13px grey line in the corner of an empty
                   screen"), as the empty chats list says it. AND IT GIVES ITS ONE
                   STEP (founder, 2026-12-28: every place helps the person to
                   a better question, a thought or an act), as the empty day
                   page does. */
                <p className="waka-over-status waka-over-empty">{say("worldInspirationsEmpty")}
                  {onNewSave ? <button type="button" onClick={() => onNewSave()}>{say("worldCaptureInspiration")}</button> : null}</p>
              ) : shown.length === 0 ? (
                <p className="waka-over-status waka-over-empty">
                  {/* An empty time says so, by the name they gave it (2026-12-29). */}
                  {search.time ? formatMessage(locale, search.time.beside ? "worldTimeWithoutWords" : "worldTimeEmpty", { time: search.time.said }) : say("worldInspirationsNoHits")}
                  {/* A search alone is cleared as a search, in plain words on the
                      sentence's line (audit, 2026-11-26: "Clear filters" with no
                      filters, as an outlined pill). */}
                  {onNewSave && !(search.time && !search.time.beside) ? <button type="button" onClick={() => onNewSave(query)}>{say("worldCaptureInspiration")}</button> : null}
                </p>
              ) : searching && query.trim() ? (
                /* HOW EACH WAS FOUND, IN ORDER (2026-12-29): made in the time they
                   named; the phrase as typed; its words apart; and, when words fail
                   (journeys audit, item 8), close in meaning. What changes says so in
                   one quiet line, so nothing is passed off as what it is not. */
                <>
                  {search.time && !foundRows.time.length && (!search.time.beside || !foundRows.phrase.length && !foundRows.words.length)
                    ? <p className="waka-over-status">{formatMessage(locale, search.time.beside ? "worldTimeWithoutWords" : "worldTimeEmpty", { time: search.time.said })}</p> : null}
                  {([['time', null], ['phrase', search.time ? formatMessage(locale, 'worldSearchSaidInIt', { words: query.trim() }) : null], ['words', foundRows.time.length || foundRows.phrase.length ? say('worldSearchAllWords') : null]] as const)
                    .map(([how, label]) => foundRows[how].length ? <Fragment key={how}>
                      {label ? <p className="waka-over-status waka-search-meaning">{label}</p> : null}
                      <ArchiveDays rows={foundRows[how]} now={now} locale={locale} onOpen={pressNote} pinned={pinned} found onActiveMonth={setActiveMonth} />
                    </Fragment> : null)}
                  {foundRows.near.length ? <>
                    <p className="waka-over-status waka-search-meaning">{say('worldSearchCloseInMeaning')}</p>
                    <NearRows rows={foundRows.near} now={now} locale={locale} onOpen={pressNote} />
                  </> : null}
                </>
              ) : (
                <ArchiveDays rows={shown} now={now} locale={locale} onOpen={pressNote}
                  pinned={pinned} found={Boolean(query.trim()) || seats.length > 0} onActiveMonth={setActiveMonth} />
              )}
              <div ref={endOfList} className="waka-days-end" aria-hidden="true" />
              {addressError ? <p className="waka-over-status" role="alert">{say('worldNoteOpenFailed')} <button type="button" onClick={() => setAddressAttempt(value => value + 1)}>{say('worldRetry')}</button></p> : null}
              {searching && search.refreshFailed ? <p className="waka-over-status" role="status">{say('worldSearchRefreshFailed')} <button type="button" onClick={refreshSearch}>{say('worldRetry')}</button></p> : null}
              {/* MORE IS A WORD, AND ITS TROUBLE IS THE ONE LINE (third walk, 2026-12-26):
                  it was the last boxed button on a sheet, with its failure a
                  sentence stacked over the box. Law 5, the fourth look. */}
              {shelf === OWN && !searching && archiveCursor && phase === 'ready'
                ? <MoreLine busy={archiveMoreBusy} failed={archiveMoreFailed} onMore={() => void moreArchive()}
                    words={{ more: say('worldMoreInspirations'), failed: say('worldInspirationsFail'), retry: say('worldRetry'), busy: say('worldInspirationsLoad') }} /> : null}

              {shelf === OWN && searching && search.phase === 'ready' && search.cursor
                ? <MoreLine busy={search.moreBusy || search.refreshing} waiting={search.moreBusy} failed={search.moreFailed} onMore={() => void search.more()}
                    words={{ more: say('worldMoreResults'), failed: say('worldSearchFailed'), retry: say('worldRetry'), busy: say('worldSearchingInspirations') }} /> : null}
            </DialogSurface>
          </div>
        </>
      )}
      {shareOf ? <ShareSheet target={shareOf} locale={locale} onClose={() => setShareOf(null)} /> : null}
    </>
  );
}

/** The end of a list that has more: one line, the word in full ink. When
 *  reading on fails the line says so and the word becomes Try again; while
 *  it reads, the word gives way to the three lights (waiting never speaks). */
function MoreLine({ busy, waiting = busy, failed, onMore, words }: {
  busy: boolean; waiting?: boolean; failed: boolean; onMore: () => void;
  words: { more: string; failed: string; retry: string; busy: string };
}): JSX.Element {
  return (
    <p className="waka-over-status waka-search-more" role={failed ? 'alert' : undefined}>
      {failed ? <>{words.failed} </> : null}
      <button type="button" disabled={busy} onClick={onMore}>
        {waiting ? <><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{words.busy}</span></> : failed ? words.retry : words.more}
      </button>
    </p>
  );
}
