/**
 * Shared list reader (goal `broadcast-lists`, Phase 4).
 *
 * - Scannable List view by default, with a `One by one` mode toggle.
 * - One-tap Save sends the standard private `POST /api/inspirations` with a
 *   deterministic `Idempotency-Key` (`listSaveRequestId`) and falls back to
 *   `enqueueWeekSaves` when offline.
 * - Tapping an already-saved card (or `Open`) opens that save and never
 *   deletes it.
 * - Once saved with a server id, quietly reveals:
 *   · `PublicChoice` (`Private / Public`) and `WhoElse` (ONLY after placed
 *     publicly) on cohort lists;
 *   · `Add a line` (`POST /api/inspirations/:id/reflections` with a fixed
 *     locale-independent question and device-kept retry draft).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { getWhoElse, readPlacement, type ApiWhoElsePerson } from "../lib/api/cohorts";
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
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { enqueueWeekSaves, mayStillArrive, watchOutbox } from "../lib/week-outbox";
import { PublicChoice } from "./PublicChoice";
import { WhoElse } from "./WhoElse";

type ReadMode = "list" | "one";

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
  saveError,
  onSave,
  onOpenSave,
}: {
  scope: ProfileStorageScope;
  list: ApiReaderBroadcastListDetail;
  item: ApiReaderBroadcastItem;
  locale: SupportedLocale;
  saving: boolean;
  waitingOffline: boolean;
  saveError: boolean;
  onSave: (item: ApiReaderBroadcastItem) => void;
  onOpenSave: (inspirationId: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const inspirationId = item.saved?.inspirationId ?? null;
  const isCohort = list.audience === "cohort" && Boolean(list.groupId);

  const [inCohort, setInCohort] = useState(false);
  const [placementBusy, setPlacementBusy] = useState(false);
  const [whoElse, setWhoElse] = useState<ApiWhoElsePerson[]>([]);

  const [lineOpen, setLineOpen] = useState(false);
  const [lineText, setLineText] = useState("");
  const [lineRequestId, setLineRequestId] = useState<string>("");
  const [lineSending, setLineSending] = useState(false);
  const [lineError, setLineError] = useState(false);
  const [savedLine, setSavedLine] = useState<string | null>(null);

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

  // Read existing placement for already-saved items on a cohort list.
  useEffect(() => {
    if (!isCohort || !list.groupId || !inspirationId) {
      setInCohort(false);
      setWhoElse([]);
      return;
    }
    const controller = new AbortController();
    const localWaiting = placementWaits(scope, inspirationId, list.groupId);
    if (localWaiting) setInCohort(true);
    void readPlacement(inspirationId, list.groupId, controller.signal)
      .then((placed) => {
        if (controller.signal.aborted) return;
        const active = placed || placementWaits(scope, inspirationId, list.groupId!);
        setInCohort(active);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [isCohort, list.groupId, inspirationId, scope.accountId, scope.profileId]);

  // Privacy invariant: fetch `WhoElse` ONLY AFTER the save is placed publicly.
  useEffect(() => {
    if (!isCohort || !inspirationId || !inCohort) {
      setWhoElse([]);
      return;
    }
    const controller = new AbortController();
    void getWhoElse(inspirationId, controller.signal)
      .then((people) => {
        if (!controller.signal.aborted) setWhoElse(people);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [isCohort, inspirationId, inCohort]);

  const handleTogglePublic = async (next: boolean) => {
    if (!list.groupId || !inspirationId || placementBusy) return;
    setPlacementBusy(true);
    setInCohort(next);
    try {
      if (next) {
        await placeSaveInCohort(scope, inspirationId, list.groupId, list.groupMomentId);
      } else {
        setWhoElse([]);
        await takeSaveOutOfCohort(scope, inspirationId, list.groupId);
      }
    } catch {
      setInCohort(!next);
    } finally {
      setPlacementBusy(false);
    }
  };

  const openLineComposer = () => {
    if (!inspirationId) return;
    setLineError(false);
    setLineRequestId((prev) => prev || crypto.randomUUID());
    setLineOpen(true);
  };

  const handleLineChange = (nextText: string) => {
    setLineText(nextText);
    setLineError(false);
    if (!inspirationId) return;
    const reqId = lineRequestId || crypto.randomUUID();
    if (!lineRequestId) setLineRequestId(reqId);
    writeListReflectionDraft(scope, inspirationId, { text: nextText, requestId: reqId });
  };

  const handleLineSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!inspirationId || lineSending) return;
    const trimmed = lineText.trim();
    if (!trimmed) {
      setLineOpen(false);
      clearListReflectionDraft(scope, inspirationId);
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
      setLineOpen(false);
    } catch {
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
      className="waka-list-card"
      data-list-item={item.id}
      data-saved={inspirationId ? "1" : undefined}
      data-waiting={waitingOffline ? "1" : undefined}
    >
      <div
        className="waka-list-card-body"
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
        <p lang={textLang(item.body)}>{item.body}</p>
        {item.secondaryText ? (
          <p className="waka-list-card-secondary" lang={textLang(item.secondaryText)}>
            {item.secondaryText}
          </p>
        ) : null}
        {item.attribution ? (
          <p className="waka-list-card-attribution" lang={textLang(item.attribution)}>
            {item.attribution}
          </p>
        ) : null}
      </div>

      {item.kind === "link" && item.url ? (
        <a
          className="waka-list-card-link"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          <span>{linkHost(item.url)}</span>
          <span className="sr-only"> ({say("listOpenExternal")})</span>
        </a>
      ) : null}

      <div className="waka-list-card-foot" onClick={(event) => event.stopPropagation()}>
        {inspirationId ? (
          <button
            type="button"
            className="waka-list-open-btn"
            data-act="open-saved"
            onClick={() => onOpenSave(inspirationId)}
          >
            {say("listSavedItem")} · {say("listOpenSaved")}
          </button>
        ) : waitingOffline ? (
          <p className="waka-list-status" role="status">
            {say("listWaitingOffline")}
          </p>
        ) : (
          <button
            type="button"
            className="waka-list-save-btn"
            data-act="save-item"
            disabled={saving}
            onClick={() => onSave(item)}
          >
            {saving ? say("listSavingItem") : say("listSaveItem")}
          </button>
        )}
        {saveError ? (
          <p className="waka-list-status" role="alert">
            {say("listSaveError")}
          </p>
        ) : null}
      </div>

      {inspirationId ? (
        <div className="waka-list-post-save" data-post-save onClick={(event) => event.stopPropagation()}>
          {isCohort && list.groupId ? (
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

          {!lineOpen ? (
            <button
              type="button"
              className="waka-list-add-line-btn"
              data-act="add-line"
              onClick={openLineComposer}
            >
              {say("listAddLine")}
            </button>
          ) : null}

          {savedLine ? (
            <p className="waka-list-reflection-saved" lang={textLang(savedLine)}>
              {savedLine}
            </p>
          ) : null}

          {lineOpen ? (
            <form className="waka-list-reflection-form" onSubmit={(event) => void handleLineSubmit(event)}>
              <textarea
                className="waka-list-reflection-field"
                rows={2}
                value={lineText}
                disabled={lineSending}
                placeholder={say("listAddLinePlaceholder")}
                aria-label={say("listAddLine")}
                onChange={(event) => handleLineChange(event.target.value)}
              />
              {lineError ? (
                <p className="waka-list-status" role="alert">
                  {say("listAddLineError")}
                </p>
              ) : null}
              <div className="waka-list-reflection-acts">
                <button type="submit" className="waka-list-reflection-submit" disabled={lineSending || !lineText.trim()}>
                  {say("listAddLineSave")}
                </button>
                <button
                  type="button"
                  className="waka-list-reflection-cancel"
                  disabled={lineSending}
                  onClick={() => {
                    setLineOpen(false);
                    setLineError(false);
                  }}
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
  onOpenSave,
  onBack,
  backLabel,
}: {
  scope: ProfileStorageScope;
  list: ApiReaderBroadcastListDetail;
  locale: SupportedLocale;
  onOpenSave: (inspirationId: string) => void;
  onBack?: () => void;
  backLabel?: string;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [list, setList] = useState<ApiReaderBroadcastListDetail>(initialList);
  const [mode, setMode] = useState<ReadMode>("list");
  const [index, setIndex] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorByItem, setErrorByItem] = useState<Record<string, boolean>>({});
  const [waitingByItem, setWaitingByItem] = useState<Record<string, WaitingOfflineItem>>({});
  const [copied, setCopied] = useState(false);
  const waitingRef = useRef(waitingByItem);
  waitingRef.current = waitingByItem;

  useEffect(() => {
    setList(initialList);
    setIndex(0);
  }, [initialList]);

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
        setIndex((i) => Math.min(list.items.length - 1, i + 1));
      } else if (event.key === "ArrowLeft") {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, list.items.length]);

  const handleSave = useCallback(
    async (item: ApiReaderBroadcastItem) => {
      if (savingId || item.saved || waitingRef.current[item.id]) return;
      setSavingId(item.id);
      setErrorByItem((prev) => ({ ...prev, [item.id]: false }));
      const times = item.saveTimes + 1;
      const input = buildListItemSavePayload(item, times);
      const requestId = await listSaveRequestId(item.id, item.revision, times);
      try {
        const made = await createInspiration(input, { requestId, profile: scope.profileId });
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
                  },
                }
              : row,
          ),
        }));
      } catch (error) {
        if (mayStillArrive(error)) {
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
        setSavingId(null);
      }
    },
    [savingId, scope],
  );

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/lists/${list.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const spaceLabel =
    list.audience === "cohort" ? list.groupName || say("weekPlaceCohort") : say("togetherFromWaka");
  const visibleItems = mode === "one" ? (list.items[index] ? [list.items[index]!] : []) : list.items;

  return (
    <section className="waka-together-column" data-list-reader={list.id}>
      {onBack ? (
        <div className="waka-together-bar">
          <button type="button" className="waka-together-back" data-back="close" onClick={onBack}>
            ← {backLabel || say("togetherBack")}
          </button>
          <button type="button" className="waka-list-copy" data-act="copy-link" onClick={() => void handleCopyLink()}>
            {copied ? say("listLinkCopied") : say("listCopyLink")}
          </button>
        </div>
      ) : null}

      <header className="waka-list-head">
        <p className="waka-list-meta">
          <span>{spaceLabel}</span>
          {list.momentTitle ? <span> · {list.momentTitle}</span> : null}
        </p>
        <h1 className="waka-list-title" lang={textLang(list.title)}>
          {list.title}
        </h1>
        {list.intro ? (
          <p className="waka-list-intro" lang={textLang(list.intro)}>
            {list.intro}
          </p>
        ) : null}
      </header>

      {list.items.length > 1 ? (
        <div className="waka-list-controls">
          <div className="waka-list-mode" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "list"}
              className="waka-list-mode-btn"
              data-mode="list"
              onClick={() => setMode("list")}
            >
              {say("listModeList")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "one"}
              className="waka-list-mode-btn"
              data-mode="one"
              onClick={() => setMode("one")}
            >
              {say("listModeOneByOne")}
            </button>
          </div>
          {!onBack ? (
            <button type="button" className="waka-list-copy" data-act="copy-link" onClick={() => void handleCopyLink()}>
              {copied ? say("listLinkCopied") : say("listCopyLink")}
            </button>
          ) : null}
        </div>
      ) : null}

      {list.items.length === 0 ? (
        <p className="waka-together-empty">{say("listEmpty")}</p>
      ) : (
        <div className="waka-list-items">
          {visibleItems.map((item) => (
            <ListItemCard
              key={item.id}
              scope={scope}
              list={list}
              item={item}
              locale={locale}
              saving={savingId === item.id}
              waitingOffline={Boolean(waitingByItem[item.id])}
              saveError={Boolean(errorByItem[item.id])}
              onSave={(target) => void handleSave(target)}
              onOpenSave={onOpenSave}
            />
          ))}
        </div>
      )}

      {mode === "one" && list.items.length > 1 ? (
        <nav className="waka-list-pager" aria-label={say("listModeOneByOne")}>
          <button
            type="button"
            className="waka-list-pager-btn"
            data-act="prev-item"
            disabled={index <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            ← {say("listPrevItem")}
          </button>
          <button
            type="button"
            className="waka-list-pager-btn"
            data-act="next-item"
            disabled={index >= list.items.length - 1}
            onClick={() => setIndex((i) => Math.min(list.items.length - 1, i + 1))}
          >
            {say("listNextItem")} →
          </button>
        </nav>
      ) : null}
    </section>
  );
}
