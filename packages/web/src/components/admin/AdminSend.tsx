/**
 * `/admin/send` — Write once, share with one or more programs (goal `admin-console`).
 *
 * Clear 3-step Broadcast Studio with live interactive student preview:
 * 1. Choose programs (selectable cards with Select all / Clear; contextual
 *    optional Talk selector appears right here when 1 program is chosen)
 * 2. Write the list (labeled Title/Intro + Quick paste / Edit cards mode tabs)
 * 3. Readiness checklist -> Confirm -> Share or Save drafts atomically via
 *    `POST /api/admin/cohorts/broadcast`
 *
 * Draft and `requestId` persist under `writeBroadcastEditorDraft("send", ...)`.
 * If the response is lost (unknown outcome), the form locks and offers ONLY
 * "Try again" sending the identical `requestId` and payload.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import {
  broadcastToAdminCohorts,
  fetchAdminCohorts,
  type ApiAdminCohort,
  type ApiBroadcastCardCheck,
  type ApiBroadcastExtractionResult,
  type ApiBroadcastSourceKind,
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
import { useDelayedPending } from "../../lib/use-delayed-pending";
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
import { TalkToCards } from "./TalkToCards";

const SEND_DRAFT_KEY = "send";
const MAX_SEND_PROGRAMS = 20;

interface PersistedSendDraft {
  editor: BroadcastEditorState;
  bulkRaw: string;
  selectedIds: string[];
  requestId: string;
  sourceKind?: ApiBroadcastSourceKind;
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

function previewLinkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function previewSummaryLine(body: string): string {
  const clean = body.replace(/\s+/g, " ").trim();
  return clean.length > 52 ? `${clean.slice(0, 51)}…` : clean;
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

  const restoredHasCardsOnly = Boolean(
    restored?.editor?.items?.some((row) => !isBroadcastRowBlank(row)) && !restored?.bulkRaw?.trim(),
  );

  const [params] = useSearchParams();
  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  const [editor, setEditor] = useState<BroadcastEditorState>(() =>
    restored?.editor ? rekeyBroadcastEditor(restored.editor) : blankBroadcastEditor(),
  );
  const [bulkRaw, setBulkRaw] = useState<string>(() => restored?.bulkRaw ?? "");
  const [bulkOpen, setBulkOpen] = useState<boolean>(() => !restoredHasCardsOnly);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(() => restoredHasCardsOnly);
  const [extractOpen, setExtractOpen] = useState<boolean>(false);
  const [sourceKind, setSourceKind] = useState<ApiBroadcastSourceKind>(() => restored?.sourceKind ?? "manual");
  const [undoSnapshot, setUndoSnapshot] = useState<{
    editor: BroadcastEditorState;
    sourceKind: ApiBroadcastSourceKind;
  } | null>(null);
  /* The talk's own lines stay in memory: a reload keeps the marks on the cards and lets the lines go. */
  const [origins, setOrigins] = useState<ReadonlyMap<string, ApiBroadcastCardCheck>>(() => new Map());
  const [made, setMade] = useState<{ leftOut: number; locked: number; spare: NonNullable<ApiBroadcastExtractionResult["spare"]> } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => restored?.selectedIds ?? []);
  const [requestId, setRequestId] = useState<string>(() => restored?.requestId || makeRequestId());
  const [pendingPayload, setPendingPayload] = useState<BroadcastToCohortsPayload | null>(
    () => restored?.pendingPayload ?? null,
  );
  const [confirmMode, setConfirmMode] = useState<"publish" | "draft" | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const showLoadingSkeleton = useDelayedPending(phase === "loading", 200);
  const [errorText, setErrorText] = useState("");
  const [missingPrograms, setMissingPrograms] = useState(false);
  const [conflictGroups, setConflictGroups] = useState<Array<{ id: string; name: string }> | null>(null);
  const [result, setResult] = useState<ApiBroadcastToCohortsResult | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const pasteFieldRef = useRef<HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const prevScopeKey = useRef(scopeKey);

  useEffect(() => {
    if (prevScopeKey.current === scopeKey) return;
    prevScopeKey.current = scopeKey;
    const next = readBroadcastEditorDraft<PersistedSendDraft>(draftScope, SEND_DRAFT_KEY);
    const nextHasCardsOnly = Boolean(
      next?.editor?.items?.some((row) => !isBroadcastRowBlank(row)) && !next?.bulkRaw?.trim(),
    );
    setEditor(next?.editor ? rekeyBroadcastEditor(next.editor) : blankBroadcastEditor());
    setBulkRaw(next?.bulkRaw ?? "");
    setBulkOpen(!nextHasCardsOnly);
    setDetailsOpen(nextHasCardsOnly);
    setExtractOpen(false);
    setSourceKind(next?.sourceKind ?? "manual");
    setUndoSnapshot(null);
    setMade(null);
    setSelectedIds(next?.selectedIds ?? []);
    setRequestId(next?.requestId || makeRequestId());
    setPendingPayload(next?.pendingPayload ?? null);
    setConfirmMode(null);
    setErrorText("");
    setMissingPrograms(false);
    setConflictGroups(null);
    setResult(null);
    setPreviewIdx(0);
  }, [draftScope, scopeKey]);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminCohorts(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setCohorts(rows);
        /* Come for one talk's list: it is chosen already, unless something is half written here. */
        const asked = rows.find((row) => row.id === params.get("program"));
        const talk = asked?.talks.find((one) => one.id === params.get("talk"));
        if (asked && !restored) {
          setSelectedIds([asked.id]);
          if (talk) {
            setEditor((prev) => ({ ...prev, groupMomentId: talk.id }));
            setExtractOpen(true);
            setBulkOpen(false);
          }
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what was asked for is read once, with the programs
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
        sourceKind,
        pendingPayload,
      } satisfies PersistedSendDraft);
    } else {
      clearBroadcastEditorDraft(draftScope, SEND_DRAFT_KEY);
    }
  }, [draftScope, editor, bulkRaw, selectedIds, requestId, sourceKind, pendingPayload, result, conflictGroups]);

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
  const hasPrograms = selectedCohorts.length > 0;
  const hasTitle = Boolean(editor.title.trim());
  const hasItems = combinedPreview.length > 0;
  const unlooked = combinedPreview.filter((row) => row.look?.length).length;
  const readyToSend = hasPrograms && hasTitle && hasItems;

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

  const selectAllCohorts = () => {
    if (locked || busy) return;
    setConfirmMode(null);
    setErrorText("");
    setMissingPrograms(false);
    setSelectedIds(cohorts.slice(0, MAX_SEND_PROGRAMS).map((cohort) => cohort.id));
  };

  const clearAllCohorts = () => {
    if (locked || busy) return;
    setConfirmMode(null);
    setErrorText("");
    setMissingPrograms(false);
    setSelectedIds([]);
  };

  const applyBulk = () => {
    if (!parseBulkPaste(bulkRaw).length) return;
    setEditor((prev) => ({ ...prev, items: mergeBroadcastRowsWithBulk(prev.items, bulkRaw) }));
    setBulkRaw("");
    setBulkOpen(false);
    setDetailsOpen(true);
  };

  const openPasteMode = () => {
    if (locked || busy) return;
    setExtractOpen(false);
    setBulkOpen(true);
    setDetailsOpen(false);
  };

  const openExtractMode = () => {
    if (locked || busy) return;
    setExtractOpen(true);
    setBulkOpen(false);
    setDetailsOpen(false);
  };

  const openCardsMode = () => {
    if (locked || busy) return;
    if (bulkRaw.trim() && parseBulkPaste(bulkRaw).length > 0) {
      setEditor((prev) => ({ ...prev, items: mergeBroadcastRowsWithBulk(prev.items, bulkRaw) }));
      setBulkRaw("");
    } else if (editor.items.length === 0) {
      setEditor((prev) => ({
        ...prev,
        items: [{ key: nextDraftRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" }],
      }));
    }
    setExtractOpen(false);
    setBulkOpen(false);
    setDetailsOpen(true);
  };

  const rowsFromTalk = (items: ApiBroadcastExtractionResult["items"], checks: ApiBroadcastExtractionResult["checks"]) => {
    const rows = items.map((item, index) => ({
      key: nextDraftRowKey(),
      ...(checks?.[index]?.look.length ? { look: checks[index]!.look } : {}),
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText ?? "",
      attribution: item.attribution ?? "",
      url: item.kind === "link" ? item.url ?? "" : "",
    }));
    setOrigins((prev) => new Map([...prev, ...rows.flatMap((row, index) => (checks?.[index] ? [[row.key, checks[index]!] as const] : []))]));
    return rows;
  };

  const toDraftRows = ({ items, checks, spare, leftOut, locked }: ApiBroadcastExtractionResult) => {
    setMade({ leftOut: (leftOut?.notInTalk ?? 0) + (leftOut?.unusable ?? 0), locked: locked ?? 0, spare: spare ?? [] });
    return rowsFromTalk(items, checks);
  };

  /** One more card from the same talk, after the ones that are there. */
  const handleAddSpare = (one: NonNullable<ApiBroadcastExtractionResult["spare"]>[number]) => {
    const existing = mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row));
    if (existing.length >= 50) return;
    const [row] = rowsFromTalk([one.item], [one.check]);
    setEditor((prev) => ({ ...prev, items: [...existing, row!] }));
    setBulkRaw("");
    setMade((prev) => (prev ? { ...prev, spare: prev.spare.filter((other) => other !== one) } : prev));
    setPreviewIdx(existing.length);
  };

  const handleExtractReplace = (extracted: ApiBroadcastExtractionResult) => {
    const existing = mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row));
    if (existing.length > 0) {
      setUndoSnapshot({ editor: { ...editor, items: existing }, sourceKind });
    } else {
      setUndoSnapshot(null);
    }
    const rows = toDraftRows(extracted);
    setEditor((prev) => ({
      ...prev,
      title: extracted.title || prev.title,
      intro: extracted.intro ?? prev.intro,
      items: rows,
    }));
    setBulkRaw("");
    setSourceKind(extracted.sourceKind);
    setConfirmMode(null);
    setErrorText("");
    setExtractOpen(false);
    setBulkOpen(false);
    setDetailsOpen(true);
    setPreviewIdx(0);
  };

  const handleExtractAppend = (extracted: ApiBroadcastExtractionResult) => {
    const existing = mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row));
    const added = toDraftRows(extracted);
    const nextRows = [...existing, ...added].slice(0, 50);
    setUndoSnapshot(null);
    setEditor((prev) => ({
      ...prev,
      title: prev.title.trim() ? prev.title : extracted.title,
      intro: prev.intro.trim() ? prev.intro : extracted.intro ?? "",
      items: nextRows,
    }));
    setBulkRaw("");
    setSourceKind((prev) => (prev === "tiro" || extracted.sourceKind === "tiro" ? "tiro" : extracted.sourceKind));
    setConfirmMode(null);
    setErrorText("");
    setExtractOpen(false);
    setBulkOpen(false);
    setDetailsOpen(true);
    setPreviewIdx(existing.length);
  };

  const handleUndoReplace = () => {
    if (!undoSnapshot) return;
    setEditor(undoSnapshot.editor);
    setMade(null);
    setSourceKind(undoSnapshot.sourceKind);
    setUndoSnapshot(null);
    setConfirmMode(null);
    setPreviewIdx(0);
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
      ...(sourceKind !== "manual" ? { sourceKind } : {}),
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
    if (busyRef.current) return;
    busyRef.current = true;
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
      sourceKind,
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
      setBulkOpen(true);
      setDetailsOpen(false);
      setExtractOpen(false);
      setSourceKind("manual");
      setUndoSnapshot(null);
      setOrigins(new Map());
      setMade(null);
      setSelectedIds([]);
      setRequestId(makeRequestId());
      setPreviewIdx(0);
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
      busyRef.current = false;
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
    setBulkOpen(true);
    setDetailsOpen(false);
    setExtractOpen(false);
    setSourceKind("manual");
    setUndoSnapshot(null);
    setOrigins(new Map());
    setMade(null);
    setSelectedIds([]);
    setRequestId(makeRequestId());
    setPreviewIdx(0);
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
    selectedCohorts.length === 0
      ? say("adminSendShareZero")
      : selectedCohorts.length === 1
        ? say("adminSendShareOne")
        : formatMessage(locale, "adminSendShareMany", { count: selectedCohorts.length });

  const draftButtonLabel =
    selectedCohorts.length === 0
      ? say("adminSendDraftZero")
      : selectedCohorts.length === 1
        ? say("adminSendDraftOne")
        : formatMessage(locale, "adminSendDraftMany", { count: selectedCohorts.length });

  const safePreviewIdx = combinedPreview.length > 0 ? Math.min(previewIdx, combinedPreview.length - 1) : 0;
  const previewCard = combinedPreview[safePreviewIdx] ?? null;
  const attachedTalk =
    singleSelected && editor.groupMomentId
      ? singleSelected.talks.find((talk) => talk.id === editor.groupMomentId) ?? null
      : null;

  return (
    <AdminShell locale={locale} activeNav="send" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-send": true }}>
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminSendTitle")}</h1>
          <p className="waka-adm-sub">{say("adminDoorSendHint")}</p>
        </div>
        {selectedCohorts.length > 0 ? (
          <span className="waka-adm-pill waka-adm-pill--emerald">
            {formatMessage(locale, "adminSendSelectedReach", {
              programs: selectedCohorts.length,
              people: sumPeople,
            })}
          </span>
        ) : null}
      </div>

      {result ? (
        <section className="waka-adm-card waka-adm-send-done" data-send-result>
          <div className="waka-adm-send-done-head">
            <span className="waka-adm-step-badge waka-adm-step-badge--done" aria-hidden="true">✓</span>
            <p className="waka-adm-send-done-title" role="status">
              {result.results.every((row) => row.status === "draft")
                ? formatMessage(locale, "adminSendDoneDraft", { programs: result.results.length })
                : formatMessage(locale, "adminSendDonePublish", {
                    programs: result.results.length,
                    people: result.people,
                  })}
            </p>
          </div>
          {result.replayed ? (
            <p className="waka-adm-card-meta" data-send-replayed>
              {say("adminSendReplayed")}
            </p>
          ) : null}
          <ul className="waka-adm-send-result-list" data-send-result-list>
            {result.results.map((row) => (
              <li key={row.groupId} className="waka-adm-send-result-row" data-send-result-row={row.groupId}>
                <div className="waka-adm-send-result-info">
                  <strong className="waka-adm-bucket-name" lang={textLang(row.groupName)}>
                    {row.groupName}
                  </strong>
                  <div className="waka-adm-send-result-meta">
                    <span
                      className={
                        row.status === "published"
                          ? "waka-adm-pill waka-adm-pill--emerald"
                          : row.status === "archived"
                            ? "waka-adm-pill waka-adm-pill--rose"
                            : "waka-adm-pill waka-adm-pill--amber"
                      }
                    >
                      {row.status === "published"
                        ? say("broadcastStatusPublished")
                        : row.status === "archived"
                          ? say("broadcastStatusTakenDown")
                          : say("broadcastStatusDraft")}
                    </span>
                    <span className="waka-adm-card-meta">{formatPeople(row.people)}</span>
                  </div>
                </div>
                <Link to={`/admin/c/${row.groupId}`} className="waka-adm-btn waka-adm-btn--sm">
                  {say("adminSendManageLists")}
                </Link>
              </li>
            ))}
          </ul>
          <div className="waka-adm-actions">
            <button type="button" className="waka-adm-btn waka-adm-btn--primary" data-act="send-another" onClick={startAnother}>
              {say("adminSendAnother")}
            </button>
            <Link to="/admin" className="waka-adm-btn">
              {say("adminDoorAnalytics")}
            </Link>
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
            {/* STEP 1: CHOOSE PROGRAMS */}
            <section className="waka-adm-card" data-send-choose>
              <div className="waka-adm-step-head">
                <div className="waka-adm-step-title-group">
                  <span
                    className={
                      hasPrograms ? "waka-adm-step-badge waka-adm-step-badge--done" : "waka-adm-step-badge"
                    }
                    aria-hidden="true"
                  >
                    {hasPrograms ? "✓" : "1"}
                  </span>
                  <div>
                    <h2 className="waka-adm-step-title">{say("adminSendStepChoose")}</h2>
                    <p className="waka-adm-card-meta">{say("adminSendStepChooseHint")}</p>
                  </div>
                </div>
                {cohorts.length > 1 ? (
                  <div className="waka-adm-send-quick-acts">
                    {selectedIds.length < Math.min(cohorts.length, MAX_SEND_PROGRAMS) ? (
                      <button
                        type="button"
                        className="waka-adm-btn waka-adm-btn--sm waka-adm-btn--ghost"
                        disabled={busy || locked}
                        onClick={selectAllCohorts}
                      >
                        {say("adminSendSelectAll")}
                      </button>
                    ) : null}
                    {selectedIds.length > 0 ? (
                      <button
                        type="button"
                        className="waka-adm-btn waka-adm-btn--sm waka-adm-btn--ghost"
                        disabled={busy || locked}
                        onClick={clearAllCohorts}
                      >
                        {say("adminSendClearAll")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {phase === "loading" && cohorts.length === 0 ? (
                <div className="waka-adm-skel-stack" role="status" data-send-programs-loading>
                  <span className="sr-only">{say("worldStillTrying")}</span>
                  {showLoadingSkeleton ? (
                    <div className="waka-adm-skel waka-adm-skel--kpi" aria-hidden="true" />
                  ) : (
                    <div className="waka-adm-skel--kpi" style={{ visibility: "hidden" }} aria-hidden="true" />
                  )}
                </div>
              ) : phase === "ready" && cohorts.length === 0 ? (
                <div className="waka-adm-send-empty-programs">
                  <p className="waka-adm-card-meta">{say("adminProgramNone")}</p>
                  <Link to="/admin/programs" className="waka-adm-btn waka-adm-btn--sm">
                    {say("adminSendCreateProgram")}
                  </Link>
                </div>
              ) : (
                <ul className="waka-adm-send-cohorts" data-send-program-list>
                  {cohorts.map((cohort) => {
                    const checked = selectedIds.includes(cohort.id);
                    return (
                      <li key={cohort.id} data-send-program={cohort.id}>
                        <label
                          className={
                            checked
                              ? "waka-adm-send-cohort waka-adm-send-cohort--on"
                              : "waka-adm-send-cohort"
                          }
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy || locked || (!checked && atProgramLimit)}
                            onChange={() => toggleCohort(cohort.id)}
                          />
                          <span className="waka-send-check-name" lang={textLang(cohort.name)}>
                            {cohort.name}
                          </span>
                          <span className={checked ? "waka-adm-pill waka-adm-pill--blue" : "waka-adm-pill"}>
                            {formatPeople(cohort.people)}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}

              {singleSelected && singleSelected.talks.length > 0 ? (
                <label className="waka-adm-field waka-adm-send-talk-row">
                  <span className="waka-adm-field-label">{say("broadcastTalk")}</span>
                  <select
                    className="waka-adm-input"
                    disabled={busy || locked}
                    aria-label={say("broadcastTalk")}
                    value={editor.groupMomentId}
                    onChange={(event) => {
                      setConfirmMode(null);
                      setEditor((prev) => ({ ...prev, groupMomentId: event.target.value }));
                    }}
                  >
                    <option value="">{say("broadcastTalkNone")}</option>
                    {singleSelected.talks.map((talk) => (
                      <option key={talk.id} value={talk.id}>
                        {talk.title}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {atProgramLimit ? (
                <p className="waka-adm-card-meta" data-send-limit-note>
                  {say("adminSendLimitNote")}
                </p>
              ) : null}
            </section>

            {/* STEP 2: WRITE THE LIST */}
            <section className="waka-adm-card" data-send-write>
              <div className="waka-adm-step-head">
                <div className="waka-adm-step-title-group">
                  <span
                    className={
                      hasTitle && hasItems
                        ? "waka-adm-step-badge waka-adm-step-badge--done"
                        : "waka-adm-step-badge"
                    }
                    aria-hidden="true"
                  >
                    {hasTitle && hasItems ? "✓" : "2"}
                  </span>
                  <div>
                    <h2 className="waka-adm-step-title">{say("adminSendStepWrite")}</h2>
                  </div>
                </div>
                {hasItems ? (
                  <span className="waka-adm-pill waka-adm-pill--amber">
                    {formatMessage(locale, "adminSendReadyItems", { count: combinedPreview.length })}
                  </span>
                ) : null}
              </div>

              {undoSnapshot ? (
                <div className="waka-adm-extract-undo" role="status" data-extract-undo>
                  <span className="waka-adm-card-meta">{say("adminExtractReplacedHint")}</span>
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--sm"
                    data-act="undo-extract-replace"
                    disabled={busy || locked}
                    onClick={handleUndoReplace}
                  >
                    {say("adminExtractUndoReplace")}
                  </button>
                </div>
              ) : null}

              {made && (made.leftOut > 0 || made.locked > 0) ? (
                <p className="waka-adm-card-meta" role="status" data-extract-left-out>
                  {[
                    made.leftOut > 0 ? formatMessage(locale, "adminExtractLeftOut", { count: made.leftOut }) : null,
                    made.locked > 0 ? formatMessage(locale, "adminExtractLocked", { count: made.locked }) : null,
                  ].filter(Boolean).join(" ")}
                </p>
              ) : null}

              <BroadcastEditor
                locale={locale}
                editor={editor}
                origins={origins}
                bulkRaw={bulkRaw}
                bulkOpen={bulkOpen}
                detailsOpen={detailsOpen}
                extractOpen={extractOpen}
                disabled={busy || locked}
                studioMode
                hideInlinePreview
                hideTalkPicker
                pasteFieldRef={pasteFieldRef}
                extractPanel={
                  <TalkToCards
                    locale={locale}
                    disabled={busy || locked}
                    hasExistingCards={combinedPreview.length > 0}
                    existingCardCount={combinedPreview.length}
                    isActiveTab={extractOpen}
                    talks={singleSelected?.talks}
                    talkId={editor.groupMomentId}
                    onTalk={(talkId) => setEditor((prev) => ({ ...prev, groupMomentId: talkId }))}
                    onReplaceCards={handleExtractReplace}
                    onAppendCards={handleExtractAppend}
                    onAuthError={(status) => {
                      if (status === 403) setPhase("closed");
                      else if (status === 404) setPhase("off");
                    }}
                  />
                }
                onChangeEditor={(next) => {
                  setConfirmMode(null);
                  setUndoSnapshot(null);
                  setEditor(next);
                }}
                onChangeBulkRaw={(next) => {
                  setConfirmMode(null);
                  setUndoSnapshot(null);
                  setBulkRaw(next);
                }}
                onToggleBulk={openPasteMode}
                onToggleDetails={openCardsMode}
                onToggleExtract={openExtractMode}
                onApplyBulk={applyBulk}
              />

              {made && made.spare.length > 0 && !extractOpen && !bulkOpen ? (
                <div className="waka-adm-spare" data-extract-spare>
                  <h3 className="waka-adm-field-label">{say("adminExtractSpare")}</h3>
                  <ul>
                    {made.spare.map((one, index) => (
                      <li key={`${index}-${one.item.body}`}>
                        <span lang={textLang(one.item.body ?? "")}>{one.item.body}</span>
                        <button
                          type="button"
                          className="waka-adm-btn waka-adm-btn--sm"
                          data-act="add-spare"
                          aria-label={`${say("adminExtractSpareAdd")}: ${one.item.body ?? ""}`}
                          disabled={busy || locked || combinedPreview.length >= 50}
                          onClick={() => handleAddSpare(one)}
                        >
                          {say("adminExtractSpareAdd")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            {errorText ? (
              <div className="waka-adm-alert" role="alert" data-send-error>
                <span>{errorText}</span>
                {missingPrograms ? (
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--sm"
                    data-act="refresh-programs"
                    onClick={refreshPrograms}
                  >
                    {say("adminSendRefreshPrograms")}
                  </button>
                ) : null}
              </div>
            ) : null}

            {pendingPayload && busy ? (
              <div className="waka-adm-card" role="status" data-send-sending>
                <p className="waka-adm-card-meta">{say("worldChatSending")}</p>
              </div>
            ) : pendingPayload ? (
              <div className="waka-adm-send-unknown" role="alert" data-send-unknown>
                <p className="waka-adm-send-confirm-title">{say("adminSendUnknown")}</p>
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--primary"
                    data-act="retry-send"
                    aria-busy={busy || undefined}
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
              <div ref={confirmRef} tabIndex={-1} className="waka-adm-send-confirm" role="status" data-send-confirm>
                <p className="waka-adm-send-confirm-title">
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
                <ul className="waka-adm-send-confirm-pills">
                  {selectedCohorts.map((cohort) => (
                    <li key={cohort.id} className="waka-adm-pill waka-adm-pill--blue">
                      <span lang={textLang(cohort.name)}>{cohort.name}</span> · {formatPeople(cohort.people)}
                    </li>
                  ))}
                </ul>
                {unlooked > 0 ? (
                  <p className="waka-adm-origin-look" data-unlooked>{formatMessage(locale, "adminSendUnlooked", { count: unlooked })}</p>
                ) : null}
                <p className="waka-adm-card-meta">
                  {selectedCohorts.length > 1 ? say("adminSendOverlapHint") : say("adminSendIndependentHint")}
                </p>
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--primary"
                    data-act="confirm-send"
                    aria-busy={busy || undefined}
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
              /* STEP 3: READINESS & SHARE BAR */
              <section className="waka-adm-card waka-adm-send-footer" data-send-ready-bar>
                <div className="waka-adm-send-checklist">
                  <span className={hasPrograms ? "waka-adm-pill waka-adm-pill--emerald" : "waka-adm-pill"}>
                    {hasPrograms ? `✓ ${say("adminSendReadyProgram")}` : `○ ${say("adminSendNeedProgram")}`}
                  </span>
                  <span className={hasTitle ? "waka-adm-pill waka-adm-pill--emerald" : "waka-adm-pill"}>
                    {hasTitle ? `✓ ${say("adminSendReadyTitle")}` : `○ ${say("adminSendNeedTitle")}`}
                  </span>
                  <span className={hasItems ? "waka-adm-pill waka-adm-pill--emerald" : "waka-adm-pill"}>
                    {hasItems
                      ? `✓ ${formatMessage(locale, "adminSendReadyItems", { count: combinedPreview.length })}`
                      : `○ ${say("adminSendNeedItemShort")}`}
                  </span>
                </div>
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--primary"
                    data-act="send-publish"
                    aria-busy={busy || undefined}
                    disabled={busy || !readyToSend}
                    onClick={() => requestConfirm("publish")}
                  >
                    {shareButtonLabel}
                  </button>
                  <button
                    type="button"
                    className="waka-adm-btn"
                    data-act="send-draft"
                    aria-busy={busy || undefined}
                    disabled={busy || !readyToSend}
                    onClick={() => requestConfirm("draft")}
                  >
                    {draftButtonLabel}
                  </button>
                </div>
                <p className="waka-adm-card-meta">{say("adminSendShareHint")}</p>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN: INTERACTIVE STUDENT PREVIEW */}
          <aside className="waka-adm-phone-wrap" aria-label={say("adminSendPreviewLabel")} data-send-live-preview>
            <div className="waka-adm-phone-head">
              <h2 className="waka-adm-card-title">{say("adminSendPreviewLabel")}</h2>
              <p className="waka-adm-card-meta">{say("adminSendPreviewExplain")}</p>
            </div>

            <div className="waka-adm-phone">
              <div className="waka-adm-phone-target">
                {selectedCohorts.length > 0 ? (
                  <>
                    <span className="waka-adm-pill waka-adm-pill--blue" lang={textLang(selectedCohorts[0]!.name)}>
                      {selectedCohorts[0]!.name}
                    </span>
                    {selectedCohorts.length > 1 ? (
                      <span className="waka-adm-pill">
                        {formatMessage(locale, "adminSendMorePrograms", { count: selectedCohorts.length - 1 })}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="waka-adm-pill">{say("adminSendNoProgramPreview")}</span>
                )}
              </div>

              {editor.title.trim() || editor.intro.trim() || attachedTalk ? (
                <div className="waka-adm-phone-intro">
                  {editor.title.trim() ? (
                    <strong className="waka-adm-phone-list-title" lang={textLang(editor.title)}>
                      {editor.title.trim()}
                    </strong>
                  ) : null}
                  {attachedTalk ? (
                    <span className="waka-adm-card-meta" lang={textLang(attachedTalk.title)}>
                      {attachedTalk.title}
                    </span>
                  ) : null}
                  {editor.intro.trim() ? (
                    <p className="waka-adm-card-meta" lang={textLang(editor.intro)}>
                      {editor.intro.trim()}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="waka-adm-phone-bubble">
                <strong
                  className="waka-adm-phone-quote"
                  lang={previewCard?.body ? textLang(previewCard.body) : undefined}
                >
                  {previewCard?.body.trim() || say("adminSendPreviewEmpty")}
                </strong>
                {previewCard?.secondaryText?.trim() ? (
                  <span className="waka-adm-phone-sub" lang={textLang(previewCard.secondaryText)}>
                    {previewCard.secondaryText.trim()}
                  </span>
                ) : null}
                {previewCard?.attribution?.trim() || (previewCard?.kind === "link" && previewCard.url.trim()) ? (
                  <span className="waka-adm-phone-meta">
                    {previewCard.attribution.trim() ? `— ${previewCard.attribution.trim()}` : null}
                    {previewCard.attribution.trim() && previewCard.kind === "link" && previewCard.url.trim()
                      ? " · "
                      : null}
                    {previewCard.kind === "link" && previewCard.url.trim()
                      ? previewLinkHost(previewCard.url.trim())
                      : null}
                  </span>
                ) : null}
                {combinedPreview.length > 0 ? (
                  <span className="waka-adm-phone-meta" data-preview-step>
                    {formatMessage(locale, "adminSendPreviewStep", {
                      current: safePreviewIdx + 1,
                      count: combinedPreview.length,
                    })}
                  </span>
                ) : null}
              </div>

              <div className="waka-adm-phone-foot" aria-hidden="true">
                <span className="waka-adm-pill waka-adm-pill--emerald">{say("adminSendPreviewSave")}</span>
                <span className="waka-adm-pill">{say("adminSendPreviewPass")}</span>
                <span className="waka-adm-pill waka-adm-pill--violet">{say("adminSendPreviewThought")}</span>
              </div>

              {combinedPreview.length > 1 ? (
                <div className="waka-adm-phone-pager">
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--sm"
                    data-act="preview-prev"
                    disabled={safePreviewIdx === 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                  >
                    ‹ {say("adminSendPreviewPrev")}
                  </button>
                  <span className="waka-adm-card-meta">
                    {safePreviewIdx + 1} / {combinedPreview.length}
                  </span>
                  <button
                    type="button"
                    className="waka-adm-btn waka-adm-btn--sm"
                    data-act="preview-next"
                    disabled={safePreviewIdx >= combinedPreview.length - 1}
                    onClick={() => setPreviewIdx((i) => Math.min(combinedPreview.length - 1, i + 1))}
                  >
                    {say("adminSendPreviewNext")} ›
                  </button>
                </div>
              ) : null}
            </div>

            {combinedPreview.length > 1 ? (
              <ul className="waka-adm-phone-outline" data-preview-outline>
                {combinedPreview.map((row, idx) => (
                  <li key={row.key}>
                    <button
                      type="button"
                      className={
                        idx === safePreviewIdx
                          ? "waka-adm-phone-outline-btn waka-adm-phone-outline-btn--on"
                          : "waka-adm-phone-outline-btn"
                      }
                      onClick={() => setPreviewIdx(idx)}
                    >
                      <span className="waka-adm-send-card-num">#{idx + 1}</span>
                      <span className="waka-adm-phone-outline-text" lang={textLang(row.body)}>
                        {previewSummaryLine(row.body)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </aside>
        </div>
      )}
    </AdminShell>
  );
}
