/**
 * `/admin/people` and `/admin/c/:groupId/people` — Desktop-first People & Cohorts
 * placement studio with multi-select checkboxes, Shift+click range select,
 * `@dnd-kit/core` single/multi-user drag-and-drop onto cohort buckets & roster,
 * Undo toast, and a collapsible bulk email paste drawer.
 *
 * Strictly separate from `/admin/analytics`: browses minimal existing-user
 * identity metadata from `GET /api/admin/users` and places members via
 * `POST /api/admin/cohorts/:groupId/members` (which enforces `cohort.seated`
 * and logs cohort reads on the read ledger).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";

import {
  addAdminCohortMembers,
  addAdminCohortMembersByProfileIds,
  ADMIN_BULK_ADD_MAX_EMAILS,
  fetchAdminCohortMembers,
  fetchAdminUsersDirectory,
  parseBulkEmails,
  removeAdminCohortMember,
  type ApiAdminAddMembersResult,
  type ApiAdminCohortMember,
  type ApiAdminDirectoryFilter,
  type ApiAdminDirectoryUser,
} from "../../lib/api/admin-members";
import { ApiError } from "../../lib/api/http";
import { fetchAdminCohorts, type ApiAdminCohort } from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { shortDateIn } from "../../lib/words";
import { Door } from "../Door";
import { AdminShell } from "./AdminShell";

const BULK_CONFIRM_THRESHOLD = 10;
const VIRTUALIZE_THRESHOLD = 40;
const VIRTUAL_INITIAL_RECT = { width: 800, height: 600 };
const VALID_DIR_FILTERS = new Set<ApiAdminDirectoryFilter>([
  "not_in_cohort",
  "unassigned",
  "all",
  "recent",
  "unverified",
]);
function readInitialDirFilter(raw: string | null): ApiAdminDirectoryFilter {
  return raw && VALID_DIR_FILTERS.has(raw as ApiAdminDirectoryFilter)
    ? (raw as ApiAdminDirectoryFilter)
    : "not_in_cohort";
}
/** WHETHER THEY AGREED, NOT HOW THEY CAME (2026-12-30): the row said "Joined via link" of
    anybody with a yes, so one an admin put in who agreed later was said to have come by it. */
const saidYes = (member: ApiAdminCohortMember) => member.role === "owner" || member.consented;

function initialsOf(name: string, email: string): string {
  const clean = name.trim();
  if (clean) {
    const parts = clean.split(/\s+/);
    const first = parts[0]?.[0] ?? "";
    const second = parts[1]?.[0] ?? "";
    return (first + second).toUpperCase() || clean.slice(0, 2).toUpperCase();
  }
  return email.slice(0, 2).toUpperCase();
}

function CohortDropBucket({
  cohort,
  active,
  draggingCount,
  locale,
  onSelect,
}: {
  cohort: ApiAdminCohort;
  active: boolean;
  draggingCount: number;
  locale: SupportedLocale;
  onSelect: (groupId: string) => void;
}): JSX.Element {
  const { isOver, setNodeRef } = useDroppable({
    id: `bucket:${cohort.id}`,
    data: { kind: "cohort", cohortId: cohort.id },
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`waka-adm-bucket${active ? " waka-adm-bucket--active" : ""}${isOver ? " waka-adm-bucket--drop" : ""}`}
      data-cohort-bucket={cohort.id}
      onClick={() => onSelect(cohort.id)}
    >
      {isOver && draggingCount > 0 ? (
        <span className="waka-adm-drop-badge">
          {formatMessage(locale, "adminPeopleDropBadge", { count: draggingCount })}
        </span>
      ) : null}
      <span className="waka-adm-bucket-name" lang={textLang(cohort.name)}>
        {cohort.name}
      </span>
      <span className="waka-adm-bucket-meta">
        <span>{formatMessage(locale, "adminPeopleSeatedSummary", { count: cohort.people })}</span>
        {cohort.joinOpen === false ? <span>{t(locale, "adminPeopleJoinLinkClosed")}</span> : null}
      </span>
    </button>
  );
}

