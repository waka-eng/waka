/**
 * Shared broadcast list composer (goal `broadcast-lists`, Phase 5).
 *
 * Used by BOTH `/cohort-console` (cohort organizers) and `/admin` (verified
 * WAKA admins). Supports Draft -> Publish -> Take down, item reordering,
 * text & link items, Bulk Paste with live preview before adding, revision
 * conflict protection, copyable `/lists/:id` deep links, and held-back (< 5)
 * opener/saver counts.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { ApiError } from "../lib/api/http";
import type {
  ApiAuthoredBroadcastList,
  ApiBroadcastItemInput,
  ApiBroadcastItemKind,
  BroadcastAuthorApi,
} from "../lib/api/lists";
import { parseBulkPaste } from "../lib/broadcast-lists";
import { t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";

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
    items: [{ key: nextRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" }],
  };
}

function editorFromList(list: ApiAuthoredBroadcastList): EditorState {
  return {
    id: list.id,
    status: list.status === "published" ? "published" : "draft",
    revision: list.revision,
    title: list.title,
    intro: list.intro ?? "",
    groupMomentId: list.groupMomentId ?? "",
    items: list.items.map((item) => ({
      key: nextRowKey(),
      id: item.id,
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText ?? "",
      attribution: item.attribution ?? "",
      url: item.url ?? "",
    })),
  };
}

function toPayloadItems(rows: DraftItemRow[]): ApiBroadcastItemInput[] | null {
  const out: ApiBroadcastItemInput[] = [];
  for (const row of rows) {
    const body = row.body.trim();
    const url = row.url.trim();
    if (!body && !url && !row.secondaryText.trim() && !row.attribution.trim()) continue;
    if (!body) return null;
    if (row.kind === "link") {
      if (!url) return null;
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
  return out;
}

export function BroadcastComposer({
  locale,
  api,
  moments,
  onAuthError,
}: {
  locale: SupportedLocale;
  api: BroadcastAuthorApi;
  moments?: Array<{ id: string; title: string }>;
  onAuthError?: (status: number) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [lists, setLists] = useState<ApiAuthoredBroadcastList[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRaw, setBulkRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<"" | "conflict" | "error">("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const rows = await api.list(signal);
        if (signal?.aborted) return;
        setLists(rows);
        setLoading(false);
      } catch (error) {
        if (signal?.aborted) return;
        setLoading(false);
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          onAuthError?.(error.status);
        }
      }
    },
    [api, onAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setEditor(null);
    setBulkOpen(false);
    setBulkRaw("");
    setFeedback("");
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const bulkPreview = useMemo(() => parseBulkPaste(bulkRaw), [bulkRaw]);

  const applyBulk = () => {
    if (!editor || !bulkPreview.length) return;
    const added: DraftItemRow[] = bulkPreview.map((item) => ({
      key: nextRowKey(),
      kind: item.kind,
      body: item.body,
      secondaryText: "",
      attribution: "",
      url: item.url ?? "",
    }));
    setEditor((prev) => {
      if (!prev) return prev;
      const kept = prev.items.filter(
        (row) => row.body.trim() || row.url.trim() || row.secondaryText.trim() || row.attribution.trim(),
      );
      return { ...prev, items: [...kept, ...added] };
    });
    setBulkRaw("");
    setBulkOpen(false);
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

  const saveEditor = async (publishAfter: boolean) => {
    if (!editor || busy) return;
    const title = editor.title.trim();
    const items = toPayloadItems(editor.items);
    if (!title || items === null || (publishAfter && items.length === 0)) {
      setFeedback("error");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      let saved: ApiAuthoredBroadcastList;
      if (!editor.id) {
        saved = await api.create({
          title,
          intro: editor.intro.trim() || null,
          groupMomentId: editor.groupMomentId || null,
          items,
        });
      } else {
        saved = await api.update(editor.id, {
          expectedRevision: editor.revision,
          title,
          intro: editor.intro.trim() || null,
          groupMomentId: editor.groupMomentId || null,
          items,
        });
      }
      if (publishAfter && saved.status === "draft") {
        saved = await api.publish(saved.id, saved.revision);
      }
      setEditor(null);
      setBulkOpen(false);
      setBulkRaw("");
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setFeedback("conflict");
        await load();
      } else if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        onAuthError?.(error.status);
      } else {
        setFeedback("error");
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (list: ApiAuthoredBroadcastList) => {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await api.publish(list.id, list.revision);
      await load();
    } catch (error) {
      setFeedback(error instanceof ApiError && error.status === 409 ? "conflict" : "error");
    } finally {
      setBusy(false);
    }
  };

  const handleTakeDown = async (list: ApiAuthoredBroadcastList) => {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      await api.archive(list.id, list.revision);
      await load();
    } catch (error) {
      setFeedback(error instanceof ApiError && error.status === 409 ? "conflict" : "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (listId: string) => {
    const shareUrl = `${window.location.origin}/lists/${listId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(listId);
      window.setTimeout(() => setCopiedId((prev) => (prev === listId ? null : prev)), 2000);
    } catch {
      setCopiedId(null);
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
    <div className="waka-console-part" data-broadcast-composer>
      <div className="waka-console-row">
        <span className="waka-became-what">{say("broadcastHeading")}</span>
        {!editor ? (
          <button
            type="button"
            className="waka-console-button"
            data-act="new-broadcast"
            onClick={() => {
              setFeedback("");
              setEditor(blankEditor());
            }}
          >
            {say("broadcastNew")}
          </button>
        ) : null}
      </div>

      {feedback ? (
        <p className="waka-cohort-saver" role="alert" data-broadcast-feedback>
          {say(feedback === "conflict" ? "broadcastConflict" : "broadcastError")}
        </p>
      ) : null}

      {editor ? (
        <div className="waka-broadcast-card" data-broadcast-editor>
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

          {editor.items.map((row, idx) => (
            <div key={row.key} className="waka-broadcast-item-row" data-draft-item={idx}>
              <div className="waka-console-row">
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
                className="waka-broadcast-textarea"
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

          <div className="waka-console-row">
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
            <button
              type="button"
              className="waka-console-button"
              data-act="toggle-bulk"
              onClick={() => setBulkOpen((v) => !v)}
            >
              {say("broadcastBulkToggle")}
            </button>
          </div>

          {bulkOpen ? (
            <div className="waka-broadcast-bulk" data-bulk-paste>
              <textarea
                className="waka-broadcast-textarea"
                rows={4}
                value={bulkRaw}
                aria-label={say("broadcastBulkToggle")}
                placeholder={say("broadcastBulkPlaceholder")}
                onChange={(event) => setBulkRaw(event.target.value)}
              />
              {bulkPreview.length > 0 ? (
                <ul className="waka-broadcast-preview" data-bulk-preview>
                  {bulkPreview.map((item, idx) => (
                    <li key={idx}>
                      <span className="waka-broadcast-status">
                        {item.kind === "link" ? say("broadcastKindLink") : say("broadcastKindText")}
                      </span>{" "}
                      <span>{item.body}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <button
                type="button"
                className="waka-console-button"
                data-act="apply-bulk"
                disabled={bulkPreview.length === 0}
                onClick={applyBulk}
              >
                {say("broadcastBulkAdd")}
              </button>
            </div>
          ) : null}

          <div className="waka-console-row">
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
                onClick={() => void saveEditor(true)}
              >
                {say("broadcastPublish")}
              </button>
            ) : null}
            <button
              type="button"
              className="waka-console-button"
              data-act="cancel-edit"
              disabled={busy}
              onClick={() => {
                setEditor(null);
                setBulkOpen(false);
                setBulkRaw("");
                setFeedback("");
              }}
            >
              {say("broadcastCancelEdit")}
            </button>
          </div>
        </div>
      ) : null}

      {!loading && lists.length === 0 && !editor ? (
        <p className="waka-cohort-saver">{say("broadcastEmpty")}</p>
      ) : null}

      {lists.length > 0 ? (
        <ul className="waka-console-list">
          {lists.map((list) => (
            <li key={list.id} className="waka-broadcast-card" data-authored-list={list.id} data-status={list.status}>
              <div className="waka-console-row">
                <strong lang={textLang(list.title)}>{list.title}</strong>
                <span className="waka-broadcast-status">{statusText(list.status)}</span>
                {list.momentTitle ? (
                  <span className="waka-cohort-saver" lang={textLang(list.momentTitle)}>
                    {list.momentTitle}
                  </span>
                ) : null}
              </div>
              {list.status !== "draft" ? (
                <p className="waka-cohort-saver" data-counts>
                  {say("broadcastOpeners")}: {countText(list.counts.openers)} · {say("broadcastSavers")}:{" "}
                  {countText(list.counts.savers)}
                </p>
              ) : null}
              <div className="waka-console-row">
                {list.status !== "archived" ? (
                  <button
                    type="button"
                    className="waka-console-button"
                    data-act="edit-list"
                    disabled={busy}
                    onClick={() => {
                      setFeedback("");
                      setEditor(editorFromList(list));
                    }}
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
                    onClick={() => void handlePublish(list)}
                  >
                    {say("broadcastPublish")}
                  </button>
                ) : null}
                {list.status === "published" ? (
                  <>
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="copy-list-link"
                      onClick={() => void handleCopy(list.id)}
                    >
                      {copiedId === list.id ? say("listLinkCopied") : say("listCopyLink")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="take-down-list"
                      disabled={busy}
                      onClick={() => void handleTakeDown(list)}
                    >
                      {say("broadcastTakeDown")}
                    </button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
