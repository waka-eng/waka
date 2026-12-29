/**
 * Home's program door state and dismissible new-list cue (goal `broadcast-lists`).
 *
 * - Shown ONLY when the person belongs to at least one program (`cohortCount > 0`),
 *   so solo users never see cohort chrome and never fire `/api/lists`.
 * - Refetches on mount and when the page becomes visible again (throttled) so
 *   a list published while WAKA stays open lights the warm dot cleanly.
 * - Picks at most ONE dismissible cue when Home opens (never mid-visit);
 *   dismissing clears all current cues together so they never drip one by one.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { dismissListCue, fetchReadableLists, type ApiReaderBroadcastListSummary } from "./api/lists";
import type { ProfileStorageScope } from "./profile-storage";

const VISIBILITY_REFRESH_MS = 5_000;
const inFlight = new Map<string, Promise<ApiReaderBroadcastListSummary[]>>();

function loadLists(profileId: string, fresh = false): Promise<ApiReaderBroadcastListSummary[]> {
  if (fresh) inFlight.delete(profileId);
  let req = inFlight.get(profileId);
  if (!req) {
    req = fetchReadableLists()
      .then((rows) => {
        inFlight.delete(profileId);
        return rows;
      })
      .catch(() => {
        inFlight.delete(profileId);
        throw new Error("lists_unreached");
      });
    inFlight.set(profileId, req);
  }
  return req;
}

/** Forget in-flight list request (after opening a list, dismissing a cue, or in tests). */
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
): TogetherDoorState {
  const scopeKey = scope ? `${scope.accountId}:${scope.profileId}` : "";
  const [lists, setLists] = useState<ApiReaderBroadcastListSummary[]>([]);
  const [settled, setSettled] = useState(false);
  const [cueList, setCueList] = useState<ApiReaderBroadcastListSummary | null>(null);
  const cueChosenForScope = useRef<string>("");
  const lastFetchedAt = useRef<number>(0);

  useEffect(() => {
    setLists([]);
    setSettled(false);
    setCueList(null);
    cueChosenForScope.current = "";
    lastFetchedAt.current = 0;
    if (!scope || cohortCount <= 0) {
      setSettled(true);
      return;
    }
    let alive = true;
    const refresh = (fresh: boolean) => {
      lastFetchedAt.current = Date.now();
      void loadLists(scope.profileId, fresh)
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
          setSettled(true);
          cueChosenForScope.current = scopeKey;
        });
    };

    refresh(false);

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastFetchedAt.current < VISIBILITY_REFRESH_MS) return;
      refresh(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scopeKey, scope?.accountId, scope?.profileId, cohortCount]);

  const showDoor = cohortCount > 0;
  const hasUnread = lists.some((row) => row.isNew);

  const dismissCue = useCallback(() => {
    const target = cueList;
    if (!target) return;
    setCueList(null);
    /* Dismiss all current cues locally to match server behavior (never drip one per visit). */
    setLists((prev) => prev.map((row) => ({ ...row, cueEligible: false })));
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
