/**
 * Shared broadcast list composer (goal `broadcast-lists`, editor lifted into
 * `BroadcastEditor.tsx` in goal `admin-console`).
 *
 * Used by BOTH `/cohort-console/c/:id/lists` and `/admin/c/:groupId`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../lib/api/http";
import type { ApiAuthoredBroadcastList, BroadcastAuthorApi } from "../lib/api/lists";
import {
  clearBroadcastEditorDraft,
  parseBulkPaste,
  readBroadcastEditorDraft,
  writeBroadcastEditorDraft,
} from "../lib/broadcast-lists";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { publicWebOrigin } from "../lib/public-origins";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { useDelayedPending } from "../lib/use-delayed-pending";
import {
  blankBroadcastEditor,
  BroadcastEditor,
  editorFromAuthoredList,
  isBroadcastRowBlank,
  mergeBroadcastRowsWithBulk,
  nextDraftRowKey,
  rekeyBroadcastEditor,
  validateBroadcastItems,
  type BroadcastEditorState,
} from "./BroadcastEditor";
import { listCopiedMessage } from "./ListReader";

interface PersistedDraft {
  editor: BroadcastEditorState;
  bulkRaw: string;
}

function summarizeItemBody(body: string): string {
  const clean = body.replace(/\s+/g, " ").trim();
  return clean.length > 68 ? `${clean.slice(0, 67)}…` : clean;
}

export function BroadcastComposer({
  locale,
  api,
  targetLabel,
  peopleCount,
  canOpen = true,
  hideHeading = false,
  storageId,
  draftScope = null,
  moments,
  copyTargets,
  onCopyToCohort,
  onAuthError,
}: {
  locale: SupportedLocale;
  api: BroadcastAuthorApi;
  targetLabel: string;
  peopleCount?: number;
  canOpen?: boolean;
  hideHeading?: boolean;
  storageId?: string;
  draftScope?: ProfileStorageScope | null;
  moments?: Array<{ id: string; title: string }>;
  copyTargets?: Array<{ id: string; name: string }>;
  onCopyToCohort?: (targetCohortId: string, list: ApiAuthoredBroadcastList) => Promise<void>;
  onAuthError?: (status: number) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const audienceLabel = targetLabel;
  const draftKey = storageId ?? "composer:cohort";

  const [lists, setLists] = useState<ApiAuthoredBroadcastList[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "unread">("loading");
  const [editor, setEditor] = useState<BroadcastEditorState | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [bulkRaw, setBulkRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string>("");
  const [conflict, setConflict] = useState<{ latest: ApiAuthoredBroadcastList; publishAfter: boolean } | null>(null);
  const [confirmPublishEditor, setConfirmPublishEditor] = useState(false);
  const [confirmPublishCardId, setConfirmPublishCardId] = useState<string | null>(null);
  const [confirmTakeDownId, setConfirmTakeDownId] = useState<string | null>(null);
  const [copyingCardId, setCopyingCardId] = useState<string | null>(null);
  const [expandedSaversIds, setExpandedSaversIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedNote, setCopiedNote] = useState<string>("");
  const pasteFieldRef = useRef<HTMLTextAreaElement>(null);
  const busyRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);
  const showLoading = useDelayedPending(phase === "loading", 200);

  useEffect(() => () => {
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
  }, []);

  const publishConfirmLine = (count: number) =>
    typeof peopleCount === "number"
      ? formatMessage(locale, "broadcastPublishConfirmPeople", {
          count,
          target: audienceLabel,
          people: peopleCount,
        })
      : formatMessage(locale, "broadcastPublishConfirm", { count, target: audienceLabel });

  const load = useCallback(
    async (signal?: AbortSignal): Promise<ApiAuthoredBroadcastList[] | null> => {
      try {
        const rows = await api.list(signal);
        if (signal?.aborted) return null;
        setLists(rows);
        setPhase("ready");
        return rows;
      } catch (error) {
        if (signal?.aborted) return null;
        if (error instanceof ApiError && error.status === 403) {
          setPhase("ready");
          onAuthError?.(error.status);
          return null;
        }
        setPhase("unread");
        return null;
      }
    },
    [api, onAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    setEditor(null);
    setBulkOpen(false);
    setDetailsOpen(false);
    setBulkRaw("");
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
    setConfirmPublishCardId(null);
    setConfirmTakeDownId(null);
    setCopyingCardId(null);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!editor) return;
    if (!editor.id) {
      const hasContent =
        Boolean(editor.title.trim()) ||
        Boolean(editor.intro.trim()) ||
        Boolean(bulkRaw.trim()) ||
        editor.items.some((row) => !isBroadcastRowBlank(row));
      if (hasContent) {
        writeBroadcastEditorDraft(draftScope, draftKey, { editor, bulkRaw } satisfies PersistedDraft);
      } else {
        clearBroadcastEditorDraft(draftScope, draftKey);
      }
    }
  }, [draftScope, draftKey, editor, bulkRaw]);

  const combinedPreview = useMemo(() => {
    if (!editor) return [];
    return mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row));
  }, [editor, bulkRaw]);

  const openNewEditor = () => {
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
    setConfirmPublishCardId(null);
    setConfirmTakeDownId(null);
    const restored = readBroadcastEditorDraft<PersistedDraft>(draftScope, draftKey);
    if (restored?.editor && !restored.editor.id) {
      const rekeyed = rekeyBroadcastEditor(restored.editor);
      setEditor(rekeyed);
      setBulkRaw(restored.bulkRaw ?? "");
      setBulkOpen(true);
      setDetailsOpen(rekeyed.items.some((row) => !isBroadcastRowBlank(row)));
    } else {
      setEditor(blankBroadcastEditor());
      setBulkRaw("");
      setBulkOpen(true);
      setDetailsOpen(false);
    }
    window.requestAnimationFrame(() => pasteFieldRef.current?.focus());
  };

  const openExistingEditor = (list: ApiAuthoredBroadcastList) => {
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
    setConfirmPublishCardId(null);
    setConfirmTakeDownId(null);
    setEditor(editorFromAuthoredList(list));
    setBulkRaw("");
    setBulkOpen(false);
    setDetailsOpen(true);
  };

  const closeEditor = (clearSavedDraft: boolean) => {
    if (clearSavedDraft) clearBroadcastEditorDraft(draftScope, draftKey);
    setEditor(null);
    setBulkOpen(false);
    setDetailsOpen(false);
    setBulkRaw("");
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
  };

  const applyBulk = () => {
    if (!editor || !parseBulkPaste(bulkRaw).length) return;
    setEditor((prev) => (prev ? { ...prev, items: mergeBroadcastRowsWithBulk(prev.items, bulkRaw) } : prev));
    setBulkRaw("");
    setDetailsOpen(true);
  };

  const toggleDetails = () => {
    if (!editor) return;
    if (bulkRaw.trim()) applyBulk();
    else if (editor.items.length === 0) {
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              items: [{ key: nextDraftRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" }],
            }
          : prev,
      );
    }
    setDetailsOpen((v) => !v);
  };

  const saveEditor = async (publishAfter: boolean, overrideRevision?: number) => {
    if (!editor || busyRef.current) return;
    const title = editor.title.trim();
    if (!title) {
      setErrorText(say("broadcastError"));
      setConfirmPublishEditor(false);
      return;
    }
    const mergedRows = mergeBroadcastRowsWithBulk(editor.items, bulkRaw);
    const checked = validateBroadcastItems(mergedRows, publishAfter, locale);
    if (!checked.ok) {
      setErrorText(checked.message);
      setConfirmPublishEditor(false);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);

    let activeId = editor.id;
    let activeRevision = overrideRevision ?? editor.revision;
    try {
      let saved: ApiAuthoredBroadcastList;
      if (!activeId) {
        saved = await api.create({
          title,
          intro: editor.intro.trim() || null,
          groupMomentId: editor.groupMomentId || null,
          items: checked.items,
        });
      } else {
        saved = await api.update(activeId, {
          expectedRevision: activeRevision,
          title,
          intro: editor.intro.trim() || null,
          groupMomentId: editor.groupMomentId || null,
          items: checked.items,
        });
      }
      activeId = saved.id;
      activeRevision = saved.revision;
      setEditor(editorFromAuthoredList(saved));
      setBulkRaw("");
      clearBroadcastEditorDraft(draftScope, draftKey);

      if (publishAfter && saved.status !== "published") {
        await api.publish(saved.id, saved.revision);
      }
      closeEditor(true);
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const fresh = await load();
        const latest = activeId && fresh ? fresh.find((row) => row.id === activeId) ?? null : null;
        if (latest) {
          setConflict({ latest, publishAfter });
        } else {
          setErrorText(say("broadcastConflict"));
        }
      } else if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const requestPublishFromEditor = () => {
    if (!editor || busyRef.current) return;
    const title = editor.title.trim();
    if (!title) {
      setErrorText(say("broadcastError"));
      return;
    }
    const mergedRows = mergeBroadcastRowsWithBulk(editor.items, bulkRaw);
    const checked = validateBroadcastItems(mergedRows, true, locale);
    if (!checked.ok) {
      setErrorText(checked.message);
      return;
    }
    setErrorText("");
    setConfirmPublishEditor(true);
  };

  const handlePublishCard = async (list: ApiAuthoredBroadcastList) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorText("");
    try {
      await api.publish(list.id, list.revision);
      setConfirmPublishCardId(null);
      await load();
    } catch (error) {
      setConfirmPublishCardId(null);
      if (error instanceof ApiError && error.status === 409) {
        setErrorText(say("broadcastConflict"));
        await load();
      } else if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleTakeDown = async (list: ApiAuthoredBroadcastList) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorText("");
    try {
      await api.archive(list.id, list.revision);
      setConfirmTakeDownId(null);
      await load();
    } catch (error) {
      setConfirmTakeDownId(null);
      if (error instanceof ApiError && error.status === 409) {
        setErrorText(say("broadcastConflict"));
        await load();
      } else if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCopyToProgram = async (targetCohortId: string, list: ApiAuthoredBroadcastList) => {
    if (!onCopyToCohort || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorText("");
    setCopyingCardId(null);
    try {
      await onCopyToCohort(targetCohortId, list);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleCopy = async (list: ApiAuthoredBroadcastList) => {
    const shareUrl = `${publicWebOrigin()}/lists/${list.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      const note = listCopiedMessage(
        { audience: "cohort", groupName: audienceLabel },
        locale,
      );
      setCopiedId(list.id);
      setCopiedNote(note);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedId((prev) => (prev === list.id ? null : prev));
        setCopiedNote((prev) => (prev === note ? "" : prev));
      }, 3200);
    } catch {
      setCopiedId(null);
      setCopiedNote("");
    }
  };

  const statusText = (status: ApiAuthoredBroadcastList["status"]) =>
    status === "published"
      ? say("broadcastStatusPublished")
      : status === "archived"
        ? say("broadcastStatusTakenDown")
        : say("broadcastStatusDraft");

  const countText = (value: number | null) => (value === null ? say("broadcastHeldBack") : String(value));

  return (
    <div className="waka-bc-root" data-broadcast-composer>
      <div className="waka-bc-head">
        {!hideHeading ? <span className="waka-became-what">{say("broadcastHeading")}</span> : <span />}
        {!editor ? (
          <button type="button" className="waka-console-button" data-act="new-broadcast" onClick={openNewEditor}>
            {say("broadcastNew")}
          </button>
        ) : null}
      </div>

      {errorText ? (
        <p className="waka-bc-error" role="alert" data-broadcast-feedback>
          {errorText}
        </p>
      ) : null}

      {copiedNote ? (
        <p className="waka-bc-error" role="status" data-broadcast-copied>
          {copiedNote}
        </p>
      ) : null}

      {editor ? (
        <div className="waka-bc-editor" data-broadcast-editor>
          <BroadcastEditor
            locale={locale}
            editor={editor}
            bulkRaw={bulkRaw}
            bulkOpen={bulkOpen}
            detailsOpen={detailsOpen}
            disabled={busy}
            moments={moments}
            pasteFieldRef={pasteFieldRef}
            onChangeEditor={setEditor}
            onChangeBulkRaw={setBulkRaw}
            onToggleBulk={() => setBulkOpen((v) => !v)}
            onToggleDetails={toggleDetails}
            onApplyBulk={applyBulk}
          />

          {conflict ? (
            <div className="waka-bc-conflict" role="alert" data-broadcast-conflict>
              <p className="waka-bc-error">{say("broadcastConflict")}</p>
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="conflict-load"
                  disabled={busy}
                  onClick={() => {
                    setEditor(editorFromAuthoredList(conflict.latest));
                    setBulkRaw("");
                    setConflict(null);
                  }}
                >
                  {say("broadcastConflictLoad")}
                </button>
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="conflict-overwrite"
                  aria-busy={busy || undefined}
                  disabled={busy}
                  onClick={() => void saveEditor(conflict.publishAfter, conflict.latest.revision)}
                >
                  {say("broadcastConflictOverwrite")}
                </button>
              </div>
            </div>
          ) : null}

          {confirmPublishEditor ? (
            <div className="waka-bc-confirm" role="status" data-publish-confirm>
              <p className="waka-bc-error">{publishConfirmLine(combinedPreview.length)}</p>
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="confirm-publish"
                  aria-busy={busy || undefined}
                  disabled={busy}
                  onClick={() => void saveEditor(true)}
                >
                  {say("broadcastPublishConfirmAction")}
                </button>
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="cancel-confirm-publish"
                  disabled={busy}
                  onClick={() => setConfirmPublishEditor(false)}
                >
                  {say("broadcastCancelEdit")}
                </button>
              </div>
            </div>
          ) : (
            <div className="waka-bc-acts">
              <button
                type="button"
                className="waka-console-button"
                data-act="save-draft"
                aria-busy={busy || undefined}
                disabled={busy || !editor.title.trim()}
                onClick={() => void saveEditor(false)}
              >
                {editor.status === "published" ? say("broadcastSaveChanges") : say("broadcastSaveDraft")}
              </button>
              {editor.status === "draft" ? (
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="save-publish"
                  disabled={busy || !editor.title.trim()}
                  onClick={requestPublishFromEditor}
                >
                  {say("broadcastPublish")}
                </button>
              ) : null}
              <button
                type="button"
                className="waka-console-button"
                data-act="cancel-edit"
                disabled={busy}
                onClick={() => closeEditor(true)}
              >
                {say("broadcastCancelEdit")}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {phase === "loading" ? (
        <p className={showLoading ? "waka-cohort-saver" : "sr-only"} role="status" data-broadcast-loading>
          {say("worldStillTrying")}
        </p>
      ) : phase === "unread" ? (
        <div className="waka-bc-card">
          <p className="waka-cohort-saver" role="status">
            {say("notReached")}
          </p>
          <button type="button" className="waka-console-button" data-act="retry-lists" onClick={() => void load()}>
            {say("worldRetry")}
          </button>
        </div>
      ) : phase === "ready" && lists.length === 0 && !editor ? (
        <p className="waka-cohort-saver">{say("broadcastEmpty")}</p>
      ) : null}

      {lists.some(
        (list) =>
          list.status !== "draft" &&
          (list.counts.openers === null || list.counts.savers === null || list.items.some((item) => item.savers === null)),
      ) ? (
        <p className="waka-cohort-saver" data-broadcast-held-note>
          {say("adminAnalyticsHeldBackNote")}
        </p>
      ) : null}

      {lists.length > 0 ? (
        <ul className="waka-bc-list">
          {lists.map((list) => (
            <li key={list.id} className="waka-bc-card" data-authored-list={list.id} data-status={list.status}>
              <div className="waka-bc-card-head">
                <strong className="waka-bc-card-title" lang={textLang(list.title)}>
                  {list.title}
                </strong>
                <span className="waka-bc-status">{statusText(list.status)}</span>
                {list.momentTitle ? (
                  <span className="waka-cohort-saver" lang={textLang(list.momentTitle)}>
                    {list.momentTitle}
                  </span>
                ) : null}
              </div>

              {list.status !== "draft" ? (
                <p className="waka-bc-counts" data-counts>
                  {say("broadcastOpeners")}: {countText(list.counts.openers)} · {say("broadcastSavers")}:{" "}
                  {countText(list.counts.savers)}
                </p>
              ) : null}

              {list.status !== "draft" && list.items.length > 0 ? (
                <div className="waka-bc-savers-wrap">
                  <button
                    type="button"
                    className="waka-back-act"
                    data-act="toggle-item-savers"
                    aria-expanded={expandedSaversIds.includes(list.id)}
                    onClick={() =>
                      setExpandedSaversIds((prev) =>
                        prev.includes(list.id) ? prev.filter((id) => id !== list.id) : [...prev, list.id],
                      )
                    }
                  >
                    {say("broadcastSavesByLine")}
                  </button>
                  {expandedSaversIds.includes(list.id) ? (
                    <div className="waka-bc-savers" data-item-savers>
                      <div className="waka-bc-saver-head">
                        <span />
                        <span className="waka-bc-saver-count">{say("broadcastSavedColumn")}</span>
                      </div>
                      <ul className="waka-bc-savers-list">
                        {list.items.map((item) => (
                          <li key={item.id} className="waka-bc-saver-row">
                            <span lang={textLang(item.body)}>{summarizeItemBody(item.body)}</span>
                            <span className="waka-bc-saver-count">{countText(item.savers)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {confirmPublishCardId === list.id ? (
                <div className="waka-bc-confirm" role="status" data-publish-confirm>
                  <p className="waka-bc-error">{publishConfirmLine(list.items.length)}</p>
                  <div className="waka-bc-acts">
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="confirm-publish"
                      aria-busy={busy || undefined}
                      disabled={busy}
                      onClick={() => void handlePublishCard(list)}
                    >
                      {say("broadcastPublishConfirmAction")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={busy}
                      onClick={() => setConfirmPublishCardId(null)}
                    >
                      {say("broadcastCancelEdit")}
                    </button>
                  </div>
                </div>
              ) : confirmTakeDownId === list.id ? (
                <div className="waka-bc-confirm" role="status" data-takedown-confirm>
                  <p className="waka-bc-error">{say("broadcastTakeDownExplain")}</p>
                  <div className="waka-bc-acts">
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="confirm-take-down"
                      aria-busy={busy || undefined}
                      disabled={busy}
                      onClick={() => void handleTakeDown(list)}
                    >
                      {say("broadcastTakeDownConfirm")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={busy}
                      onClick={() => setConfirmTakeDownId(null)}
                    >
                      {say("broadcastCancelEdit")}
                    </button>
                  </div>
                </div>
              ) : copyingCardId === list.id && copyTargets && copyTargets.length > 0 ? (
                <div className="waka-bc-confirm" data-copy-targets>
                  <p className="waka-bc-error">{say("adminPickProgram")}</p>
                  <div className="waka-bc-acts">
                    {copyTargets.map((target) => (
                      <button
                        key={target.id}
                        type="button"
                        className="waka-console-button"
                        data-copy-target={target.id}
                        disabled={busy}
                        onClick={() => void handleCopyToProgram(target.id, list)}
                      >
                        {target.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={busy}
                      onClick={() => setCopyingCardId(null)}
                    >
                      {say("broadcastCancelEdit")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="waka-bc-acts">
                  {list.status !== "archived" ? (
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="edit-list"
                      disabled={busy}
                      onClick={() => openExistingEditor(list)}
                    >
                      {say("broadcastEdit")}
                    </button>
                  ) : null}
                  {list.status === "draft" ? (
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="publish-list"
                      disabled={busy || list.items.length === 0}
                      onClick={() => {
                        setConfirmTakeDownId(null);
                        setCopyingCardId(null);
                        setConfirmPublishCardId(list.id);
                      }}
                    >
                      {say("broadcastPublish")}
                    </button>
                  ) : null}
                  {list.status === "published" ? (
                    <>
                      {canOpen ? (
                        <Link to={`/lists/${list.id}`} className="waka-bc-link-button" data-act="open-list">
                          {say("broadcastSeeAsReader")}
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        className="waka-console-button"
                        data-act="copy-list-link"
                        onClick={() => void handleCopy(list)}
                      >
                        {copiedId === list.id ? say("listLinkCopied") : say("listCopyLink")}
                      </button>
                      <button
                        type="button"
                        className="waka-console-button"
                        data-act="take-down-list"
                        disabled={busy}
                        onClick={() => {
                          setConfirmPublishCardId(null);
                          setCopyingCardId(null);
                          setConfirmTakeDownId(list.id);
                        }}
                      >
                        {say("broadcastTakeDown")}
                      </button>
                    </>
                  ) : null}
                  {list.status === "archived" ? (
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="put-back-list"
                      aria-busy={busy || undefined}
                      disabled={busy || list.items.length === 0}
                      onClick={() => void handlePublishCard(list)}
                    >
                      {say("broadcastPutBack")}
                    </button>
                  ) : null}
                  {copyTargets && copyTargets.length > 0 && onCopyToCohort ? (
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="copy-to-program"
                      disabled={busy}
                      onClick={() => {
                        setConfirmPublishCardId(null);
                        setConfirmTakeDownId(null);
                        setCopyingCardId(list.id);
                      }}
                    >
                      {say("broadcastCopyTo")}
                    </button>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
