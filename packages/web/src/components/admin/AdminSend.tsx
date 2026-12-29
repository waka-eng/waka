/**
 * `/admin/send` — Write once, share with one or more programs (goal `admin-console`).
 *
 * Four calm steps in one column:
 * 1. Write (`BroadcastEditor` — paste-first + live preview + item details)
 * 2. Choose programs (explicit checkboxes with counts, none preselected; talk
 *    picker shown only when exactly 1 program is checked)
 * 3. Confirm (names every chosen program + count + total)
 * 4. Share or Save drafts atomically via `POST /api/admin/cohorts/broadcast`
 *
 * Draft and `requestId` persist under `writeBroadcastEditorDraft("send", ...)`.
 * If the response is lost (unknown outcome), the form locks and offers ONLY
 * "Try again" sending the identical `requestId` and payload.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import {
  broadcastToAdminCohorts,
  fetchAdminCohorts,
  type ApiAdminCohort,
  type ApiBroadcastToCohortsResult,
  type BroadcastToCohortsPayload,
} from "../../lib/api/lists";
import {
  clearBroadcastEditorDraft,
  parseBulkPaste,
  readBroadcastEditorDraft,
  writeBroadcastEditorDraft,
} from "../../lib/broadcast-lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import {
  blankBroadcastEditor,
  BroadcastEditor,
  isBroadcastRowBlank,
  mergeBroadcastRowsWithBulk,
  nextDraftRowKey,
  validateBroadcastItems,
  type BroadcastEditorState,
} from "../BroadcastEditor";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

const SEND_DRAFT_KEY = "send";

interface PersistedSendDraft {
  editor: BroadcastEditorState;
  bulkRaw: string;
  selectedIds: string[];
  requestId: string;
  pendingPayload?: BroadcastToCohortsPayload | null;
}

function makeRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function AdminSend({
  locale,
  onBack,
}: {
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const restored = useMemo(() => readBroadcastEditorDraft<PersistedSendDraft>(SEND_DRAFT_KEY), []);

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  const [editor, setEditor] = useState<BroadcastEditorState>(() => restored?.editor ?? blankBroadcastEditor());
  const [bulkRaw, setBulkRaw] = useState<string>(() => restored?.bulkRaw ?? "");
  const [bulkOpen, setBulkOpen] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(
    () => Boolean(restored?.editor?.items?.some((row) => !isBroadcastRowBlank(row))),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() => restored?.selectedIds ?? []);
  const [requestId, setRequestId] = useState<string>(() => restored?.requestId || makeRequestId());
  const [pendingPayload, setPendingPayload] = useState<BroadcastToCohortsPayload | null>(
    () => restored?.pendingPayload ?? null,
  );
  const [confirmMode, setConfirmMode] = useState<"publish" | "draft" | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [result, setResult] = useState<ApiBroadcastToCohortsResult | null>(null);
  const pasteFieldRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminCohorts(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setCohorts(rows);
        setPhase("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) setPhase("closed");
        else if (error instanceof ApiError && error.status === 404) setPhase("off");
        else setPhase("unread");
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (result) return;
    const hasContent =
      Boolean(editor.title.trim()) ||
      Boolean(editor.intro.trim()) ||
      Boolean(bulkRaw.trim()) ||
      editor.items.some((row) => !isBroadcastRowBlank(row)) ||
      selectedIds.length > 0 ||
      Boolean(pendingPayload);
    if (hasContent) {
      writeBroadcastEditorDraft(SEND_DRAFT_KEY, {
        editor,
        bulkRaw,
        selectedIds,
        requestId,
        pendingPayload,
      } satisfies PersistedSendDraft);
    } else {
      clearBroadcastEditorDraft(SEND_DRAFT_KEY);
    }
  }, [editor, bulkRaw, selectedIds, requestId, pendingPayload, result]);

  const selectedCohorts = useMemo(
    () => cohorts.filter((cohort) => selectedIds.includes(cohort.id)),
    [cohorts, selectedIds],
  );
  const singleSelected = selectedCohorts.length === 1 ? selectedCohorts[0]! : null;
  const combinedPreview = useMemo(
    () => mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row)),
    [editor.items, bulkRaw],
  );
  const sumPeople = useMemo(
    () => selectedCohorts.reduce((acc, cohort) => acc + cohort.people, 0),
    [selectedCohorts],
  );

  // Clear attached talk whenever selection leaves single-program mode
  useEffect(() => {
    if (!singleSelected && editor.groupMomentId) {
      setEditor((prev) => ({ ...prev, groupMomentId: "" }));
    }
  }, [singleSelected, editor.groupMomentId]);

  const locked = Boolean(pendingPayload);

  const toggleCohort = (id: string) => {
    if (locked || busy) return;
    setConfirmMode(null);
    setErrorText("");
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const applyBulk = () => {
    if (!parseBulkPaste(bulkRaw).length) return;
    setEditor((prev) => ({ ...prev, items: mergeBroadcastRowsWithBulk(prev.items, bulkRaw) }));
    setBulkRaw("");
    setDetailsOpen(true);
  };

  const toggleDetails = () => {
    if (bulkRaw.trim()) applyBulk();
    else if (editor.items.length === 0) {
      setEditor((prev) => ({
        ...prev,
        items: [{ key: nextDraftRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" }],
      }));
    }
    setDetailsOpen((v) => !v);
  };

  const buildPayload = (publish: boolean): BroadcastToCohortsPayload | null => {
    const title = editor.title.trim();
    if (!title) {
      setErrorText(say("broadcastError"));
      return null;
    }
    if (selectedCohorts.length === 0) {
      setErrorText(say("adminSendNeedProgram"));
      return null;
    }
    const mergedRows = mergeBroadcastRowsWithBulk(editor.items, bulkRaw);
    const checked = validateBroadcastItems(mergedRows, true, locale);
    if (!checked.ok) {
      setErrorText(checked.message);
      return null;
    }
    return {
      requestId,
      groupIds: selectedCohorts.map((cohort) => cohort.id),
      title,
      intro: editor.intro.trim() || null,
      groupMomentId: singleSelected && editor.groupMomentId ? editor.groupMomentId : null,
      items: checked.items.map((item) => ({
        kind: item.kind,
        body: item.body,
        secondaryText: item.secondaryText ?? null,
        attribution: item.attribution ?? null,
        url: item.kind === "link" ? item.url ?? null : null,
      })),
      publish,
    };
  };

  const requestConfirm = (mode: "publish" | "draft") => {
    if (locked || busy) return;
    const payload = buildPayload(mode === "publish");
    if (!payload) return;
    setErrorText("");
    setConfirmMode(mode);
  };

  const commitSend = async (payload: BroadcastToCohortsPayload) => {
    if (busy) return;
    setBusy(true);
    setErrorText("");
    setConfirmMode(null);
    try {
      const response = await broadcastToAdminCohorts(payload);
      clearBroadcastEditorDraft(SEND_DRAFT_KEY);
      setPendingPayload(null);
      setResult(response);
      setEditor(blankBroadcastEditor());
      setBulkRaw("");
      setSelectedIds([]);
      setRequestId(makeRequestId());
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setPendingPayload(null);
        setPhase("closed");
      } else if (error instanceof ApiError && error.status === 404) {
        if (error.code === "missing_cohorts") {
          setPendingPayload(null);
          setErrorText(say("adminSendMissing"));
        } else {
          setPendingPayload(null);
          setPhase("off");
        }
      } else if (error instanceof ApiError && error.status === 409) {
        setPendingPayload(null);
        setRequestId(makeRequestId());
        setErrorText(say("adminSendConflict"));
      } else if (error instanceof ApiError && error.status === 400) {
        setPendingPayload(null);
        setErrorText(say("broadcastError"));
      } else {
        /* Unknown outcome (network drop / 5xx): lock form and retry identical payload + requestId. */
        setPendingPayload(payload);
      }
    } finally {
      setBusy(false);
    }
  };

  const startAnother = () => {
    setResult(null);
    setErrorText("");
    setConfirmMode(null);
    setPendingPayload(null);
    setRequestId(makeRequestId());
  };

  if (phase === "closed") {
    return (
      <Door
        lang={locale === "ko-KR" ? "ko" : "en"}
        say={{ key: "admin-closed", line: say("adminHubClosed") }}
        act={
          <Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">
            {say("cohortJoinContinue")}
          </Link>
        }
      />
    );
  }

  if (phase === "off") {
    return (
      <main className="waka-page waka-console" data-admin-send data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/send" />
        <h1 className="waka-console-title">{say("adminSendTitle")}</h1>
        <p className="waka-cohort-saver" data-programs-off>
          {say("adminProgramsOff")}
        </p>
        <Link to="/admin" className="waka-bc-link-button">
          {say("adminBackToAdmin")}
        </Link>
      </main>
    );
  }

  if (phase === "unread") {
    return (
      <main className="waka-page waka-console" data-admin-send data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/send" />
        <h1 className="waka-console-title">{say("adminSendTitle")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  const formatPeople = (count: number) =>
    count === 1 ? say("adminProgramOnePerson") : formatMessage(locale, "adminProgramPeople", { count });

  const shareButtonLabel =
    selectedCohorts.length === 1
      ? say("adminSendShareOne")
      : formatMessage(locale, "adminSendShareMany", { count: selectedCohorts.length });

  const draftButtonLabel =
    selectedCohorts.length === 1
      ? say("adminSendDraftOne")
      : formatMessage(locale, "adminSendDraftMany", { count: selectedCohorts.length });

  return (
    <main className="waka-page waka-console" data-admin-send data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/send" />
      <h1 className="waka-console-title">{say("adminSendTitle")}</h1>

      {result ? (
        <section className="waka-console-part" data-send-result>
          <p className="waka-cohort-saver" role="status">
            {result.results.every((row) => row.status === "draft")
              ? formatMessage(locale, "adminSendDoneDraft", { programs: result.results.length })
              : formatMessage(locale, "adminSendDonePublish", {
                  programs: result.results.length,
                  people: result.people,
                })}
          </p>
          {result.replayed ? (
            <p className="waka-cohort-saver" data-send-replayed>
              {say("adminSendReplayed")}
            </p>
          ) : null}
          <ul className="waka-week-list" data-send-result-list>
            {result.results.map((row) => (
              <li key={row.groupId} data-send-result-row={row.groupId}>
                <Link to={`/admin/c/${row.groupId}`} className="waka-cohort-moment">
                  <span lang={textLang(row.groupName)}>{row.groupName}</span>
                  <span className="waka-cohort-when">
                    {row.status === "published"
                      ? say("broadcastStatusPublished")
                      : row.status === "archived"
                        ? say("broadcastStatusTakenDown")
                        : say("broadcastStatusDraft")}{" "}
                    · {formatPeople(row.people)} · {say("adminSendOpenProgram")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="waka-bc-acts">
            <button type="button" className="waka-console-button" data-act="send-another" onClick={startAnother}>
              {say("adminSendAnother")}
            </button>
          </div>
        </section>
      ) : (
        <>
          {errorText ? (
            <p className="waka-bc-error" role="alert" data-send-error>
              {errorText}
            </p>
          ) : null}

          <section className="waka-console-part" data-send-write>
            <h2 className="waka-became-what">{say("adminSendStepWrite")}</h2>
            <div className="waka-bc-editor">
              <BroadcastEditor
                locale={locale}
                editor={editor}
                bulkRaw={bulkRaw}
                bulkOpen={bulkOpen}
                detailsOpen={detailsOpen}
                disabled={busy || locked}
                moments={singleSelected ? singleSelected.talks.map((talk) => ({ id: talk.id, title: talk.title })) : undefined}
                pasteFieldRef={pasteFieldRef}
                onChangeEditor={(next) => {
                  setConfirmMode(null);
                  setEditor(next);
                }}
                onChangeBulkRaw={(next) => {
                  setConfirmMode(null);
                  setBulkRaw(next);
                }}
                onToggleBulk={() => setBulkOpen((v) => !v)}
                onToggleDetails={toggleDetails}
                onApplyBulk={applyBulk}
              />
            </div>
          </section>

          <section className="waka-console-part" data-send-choose>
            <h2 className="waka-became-what">{say("adminSendStepChoose")}</h2>
            {phase === "ready" && cohorts.length === 0 ? (
              <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
            ) : (
              <ul className="waka-send-programs" data-send-program-list>
                {cohorts.map((cohort) => {
                  const checked = selectedIds.includes(cohort.id);
                  return (
                    <li key={cohort.id} data-send-program={cohort.id}>
                      <label className="waka-send-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy || locked}
                          onChange={() => toggleCohort(cohort.id)}
                        />
                        <span className="waka-send-check-name" lang={textLang(cohort.name)}>
                          {cohort.name}
                        </span>
                        <span className="waka-cohort-when">{formatPeople(cohort.people)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {pendingPayload ? (
            <div className="waka-bc-confirm" role="alert" data-send-unknown>
              <p className="waka-bc-error">{say("adminSendUnknown")}</p>
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="retry-send"
                  disabled={busy}
                  onClick={() => void commitSend(pendingPayload)}
                >
                  {say("adminSendTryAgain")}
                </button>
              </div>
            </div>
          ) : confirmMode ? (
            <div className="waka-bc-confirm" role="status" data-send-confirm>
              <p className="waka-bc-error">
                {confirmMode === "publish"
                  ? formatMessage(locale, "adminSendConfirmPublish", {
                      items: combinedPreview.length,
                      programs: selectedCohorts.length,
                      people: sumPeople,
                    })
                  : formatMessage(locale, "adminSendConfirmDraft", {
                      items: combinedPreview.length,
                      programs: selectedCohorts.length,
                    })}
              </p>
              <ul className="waka-send-confirm-list">
                {selectedCohorts.map((cohort) => (
                  <li key={cohort.id}>
                    <span lang={textLang(cohort.name)}>{cohort.name}</span> · {formatPeople(cohort.people)}
                  </li>
                ))}
              </ul>
              {selectedCohorts.length > 1 ? (
                <p className="waka-cohort-saver">{say("adminSendOverlapHint")}</p>
              ) : null}
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="confirm-send"
                  disabled={busy}
                  onClick={() => {
                    const payload = buildPayload(confirmMode === "publish");
                    if (payload) void commitSend(payload);
                  }}
                >
                  {confirmMode === "publish" ? say("adminSendConfirmAction") : say("adminSendConfirmDraftAction")}
                </button>
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="cancel-send-confirm"
                  disabled={busy}
                  onClick={() => setConfirmMode(null)}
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
                data-act="send-publish"
                disabled={busy || !editor.title.trim() || selectedCohorts.length === 0}
                onClick={() => requestConfirm("publish")}
              >
                {shareButtonLabel}
              </button>
              <button
                type="button"
                className="waka-console-button"
                data-act="send-draft"
                disabled={busy || !editor.title.trim() || selectedCohorts.length === 0}
                onClick={() => requestConfirm("draft")}
              >
                {draftButtonLabel}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
