/**
 * One-by-one broadcasted inspiration review UI (goal `broadcast-lists`).
 *
 * Always opens straight in One-by-one mode with ONLY three controls per card:
 *   1. Save            — promotes the item into Saved inspirations and advances
 *   2. Add a thought   — reveals an optional note input, saves both together, and advances
 *   3. Pass            — moves the item into Archived (passed) and advances
 *
 * Accepts a unified queue of cards from one or many broadcasts (`BroadcastSitting`
 * or `ListDetail`). Deciding a card stays at the same slot and wraps to the first
 * undecided card when past the end; dots cover the current broadcast only.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { ApiError } from "../lib/api/http";
import {
  dismissBroadcastItem,
  type ApiBroadcastItemKind,
  type ApiReaderBroadcastListDetail,
} from "../lib/api/lists";
import { formatListItemSaveText } from "../lib/broadcast-lists";
import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { saveListItem } from "../lib/save-list-item";
import { textLang } from "../lib/text-lang";
import { useNetworkGone } from "../lib/use-network-gone";
import { useSaveOutbox } from "../lib/use-save-outbox";
import { notifyBroadcastFeedChanged } from "../lib/use-together-door";
import { listItemsWaiting, watchOutbox } from "../lib/week-outbox";
import { HelpHere } from "./HelpHere";

export interface BroadcastReviewCard {
  id: string;
  listId: string;
  groupName: string;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  saveTimes: number;
  dismissedAt: string | null;
}

interface QueueState {
  cards: BroadcastReviewCard[];
  index: number;
  decidedIds: Set<string>;
}

type QueueAction =
  | { type: "decide"; itemId: string }
  | { type: "step"; delta: -1 | 1 }
  | { type: "append"; cards: BroadcastReviewCard[] };

function initQueue({
  cards,
  initialItemId,
}: {
  cards: readonly BroadcastReviewCard[];
  initialItemId: string | null;
}): QueueState {
  const list = [...cards];
  const start = initialItemId ? list.findIndex((card) => card.id === initialItemId) : 0;
  return {
    cards: list,
    index: start >= 0 ? start : 0,
    decidedIds: new Set<string>(),
  };
}

function queueReducer(state: QueueState, action: QueueAction): QueueState {
  if (action.type === "decide") {
    const pos = state.cards.findIndex((card) => card.id === action.itemId);
    const decidedIds = new Set(state.decidedIds);
    decidedIds.add(action.itemId);
    if (pos < 0) return { ...state, decidedIds };
    const nextCards = [...state.cards.slice(0, pos), ...state.cards.slice(pos + 1)];
    if (nextCards.length === 0) {
      return { cards: [], index: 0, decidedIds };
    }
    /* Stay at the same slot; if that was the final card, wrap to the first undecided card. */
    let nextIndex = state.index;
    if (pos < state.index) nextIndex = state.index - 1;
    if (nextIndex >= nextCards.length) nextIndex = 0;
    return { cards: nextCards, index: nextIndex, decidedIds };
  }
  if (action.type === "step") {
    if (state.cards.length <= 1) return state;
    const nextIndex = Math.max(0, Math.min(state.cards.length - 1, state.index + action.delta));
    return nextIndex === state.index ? state : { ...state, index: nextIndex };
  }
  const existingIds = new Set(state.cards.map((card) => card.id));
  const fresh = action.cards.filter((card) => !existingIds.has(card.id) && !state.decidedIds.has(card.id));
  if (!fresh.length) return state;
  const nextIndex = state.cards.length === 0 ? 0 : state.index;
  return { ...state, cards: [...state.cards, ...fresh], index: nextIndex };
}

function linkHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function ListReader({
  scope,
  cards: initialCards,
  locale,
  initialItemId = null,
  endTitle,
  onReach,
  onEmpty,
  onDone,
}: {
  scope: ProfileStorageScope;
  cards: readonly BroadcastReviewCard[];
  locale: SupportedLocale;
  /** Optional item id to start on (e.g. from the center character). */
  initialItemId?: string | null;
  /** Override ending copy when queue completes (`listOneEndTitle` by default). */
  endTitle?: string;
  /** Called once per `listId` the first time a card from that list is shown. */
  onReach?: (listId: string) => void;
  /** Called before showing the end screen to check once more for newly arrived cards. */
  onEmpty?: () => Promise<BroadcastReviewCard[]>;
  /** Called when the user finishes the queue and taps Done. */
  onDone?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const networkGone = useNetworkGone(), outbox = useSaveOutbox(scope);

  const [queue, dispatch] = useReducer(queueReducer, { cards: initialCards, initialItemId }, initQueue);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorByItem, setErrorByItem] = useState<Record<string, string>>({});
  const [waitingCount, setWaitingCount] = useState<number>(() => listItemsWaiting(scope).size);
  const [emptyCheck, setEmptyCheck] = useState<"idle" | "checking" | "done" | "failed">("idle");
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");

  const noteFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const busyRef = useRef(busyId);
  busyRef.current = busyId;
  const reachedRef = useRef<Set<string>>(new Set());
  const decidedRef = useRef(queue.decidedIds);
  decidedRef.current = queue.decidedIds;

  const currentItem = queue.cards.length > 0 ? queue.cards[Math.min(queue.index, queue.cards.length - 1)]! : null;

  // Report each broadcast list the moment one of its cards is actually shown.
  useEffect(() => {
    if (!currentItem) return;
    if (reachedRef.current.has(currentItem.listId)) return;
    reachedRef.current.add(currentItem.listId);
    onReach?.(currentItem.listId);
  }, [currentItem?.listId, onReach]);

  // Before showing the end screen, check once more for broadcasts that arrived mid-sitting.
  useEffect(() => {
    if (queue.cards.length > 0) {
      setEmptyCheck("idle");
      return;
    }
    if (!onEmpty) {
      setEmptyCheck("done");
      return;
    }
    let alive = true;
    setEmptyCheck("checking");
    void onEmpty()
      .then((incoming) => {
        if (!alive) return;
        const fresh = incoming.filter((card) => !decidedRef.current.has(card.id));
        if (fresh.length > 0) {
          dispatch({ type: "append", cards: fresh });
          setEmptyCheck("idle");
        } else {
          setEmptyCheck("done");
        }
      })
      .catch(() => {
        if (!alive) return;
        setEmptyCheck("failed");
      });
    return () => {
      alive = false;
    };
  }, [queue.cards.length, onEmpty, checkAttempt]);

  // Reset inline note composer whenever the active card changes.
  useEffect(() => {
    setNoteOpen(false);
    setNoteText("");
  }, [currentItem?.id]);

  // Focus the note input smoothly when expanded.
  useEffect(() => {
    if (noteOpen) noteFieldRef.current?.focus({ preventScroll: true });
  }, [noteOpen]);

  // Track queued offline saves so the quiet waiting line clears when they land.
  useEffect(() => {
    setWaitingCount(listItemsWaiting(scope).size);
    return watchOutbox((news) => {
      if (news.scope.accountId !== scope.accountId || news.scope.profileId !== scope.profileId) return;
      setWaitingCount(listItemsWaiting(scope).size);
    });
  }, [scope.accountId, scope.profileId]);

  // Keyboard arrows to step between remaining cards without deciding yet.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      if (event.key === "ArrowRight") {
        dispatch({ type: "step", delta: 1 });
      } else if (event.key === "ArrowLeft") {
        dispatch({ type: "step", delta: -1 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [help, setHelp] = useState<Help | null>(null);
  const handleSave = useCallback(
    async (item: BroadcastReviewCard, optionalNote?: string) => {
      if (busyRef.current) return;
      busyRef.current = item.id;
      setBusyId(item.id);
      setErrorByItem((prev) => ({ ...prev, [item.id]: "" }));
      try {
        /* Heard on the device, as home hears a save: it waits for no answer. */
        const heard = helpIn(formatListItemSaveText(item), optionalNote ?? "");
        await saveListItem({ scope, item, note: optionalNote });
        if (heard) setHelp((was) => orHeard(was, heard));
        setWaitingCount(listItemsWaiting(scope).size);
        dispatch({ type: "decide", itemId: item.id });
        notifyBroadcastFeedChanged(scope.profileId);
      } catch {
        setErrorByItem((prev) => ({ ...prev, [item.id]: say("listSaveError") }));
      } finally {
        busyRef.current = null;
        setBusyId(null);
      }
    },
    [scope, say],
  );

  const handlePass = useCallback(
    async (item: BroadcastReviewCard) => {
      if (busyRef.current) return;
      busyRef.current = item.id;
      setBusyId(item.id);
      setErrorByItem((prev) => ({ ...prev, [item.id]: "" }));
      try {
        await dismissBroadcastItem(item.id);
        dispatch({ type: "decide", itemId: item.id });
        notifyBroadcastFeedChanged(scope.profileId);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          /* Broadcast was taken down or item removed mid-review: drop the card and advance. */
          dispatch({ type: "decide", itemId: item.id });
          notifyBroadcastFeedChanged(scope.profileId);
        } else {
          setErrorByItem((prev) => ({ ...prev, [item.id]: say("listPassError") }));
        }
      } finally {
        busyRef.current = null;
        setBusyId(null);
      }
    },
    [scope.profileId, say],
  );

  /* Dots represent only the current broadcast so a multi-broadcast week stays calm. */
  const broadcastDots = useMemo(() => {
    if (!currentItem) return { items: [] as BroadcastReviewCard[], currentIndex: -1 };
    const items = queue.cards.filter((card) => card.listId === currentItem.listId);
    const currentIndex = items.findIndex((card) => card.id === currentItem.id);
    return { items, currentIndex };
  }, [queue.cards, currentItem]);

  const cohortLabel = currentItem?.groupName || "";
  const isBusy = Boolean(currentItem && busyId === currentItem.id);
  const itemError = currentItem ? errorByItem[currentItem.id] : "";

  return (
    <section className="waka-bl-reader" data-list-reader={currentItem?.listId ?? ""}>
      {currentItem ? (
        <div className="waka-bl-stage">
          <article className="waka-bl-card waka-bl-card--solo" data-list-item={currentItem.id}>
            {cohortLabel ? (
              <p className="waka-bl-kicker" lang={textLang(cohortLabel)}>
                {cohortLabel}
              </p>
            ) : null}

            <div className="waka-bl-card-body">
              <p className="waka-bl-card-quote" lang={textLang(currentItem.body)}>
                {currentItem.body}
              </p>
              {currentItem.secondaryText ? (
                <p className="waka-bl-card-secondary" lang={textLang(currentItem.secondaryText)}>
                  {currentItem.secondaryText}
                </p>
              ) : null}
              {currentItem.attribution ? (
                <p className="waka-bl-card-attribution" lang={textLang(currentItem.attribution)}>
                  {currentItem.attribution}
                </p>
              ) : null}
            </div>

            {currentItem.kind === "link" && currentItem.url && /^https?:\/\//i.test(currentItem.url) ? (
              <a
                className="waka-bl-card-link"
                href={currentItem.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>{linkHost(currentItem.url)}</span>
                <span className="sr-only"> ({say("listOpenExternal")})</span>
              </a>
            ) : null}

            {itemError ? (
              <p className="waka-bl-status" role="alert">
                {itemError}
              </p>
            ) : null}

            {noteOpen ? (
              <form
                className="waka-bl-reflection-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSave(currentItem, noteText);
                }}
              >
                <textarea
                  ref={noteFieldRef}
                  className="waka-bl-reflection-field"
                  rows={3}
                  value={noteText}
                  disabled={isBusy}
                  placeholder={say("listNotePlaceholder")}
                  aria-label={say("listAddNote")}
                  onChange={(event) => setNoteText(event.target.value)}
                />
                <div className="waka-bl-reflection-acts">
                  <button
                    type="submit"
                    className="waka-bl-save-btn"
                    data-act="save-with-note"
                    aria-busy={isBusy || undefined}
                    disabled={isBusy}
                  >
                    {isBusy ? say("listSavingItem") : noteText.trim() ? say("listSaveWithNote") : say("listSaveItem")}
                  </button>
                  <button
                    type="button"
                    className="waka-bl-reflection-cancel"
                    disabled={isBusy}
                    onClick={() => {
                      setNoteOpen(false);
                      setNoteText("");
                    }}
                  >
                    {say("listAddLineCancel")}
                  </button>
                </div>
              </form>
            ) : (
              <div className="waka-bl-solo-acts" data-solo-acts>
                <button
                  type="button"
                  className="waka-bl-save-btn"
                  data-act="save-item"
                  aria-busy={isBusy || undefined}
                  disabled={isBusy}
                  onClick={() => void handleSave(currentItem)}
                >
                  {isBusy ? say("listSavingItem") : say("listSaveItem")}
                </button>
                <button
                  type="button"
                  className="waka-bl-note-btn"
                  data-act="add-note"
                  disabled={isBusy}
                  onClick={() => setNoteOpen(true)}
                >
                  {say("listAddNote")}
                </button>
                <button
                  type="button"
                  className="waka-bl-pass-btn"
                  data-act="pass-item"
                  aria-busy={isBusy || undefined}
                  disabled={isBusy}
                  onClick={() => void handlePass(currentItem)}
                >
                  {say("listPassItem")}
                </button>
              </div>
            )}
          </article>
        </div>
      ) : emptyCheck === "checking" || (emptyCheck === "idle" && Boolean(onEmpty)) ? (
        <div className="waka-bl-end" role="status" aria-label={say("loading")} data-checking-more>
          <span className="chat-thinking-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
      ) : emptyCheck === "failed" ? (
        <div className="waka-bl-end" role="status" data-check-failed>
          <p className="waka-bl-end-title">{say("notReached")}</p>
          <div className="waka-bl-solo-acts">
            <button
              type="button"
              className="waka-bl-pager-btn"
              data-act="retry-check"
              onClick={() => setCheckAttempt((n) => n + 1)}
            >
              {say("worldRetry")}
            </button>
            {onDone ? (
              <button type="button" className="waka-bl-pager-btn" data-act="done-review" onClick={onDone}>
                {say("listOneEndDone")}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="waka-bl-end" data-one-end>
          <p className="waka-bl-end-title">{endTitle ?? say("listOneEndTitle")}</p>
          {onDone ? (
            <button type="button" className="waka-bl-pager-btn" data-act="done-review" onClick={onDone}>
              {say("listOneEndDone")}
            </button>
          ) : null}
        </div>
      )}

      {help ? <HelpHere help={help} locale={locale} /> : null}
      {waitingCount > 0 ? (
        <p className="waka-bl-waiting" data-waiting="1" role="status">
          {say(networkGone ? "worldSaveWaits" : outbox.failed ? "worldSendsItself" : "worldChatSending")}
        </p>
      ) : null}

      {currentItem && queue.cards.length > 1 ? (
        <nav className="waka-bl-pager" aria-label={say("listModeOneByOne")}>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="prev-item"
            disabled={queue.index <= 0}
            onClick={() => dispatch({ type: "step", delta: -1 })}
          >
            ← {say("listPrevItem")}
          </button>
          {broadcastDots.items.length > 1 ? (
            <span className="waka-bl-dots" aria-hidden="true">
              {broadcastDots.items.map((item, i) => (
                <span
                  key={item.id}
                  className="waka-bl-dot"
                  data-current={i === broadcastDots.currentIndex ? "1" : undefined}
                />
              ))}
            </span>
          ) : null}
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="next-item"
            disabled={queue.index >= queue.cards.length - 1}
            onClick={() => dispatch({ type: "step", delta: 1 })}
          >
            {say("listNextItem")} →
          </button>
        </nav>
      ) : null}
    </section>
  );
}

export function listCopiedMessage(
  list: Pick<ApiReaderBroadcastListDetail, "audience" | "groupName">,
  locale: SupportedLocale,
): string {
  if (list.audience === "cohort" && list.groupName) {
    return formatMessage(locale, "listLinkCopiedCohort", { name: list.groupName });
  }
  return t(locale, "listLinkCopied");
}
