/**
 * Reader broadcast feed hook (goal `broadcast-lists`).
 *
 * Fetches `/api/lists/items` (`shared` unconfirmed + `archived` passed
 * broadcasted inspirations) for Home's center character and the Inspirations
 * overlay (`Saved · Shared · Archived`).
 *
 * Refreshes on mount, `visibilitychange`, `online`, persisted `pageshow`, and
 * `notifyBroadcastFeedChanged` (never on a foreground timer). Ignores
 * out-of-order responses and hides items whose save is waiting in `week-outbox`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchBroadcastFeed,
  type ApiReaderBroadcastFeed,
  type ApiReaderBroadcastFeedItem,
} from "./api/lists";
import type { ProfileStorageScope } from "./profile-storage";
import { listItemsWaiting, watchOutbox } from "./week-outbox";

const VISIBILITY_REFRESH_MS = 5_000;
const feedInFlight = new Map<string, Promise<ApiReaderBroadcastFeed>>();
const feedListeners = new Set<(profileId?: string) => void>();
const setAsideByScope = new Map<string, Set<string>>();

/** Remember that the person moved off this broadcast item on Home for this page load. */
export function setAsideBroadcast(scopeKey: string, itemId: string): void {
  if (!scopeKey || !itemId) return;
  let set = setAsideByScope.get(scopeKey);
  if (!set) {
    set = new Set();
    setAsideByScope.set(scopeKey, set);
  }
  set.add(itemId);
}

/** True when the person already moved off this exact lead item on Home during this page load. */
export function isBroadcastSetAside(scopeKey: string, itemId: string): boolean {
  return Boolean(setAsideByScope.get(scopeKey)?.has(itemId));
}

function loadFeed(profileId: string, fresh = false): Promise<ApiReaderBroadcastFeed> {
  if (fresh) feedInFlight.delete(profileId);
  let req = feedInFlight.get(profileId);
  if (!req) {
    const created = fetchBroadcastFeed()
      .then((feed) => {
        if (feedInFlight.get(profileId) === created) feedInFlight.delete(profileId);
        return feed;
      })
      .catch(() => {
        if (feedInFlight.get(profileId) === created) feedInFlight.delete(profileId);
        throw new Error("feed_unreached");
      });
    feedInFlight.set(profileId, created);
    req = created;
  }
  return req;
}

/** Forget in-flight feed requests (after opening a list, saving, passing, or in tests). */
export function forgetTogetherLists(profileId?: string): void {
  if (profileId) {
    feedInFlight.delete(profileId);
  } else {
    feedInFlight.clear();
    setAsideByScope.clear();
  }
}

/** Notify active `useBroadcastFeed` hooks to refresh immediately after a Save or Pass. */
export function notifyBroadcastFeedChanged(profileId?: string): void {
  forgetTogetherLists(profileId);
  for (const listener of feedListeners) listener(profileId);
}

/** Told whenever `notifyBroadcastFeedChanged` is. The returned call stops it. */
export function onBroadcastFeedChanged(listener: (profileId?: string) => void): () => void {
  feedListeners.add(listener);
  return () => { feedListeners.delete(listener); };
}

export interface BroadcastFeedState {
  shared: ApiReaderBroadcastFeedItem[];
  archived: ApiReaderBroadcastFeedItem[];
  settled: boolean;
  refresh: () => void;
  markSavedLocally: (itemId: string) => void;
  markArchivedLocally: (itemId: string) => void;
}

export function useBroadcastFeed(
  scope: ProfileStorageScope | null,
  enabled = true,
): BroadcastFeedState {
  const scopeKey = scope ? `${scope.accountId}:${scope.profileId}` : "";
  const [rawShared, setRawShared] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [rawArchived, setRawArchived] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [waitingIds, setWaitingIds] = useState<Set<string>>(() => (scope ? listItemsWaiting(scope) : new Set()));
  const [settled, setSettled] = useState(false);
  const lastFetchedAt = useRef<number>(0);
  const pullSeqRef = useRef<number>(0);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    if (scope) feedInFlight.delete(scope.profileId);
    setTick((n) => n + 1);
  }, [scope?.profileId]);

  useEffect(() => {
    if (!scope || !enabled) {
      pullSeqRef.current += 1;
      setRawShared([]);
      setRawArchived([]);
      setWaitingIds(scope ? listItemsWaiting(scope) : new Set());
      setSettled(true);
      lastFetchedAt.current = 0;
      return;
    }
    let alive = true;
    setWaitingIds(listItemsWaiting(scope));

    const pull = (fresh: boolean) => {
      const seq = ++pullSeqRef.current;
      lastFetchedAt.current = Date.now();
      void loadFeed(scope.profileId, fresh)
        .then((feed) => {
          if (!alive || seq !== pullSeqRef.current) return;
          setRawShared(feed.shared);
          setRawArchived(feed.archived);
          setSettled(true);
        })
        .catch(() => {
          if (!alive || seq !== pullSeqRef.current) return;
          setSettled(true);
        });
    };

    pull(tick > 0);

    const onChanged = (changedProfileId?: string) => {
      if (changedProfileId && changedProfileId !== scope.profileId) return;
      setWaitingIds(listItemsWaiting(scope));
      pull(true);
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastFetchedAt.current < VISIBILITY_REFRESH_MS) return;
      pull(true);
    };
    const onOnline = () => {
      pull(true);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) pull(true);
    };
    const stopOutbox = watchOutbox((news) => {
      if (news.scope.accountId !== scope.accountId || news.scope.profileId !== scope.profileId) return;
      setWaitingIds(listItemsWaiting(scope));
      if (news.kind === "landed") {
        pull(true);
      }
    });

    feedListeners.add(onChanged);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      alive = false;
      feedListeners.delete(onChanged);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pageshow", onPageShow);
      stopOutbox();
    };
  }, [scopeKey, scope?.accountId, scope?.profileId, enabled, tick]);

  const shared = useMemo(
    () => (waitingIds.size === 0 ? rawShared : rawShared.filter((item) => !waitingIds.has(item.id))),
    [rawShared, waitingIds],
  );
  const archived = useMemo(
    () => (waitingIds.size === 0 ? rawArchived : rawArchived.filter((item) => !waitingIds.has(item.id))),
    [rawArchived, waitingIds],
  );

  const markSavedLocally = useCallback((itemId: string) => {
    setRawShared((prev) => prev.filter((item) => item.id !== itemId));
    setRawArchived((prev) => prev.filter((item) => item.id !== itemId));
  }, []);

  const markArchivedLocally = useCallback((itemId: string) => {
    setRawShared((prev) => {
      const target = prev.find((item) => item.id === itemId);
      if (target) {
        const archivedCopy: ApiReaderBroadcastFeedItem = {
          ...target,
          dismissedAt: new Date().toISOString(),
        };
        setRawArchived((arch) => [archivedCopy, ...arch.filter((item) => item.id !== itemId)]);
      }
      return prev.filter((item) => item.id !== itemId);
    });
  }, []);

  return { shared, archived, settled, refresh, markSavedLocally, markArchivedLocally };
}
