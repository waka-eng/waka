/**
 * Shared broadcast list composer (goal `broadcast-lists`).
 *
 * Used by BOTH `/cohort-console` (cohort organizers) and `/admin` (verified
 * WAKA admins).
 *
 * Design principles:
 * - Paste-first 60-second authoring with a live "As readers will see it" preview.
 * - Never loses work: auto-merges unapplied pasted text on Save/Publish, saves
 *   unsaved editor drafts to localStorage, adopts returned id/revision before
 *   publishing so retries never create duplicates, and recovers from 409
 *   conflicts with "Load the latest" or "Save mine over it".
 * - Pinpoint per-item validation errors (body, >2000 chars, >50 items, URL).
 * - Inline confirmation naming audience + item count before Publish, two-tap
 *   confirmation before Take down, one-tap Put back on archived lists,
 *   "Open list" reader preview link, and per-item held-back (< 5) saver counts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../lib/api/http";
import type {
  ApiAuthoredBroadcastList,
  ApiBroadcastItemInput,
  ApiBroadcastItemKind,
  BroadcastAuthorApi,
} from "../lib/api/lists";
import {
  clearBroadcastEditorDraft,
  parseBulkPaste,
  readBroadcastEditorDraft,
  writeBroadcastEditorDraft,
} from "../lib/broadcast-lists";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { publicWebOrigin } from "../lib/public-origins";
import { textLang } from "../lib/text-lang";
import { listCopiedMessage } from "./ListReader";

interface DraftItemRow {
  key: string;
  id?: string;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string;
  attribution: string;
  url: string;
}

interface EditorState {
  id: string | null;
  status: "draft" | "published";
  revision: number;
  title: string;
  intro: string;
  groupMomentId: string;
  items: DraftItemRow[];
}

interface PersistedDraft {
  editor: EditorState;
  bulkRaw: string;
}

const MAX_ITEMS = 50;
const MAX_BODY_LEN = 2000;

let rowSeq = 0;
const nextRowKey = () => `row-${++rowSeq}`;

function blankEditor(): EditorState {
  return {
    id: null,
    status: "draft",
    revision: 1,
    title: "",
    intro: "",
    groupMomentId: "",
    items: [],
  };
}

function rowsFromList(list: ApiAuthoredBroadcastList): DraftItemRow[] {
  return list.items.map((item) => ({
    key: nextRowKey(),
    id: item.id,
    kind: item.kind,
    body: item.body,
    secondaryText: item.secondaryText ?? "",
    attribution: item.attribution ?? "",
    url: item.url ?? "",
  }));
}

function editorFromList(list: ApiAuthoredBroadcastList): EditorState {
  return {
    id: list.id,
    status: list.status === "published" ? "published" : "draft",
    revision: list.revision,
    title: list.title,
    intro: list.intro ?? "",
    groupMomentId: list.groupMomentId ?? "",
    items: rowsFromList(list),
  };
}

function isRowBlank(row: DraftItemRow): boolean {
  return !row.body.trim() && !row.url.trim() && !row.secondaryText.trim() && !row.attribution.trim();
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

function linkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function mergeRowsWithBulk(rows: DraftItemRow[], bulkRaw: string): DraftItemRow[] {
  const parsed = parseBulkPaste(bulkRaw);
  if (!parsed.length) return rows;
  const kept = rows.filter((row) => !isRowBlank(row));
  const added: DraftItemRow[] = parsed.map((item) => ({
    key: nextRowKey(),
    kind: item.kind,
    body: item.body,
    secondaryText: "",
    attribution: item.attribution ?? "",
    url: item.url ?? "",
  }));
  return [...kept, ...added];
}

function validateAndBuildItems(
  rows: DraftItemRow[],
  publishAfter: boolean,
  locale: SupportedLocale,
): { ok: true; items: ApiBroadcastItemInput[] } | { ok: false; message: string } {
  const active = rows.filter((row) => !isRowBlank(row));
  if (active.length > MAX_ITEMS) {
    return { ok: false, message: t(locale, "broadcastTooManyItems") };
  }
  if (publishAfter && active.length === 0) {
    return { ok: false, message: t(locale, "broadcastNeedItems") };
  }
  const out: ApiBroadcastItemInput[] = [];
  for (let i = 0; i < active.length; i++) {
    const row = active[i]!;
    const index = i + 1;
    const body = row.body.trim();
    const url = row.url.trim();
    if (!body) {
      return { ok: false, message: formatMessage(locale, "broadcastEmptyBody", { index }) };
    }
    if (body.length > MAX_BODY_LEN) {
      return { ok: false, message: formatMessage(locale, "broadcastItemTooLong", { index }) };
    }
    if (row.kind === "link") {
      if (!url || !isValidHttpUrl(url)) {
        return { ok: false, message: formatMessage(locale, "broadcastInvalidUrl", { index }) };
      }
      out.push({
        ...(row.id ? { id: row.id } : {}),
        kind: "link",
        body,
        secondaryText: row.secondaryText.trim() || null,
        attribution: row.attribution.trim() || null,
        url,
      });
    } else {
      out.push({
        ...(row.id ? { id: row.id } : {}),
        kind: "text",
        body,
        secondaryText: row.secondaryText.trim() || null,
        attribution: row.attribution.trim() || null,
        url: null,
      });
    }
  }
  return { ok: true, items: out };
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
  const [editor, setEditor] = useState<EditorState | null>(null);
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

  // Persist unsaved new/edited draft to localStorage so accidental refreshes never lose words.
  useEffect(() => {
    if (!editor) return;
    if (!editor.id) {
      const hasContent =
        Boolean(editor.title.trim()) ||
        Boolean(editor.intro.trim()) ||
        Boolean(bulkRaw.trim()) ||
        editor.items.some((row) => !isRowBlank(row));
      if (hasContent) {
        writeBroadcastEditorDraft(draftKey, { editor, bulkRaw } satisfies PersistedDraft);
      } else {
        clearBroadcastEditorDraft(draftKey);
      }
    }
  }, [draftKey, editor, bulkRaw]);

  const bulkPreview = useMemo(() => parseBulkPaste(bulkRaw), [bulkRaw]);
  const combinedPreview = useMemo(() => {
    if (!editor) return [];
    return mergeRowsWithBulk(editor.items, bulkRaw).filter((row) => !isRowBlank(row));
  }, [editor, bulkRaw]);

  const openNewEditor = () => {
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
    setConfirmPublishCardId(null);
    setConfirmTakeDownId(null);
    const restored = readBroadcastEditorDraft<PersistedDraft>(draftKey);
    if (restored?.editor && !restored.editor.id) {
      setEditor(restored.editor);
      setBulkRaw(restored.bulkRaw ?? "");
      setBulkOpen(true);
      setDetailsOpen(restored.editor.items.some((row) => !isRowBlank(row)));
    } else {
      setEditor(blankEditor());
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
    setEditor(editorFromList(list));
    setBulkRaw("");
    setBulkOpen(false);
    setDetailsOpen(true);
  };

  const closeEditor = (clearSavedDraft: boolean) => {
    if (clearSavedDraft) clearBroadcastEditorDraft(draftKey);
    setEditor(null);
    setBulkOpen(false);
    setDetailsOpen(false);
    setBulkRaw("");
    setErrorText("");
    setConflict(null);
    setConfirmPublishEditor(false);
  };

  const applyBulk = () => {
    if (!editor || !bulkPreview.length) return;
    setEditor((prev) => (prev ? { ...prev, items: mergeRowsWithBulk(prev.items, bulkRaw) } : prev));
    setBulkRaw("");
    setDetailsOpen(true);
  };

  const updateItem = (key: string, patch: Partial<DraftItemRow>) => {
    setEditor((prev) =>
      prev ? { ...prev, items: prev.items.map((row) => (row.key === key ? { ...row, ...patch } : row)) } : prev,
    );
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setEditor((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.items.length) return prev;
      const copy = [...prev.items];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved!);
      return { ...prev, items: copy };
    });
  };

  const saveEditor = async (publishAfter: boolean, overrideRevision?: number) => {
    if (!editor || busy) return;
    const title = editor.title.trim();
    if (!title) {
      setErrorText(say("broadcastError"));
      setConfirmPublishEditor(false);
      return;
    }
    /* Auto-merge any unapplied text sitting in the paste box so nothing is ever lost. */
    const mergedRows = mergeRowsWithBulk(editor.items, bulkRaw);
    const checked = validateAndBuildItems(mergedRows, publishAfter, locale);
    if (!checked.ok) {
      setErrorText(checked.message);
      setConfirmPublishEditor(false);
      return;
    }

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
      /* Immediately adopt returned id & revision so a retry after publish failure NEVER creates a duplicate. */
      activeId = saved.id;
      activeRevision = saved.revision;
      const adopted = editorFromList(saved);
      setEditor(adopted);
      setBulkRaw("");
      clearBroadcastEditorDraft(draftKey);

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
      setBusy(false);
    }
  };

  const requestPublishFromEditor = () => {
    if (!editor || busy) return;
    const title = editor.title.trim();
    if (!title) {
      setErrorText(say("broadcastError"));
      return;
    }
    const mergedRows = mergeRowsWithBulk(editor.items, bulkRaw);
    const checked = validateAndBuildItems(mergedRows, true, locale);
    if (!checked.ok) {
      setErrorText(checked.message);
      return;
    }
    setErrorText("");
    setConfirmPublishEditor(true);
  };

  const handlePublishCard = async (list: ApiAuthoredBroadcastList) => {
    if (busy) return;
    setBusy(true);
    setErrorText("");
    setConfirmPublishCardId(null);
    try {
      await api.publish(list.id, list.revision);
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorText(say("broadcastConflict"));
        await load();
      } else if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTakeDown = async (list: ApiAuthoredBroadcastList) => {
    if (busy) return;
    setBusy(true);
    setErrorText("");
    setConfirmTakeDownId(null);
    try {
      await api.archive(list.id, list.revision);
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorText(say("broadcastConflict"));
        await load();
      } else if (error instanceof ApiError && error.status === 403) {
        onAuthError?.(error.status);
      } else {
        setErrorText(say("broadcastError"));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyToProgram = async (targetCohortId: string, list: ApiAuthoredBroadcastList) => {
    if (!onCopyToCohort || busy) return;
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
      window.setTimeout(() => {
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
          <input
            className="field-input"
            value={editor.title}
            maxLength={160}
            aria-label={say("broadcastTitle")}
            placeholder={say("broadcastTitle")}
            lang={textLang(editor.title)}
            onChange={(event) => setEditor({ ...editor, title: event.target.value })}
          />
          <input
            className="field-input"
            value={editor.intro}
            maxLength={400}
            aria-label={say("broadcastIntro")}
            placeholder={say("broadcastIntro")}
            lang={textLang(editor.intro)}
            onChange={(event) => setEditor({ ...editor, intro: event.target.value })}
          />
          {moments && moments.length > 0 ? (
            <select
              className="field-input"
              aria-label={say("broadcastTalk")}
              value={editor.groupMomentId}
              onChange={(event) => setEditor({ ...editor, groupMomentId: event.target.value })}
            >
              <option value="">{say("broadcastTalkNone")}</option>
              {moments.map((moment) => (
                <option key={moment.id} value={moment.id}>
                  {moment.title}
                </option>
              ))}
            </select>
          ) : null}

          {editor.status === "published" ? (
            <p className="waka-cohort-saver">{say("broadcastPublishedEditHint")}</p>
          ) : null}

          {bulkOpen ? (
            <div className="waka-bc-paste" data-bulk-paste>
              <textarea
                ref={pasteFieldRef}
                className="waka-bc-textarea"
                rows={5}
                value={bulkRaw}
                aria-label={say("broadcastBulkToggle")}
                placeholder={say("broadcastBulkPlaceholder")}
                onChange={(event) => setBulkRaw(event.target.value)}
              />
              {bulkPreview.length > 0 ? (
                <div className="waka-bc-acts">
                  <button
                    type="button"
                    className="waka-console-button"
                    data-act="apply-bulk"
                    onClick={applyBulk}
                  >
                    {say("broadcastBulkAdd")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {combinedPreview.length > 0 ? (
            <div className="waka-bc-preview" data-bulk-preview>
              <div className="waka-bc-preview-head">
                <span className="waka-became-what">{say("broadcastPreviewHeading")}</span>
                <span className="waka-cohort-saver">
                  {formatMessage(locale, "broadcastPreviewCount", { count: combinedPreview.length })}
                </span>
              </div>
              <ul className="waka-bc-preview-list">
                {combinedPreview.map((item) => (
                  <li key={item.key} className="waka-bc-preview-row">
                    <p className="waka-bc-preview-quote" lang={textLang(item.body)}>
                      {item.body}
                    </p>
                    {item.secondaryText ? (
                      <p className="waka-bc-preview-meta" lang={textLang(item.secondaryText)}>
                        {item.secondaryText}
                      </p>
                    ) : null}
                    {item.attribution || (item.kind === "link" && item.url) ? (
                      <p className="waka-bc-preview-meta">
                        {item.attribution ? item.attribution : null}
                        {item.attribution && item.kind === "link" && item.url ? " · " : null}
                        {item.kind === "link" && item.url ? linkHost(item.url) : null}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="waka-bc-acts">
            <button
              type="button"
              className="waka-console-button"
              data-act="toggle-details"
              onClick={() => {
                if (bulkRaw.trim()) applyBulk();
                else if (editor.items.length === 0) {
                  setEditor((prev) =>
                    prev
                      ? {
                          ...prev,
                          items: [{ key: nextRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" }],
                        }
                      : prev,
                  );
                }
                setDetailsOpen((v) => !v);
              }}
            >
              {say("broadcastEditDetails")}
            </button>
            <button
              type="button"
              className="waka-console-button"
              data-act="toggle-bulk"
              onClick={() => setBulkOpen((v) => !v)}
            >
              {say("broadcastBulkToggle")}
            </button>
          </div>

          {detailsOpen ? (
            <div className="waka-bc-items" data-item-details>
              {editor.items.map((row, idx) => (
                <div key={row.key} className="waka-bc-item-row" data-draft-item={idx}>
                  <div className="waka-bc-item-bar">
                    <select
                      className="field-input"
                      aria-label={say("broadcastKindText")}
                      value={row.kind}
                      onChange={(event) =>
                        updateItem(row.key, {
                          kind: event.target.value as ApiBroadcastItemKind,
                          ...(event.target.value === "text" ? { url: "" } : {}),
                        })
                      }
                    >
                      <option value="text">{say("broadcastKindText")}</option>
                      <option value="link">{say("broadcastKindLink")}</option>
                    </select>
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                    >
                      {say("broadcastMoveUp")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={idx === editor.items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                    >
                      {say("broadcastMoveDown")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="remove-item"
                      onClick={() =>
                        setEditor((prev) =>
                          prev ? { ...prev, items: prev.items.filter((item) => item.key !== row.key) } : prev,
                        )
                      }
                    >
                      {say("broadcastRemoveItem")}
                    </button>
                  </div>
                  <textarea
                    className="waka-bc-textarea"
                    rows={2}
                    value={row.body}
                    aria-label={say("broadcastItemBody")}
                    placeholder={say("broadcastItemBody")}
                    lang={textLang(row.body)}
                    onChange={(event) => updateItem(row.key, { body: event.target.value })}
                  />
                  {row.kind === "link" ? (
                    <input
                      className="field-input"
                      type="url"
                      value={row.url}
                      aria-label={say("broadcastItemUrl")}
                      placeholder="https://"
                      onChange={(event) => updateItem(row.key, { url: event.target.value })}
                    />
                  ) : null}
                  <input
                    className="field-input"
                    value={row.secondaryText}
                    aria-label={say("broadcastItemSecondary")}
                    placeholder={say("broadcastItemSecondary")}
                    lang={textLang(row.secondaryText)}
                    onChange={(event) => updateItem(row.key, { secondaryText: event.target.value })}
                  />
                  <input
                    className="field-input"
                    value={row.attribution}
                    maxLength={160}
                    aria-label={say("broadcastItemAttribution")}
                    placeholder={say("broadcastItemAttribution")}
                    lang={textLang(row.attribution)}
                    onChange={(event) => updateItem(row.key, { attribution: event.target.value })}
                  />
                </div>
              ))}
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="add-item"
                  onClick={() =>
                    setEditor((prev) =>
                      prev
                        ? {
                            ...prev,
                            items: [
                              ...prev.items,
                              { key: nextRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" },
                            ],
                          }
                        : prev,
                    )
                  }
                >
                  {say("broadcastAddItem")}
                </button>
              </div>
            </div>
          ) : null}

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
                    setEditor(editorFromList(conflict.latest));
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

      {phase === "unread" ? (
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
