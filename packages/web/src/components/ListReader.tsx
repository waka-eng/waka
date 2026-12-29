/**
 * Shared list reader (goal `broadcast-lists`).
 *
 * Design principles:
 * - States the one rule up front: "Save what you want to remember. Only you see it."
 * - Quote leads in `--t-lead`; speaker attribution & secondary lines sit quiet.
 * - Uses WAKA's `--save-card-fill` surface with light indicating saved state,
 *   never generic wireframe boxes.
 * - Per-item saving state with a 3-second handover to `enqueueWeekSaves` so
 *   slow Wi-Fi never blocks other cards.
 * - Hydrates `inCohort`, `whoElse`, and `reflection` directly from the list
 *   response (zero per-card N+1 fan-out), verifies placement on toggle, and
 *   fetches `whoElse` strictly AFTER placement lands.
 * - Shows `One by one` toggle on lists with 4+ items (centered editorial card,
 *   progress dots, Next under thumb, calm ending returning to list).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { getWhoElse, readPlacement, type ApiWhoElsePerson } from "../lib/api/cohorts";
import { ApiError } from "../lib/api/http";
import { addInspirationReflection, createInspiration } from "../lib/api/inspirations";
import type { ApiReaderBroadcastItem, ApiReaderBroadcastListDetail } from "../lib/api/lists";
import {
  buildListItemSavePayload,
  clearListReflectionDraft,
  LIST_REFLECTION_QUESTION,
  listSaveRequestId,
  readListReflectionDraft,
  writeListReflectionDraft,
} from "../lib/broadcast-lists";
import { placeSaveInCohort, placementWaits, takeSaveOutOfCohort } from "../lib/cohort-placement";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { useNetworkGone } from "../lib/use-network-gone";
import { enqueueWeekSaves, mayStillArrive, watchOutbox } from "../lib/week-outbox";
import { PublicChoice } from "./PublicChoice";
import { WhoElse } from "./WhoElse";

type ReadMode = "list" | "one";
const ONE_BY_ONE_MIN_ITEMS = 4;
const SAVE_HANDOVER_MS = 3_000;

interface WaitingOfflineItem {
  requestId: string;
  text: string;
  revision: number;
  times: number;
}

function linkHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function ListItemCard({
  scope,
  list,
  item,
  locale,
  saving,
  waitingOffline,
  networkGone,
  saveError,
  centered = false,
  onSave,
  onOpenSave,
}: {
  scope: ProfileStorageScope;
  list: ApiReaderBroadcastListDetail;
  item: ApiReaderBroadcastItem;
  locale: SupportedLocale;
  saving: boolean;
  waitingOffline: boolean;
  networkGone: boolean;
  saveError: boolean;
  centered?: boolean;
  onSave: (item: ApiReaderBroadcastItem) => void;
  onOpenSave: (inspirationId: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const inspirationId = item.saved?.inspirationId ?? null;
  const isCohort = list.audience === "cohort" && Boolean(list.groupId);

  /* Never draw Private/Public until we genuinely know the placement status. */
  const [inCohort, setInCohort] = useState<boolean | null>(() => {
    if (!isCohort || !inspirationId) return null;
    if (typeof item.saved?.inCohort === "boolean") {
      return item.saved.inCohort || (list.groupId ? placementWaits(scope, inspirationId, list.groupId) : false);
    }
    return null;
  });
  const [placementBusy, setPlacementBusy] = useState(false);
  const [placementError, setPlacementError] = useState<string>("");
  const [whoElse, setWhoElse] = useState<ApiWhoElsePerson[]>(() => item.saved?.whoElse ?? []);

  const [lineOpen, setLineOpen] = useState(false);
  const [lineText, setLineText] = useState("");
  const [lineRequestId, setLineRequestId] = useState<string>("");
  const [lineSending, setLineSending] = useState(false);
  const [lineError, setLineError] = useState(false);
  const [savedLine, setSavedLine] = useState<string | null>(() => item.saved?.reflection ?? null);
  const lastFailedLineText = useRef<string | null>(null);

  // Sync hydrated values when item.saved updates (e.g. fresh save or list reload).
  useEffect(() => {
    if (!inspirationId) {
      setInCohort(null);
      setWhoElse([]);
      setSavedLine(null);
      return;
    }
    if (item.saved?.reflection) setSavedLine(item.saved.reflection);
    if (isCohort && list.groupId) {
      if (typeof item.saved?.inCohort === "boolean") {
        const localWaiting = placementWaits(scope, inspirationId, list.groupId);
        setInCohort(item.saved.inCohort || localWaiting);
        setWhoElse(item.saved.whoElse ?? []);
      } else {
        const localWaiting = placementWaits(scope, inspirationId, list.groupId);
        if (localWaiting) {
          setInCohort(true);
        } else {
          const controller = new AbortController();
          void readPlacement(inspirationId, list.groupId, controller.signal)
            .then((placed) => {
              if (!controller.signal.aborted) setInCohort(placed);
            })
            .catch(() => undefined);
          return () => controller.abort();
        }
      }
    }
  }, [
    inspirationId,
    isCohort,
    list.groupId,
    item.saved?.inCohort,
    item.saved?.reflection,
    item.saved?.whoElse,
    scope.accountId,
    scope.profileId,
  ]);

  // Restore any unsent reflection draft when the server inspiration id is known.
  useEffect(() => {
    if (!inspirationId) return;
    const draft = readListReflectionDraft(scope, inspirationId);
    if (draft?.text) {
      setLineText(draft.text);
      setLineRequestId(draft.requestId);
      setLineOpen(true);
    }
  }, [scope.accountId, scope.profileId, inspirationId]);

  const handleTogglePublic = async (next: boolean) => {
    if (!list.groupId || !inspirationId || placementBusy || inCohort === null) return;
    setPlacementBusy(true);
    setPlacementError("");
    let sent = false;
    try {
      if (next) {
        await placeSaveInCohort(scope, inspirationId, list.groupId, list.groupMomentId);
        sent = true;
        const confirmed =
          placementWaits(scope, inspirationId, list.groupId) || (await readPlacement(inspirationId, list.groupId));
        setInCohort(confirmed);
        if (!confirmed) {
          setPlacementError(say("cohortPutFailed"));
        } else {
          /* Fetch WhoElse strictly AFTER placement is confirmed. */
          void getWhoElse(inspirationId)
            .then((people) => setWhoElse(people))
            .catch(() => undefined);
        }
      } else {
        await takeSaveOutOfCohort(scope, inspirationId, list.groupId);
        setInCohort(false);
        setWhoElse([]);
      }
    } catch (error) {
      if (sent && !(error instanceof ApiError)) {
        setInCohort(true);
      } else {
        setPlacementError(say(next ? "cohortPutFailed" : "cohortTakeOutFailed"));
      }
    } finally {
      setPlacementBusy(false);
    }
  };

  const openLineComposer = () => {
    if (!inspirationId) return;
    setLineError(false);
    lastFailedLineText.current = null;
    setLineRequestId((prev) => prev || crypto.randomUUID());
    setLineOpen(true);
  };

  const handleLineChange = (nextText: string) => {
    setLineText(nextText);
    setLineError(false);
    if (!inspirationId) return;
    /* Mint a fresh Idempotency-Key if the person edits their words after a failed send,
       so the server never refuses the changed retry with 409. */
    const needFreshKey =
      !lineRequestId || (lastFailedLineText.current !== null && nextText.trim() !== lastFailedLineText.current);
    const reqId = needFreshKey ? crypto.randomUUID() : lineRequestId;
    if (needFreshKey) {
      setLineRequestId(reqId);
      lastFailedLineText.current = null;
    }
    writeListReflectionDraft(scope, inspirationId, { text: nextText, requestId: reqId });
  };

  const handleLineCancel = () => {
    setLineOpen(false);
    setLineError(false);
    setLineText("");
    setLineRequestId("");
    lastFailedLineText.current = null;
    if (inspirationId) clearListReflectionDraft(scope, inspirationId);
  };

  const handleLineSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!inspirationId || lineSending) return;
    const trimmed = lineText.trim();
    if (!trimmed) {
      handleLineCancel();
      return;
    }
    const reqId = lineRequestId || crypto.randomUUID();
    setLineRequestId(reqId);
    writeListReflectionDraft(scope, inspirationId, { text: trimmed, requestId: reqId });
    setLineSending(true);
    setLineError(false);
    try {
      await addInspirationReflection(
        inspirationId,
        { question: LIST_REFLECTION_QUESTION, answer: trimmed },
        { requestId: reqId, profile: scope.profileId },
      );
      clearListReflectionDraft(scope, inspirationId);
      setSavedLine(trimmed);
      setLineText("");
      setLineRequestId("");
      lastFailedLineText.current = null;
      setLineOpen(false);
    } catch {
      lastFailedLineText.current = trimmed;
      setLineError(true);
    } finally {
      setLineSending(false);
    }
  };

  const handleCardBodyClick = () => {
    if (inspirationId) onOpenSave(inspirationId);
  };

  return (
    <article
      className={`waka-bl-card${centered ? " waka-bl-card--solo" : ""}`}
      data-list-item={item.id}
      data-saved={inspirationId ? "1" : undefined}
      data-waiting={waitingOffline ? "1" : undefined}
    >
      <div className="waka-bl-card-main">
        <div
          className="waka-bl-card-body"
          {...(inspirationId
            ? {
                role: "button",
                tabIndex: 0,
                onClick: handleCardBodyClick,
                onKeyDown: (event: React.KeyboardEvent) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpenSave(inspirationId);
                  }
                },
              }
            : {})}
        >
          <p className="waka-bl-card-quote" lang={textLang(item.body)}>
            {item.body}
          </p>
          {item.secondaryText ? (
            <p className="waka-bl-card-secondary" lang={textLang(item.secondaryText)}>
              {item.secondaryText}
            </p>
          ) : null}
          {item.attribution ? (
            <p className="waka-bl-card-attribution" lang={textLang(item.attribution)}>
              {item.attribution}
            </p>
          ) : null}
        </div>

        <div className="waka-bl-card-act" onClick={(event) => event.stopPropagation()}>
          {inspirationId ? (
            <button
              type="button"
              className="waka-bl-open-btn"
              data-act="open-saved"
              onClick={() => onOpenSave(inspirationId)}
            >
              {say("listSavedItem")} ›
            </button>
          ) : waitingOffline ? (
            <span className="waka-bl-waiting" role="status">
              {say(networkGone ? "worldSaveWaits" : "worldSendsItself")}
            </span>
          ) : (
            <button
              type="button"
              className="waka-bl-save-btn"
              data-act="save-item"
              disabled={saving}
              onClick={() => onSave(item)}
            >
              {saving ? say("listSavingItem") : say("listSaveItem")}
            </button>
          )}
        </div>
      </div>

      {item.kind === "link" && item.url ? (
        <a
          className="waka-bl-card-link"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          <span>{linkHost(item.url)}</span>
          <span className="sr-only"> ({say("listOpenExternal")})</span>
        </a>
      ) : null}

      {saveError ? (
        <p className="waka-bl-status" role="alert">
          {say("listSaveError")}
        </p>
      ) : null}

      {inspirationId ? (
        <div className="waka-bl-post-save" data-post-save onClick={(event) => event.stopPropagation()}>
          {isCohort && list.groupId && inCohort !== null ? (
            <PublicChoice
              on={inCohort}
              onChange={(next) => void handleTogglePublic(next)}
              scope={scope}
              locale={locale}
              disabled={placementBusy}
              cohortId={list.groupId}
              cohortName={list.groupName ?? undefined}
            />
          ) : null}

          {!lineOpen && !savedLine ? (
            <button
              type="button"
              className="waka-bl-add-line-btn"
              data-act="add-line"
              onClick={openLineComposer}
            >
              {say("listAddLine")}
            </button>
          ) : null}

          {placementError ? (
            <p className="waka-bl-status" role="alert">
              {placementError}
            </p>
          ) : null}

          {savedLine && !lineOpen ? (
            <p className="waka-bl-reflection-saved" lang={textLang(savedLine)}>
              {savedLine}
            </p>
          ) : null}

          {lineOpen ? (
            <form className="waka-bl-reflection-form" onSubmit={(event) => void handleLineSubmit(event)}>
              <textarea
                className="waka-bl-reflection-field"
                rows={2}
                value={lineText}
                disabled={lineSending}
                placeholder={say("listAddLinePlaceholder")}
                aria-label={say("listAddLine")}
                onChange={(event) => handleLineChange(event.target.value)}
              />
              {lineError ? (
                <p className="waka-bl-status" role="alert">
                  {say("listAddLineError")}
                </p>
              ) : null}
              <div className="waka-bl-reflection-acts">
                <button
                  type="submit"
                  className="waka-bl-reflection-submit"
                  disabled={lineSending || !lineText.trim()}
                >
                  {say("listAddLineSave")}
                </button>
                <button
                  type="button"
                  className="waka-bl-reflection-cancel"
                  disabled={lineSending}
                  onClick={handleLineCancel}
                >
                  {say("listAddLineCancel")}
                </button>
              </div>
            </form>
          ) : null}

          {isCohort && inCohort ? <WhoElse people={whoElse} locale={locale} /> : null}
        </div>
      ) : null}
    </article>
  );
}