function DraggableUserRow({
  user,
  index,
  selected,
  isPartOfDrag,
  activeCohortId,
  locale,
  onToggleSelect,
}: {
  user: ApiAdminDirectoryUser;
  index: number;
  selected: boolean;
  isPartOfDrag: boolean;
  activeCohortId: string | null;
  locale: SupportedLocale;
  onToggleSelect: (event: MouseEvent, profileId: string, index: number) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `user:${user.profileId}`,
    data: { kind: "user", profileId: user.profileId },
  });

  const displayName = user.name.trim() || say("adminMembersNoName");

  return (
    <div
      ref={setNodeRef}
      className={`waka-adm-user-row${selected ? " waka-adm-user-row--selected" : ""}${isPartOfDrag ? " waka-adm-user-row--dragging" : ""}`}
      data-directory-user={user.profileId}
      onClick={(event) => onToggleSelect(event, user.profileId, index)}
    >
      <button
        type="button"
        className="waka-adm-grip"
        aria-label={displayName}
        data-drag-handle={user.profileId}
        onClick={(event) => event.stopPropagation()}
        {...listeners}
        {...attributes}
      >
        ⋮⋮
      </button>
      <input
        type="checkbox"
        className="waka-adm-checkbox"
        checked={selected}
        aria-label={user.email}
        onClick={(event) => {
          event.stopPropagation();
          onToggleSelect(event, user.profileId, index);
        }}
        onChange={() => {
          // Controlled via onClick so Shift+click range selection receives MouseEvent
        }}
      />
      <span className="waka-adm-avatar" aria-hidden="true">
        {initialsOf(user.name, user.email)}
      </span>
      <div className="waka-adm-user-main">
        <span className="waka-adm-user-name">
          <span lang={textLang(displayName)}>{displayName}</span>
          {!user.verified ? <span className="waka-adm-pill">{say("adminMembersUnverified")}</span> : null}
        </span>
        <span className="waka-adm-user-email">{user.email}</span>
      </div>
      <div className="waka-adm-tags">
        {user.cohorts.length === 0 ? (
          <span className="waka-adm-card-meta">{say("adminPeopleUnassignedBadge")}</span>
        ) : (
          user.cohorts.map((cohort) => (
            <span
              key={cohort.id}
              className={`waka-adm-pill${cohort.id === activeCohortId ? " waka-adm-pill--warm" : ""}`}
              lang={textLang(cohort.name)}
            >
              {cohort.name}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function RosterDropPane({
  cohortId,
  cohortName,
  draggingCount,
  locale,
  children,
}: {
  cohortId: string;
  cohortName: string;
  draggingCount: number;
  locale: SupportedLocale;
  children: React.ReactNode;
}): JSX.Element {
  const { isOver, setNodeRef } = useDroppable({
    id: `roster:${cohortId}`,
    data: { kind: "cohort", cohortId },
  });
  return (
    <div
      ref={setNodeRef}
      className={`waka-adm-pane waka-adm-pane--roster${isOver ? " waka-adm-pane--drop" : ""}`}
      data-roster-dropzone={cohortId}
    >
      {isOver && draggingCount > 0 ? (
        <div className="waka-adm-drop-veil">
          <strong className="waka-adm-title">
            {formatMessage(locale, "adminPeopleDropTitle", { count: draggingCount, program: cohortName })}
          </strong>
          <span className="waka-adm-sub">{t(locale, "adminMembersDirectNote")}</span>
        </div>
      ) : null}
      {children}
    </div>
  );
}

interface ToastState {
  message: string;
  undo?: { groupId: string; profileIds: string[] } | null;
}

export function AdminProgramPeople({
  groupId: initialGroupId,
  locale,
}: {
  groupId?: string;
  locale: SupportedLocale;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [cohortsPhase, setCohortsPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [activeGroupId, setActiveGroupId] = useState<string | null>(initialGroupId ?? null);

  const [cohort, setCohort] = useState<ApiAdminCohort | null>(null);
  const [members, setMembers] = useState<ApiAdminCohortMember[]>([]);
  const [rosterPhase, setRosterPhase] = useState<"idle" | "loading" | "ready" | "missing" | "seat_required" | "closed" | "unread">(
    initialGroupId ? "loading" : "idle",
  );
  const [attempt, setAttempt] = useState(0);

  // Existing WAKA users directory state
  const [dirUsers, setDirUsers] = useState<ApiAdminDirectoryUser[]>([]);
  const [dirTotal, setDirTotal] = useState(0);
  const [dirNextCursor, setDirNextCursor] = useState<string | null>(null);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirError, setDirError] = useState(false);
  const [dirQuery, setDirQuery] = useState(() => searchParams.get("q") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(() => (searchParams.get("q") ?? "").trim());
  const [dirFilter, setDirFilter] = useState<ApiAdminDirectoryFilter>(() => readInitialDirFilter(searchParams.get("filter")));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchTargetId, setBatchTargetId] = useState<string>(initialGroupId ?? "");
  const [confirmLargeBatch, setConfirmLargeBatch] = useState<{ targetGroupId: string; profileIds: string[] } | null>(null);
  const lastClickedIdxRef = useRef<number | null>(null);

  // Drag state
  const [dragIds, setDragIds] = useState<string[]>([]);

  // Paste emails collapsible drawer state (kept for CSV / spreadsheet workflows)
  const [pasteOpen, setPasteOpen] = useState(false);
  const [rawEmails, setRawEmails] = useState("");
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [refreshError, setRefreshError] = useState(false);
  const [result, setResult] = useState<ApiAdminAddMembersResult | null>(null);
  const [copiedUnmatched, setCopiedUnmatched] = useState(false);

  // Roster filter, join-link copy, remove & toast state
  const [rosterSearch, setRosterSearch] = useState(() => searchParams.get("roster") ?? "");
  const [onlyWaiting, setOnlyWaiting] = useState(() => searchParams.get("waiting") === "1");
  const [copiedWaiting, setCopiedWaiting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);

  const confirmRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const confirmRemoveBtnRef = useRef<HTMLButtonElement>(null);
  const removeBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const copiedWaitingTimerRef = useRef<number | null>(null);
  const copiedLinkTimerRef = useRef<number | null>(null);
  const mutatingRef = useRef(false);
  const removingRef = useRef(false);
  const activeGroupIdRef = useRef<string | null>(activeGroupId);
  activeGroupIdRef.current = activeGroupId;
  const [dirScrollEl, setDirScrollEl] = useState<HTMLDivElement | null>(null);
  const [rosterScrollEl, setRosterScrollEl] = useState<HTMLDivElement | null>(null);
  const rosterReqSeqRef = useRef(0);
  const dirReqSeqRef = useRef(0);
  const dirAbortRef = useRef<AbortController | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(dirQuery.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [dirQuery]);

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      if (copiedWaitingTimerRef.current !== null) window.clearTimeout(copiedWaitingTimerRef.current);
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
      dirAbortRef.current?.abort();
    },
    [],
  );

  // Sync directory/roster filter state into URL search params without clobbering defaults.
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (dirFilter !== "not_in_cohort") next.set("filter", dirFilter);
    else next.delete("filter");
    const trimmedQ = dirQuery.trim();
    if (trimmedQ) next.set("q", trimmedQ);
    else next.delete("q");
    const trimmedRoster = rosterSearch.trim();
    if (trimmedRoster) next.set("roster", trimmedRoster);
    else next.delete("roster");
    if (onlyWaiting) next.set("waiting", "1");
    else next.delete("waiting");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [dirFilter, dirQuery, rosterSearch, onlyWaiting, searchParams, setSearchParams]);

  // Sync activeGroupId when route param changes
  useEffect(() => {
    if (initialGroupId) {
      setActiveGroupId(initialGroupId);
      setBatchTargetId(initialGroupId);
    }
  }, [initialGroupId]);

  const classifyAccessError = (error: unknown): "seat_required" | "closed" | "missing" | null => {
    if (!(error instanceof ApiError)) return null;
    if (error.status === 403) return error.code === "seat_required" ? "seat_required" : "closed";
    if (error.status === 404) return "missing";
    return null;
  };

  // Load cohorts list for top drop-buckets and left rail
  useEffect(() => {
    const controller = new AbortController();
    setCohortsPhase("loading");
    void fetchAdminCohorts(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setCohorts(rows);
        setCohortsPhase("ready");
        if (!initialGroupId) {
          /* Only one they are in: the roster of any other is refused, and the page would open on that. */
          const picked = rows.find((c) => c.seated)?.id ?? null;
          setActiveGroupId(picked);
          if (picked) setBatchTargetId(picked);
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) setCohortsPhase("closed");
        else if (error instanceof ApiError && error.status === 404) setCohortsPhase("off");
        else setCohortsPhase("unread");
      });
    return () => controller.abort();
  }, [initialGroupId, attempt]);

  // Load active cohort roster — guarded by request sequence & activeGroupIdRef so stale responses never overwrite another program
  const loadRoster = useCallback(
    async (groupId: string, signal?: AbortSignal) => {
      const reqSeq = ++rosterReqSeqRef.current;
      try {
        const data = await fetchAdminCohortMembers(groupId, signal);
        if (signal?.aborted || reqSeq !== rosterReqSeqRef.current || activeGroupIdRef.current !== groupId) return;
        setCohort(data.cohort);
        setMembers(data.members);
        setCohorts((prev) =>
          prev.map((item) => (item.id === data.cohort.id ? { ...item, people: data.cohort.people } : item)),
        );
        setRefreshError(false);
        setRosterPhase("ready");
      } catch (error) {
        if (signal?.aborted || reqSeq !== rosterReqSeqRef.current || activeGroupIdRef.current !== groupId) return;
        const access = classifyAccessError(error);
        setRosterPhase(access ?? "unread");
      }
    },
    [],
  );

  useEffect(() => {
    if (!activeGroupId) {
      setCohort(null);
      setMembers([]);
      setRosterPhase("idle");
      return;
    }
    const controller = new AbortController();
    setCohort((prev) => (prev?.id === activeGroupId ? prev : null));
    setMembers((prev) => (cohort?.id === activeGroupId ? prev : []));
    setRosterPhase("loading");
    void loadRoster(activeGroupId, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupId, loadRoster, attempt]);

  // Load existing WAKA users directory — aborts previous in-flight search or load-more so results never interleave
  /* With no program chosen there is nobody to leave out: it is everybody, and the row of filters says so. */
  const shownFilter: ApiAdminDirectoryFilter = dirFilter === "not_in_cohort" && !activeGroupId ? "all" : dirFilter;
  const loadDirectory = useCallback(
    async (opts: { cursor?: string | null; append?: boolean } = {}) => {
      dirAbortRef.current?.abort();
      const controller = new AbortController();
      dirAbortRef.current = controller;
      const reqSeq = ++dirReqSeqRef.current;
      setDirLoading(true);
      setDirError(false);
      try {
        const page = await fetchAdminUsersDirectory(
          {
            q: debouncedQuery,
            filter: shownFilter,
            cohortId: shownFilter === "not_in_cohort" ? activeGroupId : null,
            limit: 50,
            cursor: opts.cursor ?? null,
          },
          controller.signal,
        );
        if (controller.signal.aborted || reqSeq !== dirReqSeqRef.current) return;
        setDirUsers((prev) => (opts.append ? [...prev, ...page.users] : page.users));
        setDirTotal(page.totalMatching);
        setDirNextCursor(page.nextCursor);
      } catch {
        if (!controller.signal.aborted && reqSeq === dirReqSeqRef.current) setDirError(true);
      } finally {
        if (!controller.signal.aborted && reqSeq === dirReqSeqRef.current) setDirLoading(false);
      }
    },
    [debouncedQuery, shownFilter, activeGroupId],
  );

  useEffect(() => {
    if (rosterPhase === "closed" || cohortsPhase === "closed" || cohortsPhase === "off") return;
    void loadDirectory();
    return () => dirAbortRef.current?.abort();
  }, [loadDirectory, rosterPhase, cohortsPhase]);

  const refreshActiveAndDirectory = useCallback(async () => {
    const targetGroupId = activeGroupIdRef.current;
    if (targetGroupId) {
      const reqSeq = ++rosterReqSeqRef.current;
      try {
        const data = await fetchAdminCohortMembers(targetGroupId);
        if (reqSeq !== rosterReqSeqRef.current || activeGroupIdRef.current !== targetGroupId) return;
        setCohort(data.cohort);
        setMembers(data.members);
        setCohorts((prev) =>
          prev.map((item) => (item.id === data.cohort.id ? { ...item, people: data.cohort.people } : item)),
        );
        setRefreshError(false);
      } catch (error) {
        if (reqSeq !== rosterReqSeqRef.current || activeGroupIdRef.current !== targetGroupId) return;
        const access = classifyAccessError(error);
        if (access) setRosterPhase(access);
        else setRefreshError(true);
      }
    }
    if (activeGroupIdRef.current === targetGroupId) {
      void loadDirectory();
    }
  }, [loadDirectory]);

  useEffect(() => {
    if (confirmBulk) confirmRef.current?.focus();
  }, [confirmBulk]);

  useEffect(() => {
    if (confirmRemoveId) confirmRemoveBtnRef.current?.focus();
  }, [confirmRemoveId]);

  const parsed = useMemo(() => parseBulkEmails(rawEmails), [rawEmails]);
  const overLimit = parsed.valid.length > ADMIN_BULK_ADD_MAX_EMAILS;

  const formatPeople = (count: number) =>
    count === 1 ? say("adminProgramOnePerson") : formatMessage(locale, "adminProgramPeople", { count });

  const personBadges = (opts: { name: string; verified: boolean }) => {
    const tags: string[] = [];
    if (!opts.verified) tags.push(say("adminMembersUnverified"));
    if (!opts.name.trim()) tags.push(say("adminMembersNoName"));
    return tags;
  };

  const handleSelectCohort = (groupId: string) => {
    setActiveGroupId(groupId);
    setBatchTargetId(groupId);
    setConfirmRemoveId(null);
    setConfirmLargeBatch(null);
    setConfirmBulk(false);
    setOnlyWaiting(false);
    setRosterSearch("");
    setResult(null);
    setRemoveError("");
    setErrorText("");
    if (initialGroupId && groupId !== initialGroupId) {
      navigate(`/admin/c/${groupId}/people`);
    }
  };

  const selectionOverLimit = selectedIds.size > ADMIN_BULK_ADD_MAX_EMAILS;

  // Multi-select checkbox with Shift+click range support
  const handleToggleUser = (event: MouseEvent, profileId: string, index: number) => {
    const anchor = lastClickedIdxRef.current;
    const shift = event.shiftKey;
    lastClickedIdxRef.current = index;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shift && anchor !== null) {
        const [start, end] = [Math.min(anchor, index), Math.max(anchor, index)];
        for (let i = start; i <= end; i += 1) {
          const item = dirUsers[i];
          if (item) next.add(item.profileId);
        }
      } else if (next.has(profileId)) {
        next.delete(profileId);
      } else {
        next.add(profileId);
      }
      return next;
    });
  };

  const allShownSelected = dirUsers.length > 0 && dirUsers.every((u) => selectedIds.has(u.profileId));
  const toggleSelectAllShown = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const user of dirUsers) {
        if (checked) {
          if (next.size >= ADMIN_BULK_ADD_MAX_EMAILS) break;
          next.add(user.profileId);
        } else {
          next.delete(user.profileId);
        }
      }
      return next;
    });
  };

  const commitPlaceProfileIds = async (targetGroupId: string, profileIds: readonly string[]) => {
    if (mutatingRef.current || busy || profileIds.length === 0) return;
    mutatingRef.current = true;
    setBusy(true);
    setConfirmLargeBatch(null);
    setErrorText("");
    const targetName =
      cohorts.find((c) => c.id === targetGroupId)?.name ??
      (cohort?.id === targetGroupId ? cohort.name : "");
    try {
      const response = await addAdminCohortMembersByProfileIds(targetGroupId, profileIds);
      if (response.notFound.length > 0 || (response.invalid && response.invalid.length > 0)) {
        setResult(response);
      } else {
        setResult(null);
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of profileIds) next.delete(id);
        return next;
      });
      setCohorts((prev) =>
        prev.map((item) => (item.id === targetGroupId ? { ...item, people: response.people } : item)),
      );
      if (cohort?.id === targetGroupId) {
        setCohort((current) => (current ? { ...current, people: response.people } : current));
      }
      if (response.added.length > 0) {
        showToast({
          message: formatMessage(locale, "adminPeopleToastAdded", {
            added: response.added.length,
            program: targetName,
          }),
          undo: { groupId: targetGroupId, profileIds: response.added.map((p) => p.profileId) },
        });
      } else if (response.alreadyIn.length > 0) {
        showToast({
          message: formatMessage(locale, "adminPeopleToastAlready", { program: targetName }),
        });
      }
      await refreshActiveAndDirectory();
    } catch (error) {
      const access = classifyAccessError(error);
      if (access === "closed") setRosterPhase("closed");
      else if (access === "seat_required") setErrorText(say("adminMembersSeatRequired"));
      else setErrorText(say("adminMembersAddFailed"));
    } finally {
      mutatingRef.current = false;
      setBusy(false);
    }
  };

  const requestPlaceProfileIds = (targetGroupId: string, profileIds: readonly string[]) => {
    if (busy || profileIds.length === 0) return;
    if (profileIds.length > ADMIN_BULK_ADD_MAX_EMAILS) {
      setErrorText(formatMessage(locale, "adminPeopleSelectionLimit", { limit: ADMIN_BULK_ADD_MAX_EMAILS }));
      return;
    }
    if (profileIds.length > BULK_CONFIRM_THRESHOLD) {
      setConfirmLargeBatch({ targetGroupId, profileIds: [...profileIds] });
    } else {
      void commitPlaceProfileIds(targetGroupId, profileIds);
    }
  };

  const handleUndoToast = async () => {
    if (!toast?.undo || busy) return;
    const { groupId: undoGroupId, profileIds } = toast.undo;
    setBusy(true);
    let removed = 0;
    const failedIds: string[] = [];
    try {
      for (const pid of profileIds) {
        try {
          await removeAdminCohortMember(undoGroupId, pid);
          removed += 1;
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            removed += 1;
          } else {
            failedIds.push(pid);
          }
        }
      }
      if (failedIds.length === 0) {
        showToast({ message: say("adminPeopleUndone") });
      } else {
        showToast({
          message: formatMessage(locale, "adminPeopleUndoPartial", {
            removed,
            total: profileIds.length,
            failed: failedIds.length,
          }),
          undo: { groupId: undoGroupId, profileIds: failedIds },
        });
      }
      await refreshActiveAndDirectory();
    } finally {
      setBusy(false);
    }
  };

  // Drag handlers (single OR multi-select)
  const handleDragStart = (event: DragStartEvent) => {
    const profileId = (event.active.data.current as { profileId?: string } | undefined)?.profileId;
    if (!profileId) return;
    if (selectedIds.has(profileId) && selectedIds.size > 0) {
      setDragIds(Array.from(selectedIds));
    } else {
      setDragIds([profileId]);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const ids = [...dragIds];
    setDragIds([]);
    const targetCohortId = (event.over?.data.current as { cohortId?: string } | undefined)?.cohortId;
    if (!targetCohortId || ids.length === 0) return;
    requestPlaceProfileIds(targetCohortId, ids);
  };

  // Bulk email paste commit
  const commitAddEmails = async () => {
    if (!activeGroupId || busy || parsed.valid.length === 0 || overLimit) return;
    setBusy(true);
    setConfirmBulk(false);
    setErrorText("");
    setCopiedUnmatched(false);
    try {
      const response = await addAdminCohortMembers(activeGroupId, parsed.valid);
      setResult(response);
      setRawEmails("");
      setCohort((current) => (current ? { ...current, people: response.people } : current));
      setCohorts((prev) =>
        prev.map((item) => (item.id === activeGroupId ? { ...item, people: response.people } : item)),
      );
      await refreshActiveAndDirectory();
    } catch (error) {
      const access = classifyAccessError(error);
      if (access) setRosterPhase(access);
      else setErrorText(say("adminMembersAddFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleAddEmailsClick = () => {
    if (busy || parsed.valid.length === 0 || overLimit) return;
    setErrorText("");
    if (parsed.valid.length === 1) {
      void commitAddEmails();
    } else {
      setConfirmBulk(true);
    }
  };

  const handleCancelBulkConfirm = () => {
    setConfirmBulk(false);
    window.requestAnimationFrame(() => addButtonRef.current?.focus());
  };

  const handleRemove = async (profileId: string) => {
    // Always delete from the cohort whose roster is actually displayed (prevents race-condition delete against another program).
    const displayedCohortId = cohort?.id;
    if (!displayedCohortId || displayedCohortId !== activeGroupId || removingRef.current || removingId) return;
    const person = members.find((m) => m.profileId === profileId);
    removingRef.current = true;
    setRemovingId(profileId);
    setRemoveError("");
    try {
      await removeAdminCohortMember(displayedCohortId, profileId);
      setConfirmRemoveId(null);
      if (person && cohort) {
        showToast({
          message: formatMessage(locale, "adminPeopleToastRemoved", {
            person: person.name.trim() || person.email,
            program: cohort.name,
          }),
        });
      }
      await refreshActiveAndDirectory();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setConfirmRemoveId(null);
        await refreshActiveAndDirectory();
      } else if (error instanceof ApiError && error.status === 409) {
        setConfirmRemoveId(null);
        setRemoveError(say("adminMembersOwnerProtected"));
      } else {
        const access = classifyAccessError(error);
        if (access) setRosterPhase(access);
        else setRemoveError(say("adminMembersRemoveFailed"));
      }
    } finally {
      removingRef.current = false;
      setRemovingId(null);
    }
  };

  const handleCancelRemove = (profileId: string) => {
    setConfirmRemoveId(null);
    window.requestAnimationFrame(() => removeBtnRefs.current.get(profileId)?.focus());
  };

  const copyNotFound = async (emails: readonly string[]) => {
    try {
      await navigator.clipboard.writeText(emails.join("\n"));
      setCopiedUnmatched(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedUnmatched(false), 3000);
    } catch {
      setCopiedUnmatched(false);
    }
  };

  const copyWaiting = async () => {
    try {
      await navigator.clipboard.writeText(waiting.map((one) => one.email).join("\n"));
      setCopiedWaiting(true);
      if (copiedWaitingTimerRef.current !== null) window.clearTimeout(copiedWaitingTimerRef.current);
      copiedWaitingTimerRef.current = window.setTimeout(() => setCopiedWaiting(false), 2500);
    } catch {
      setCopiedWaiting(false);
    }
  };

  const copyJoinLink = async () => {
    if (!cohort?.joinCode) return;
    try {
      const url = `${window.location.origin}/join/${cohort.joinCode}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
      copiedLinkTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  };

  const filteredMembers = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return members.filter((m) => (!onlyWaiting || !saidYes(m)) && (!q || `${m.name} ${m.email}`.toLowerCase().includes(q)));
  }, [members, rosterSearch, onlyWaiting]);
  const virtualizeDir = dirUsers.length > VIRTUALIZE_THRESHOLD;
  const virtualizeRoster = filteredMembers.length > VIRTUALIZE_THRESHOLD;
  const dirVirtualizer = useVirtualizer({
    count: virtualizeDir ? dirUsers.length : 0,
    getScrollElement: () => dirScrollEl,
    estimateSize: () => 62,
    measureElement: (el) => (el as HTMLElement).offsetHeight || 62,
    overscan: 6,
    initialRect: VIRTUAL_INITIAL_RECT,
  });
  const rosterVirtualizer = useVirtualizer({
    count: virtualizeRoster ? filteredMembers.length : 0,
    getScrollElement: () => rosterScrollEl,
    estimateSize: () => 64,
    measureElement: (el) => (el as HTMLElement).offsetHeight || 64,
    overscan: 6,
    initialRect: VIRTUAL_INITIAL_RECT,
  });
  /** Put in by an admin, and yet to agree to the notice: the link takes them to it, open or closed. */
  const waiting = useMemo(() => members.filter((m) => !saidYes(m)), [members]);
  useEffect(() => { if (rosterPhase === "ready" && waiting.length === 0) setOnlyWaiting(false); }, [rosterPhase, waiting.length]);

  const draggedSingleUser = dragIds.length === 1 ? dirUsers.find((u) => u.profileId === dragIds[0]) : null;
  const activeCohortMeta = cohort ?? cohorts.find((c) => c.id === activeGroupId) ?? null;

  if (rosterPhase === "closed" || cohortsPhase === "closed") {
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

  if (cohortsPhase === "off") {
    return (
      <AdminShell locale={locale} activeNav="people" cohortsOn={false} dataAttr={{ "data-admin-people": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminNavPeople")}</h1>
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

  if (rosterPhase === "seat_required" && activeGroupId) {
    return (
      <AdminShell
        locale={locale}
        activeNav="people"
        cohortsOn
        cohorts={cohorts}
        activeCohortId={activeGroupId}
        onSelectCohort={handleSelectCohort}
        dataAttr={{ "data-admin-people": true, "data-seat-required": true }}
      >
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminMembersTitle")}</h1>
          <p className="waka-cohort-saver" role="status">
            {say("adminMembersSeatRequired")}
          </p>
          <div className="waka-adm-actions">
            <Link to={`/admin/c/${activeGroupId}`} className="waka-adm-btn" data-act="open-program">
              {say("adminMembersBackToProgram")}
            </Link>
          </div>
        </div>
      </AdminShell>
    );
  }

  if (rosterPhase === "missing") {
    return (
      <AdminShell
        locale={locale}
        activeNav="people"
        cohortsOn
        cohorts={cohorts}
        dataAttr={{ "data-admin-people": true, "data-people-missing": true }}
      >
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminMembersTitle")}</h1>
          <p className="waka-cohort-saver">{say("adminMembersMissing")}</p>
          <Link to="/admin/programs" className="waka-adm-btn">
            {say("adminDoorPrograms")}
          </Link>
        </div>
      </AdminShell>
    );
  }

  /* With no list of programs there is nobody to show and nowhere to add them, so the page says why and can be asked again. */
  if ((rosterPhase === "unread" && !cohort) || (cohortsPhase === "unread" && !activeGroupId)) {
    return (
      <AdminShell locale={locale} activeNav="people" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-people": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminMembersTitle")}</h1>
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

  const filterChips: Array<{ id: ApiAdminDirectoryFilter; label: string }> = [
    ...(activeGroupId ? [{ id: "not_in_cohort" as const, label: say("adminPeopleFilterNotInCohort") }] : []),
    { id: "unassigned", label: say("adminPeopleFilterUnassigned") },
    { id: "all", label: say("adminPeopleFilterAll") },
    { id: "recent", label: say("adminPeopleFilterRecent") },
    { id: "unverified", label: say("adminPeopleFilterUnverified") },
  ];

  const effectiveTargetId = batchTargetId || activeGroupId || cohorts[0]?.id || "";

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragIds([])}
    >
      <AdminShell
        locale={locale}
        activeNav="people"
        cohortsOn
        cohorts={cohorts}
        activeCohortId={activeGroupId}
        onSelectCohort={handleSelectCohort}
        dataAttr={{ "data-admin-people": activeGroupId ?? true }}
      >
        <div className="waka-adm-topbar">
          <div>
            <h1 className="waka-adm-title" lang={activeCohortMeta ? textLang(activeCohortMeta.name) : undefined}>
              {activeCohortMeta ? formatMessage(locale, "adminPeopleTitle", { program: activeCohortMeta.name }) : say("adminNavPeople")}
            </h1>
            <p className="waka-adm-sub" data-members-direct-note>
              {say("adminPeopleSub")} {say("adminMembersDirectNote")}
            </p>
          </div>
          <div className="waka-adm-actions">
            {activeGroupId ? (
              <button
                type="button"
                className="waka-adm-btn"
                data-act="toggle-paste"
                onClick={() => setPasteOpen((was) => !was)}
              >
                {pasteOpen ? say("adminPeopleClosePaste") : say("adminPeoplePasteEmails")}
              </button>
            ) : null}
            {activeGroupId ? (
              <Link to={`/admin/c/${activeGroupId}`} className="waka-adm-btn" data-act="open-program">
                {say("adminMembersBackToProgram")}
              </Link>
            ) : null}
          </div>
        </div>

        {/* Cohort Drop-Target Bucket Strip */}
        {cohorts.length > 0 ? (
          <div className="waka-adm-buckets" data-cohort-buckets>
            {cohorts.map((item) => (
              <CohortDropBucket
                key={item.id}
                cohort={item}
                active={item.id === activeGroupId}
                draggingCount={dragIds.length}
                locale={locale}
                onSelect={handleSelectCohort}
              />
            ))}
          </div>
        ) : cohortsPhase === "ready" ? (
          <div className="waka-adm-card">
            <p className="waka-cohort-saver">{say("adminPeoplePickCohortFirst")}</p>
            <Link to="/admin/programs" className="waka-adm-btn">
              {say("adminDoorPrograms")}
            </Link>
          </div>
        ) : null}

        {errorText ? (
          <p className="waka-bc-error" role="alert" data-add-error>
            {errorText}
          </p>
        ) : null}

        {/* Large batch (>10) confirmation banner */}
        {confirmLargeBatch ? (
          <div className="waka-bc-confirm" role="group" data-large-batch-confirm>
            <p className="waka-bc-error">
              {formatMessage(locale, "adminMembersConfirmBulk", {
                count: confirmLargeBatch.profileIds.length,
                program: cohorts.find((c) => c.id === confirmLargeBatch.targetGroupId)?.name ?? activeCohortMeta?.name ?? "",
              })}
            </p>
            <div className="waka-adm-actions">
              <button
                type="button"
                className="waka-adm-btn waka-adm-btn--primary"
                data-act="confirm-large-batch"
                aria-busy={busy || undefined}
                disabled={busy}
                onClick={() => void commitPlaceProfileIds(confirmLargeBatch.targetGroupId, confirmLargeBatch.profileIds)}
              >
                {busy ? say("adminMembersAdding") : say("adminMembersConfirmAction")}
              </button>
              <button
                type="button"
                className="waka-adm-btn"
                disabled={busy}
                onClick={() => setConfirmLargeBatch(null)}
              >
                {say("broadcastCancelEdit")}
              </button>
            </div>
          </div>
        ) : null}

        {/* Detailed placement result card (shown after email paste or unmatched/alreadyIn results) */}
        {result ? (
          <section className="waka-adm-card" role="status" data-add-result>
            <div className="waka-adm-card-head">
              <strong className="waka-bc-card-title">
                {formatMessage(locale, "adminMembersResultSummary", {
                  added: result.added.length,
                  already: result.alreadyIn.length,
                  missing: result.notFound.length,
                })}
              </strong>
              <button type="button" className="waka-adm-btn waka-adm-btn--ghost" onClick={() => setResult(null)}>
                {say("introDone")}
              </button>
            </div>

            {result.added.length > 0 ? (
              <div className="waka-add-group" data-result-added>
                <p className="waka-cohort-saver">{say("adminMembersResultAdded")}</p>
                <ul className="waka-send-confirm-list">
                  {result.added.map((person) => {
                    const tags = personBadges(person);
                    return (
                      <li key={person.profileId}>
                        {person.name ? <span lang={textLang(person.name)}>{person.name} · </span> : null}
                        <span>{person.email}</span>
                        {tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {result.alreadyIn.length > 0 ? (
              <div className="waka-add-group" data-result-already>
                <p className="waka-cohort-saver">{say("adminMembersResultAlready")}</p>
                <ul className="waka-send-confirm-list">
                  {result.alreadyIn.map((person) => {
                    const tags = personBadges(person);
                    return (
                      <li key={person.profileId}>
                        {person.name ? <span lang={textLang(person.name)}>{person.name} · </span> : null}
                        <span>{person.email}</span>
                        {tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {result.notFound.length > 0 ? (
              <div className="waka-add-group" data-result-not-found>
                <p className="waka-bc-error">{say("adminMembersResultMissing")}</p>
                <ul className="waka-send-confirm-list">
                  {result.notFound.map((email) => (
                    <li key={email}>{email}</li>
                  ))}
                </ul>
                <div className="waka-adm-actions">
                  <button
                    type="button"
                    className="waka-adm-btn"
                    data-act="copy-not-found"
                    onClick={() => void copyNotFound(result.notFound)}
                  >
                    {copiedUnmatched ? say("adminMembersCopiedMissing") : say("adminMembersCopyMissing")}
                  </button>
                </div>
              </div>
            ) : null}

            {result.invalid && result.invalid.length > 0 ? (
              <div className="waka-add-group" data-result-invalid>
                <p className="waka-bc-error">{say("adminMembersResultInvalid")}</p>
                <ul className="waka-send-confirm-list">
                  {result.invalid.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* SPLIT PANE: LEFT = EXISTING WAKA USERS | RIGHT = ACTIVE COHORT ROSTER. Everybody can be looked through before a program is chosen. */}
        {activeGroupId || cohorts.length > 0 ? (
          <div className="waka-adm-split">
            {/* LEFT PANE: DIRECTORY + CHECKBOXES + DRAGGABLE ROWS + OPTIONAL PASTE DRAWER */}
            <section className="waka-adm-pane" data-users-directory>
              <div className="waka-adm-pane-head">
                <div className="waka-adm-pane-row">
                  <div>
                    <strong className="waka-adm-bucket-name">{say("adminPeopleDirectoryHeading")}</strong>{" "}
                    <span className="waka-adm-card-meta" aria-live="polite">
                      {formatMessage(locale, "adminPeopleDirectoryShown", { shown: dirUsers.length, total: dirTotal })}
                    </span>
                  </div>
                  <span className="waka-adm-pill waka-adm-by-mouse">{say("adminPeopleDragHint")}</span>
                </div>

                <input
                  type="search"
                  className="waka-adm-input"
                  value={dirQuery}
                  aria-label={say("adminPeopleSearchPlaceholder")}
                  placeholder={say("adminPeopleSearchPlaceholder")}
                  data-directory-search
                  onChange={(event) => setDirQuery(event.target.value)}
                />

                <div className="waka-adm-chips" data-directory-filters>
                  {filterChips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      className={`waka-adm-chip${shownFilter === chip.id ? " waka-adm-chip--active" : ""}`}
                      data-dir-filter={chip.id}
                      onClick={() => {
                        setDirFilter(chip.id);
                        setSelectedIds(new Set());
                        lastClickedIdxRef.current = null;
                      }}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Collapsible Paste Emails Drawer */}
              {pasteOpen ? (
                <div className="waka-adm-paste-drawer" data-add-people>
                  <div className="waka-adm-pane-row">
                    <span className="waka-adm-card-title">{say("adminMembersAddHeading")}</span>
                    <button
                      type="button"
                      className="waka-adm-btn waka-adm-btn--ghost"
                      onClick={() => setPasteOpen(false)}
                    >
                      {say("adminPeopleClosePaste")}
                    </button>
                  </div>
                  <textarea
                    className="waka-bc-textarea"
                    autoFocus
                    rows={4}
                    disabled={busy}
                    value={rawEmails}
                    aria-label={say("adminMembersInputLabel")}
                    placeholder={say("adminMembersInputPlaceholder")}
                    onChange={(event) => {
                      setRawEmails(event.target.value);
                      setConfirmBulk(false);
                      setErrorText("");
                    }}
                  />
                  {rawEmails.trim() ? (
                    <p className="waka-cohort-saver" data-parsed-preview>
                      {formatMessage(locale, "adminMembersParsedCount", { count: parsed.valid.length })}
                      {parsed.duplicatesRemoved > 0
                        ? ` · ${formatMessage(locale, "adminMembersDuplicates", { count: parsed.duplicatesRemoved })}`
                        : ""}
                    </p>
                  ) : null}
                  {parsed.invalid.length > 0 ? (
                    <p className="waka-bc-error" data-invalid-emails>
                      {formatMessage(locale, "adminMembersInvalidList", {
                        count: parsed.invalid.length,
                        sample: parsed.invalid.slice(0, 5).join(", "),
                      })}
                    </p>
                  ) : null}
                  {overLimit ? (
                    <p className="waka-bc-error" data-over-limit>
                      {formatMessage(locale, "adminMembersOverLimit", { limit: ADMIN_BULK_ADD_MAX_EMAILS })}
                    </p>
                  ) : null}
                  {confirmBulk && activeCohortMeta ? (
                    <div
                      ref={confirmRef}
                      tabIndex={-1}
                      className="waka-bc-confirm"
                      role="group"
                      aria-labelledby="add-members-confirm-msg"
                      data-add-confirm
                    >
                      <p id="add-members-confirm-msg" className="waka-bc-error">
                        {formatMessage(locale, "adminMembersConfirmBulk", {
                          count: parsed.valid.length,
                          program: activeCohortMeta.name,
                        })}
                      </p>
                      <div className="waka-adm-actions">
                        <button
                          type="button"
                          className="waka-adm-btn waka-adm-btn--primary"
                          data-act="confirm-add-members"
                          disabled={busy}
                          onClick={() => void commitAddEmails()}
                        >
                          {busy ? say("adminMembersAdding") : say("adminMembersConfirmAction")}
                        </button>
                        <button
                          type="button"
                          className="waka-adm-btn"
                          data-act="cancel-add-members"
                          disabled={busy}
                          onClick={handleCancelBulkConfirm}
                        >
                          {say("broadcastCancelEdit")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="waka-adm-actions">
                      <button
                        ref={addButtonRef}
                        type="button"
                        className="waka-adm-btn waka-adm-btn--primary"
                        data-act="add-members"
                        disabled={busy || parsed.valid.length === 0 || overLimit}
                        onClick={handleAddEmailsClick}
                      >
                        {busy
                          ? say("adminMembersAdding")
                          : parsed.valid.length > 0
                            ? formatMessage(locale, "adminMembersAddButtonCount", { count: parsed.valid.length })
                            : say("adminMembersAddButton")}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="waka-adm-toolbar">
                <label className="waka-adm-check-label">
                  <input
                    type="checkbox"
                    className="waka-adm-checkbox"
                    checked={allShownSelected}
                    data-select-all
                    onChange={(event) => toggleSelectAllShown(event.target.checked)}
                  />
                  <span>{say("adminPeopleSelectAll")}</span>
                </label>
                <span className="waka-adm-by-mouse">{say("adminPeopleShiftTip")}</span>
              </div>

              <div ref={setDirScrollEl} className="waka-adm-scroll" data-directory-list>
                {dirError ? (
                  <div className="waka-adm-well">
                    <p className="waka-cohort-saver">{say("notReached")}</p>
                    <button type="button" className="waka-adm-btn" onClick={() => void loadDirectory()}>
                      {say("worldRetry")}
                    </button>
                  </div>
                ) : dirUsers.length === 0 && !dirLoading ? (
                  <p className="waka-cohort-saver">{say("adminPeopleEmptyDirectory")}</p>
                ) : (
                  <>
                    {virtualizeDir ? (
                      <div
                        className="waka-adm-virtual-spacer"
                        style={{ height: `${dirVirtualizer.getTotalSize()}px` }}
                        data-directory-virtual
                      >
                        {dirVirtualizer.getVirtualItems().map((virtualRow) => {
                          const user = dirUsers[virtualRow.index]!;
                          return (
                            <div
                              key={user.profileId}
                              ref={dirVirtualizer.measureElement}
                              data-index={virtualRow.index}
                              className="waka-adm-virtual-item"
                              style={{ transform: `translateY(${virtualRow.start}px)` }}
                            >
                              <DraggableUserRow
                                user={user}
                                index={virtualRow.index}
                                selected={selectedIds.has(user.profileId)}
                                isPartOfDrag={dragIds.includes(user.profileId)}
                                activeCohortId={activeGroupId}
                                locale={locale}
                                onToggleSelect={handleToggleUser}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      dirUsers.map((user, idx) => (
                        <DraggableUserRow
                          key={user.profileId}
                          user={user}
                          index={idx}
                          selected={selectedIds.has(user.profileId)}
                          isPartOfDrag={dragIds.includes(user.profileId)}
                          activeCohortId={activeGroupId}
                          locale={locale}
                          onToggleSelect={handleToggleUser}
                        />
                      ))
                    )}
                    {dirNextCursor ? (
                      <button
                        type="button"
                        className="waka-adm-btn"
                        disabled={dirLoading}
                        data-act="load-more-users"
                        onClick={() => void loadDirectory({ cursor: dirNextCursor, append: true })}
                      >
                        {say("adminPeopleLoadMore")}
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              {/* Sticky Multi-Select Batch Action Bar */}
              {selectedIds.size > 0 ? (
                <div className="waka-adm-select-bar" data-selection-bar>
                  <div className="waka-adm-actions">
                    <strong aria-live="polite">{formatMessage(locale, "adminPeopleSelectedCount", { count: selectedIds.size })}</strong>
                    {selectionOverLimit ? (
                      <span className="waka-bc-error" data-selection-over-limit>
                        {formatMessage(locale, "adminPeopleSelectionLimit", { limit: ADMIN_BULK_ADD_MAX_EMAILS })}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="waka-adm-btn waka-adm-btn--ghost"
                      onClick={() => setSelectedIds(new Set())}
                    >
                      {say("adminPeopleClearSelection")}
                    </button>
                  </div>
                  <div className="waka-adm-actions">
                    {cohorts.length > 1 ? (
                      <select
                        className="waka-adm-select"
                        value={effectiveTargetId}
                        aria-label={say("adminDoorPrograms")}
                        onChange={(event) => setBatchTargetId(event.target.value)}
                      >
                        {cohorts.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <button
                      type="button"
                      className="waka-adm-btn waka-adm-btn--primary"
                      data-act="add-selected-users"
                      aria-busy={busy || undefined}
                      disabled={busy || !effectiveTargetId || selectionOverLimit}
                      onClick={() => requestPlaceProfileIds(effectiveTargetId, Array.from(selectedIds))}
                    >
                      {busy
                        ? say("adminMembersAdding")
                        : formatMessage(locale, "adminPeopleAddSelected", { count: selectedIds.size })}
                    </button>
                  </div>
                </div>
              ) : null}
            </section>

            {/* RIGHT PANE: ACTIVE COHORT ROSTER (ALSO A FULL DROP ZONE) */}
            {activeGroupId ? <RosterDropPane
              cohortId={activeGroupId}
              cohortName={activeCohortMeta?.name ?? ""}
              draggingCount={dragIds.length}
              locale={locale}
            >
              <div className="waka-adm-pane-head">
                <div className="waka-adm-pane-row">
                  <div>
                    <strong className="waka-adm-bucket-name" lang={activeCohortMeta ? textLang(activeCohortMeta.name) : undefined}>
                      {say("adminMembersCurrentHeading")}
                    </strong>{" "}
                    {activeCohortMeta ? (
                      <span className="waka-adm-card-meta" aria-live="polite">{formatPeople(activeCohortMeta.people)}</span>
                    ) : null}
                  </div>
                  {cohort?.joinCode && cohort.joinOpen === false && !onlyWaiting ? (
                    <span className="waka-adm-card-meta" data-link-closed>{say("adminPeopleJoinLinkClosed")}</span>
                  ) : cohort?.joinCode ? (
                    <button type="button" className="waka-adm-btn" onClick={() => void copyJoinLink()}>
                      {copiedLink ? say("adminPeopleJoinLinkCopied") : say("adminPeopleCopyJoinLink")}
                    </button>
                  ) : null}
                </div>
                <input
                  type="search"
                  className="waka-adm-input"
                  value={rosterSearch}
                  aria-label={say("adminPeopleRosterSearch")}
                  placeholder={say("adminPeopleRosterSearch")}
                  onChange={(event) => setRosterSearch(event.target.value)}
                />
                {waiting.length > 0 ? (
                  <div className="waka-adm-chips" data-roster-waiting>
                    <button type="button" className={`waka-adm-chip${onlyWaiting ? "" : " waka-adm-chip--active"}`} aria-pressed={!onlyWaiting} onClick={() => setOnlyWaiting(false)}>
                      {say("adminPeopleRosterAll")}
                    </button>
                    <button type="button" className={`waka-adm-chip${onlyWaiting ? " waka-adm-chip--active" : ""}`} aria-pressed={onlyWaiting} data-act="only-waiting" onClick={() => setOnlyWaiting(true)}>
                      {formatMessage(locale, "adminPeopleWaitingCount", { count: waiting.length })}
                    </button>
                    {onlyWaiting ? (
                      <button type="button" className="waka-adm-chip" data-act="copy-waiting" onClick={() => void copyWaiting()}>
                        {say(copiedWaiting ? "adminMembersCopiedMissing" : "adminPeopleCopyWaiting")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {onlyWaiting ? <p className="waka-adm-card-meta">{say("adminPeopleWaitingNote")}</p> : null}
              </div>

              <div ref={setRosterScrollEl} className="waka-adm-scroll" data-program-members>
                {refreshError ? (
                  <div className="waka-bc-confirm" role="alert" data-refresh-error>
                    <p className="waka-bc-error">{say("adminMembersRefreshFailed")}</p>
                    <div className="waka-adm-actions">
                      <button
                        type="button"
                        className="waka-adm-btn"
                        data-act="retry-refresh"
                        onClick={() => void refreshActiveAndDirectory()}
                      >
                        {say("worldRetry")}
                      </button>
                    </div>
                  </div>
                ) : null}
                {removeError ? (
                  <p className="waka-bc-error" role="alert" data-remove-error>
                    {removeError}
                  </p>
                ) : null}
                {filteredMembers.length === 0 ? (
                  <p className="waka-cohort-saver" data-roster-empty>{say(members.length > 0 ? "adminPeopleRosterNoMatch" : "adminPeopleRosterEmpty")}</p>
                ) : (() => {
                  const renderMemberRow = (member: ApiAdminCohortMember) => {
                    const confirming = confirmRemoveId === member.profileId;
                    const removing = removingId === member.profileId;
                    const displayName = member.name.trim() || member.email;
                    const metaParts = [member.email];
                    if (member.role !== "owner") {
                      metaParts.push(formatMessage(locale, "adminPeopleJoinedOn", { date: shortDateIn(Date.parse(member.joinedAt), activeCohortMeta?.timezone ?? "Asia/Seoul", locale) }));
                    }
                    if (!member.verified) metaParts.push(say("adminMembersUnverified"));
                    if (!member.name.trim()) metaParts.push(say("adminMembersNoName"));
                    return (
                      <div key={member.profileId} className="waka-adm-roster-row" data-member-row={member.profileId}>
                        <div className="waka-adm-roster-left">
                          <span className="waka-adm-avatar" aria-hidden="true">
                            {initialsOf(member.name, member.email)}
                          </span>
                          <div className="waka-adm-user-main">
                            <span className="waka-adm-user-name">
                              <span lang={textLang(displayName)}>{displayName}</span>
                              {member.role === "owner" ? (
                                <span className="waka-adm-pill waka-adm-pill--warm">{say("adminMembersOwnerBadge")}</span>
                              ) : saidYes(member) ? null : (
                                <span className="waka-adm-pill" data-waiting>{say("adminPeopleWaiting")}</span>
                              )}
                            </span>
                            <span className="waka-adm-user-email">{metaParts.join(" · ")}</span>
                          </div>
                        </div>

                        {member.role !== "owner" ? (
                          <div className="waka-adm-actions">
                            {confirming ? (
                              <>
                                <button
                                  ref={confirmRemoveBtnRef}
                                  type="button"
                                  className="waka-adm-btn waka-adm-btn--danger"
                                  data-act="confirm-remove-member"
                                  aria-label={formatMessage(locale, "adminMembersConfirmRemovePersonLabel", { person: displayName })}
                                  disabled={removing}
                                  onClick={() => void handleRemove(member.profileId)}
                                >
                                  {say("adminMembersConfirmRemove")}
                                </button>
                                <button
                                  type="button"
                                  className="waka-adm-btn waka-adm-btn--ghost"
                                  data-act="cancel-remove-member"
                                  disabled={removing}
                                  onClick={() => handleCancelRemove(member.profileId)}
                                >
                                  {say("broadcastCancelEdit")}
                                </button>
                              </>
                            ) : (
                              <button
                                ref={(node) => {
                                  if (node) removeBtnRefs.current.set(member.profileId, node);
                                  else removeBtnRefs.current.delete(member.profileId);
                                }}
                                type="button"
                                className="waka-adm-btn waka-adm-btn--ghost"
                                data-act="remove-member"
                                aria-label={formatMessage(locale, "adminMembersRemovePersonLabel", { person: displayName })}
                                disabled={Boolean(removingId)}
                                onClick={() => {
                                  setRemoveError("");
                                  setConfirmRemoveId(member.profileId);
                                }}
                              >
                                {say("adminMembersRemove")}
                              </button>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  };
                  if (virtualizeRoster) {
                    return (
                      <div
                        className="waka-adm-virtual-spacer"
                        style={{ height: `${rosterVirtualizer.getTotalSize()}px` }}
                        data-member-list
                        data-member-virtual
                      >
                        {rosterVirtualizer.getVirtualItems().map((virtualRow) => {
                          const member = filteredMembers[virtualRow.index]!;
                          return (
                            <div
                              key={member.profileId}
                              ref={rosterVirtualizer.measureElement}
                              data-index={virtualRow.index}
                              className="waka-adm-virtual-item"
                              style={{ transform: `translateY(${virtualRow.start}px)` }}
                            >
                              {renderMemberRow(member)}
                            </div>
                          );
                        })}
                      </div>
                    );
                  }
                  return (
                    <div className="waka-adm-stack-sm" data-member-list>
                      {filteredMembers.map(renderMemberRow)}
                    </div>
                  );
                })()}
              </div>
            </RosterDropPane> : <div className="waka-adm-pane waka-adm-pane--roster"><div className="waka-adm-pane-head"><p className="waka-cohort-saver" data-roster-empty>{say("adminPeopleChooseProgram")}</p></div></div>}
          </div>
        ) : null}

        {/* Toast with Undo */}
        {toast ? (
          <div className="waka-adm-toast" role="status" data-admin-toast>
            <span>{toast.message}</span>
            {toast.undo ? (
              <button
                type="button"
                className="waka-adm-btn"
                data-act="undo-placement"
                aria-busy={busy || undefined}
                disabled={busy}
                onClick={() => void handleUndoToast()}
              >
                {say("adminPeopleUndo")}
              </button>
            ) : null}
          </div>
        ) : null}
      </AdminShell>

      <DragOverlay dropAnimation={null}>
        {dragIds.length > 0 ? (
          <div className="waka-adm-drag-ghost">
            {dragIds.length === 1
              ? formatMessage(locale, "adminPeopleDraggingOne", {
                  name: draggedSingleUser?.name.trim() || draggedSingleUser?.email || "1",
                })
              : formatMessage(locale, "adminPeopleDraggingMany", { count: dragIds.length })}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
