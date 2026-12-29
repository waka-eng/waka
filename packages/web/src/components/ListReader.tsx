/**
 * One-by-one broadcasted inspiration review UI (goal `broadcast-lists`).
 *
 * Always opens straight in One-by-one mode with ONLY three controls per card:
 *   1. Save            — promotes the item into Saved inspirations and advances
 *   2. Add a note      — reveals an optional note input, saves both together, and advances
 *   3. Pass            — moves the item into Archived (passed) and advances
 *
 * Cohort sharing (`Private/Public`) and list overview mode are deliberately
 * absent so the review feels calm, private, and single-purpose.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { addInspirationReflection, createInspiration } from "../lib/api/inspirations";
import {
  dismissBroadcastItem,
  type ApiReaderBroadcastItem,
  type ApiReaderBroadcastListDetail,
} from "../lib/api/lists";
import {
  buildListItemSavePayload,
  LIST_REFLECTION_QUESTION,
  listSaveRequestId,
} from "../lib/broadcast-lists";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { useNetworkGone } from "../lib/use-network-gone";
import { notifyBroadcastFeedChanged } from "../lib/use-together-door";
import { enqueueWeekSaves, mayStillArrive, watchOutbox } from "../lib/week-outbox";

const SAVE_HANDOVER_MS = 3_000;

interface WaitingOfflineItem {
  requestId: string;
  text: string;
  revision: number;
  times: number;
  note?: string;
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
  list: initialList,
  locale,
  initialItemId = null,
  onDone,
}: {
  scope: ProfileStorageScope;
  list: ApiReaderBroadcastListDetail;
  locale: SupportedLocale;
  /** Optional item id to start on (e.g. from the center character or Shared/Archived tab). */
  initialItemId?: string | null;
  /** Called when the user finishes the queue and taps Done. */
  onDone?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const networkGone = useNetworkGone();
  const [list, setList] = useState<ApiReaderBroadcastListDetail>(initialList);

  /* Build the review queue:
     - If opened on a specific archived item, keep archived unsaved items so the
       person can review/promote from Archived without re-seeing already-saved items.
     - Otherwise show unconfirmed (neither saved nor passed) items in list order. */
  const viewingArchived = useMemo(() => {
    if (!initialItemId) return false;
    const picked = initialList.items.find((item) => item.id === initialItemId);
    return Boolean(picked && !picked.saved && picked.dismissedAt);
  }, [initialItemId, initialList.items]);

  const [queueIds, setQueueIds] = useState<string[]>(() => {
    const eligible = initialList.items.filter((item) =>
      viewingArchived ? !item.saved && Boolean(item.dismissedAt) : !item.saved && !item.dismissedAt,
    );
    return eligible.map((item) => item.id);
  });

  const [index, setIndex] = useState<number>(() => {
    if (!initialItemId) return 0;
    const eligible = initialList.items.filter((item) =>
      viewingArchived ? !item.saved && Boolean(item.dismissedAt) : !item.saved && !item.dismissedAt,
    );
    const pos = eligible.findIndex((item) => item.id === initialItemId);
    return pos >= 0 ? pos : 0;
  });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorByItem, setErrorByItem] = useState<Record<string, string>>({});
  const [waitingByItem, setWaitingByItem] = useState<Record<string, WaitingOfflineItem>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const noteFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const busyRef = useRef(busyId);
  busyRef.current = busyId;
  const waitingRef = useRef(waitingByItem);
  waitingRef.current = waitingByItem;

  useEffect(() => {
    setList(initialList);
  }, [initialList]);

  const queueItems = useMemo(() => {
    const byId = new Map(list.items.map((item) => [item.id, item]));
    return queueIds
      .map((id) => byId.get(id))
      .filter((item): item is ApiReaderBroadcastItem => Boolean(item && !item.saved));
  }, [list.items, queueIds]);

  const clampedIndex = Math.min(index, queueItems.length);
  const currentItem = clampedIndex < queueItems.length ? queueItems[clampedIndex]! : null;

  // Reset inline note composer whenever the active card changes.
  useEffect(() => {
    setNoteOpen(false);
    setNoteText("");
  }, [currentItem?.id]);

  // Focus the note input smoothly when expanded.
  useEffect(() => {
    if (noteOpen) noteFieldRef.current?.focus({ preventScroll: true });
  }, [noteOpen]);

  // Upgrade any offline-queued item once flushed.
  useEffect(() => {
    return watchOutbox((news) => {
      if (news.kind !== "landed") return;
      if (news.scope.accountId !== scope.accountId || news.scope.profileId !== scope.profileId) return;
      const entries = Object.entries(waitingRef.current);
      if (!entries.length) return;
      const matched = entries.find(
        ([, pending]) =>
          (news.made.saveRequest?.requestId && news.made.saveRequest.requestId === pending.requestId) ||
          news.made.text === pending.text,
      );
      if (!matched) return;
      const [itemId, pending] = matched;
      setWaitingByItem((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      if (pending.note) {
        void addInspirationReflection(
          news.made.id,
          { question: LIST_REFLECTION_QUESTION, answer: pending.note },
          { requestId: crypto.randomUUID(), profile: scope.profileId },
        ).catch(() => undefined);
      }
      setQueueIds((prev) => prev.filter((id) => id !== itemId));
      notifyBroadcastFeedChanged(scope.profileId);
    });
  }, [scope.accountId, scope.profileId]);

  // Keyboard arrows to step between remaining cards without deciding yet.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      if (event.key === "ArrowRight") {
        setIndex((i) => Math.min(Math.max(0, queueItems.length - 1), i + 1));
      } else if (event.key === "ArrowLeft") {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queueItems.length]);

  const removeFromQueue = useCallback((itemId: string) => {
    setQueueIds((prev) => {
      const idx = prev.indexOf(itemId);
      const next = prev.filter((id) => id !== itemId);
      if (idx >= 0) {
        setIndex((cur) => (cur >= next.length ? Math.max(0, next.length) : cur));
      }
      return next;
    });
  }, []);

  const handleSave = useCallback(
    async (item: ApiReaderBroadcastItem, optionalNote?: string) => {
      if (busyRef.current || item.saved || waitingRef.current[item.id]) return;
      const trimmedNote = optionalNote?.trim() ?? "";
      setBusyId(item.id);
      setErrorByItem((prev) => ({ ...prev, [item.id]: "" }));
      const times = item.saveTimes + 1;
      const input = buildListItemSavePayload(item, times);
      const requestId = await listSaveRequestId(item.id, item.revision, times);

      const controller = new AbortController();
      let handedOver = false;
      const timer = window.setTimeout(() => {
        handedOver = true;
        controller.abort();
      }, SAVE_HANDOVER_MS);

      try {
        const made = await createInspiration(input, {
          requestId,
          profile: scope.profileId,
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        if (trimmedNote) {
          await addInspirationReflection(
            made.id,
            { question: LIST_REFLECTION_QUESTION, answer: trimmedNote },
            { requestId: crypto.randomUUID(), profile: scope.profileId },
          ).catch(() => undefined);
        }
        setList((prev) => ({
          ...prev,
          items: prev.items.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  saveTimes: times,
                  dismissedAt: null,
                  saved: {
                    inspirationId: made.id,
                    itemRevision: item.revision,
                    times,
                    savedAt: made.createdAt,
                    inCohort: false,
                    whoElse: [],
                    reflection: trimmedNote || null,
                  },
                }
              : row,
          ),
        }));
        removeFromQueue(item.id);
        notifyBroadcastFeedChanged(scope.profileId);
      } catch (error) {
        window.clearTimeout(timer);
        if (handedOver || mayStillArrive(error)) {
          try {
            await enqueueWeekSaves(
              scope,
              [{ text: input.text, media: [], arrivedVia: "list", sent: { requestId, input } }],
              null,
            );
            setWaitingByItem((prev) => ({
              ...prev,
              [item.id]: {
                requestId,
                text: input.text,
                revision: item.revision,
                times,
                ...(trimmedNote ? { note: trimmedNote } : {}),
              },
            }));
          } catch {
            setErrorByItem((prev) => ({ ...prev, [item.id]: say("listSaveError") }));
          }
        } else {
          setErrorByItem((prev) => ({ ...prev, [item.id]: say("listSaveError") }));
        }
      } finally {
        setBusyId(null);
      }
    },
    [scope, removeFromQueue, say],
  );

  const handlePass = useCallback(
    async (item: ApiReaderBroadcastItem) => {
      if (busyRef.current) return;
      setBusyId(item.id);
      setErrorByItem((prev) => ({ ...prev, [item.id]: "" }));
      try {
        await dismissBroadcastItem(item.id);
        const nowIso = new Date().toISOString();
        setList((prev) => ({
          ...prev,
          items: prev.items.map((row) => (row.id === item.id ? { ...row, dismissedAt: nowIso } : row)),
        }));
        removeFromQueue(item.id);
        notifyBroadcastFeedChanged(scope.profileId);
      } catch {
        setErrorByItem((prev) => ({ ...prev, [item.id]: say("listPassError") }));
      } finally {
        setBusyId(null);
      }
    },
    [removeFromQueue, scope.profileId, say],
  );

  const cohortLabel = list.groupName || "";
  const isBusy = Boolean(currentItem && busyId === currentItem.id);
  const isWaiting = Boolean(currentItem && waitingByItem[currentItem.id]);
  const itemError = currentItem ? errorByItem[currentItem.id] : "";

  return (
    <section className="waka-bl-reader" data-list-reader={list.id}>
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

            {currentItem.kind === "link" && currentItem.url ? (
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

            {isWaiting ? (
              <p className="waka-bl-waiting" data-waiting="1" role="status">
                {say(networkGone ? "worldSaveWaits" : "worldSendsItself")}
              </p>
            ) : noteOpen ? (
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
                {!viewingArchived ? (
                  <button
                    type="button"
                    className="waka-bl-pass-btn"
                    data-act="pass-item"
                    disabled={isBusy}
                    onClick={() => void handlePass(currentItem)}
                  >
                    {say("listPassItem")}
                  </button>
                ) : null}
              </div>
            )}
          </article>
        </div>
      ) : (
        <div className="waka-bl-end" data-one-end>
          <p className="waka-bl-end-title">{say("listOneEndTitle")}</p>
          {onDone ? (
            <button type="button" className="waka-bl-pager-btn" data-act="done-review" onClick={onDone}>
              {say("listOneEndDone")}
            </button>
          ) : null}
        </div>
      )}

      {currentItem && queueItems.length > 1 ? (
        <nav className="waka-bl-pager" aria-label={say("listModeOneByOne")}>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="prev-item"
            disabled={clampedIndex <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            ← {say("listPrevItem")}
          </button>
          <span className="waka-bl-dots" aria-hidden="true">
            {queueItems.map((item, i) => (
              <span key={item.id} className="waka-bl-dot" data-current={i === clampedIndex ? "1" : undefined} />
            ))}
          </span>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="next-item"
            disabled={clampedIndex >= queueItems.length - 1}
            onClick={() => setIndex((i) => Math.min(queueItems.length - 1, i + 1))}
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