export function ListReader({
  scope,
  list: initialList,
  locale,
  initialMode = "list",
  initialIndex = 0,
  onViewChange,
  onOpenSave,
}: {
  scope: ProfileStorageScope;
  list: ApiReaderBroadcastListDetail;
  locale: SupportedLocale;
  initialMode?: ReadMode;
  initialIndex?: number;
  onViewChange?: (view: { mode: ReadMode; index: number }) => void;
  onOpenSave: (inspirationId: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const networkGone = useNetworkGone();
  const [list, setList] = useState<ApiReaderBroadcastListDetail>(initialList);
  const allowOneByOne = list.items.length >= ONE_BY_ONE_MIN_ITEMS;
  const [mode, setMode] = useState<ReadMode>(() => (allowOneByOne ? initialMode : "list"));
  const [index, setIndex] = useState<number>(() => Math.min(Math.max(0, initialIndex), list.items.length));
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [errorByItem, setErrorByItem] = useState<Record<string, boolean>>({});
  const [waitingByItem, setWaitingByItem] = useState<Record<string, WaitingOfflineItem>>({});
  const savingRef = useRef(savingIds);
  savingRef.current = savingIds;
  const waitingRef = useRef(waitingByItem);
  waitingRef.current = waitingByItem;

  useEffect(() => {
    setList(initialList);
  }, [initialList]);

  useEffect(() => {
    if (!allowOneByOne && mode === "one") setMode("list");
  }, [allowOneByOne, mode]);

  useEffect(() => {
    onViewChange?.({ mode, index });
  }, [mode, index, onViewChange]);

  // Upgrade any offline-queued item to its server inspiration id once flushed.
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
      setList((prev) => ({
        ...prev,
        items: prev.items.map((row) =>
          row.id === itemId
            ? {
                ...row,
                saveTimes: Math.max(row.saveTimes, pending.times),
                saved: {
                  inspirationId: news.made.id,
                  itemRevision: pending.revision,
                  times: pending.times,
                  savedAt: news.made.createdAt,
                  inCohort: false,
                  whoElse: [],
                  reflection: null,
                },
              }
            : row,
        ),
      }));
    });
  }, [scope.accountId, scope.profileId]);

  // Keyboard navigation in One-by-one mode.
  useEffect(() => {
    if (mode !== "one") return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      if (event.key === "ArrowRight") {
        setIndex((i) => Math.min(list.items.length, i + 1));
      } else if (event.key === "ArrowLeft") {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, list.items.length]);

  const handleSave = useCallback(
    async (item: ApiReaderBroadcastItem) => {
      if (savingRef.current[item.id] || item.saved || waitingRef.current[item.id]) return;
      setSavingIds((prev) => ({ ...prev, [item.id]: true }));
      setErrorByItem((prev) => ({ ...prev, [item.id]: false }));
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
        setList((prev) => ({
          ...prev,
          items: prev.items.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  saveTimes: times,
                  saved: {
                    inspirationId: made.id,
                    itemRevision: item.revision,
                    times,
                    savedAt: made.createdAt,
                    inCohort: false,
                    whoElse: [],
                    reflection: null,
                  },
                }
              : row,
          ),
        }));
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
              [item.id]: { requestId, text: input.text, revision: item.revision, times },
            }));
          } catch {
            setErrorByItem((prev) => ({ ...prev, [item.id]: true }));
          }
        } else {
          setErrorByItem((prev) => ({ ...prev, [item.id]: true }));
        }
      } finally {
        setSavingIds((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [scope],
  );

  const spaceLabel =
    list.audience === "cohort" ? list.groupName || say("weekPlaceCohort") : say("togetherFromWaka");
  const atEnd = mode === "one" && index >= list.items.length;
  const visibleItems = mode === "one" ? (atEnd ? [] : list.items[index] ? [list.items[index]!] : []) : list.items;

  return (
    <section className="waka-bl-reader" data-list-reader={list.id}>
      <header className="waka-bl-head">
        <p className="waka-bl-kicker">
          <span>{spaceLabel}</span>
          {list.momentTitle ? <span> · {list.momentTitle}</span> : null}
        </p>
        <h1 className="waka-bl-title" lang={textLang(list.title)}>
          {list.title}
        </h1>
        {list.intro ? (
          <p className="waka-bl-intro" lang={textLang(list.intro)}>
            {list.intro}
          </p>
        ) : null}
        <p className="waka-bl-rule" data-privacy-rule>
          {say("listPrivacyRule")}
        </p>
      </header>

      {allowOneByOne ? (
        <div className="waka-bl-controls">
          <div className="waka-bl-mode" role="group" aria-label={say("listModeList")}>
            <button
              type="button"
              aria-pressed={mode === "list"}
              className="waka-bl-mode-btn"
              data-mode="list"
              onClick={() => setMode("list")}
            >
              {say("listModeList")}
            </button>
            <button
              type="button"
              aria-pressed={mode === "one"}
              className="waka-bl-mode-btn"
              data-mode="one"
              onClick={() => {
                setMode("one");
                setIndex((i) => Math.min(i, Math.max(0, list.items.length - 1)));
              }}
            >
              {say("listModeOneByOne")}
            </button>
          </div>
        </div>
      ) : null}

      {list.items.length === 0 ? (
        <p className="waka-together-empty">{say("listEmpty")}</p>
      ) : atEnd ? (
        <div className="waka-bl-end" data-one-end>
          <p className="waka-bl-end-title">{say("listOneEndTitle")}</p>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="back-to-list"
            onClick={() => {
              setMode("list");
              setIndex(0);
            }}
          >
            {say("listOneEndBack")}
          </button>
        </div>
      ) : (
        <div className={mode === "one" ? "waka-bl-stage" : "waka-bl-items"}>
          {visibleItems.map((item) => (
            <ListItemCard
              key={item.id}
              scope={scope}
              list={list}
              item={item}
              locale={locale}
              saving={Boolean(savingIds[item.id])}
              waitingOffline={Boolean(waitingByItem[item.id])}
              networkGone={networkGone}
              saveError={Boolean(errorByItem[item.id])}
              centered={mode === "one"}
              onSave={(target) => void handleSave(target)}
              onOpenSave={onOpenSave}
            />
          ))}
        </div>
      )}

      {mode === "one" && allowOneByOne && !atEnd ? (
        <nav className="waka-bl-pager" aria-label={say("listModeOneByOne")}>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="prev-item"
            disabled={index <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            ← {say("listPrevItem")}
          </button>
          <span className="waka-bl-dots" aria-hidden="true">
            {list.items.map((item, i) => (
              <span key={item.id} className="waka-bl-dot" data-current={i === index ? "1" : undefined} />
            ))}
          </span>
          <button
            type="button"
            className="waka-bl-pager-btn"
            data-act="next-item"
            onClick={() => setIndex((i) => Math.min(list.items.length, i + 1))}
          >
            {say("listNextItem")} →
          </button>
        </nav>
      ) : null}
    </section>
  );
}

export function listCopiedMessage(list: Pick<ApiReaderBroadcastListDetail, "audience" | "groupName">, locale: SupportedLocale): string {
  if (list.audience === "cohort" && list.groupName) {
    return formatMessage(locale, "listLinkCopiedCohort", { name: list.groupName });
  }
  return t(locale, "listLinkCopied");
}
