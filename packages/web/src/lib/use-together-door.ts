/**
 * Home's `Together / 함께` door state and dismissible new-list cue
 * (goal `broadcast-lists`, Phase 4).
 *
 * - Persists whether the door should appear immediately on first paint so it
 *   does not pop in late for members or people with published global lists.
 * - Shows the door whenever the profile has 1+ cohort seats OR 1+ published
 *   global lists (hidden only with 0 cohorts and 0 published global lists).
 * - Picks at most ONE dismissible cue when Home opens (never mid-visit),
 *   choosing the newest readable list with `cueEligible === true`.
 * - Warm dot signal (`hasUnread`) is true when any readable list has `isNew`
 *   (never a number).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { dismissListCue, fetchReadableLists, type ApiReaderBroadcastListSummary } from "./api/lists";
import { rememberTogetherDoor, togetherDoorSeen } from "./broadcast-lists";
import type { ProfileStorageScope } from "./profile-storage";

const inFlight = new Map<string, Promise<ApiReaderBroadcastListSummary[]>>();

function loadLists(profileId: string): Promise<ApiReaderBroadcastListSummary[]> {
  let req = inFlight.get(profileId);
  if (!req) {
    req = fetchReadableLists().catch(() => {
      inFlight.delete(profileId);
      throw new Error("lists_unreached");
    });
    inFlight.set(profileId, req);
  }
  return req;
}

/** Forget cached readable lists (after opening a list, dismissing a cue, or in tests). */
export function forgetTogetherLists(profileId?: string): void {
  if (profileId) inFlight.delete(profileId);
  else inFlight.clear();
}

export interface TogetherDoorState {
  showDoor: boolean;
  hasUnread: boolean;
  lists: ApiReaderBroadcastListSummary[];
  settled: boolean;
  cueList: ApiReaderBroadcastListSummary | null;
  dismissCue: () => void;
}

export function useTogetherDoor(
  scope: ProfileStorageScope | null,
  cohortCount: number,
  cohortAsked: boolean,
): TogetherDoorState {
  const scopeKey = scope ? `${scope.accountId}:${scope.profileId}` : "";
  const [cachedDoor, setCachedDoor] = useState<boolean>(() => togetherDoorSeen(scope));
  const [lists, setLists] = useState<ApiReaderBroadcastListSummary[]>([]);
  const [settled, setSettled] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cueList, setCueList] = useState<ApiReaderBroadcastListSummary | null>(null);
  const cueChosenForScope = useRef<string>("");

  useEffect(() => {
    setCachedDoor(togetherDoorSeen(scope));
    setLists([]);
    setSettled(false);
    setFailed(false);
    setCueList(null);
    cueChosenForScope.current = "";
    if (!scope) {
      setSettled(true);
      return;
    }
    let alive = true;
    void loadLists(scope.profileId)
      .then((rows) => {
        if (!alive) return;
        setLists(rows);
        setSettled(true);
        if (cueChosenForScope.current !== scopeKey) {
          cueChosenForScope.current = scopeKey;
          const firstCue = rows.find((row) => row.cueEligible) ?? null;
          setCueList(firstCue);
        }
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        setSettled(true);
        cueChosenForScope.current = scopeKey;
      });
    return () => {
      alive = false;
    };
  }, [scopeKey, scope?.accountId, scope?.profileId]);

  const hasPublishedLists = lists.length > 0;
  const showDoor = cohortCount > 0 || hasPublishedLists || (cachedDoor && (!settled || failed));
  const hasUnread = lists.some((row) => row.isNew);

  useEffect(() => {
    if (!scope || !settled || failed || !cohortAsked) return;
    const confirmed = cohortCount > 0 || hasPublishedLists;
    rememberTogetherDoor(scope, confirmed);
    setCachedDoor(confirmed);
  }, [scope, settled, failed, cohortAsked, cohortCount, hasPublishedLists]);

  const dismissCue = useCallback(() => {
    const target = cueList;
    if (!target) return;
    setCueList(null);
    setLists((prev) => prev.map((row) => (row.id === target.id ? { ...row, cueEligible: false } : row)));
    if (scope) forgetTogetherLists(scope.profileId);
    void dismissListCue(target.id).catch(() => undefined);
  }, [cueList, scope]);

  return {
    showDoor,
    hasUnread,
    lists,
    settled,
    cueList,
    dismissCue,
  };
}
