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
import type { ProfileStorageScope } from "../../lib/profile-storage";
import { textLang } from "../../lib/text-lang";
import {
  blankBroadcastEditor,
  BroadcastEditor,
  isBroadcastRowBlank,
  mergeBroadcastRowsWithBulk,
  nextDraftRowKey,
  rekeyBroadcastEditor,
  validateBroadcastItems,
  type BroadcastEditorState,
} from "../BroadcastEditor";
import { Door } from "../Door";
import { AdminShell } from "./AdminShell";

const SEND_DRAFT_KEY = "send";
const MAX_SEND_PROGRAMS = 20;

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
  draftScope = null,
}: {
  locale: SupportedLocale;
  draftScope?: ProfileStorageScope | null;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const scopeKey = draftScope ? `${draftScope.accountId}:${draftScope.profileId}` : "";
  const restored = useMemo(
    () => readBroadcastEditorDraft<PersistedSendDraft>(draftScope, SEND_DRAFT_KEY),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed cleanly by scope identity
    [scopeKey],
  );

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  const [editor, setEditor] = useState<BroadcastEditorState>(() =>
    restored?.editor ? rekeyBroadcastEditor(restored.editor) : blankBroadcastEditor(),
  );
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
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [missingPrograms, setMissingPrograms] = useState(false);
  const [conflictGroups, setConflictGroups] = useState<Array<{ id: string; name: string }> | null>(null);
  const [result, setResult] = useState<ApiBroadcastToCohortsResult | null>(null);
  const pasteFieldRef = useRef<HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const prevScopeKey = useRef(scopeKey);

  useEffect(() => {
    if (prevScopeKey.current === scopeKey) return;
    prevScopeKey.current = scopeKey;
    const next = readBroadcastEditorDraft<PersistedSendDraft>(draftScope, SEND_DRAFT_KEY);
    setEditor(next?.editor ? rekeyBroadcastEditor(next.editor) : blankBroadcastEditor());
    setBulkRaw(next?.bulkRaw ?? "");
    setDetailsOpen(Boolean(next?.editor?.items?.some((row) => !isBroadcastRowBlank(row))));
    setSelectedIds(next?.selectedIds ?? []);
    setRequestId(next?.requestId || makeRequestId());
    setPendingPayload(next?.pendingPayload ?? null);
    setConfirmMode(null);
    setErrorText("");
    setMissingPrograms(false);
    setConflictGroups(null);
    setResult(null);
  }, [draftScope, scopeKey]);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminCohorts(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setCohorts(rows);
        const validIds = new Set(rows.map((row) => row.id));
        setSelectedIds((prev) => {
          const filtered = prev.filter((id) => validIds.has(id));
          return filtered.length === prev.length ? prev : filtered;
        });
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
    if (result || conflictGroups) return;
    const hasContent =
      Boolean(editor.title.trim()) ||
      Boolean(editor.intro.trim()) ||
      Boolean(bulkRaw.trim()) ||
      editor.items.some((row) => !isBroadcastRowBlank(row)) ||
      selectedIds.length > 0 ||
      Boolean(pendingPayload);
    if (hasContent) {
      writeBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY, {
        editor,
        bulkRaw,
        selectedIds,
        requestId,
        pendingPayload,
      } satisfies PersistedSendDraft);
    } else {
      clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
    }
  }, [draftScope, editor, bulkRaw, selectedIds, requestId, pendingPayload, result, conflictGroups]);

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

  // Clear attached talk only after programs have loaded and the talk no longer applies
  useEffect(() => {
    if (phase !== "ready" || !editor.groupMomentId) return;
    if (!singleSelected || !singleSelected.talks.some((talk) => talk.id === editor.groupMomentId)) {
      setEditor((prev) => ({ ...prev, groupMomentId: "" }));
    }
  }, [phase, singleSelected, editor.groupMomentId]);

  useEffect(() => {
    if (confirmMode) confirmRef.current?.focus();
  }, [confirmMode]);

  const locked = Boolean(pendingPayload);
  const atProgramLimit = selectedIds.length >= MAX_SEND_PROGRAMS;

  const toggleCohort = (id: string) => {
    if (locked || busy) return;
    setConfirmMode(null);
    setErrorText("");
    setMissingPrograms(false);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_SEND_PROGRAMS) return prev;
      return [...prev, id];
    });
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
    if (selectedCohorts.length > MAX_SEND_PROGRAMS) {
      setErrorText(say("adminSendLimitNote"));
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
    setMissingPrograms(false);
    setConfirmMode(null);
    setConfirmDiscard(false);
    /* Persist the in-flight payload BEFORE sending so closing the tab or navigating
       back mid-request still restores the locked retry state with the same requestId. */
    setPendingPayload(payload);
    writeBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY, {
      editor,
      bulkRaw,
      selectedIds,
      requestId: payload.requestId,
      pendingPayload: payload,
    } satisfies PersistedSendDraft);
    try {
      const response = await broadcastToAdminCohorts(payload);
      clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
      setPendingPayload(null);
      setConflictGroups(null);
      setResult(response);
      setEditor(blankBroadcastEditor());
      setBulkRaw("");
      setSelectedIds([]);
      setRequestId(makeRequestId());
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
        setPendingPayload(null);
        setPhase("closed");
      } else if (error instanceof ApiError && error.status === 404) {
        setPendingPayload(null);
        if (error.code === "missing_cohorts") {
          setMissingPrograms(true);
          setErrorText(say("adminSendMissing"));
        } else {
          setPhase("off");
        }
      } else if (error instanceof ApiError && error.status === 409) {
        /* A 409 means this requestId already landed with different words or partial
           rows — never re-arm the form with a fresh requestId automatically. */
        clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
        setPendingPayload(null);
        const byId = new Map(cohorts.map((cohort) => [cohort.id, cohort.name]));
        setConflictGroups(
          payload.groupIds.map((id) => ({
            id,
            name: byId.get(id) ?? id,
          })),
        );
      } else if (error instanceof ApiError && error.status === 400) {
        setPendingPayload(null);
        setErrorText(say("broadcastError"));
      } else {
        /* Unknown outcome (network drop / 5xx): keep form locked with identical payload + requestId. */
        setPendingPayload(payload);
      }
    } finally {
      setBusy(false);
    }
  };

  const startAnother = () => {
    clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
    setResult(null);
    setConflictGroups(null);
    setErrorText("");
    setMissingPrograms(false);
    setConfirmMode(null);
    setConfirmDiscard(false);
    setPendingPayload(null);
    setEditor(blankBroadcastEditor());
    setBulkRaw("");
    setSelectedIds([]);
    setRequestId(makeRequestId());
  };

  const refreshPrograms = () => {
    setErrorText("");
    setMissingPrograms(false);
    setAttempt((n) => n + 1);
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
      <AdminShell locale={locale} activeNav="send" cohortsOn={false} dataAttr={{ "data-admin-send": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminSendTitle")}</h1>
          <p className="waka-cohort-saver" data-programs-off>
            {say("adminProgramsOff")}
          </p>
          <Link to="/admin" className="waka-adm-btn">
            {say("adminBackToAdmin")}
          </Link>
        </div>
      </AdminShell>
    );
  }

  if (phase === "unread") {
    return (
      <AdminShell locale={locale} activeNav="send" dataAttr={{ "data-admin-send": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminSendTitle")}</h1>
          <p className="waka-cohort-saver" role="status">
            {say("notReached")}
          </p>
          <button type="button" className="waka-adm-btn" onClick={() => setAttempt((n) => n + 1)}>
            {say("worldRetry")}
          </button>
        </div>
      </AdminShell>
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

  const previewTarget = selectedCohorts[0] ?? cohorts[0] ?? null;
  const previewFirst = combinedPreview[0] ?? null;

  return (
    <AdminShell locale={locale} activeNav="send" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-send": true }}>
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminSendTitle")}</h1>
          <p className="waka-adm-sub">{say("adminDoorSendHint")}</p>
        </div>
        {selectedCohorts.length > 0 ? (
          <span className="waka-adm-pill waka-adm-pill--warm">
            {formatMessage(locale, "adminSendSelectedReach", {
              programs: selectedCohorts.length,
              people: sumPeople,
            })}
          </span>
        ) : null}
      </div>

      {result ? (
        <section className="waka-adm-card" data-send-result>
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
          <div className="waka-adm-actions">
            <button type="button" className="waka-adm-btn waka-adm-btn--primary" data-act="send-another" onClick={startAnother}>
              {say("adminSendAnother")}
            </button>
          </div>
        </section>
      ) : conflictGroups ? (
        <section className="waka-adm-card" role="alert" data-send-conflict>
          <p className="waka-bc-error">{say("adminSendConflict")}</p>
          <ul className="waka-week-list" data-send-conflict-list>
            {conflictGroups.map((group) => (
              <li key={group.id}>
                <Link to={`/admin/c/${group.id}`} className="waka-cohort-moment">
                  <span lang={textLang(group.name)}>{group.name}</span>
                  <span className="waka-cohort-when">{say("adminSendOpenProgram")}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="waka-adm-actions">
            <button type="button" className="waka-adm-btn" data-act="send-another" onClick={startAnother}>
              {say("adminSendAnother")}
            </button>
          </div>
        </section>
      ) : (
        <div className="waka-adm-bc-split">
          <div className="waka-adm-stack">
            <section className="waka-adm-card" data-send-write>
              <h2 className="waka-adm-card-title">{say("adminSendStepWrite")}</h2>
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

            <section className="waka-adm-card" data-send-choose>
              <h2 className="waka-adm-card-title">{say("adminSendStepChoose")}</h2>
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
                            disabled={busy || locked || (!checked && atProgramLimit)}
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
              {atProgramLimit ? (
                <p className="waka-cohort-saver" data-send-limit-note>
                  {say("adminSendLimitNote")}
                </p>
              ) : null}
            </section>

            {errorText ? (
              <div className="waka-adm-card" role="alert" data-send-error>
                <p className="waka-bc-error">{errorText}</p>
                {missingPrograms ? (
                  <div className="waka-adm-actions">
                    <button
                      type="button"
                      className="waka-adm-btn"
                      data-act="refresh-programs"
                      onClick={refreshPrograms}
                    >
                      {say("adminSendRefreshPrograms")}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {pendingPayload && busy ? (
              <p className="waka-cohort-saver" role="status" data-send-sending>
                {say("worldChatSending")}
              </p>
            ) : pendingPayload ? (
              <div className="waka-bc-confirm" role="alert" data-send-unknown>
                <p className="waka-bc-error">{say("adminSendUnknown")}</p>
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--primary"
                    data-act="retry-send"
                    disabled={busy}
                    onClick={() => void commitSend(pendingPayload)}
                  >
                    {say("adminSendTryAgain")}
                  </button>
                  <Link to="/admin/programs" className="waka-adm-btn" data-act="check-programs">
                    {say("adminSendCheckPrograms")}
                  </Link>
                  {confirmDiscard ? (
                    <>
                      <button
                        type="button"
                        className="waka-adm-btn waka-adm-btn--danger"
                        data-act="confirm-discard-pending"
                        disabled={busy}
                        onClick={startAnother}
                      >
                        {say("adminSendDiscardPending")}
                      </button>
                      <button
                        type="button"
                        className="waka-adm-btn"
                        data-act="cancel-discard-pending"
                        disabled={busy}
                        onClick={() => setConfirmDiscard(false)}
                      >
                        {say("broadcastCancelEdit")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="waka-adm-btn"
                      data-act="discard-pending"
                      disabled={busy}
                      onClick={() => setConfirmDiscard(true)}
                    >
                      {say("adminSendDiscardPending")}
                    </button>
                  )}
                </div>
              </div>
            ) : confirmMode ? (
              <div ref={confirmRef} tabIndex={-1} className="waka-bc-confirm" role="status" data-send-confirm>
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
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--primary"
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
                    className="waka-adm-btn"
                    data-act="cancel-send-confirm"
                    disabled={busy}
                    onClick={() => setConfirmMode(null)}
                  >
                    {say("broadcastCancelEdit")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="waka-adm-actions">
                <button
                  type="button"
                  className="waka-adm-btn waka-adm-btn--primary"
                  data-act="send-publish"
                  disabled={busy || !editor.title.trim() || selectedCohorts.length === 0}
                  onClick={() => requestConfirm("publish")}
                >
                  {shareButtonLabel}
                </button>
                <button
                  type="button"
                  className="waka-adm-btn"
                  data-act="send-draft"
                  disabled={busy || !editor.title.trim() || selectedCohorts.length === 0}
                  onClick={() => requestConfirm("draft")}
                >
                  {draftButtonLabel}
                </button>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: LIVE STUDENT PREVIEW */}
          <aside className="waka-adm-phone" aria-label={say("adminSendPreviewLabel")} data-send-live-preview>
            <div className="waka-adm-phone-kicker">
              {previewTarget ? previewTarget.name : say("adminSendPreviewLabel")}
            </div>
            <div className="waka-adm-phone-bubble">
              {editor.title.trim() ? (
                <span className="waka-adm-phone-meta" lang={textLang(editor.title)}>
                  {editor.title.trim()}
                </span>
              ) : null}
              <strong lang={previewFirst?.body ? textLang(previewFirst.body) : undefined}>
                {previewFirst?.body.trim() || say("adminSendPreviewEmpty")}
              </strong>
              {combinedPreview.length > 0 ? (
                <span className="waka-adm-phone-meta">
                  {formatMessage(locale, "adminSendPreviewStep", { count: combinedPreview.length })}
                </span>
              ) : null}
            </div>
            {combinedPreview.slice(1, 4).map((row, idx) => (
              <div key={row.key} className="waka-adm-phone-card">
                <span className="waka-adm-card-meta">#{idx + 2}</span>
                <span lang={textLang(row.body)}>{row.body}</span>
              </div>
            ))}
            <div className="waka-adm-phone-foot">
              <span className="waka-adm-pill waka-adm-pill--warm">{say("adminSendPreviewSave")}</span>
              <span className="waka-adm-pill">{say("adminSendPreviewPass")}</span>
              <span className="waka-adm-pill">{say("adminSendPreviewThought")}</span>
            </div>
          </aside>
        </div>
      )}
    </AdminShell>
  );
}
