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
const NO_FEED_ITEMS: ApiReaderBroadcastFeedItem[] = [];
const feedInFlight = new Map<string, Promise<ApiReaderBroadcastFeed>>();
const feedListeners = new Set<(profileId?: string) => void>();

function loadFeed(scopeKey: string, fresh = false): Promise<ApiReaderBroadcastFeed> {
  if (fresh) feedInFlight.delete(scopeKey);
  let req = feedInFlight.get(scopeKey);
  if (!req) {
    const created = fetchBroadcastFeed()
      .then((feed) => {
        if (feedInFlight.get(scopeKey) === created) feedInFlight.delete(scopeKey);
        return feed;
      })
      .catch(() => {
        if (feedInFlight.get(scopeKey) === created) feedInFlight.delete(scopeKey);
        throw new Error("feed_unreached");
      });
    feedInFlight.set(scopeKey, created);
    req = created;
  }
  return req;
}

/** Forget in-flight feed requests (after opening a list, saving, passing, or in tests). */
export function forgetTogetherLists(profileId?: string): void {
  if (profileId) {
    for (const key of feedInFlight.keys()) if (key.endsWith(`:${profileId}`)) feedInFlight.delete(key);
  } else {
    feedInFlight.clear();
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
  /** What is here is what the server last said, and not an offline moment. */
  heard: boolean;
  refresh: () => void;
  markSavedLocally: (itemId: string) => void;
}

export function useBroadcastFeed(
  scope: ProfileStorageScope | null,
  enabled = true,
): BroadcastFeedState {
  const scopeKey = scope ? `${scope.accountId}:${scope.profileId}` : "";
  const [feedOwner, setFeedOwner] = useState("");
  const [settledOwner, setSettledOwner] = useState("");
  const currentScope = useRef(scopeKey); currentScope.current = scopeKey;
  const [rawShared, setRawShared] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [rawArchived, setRawArchived] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [waitingIds, setWaitingIds] = useState<Set<string>>(() => (scope ? listItemsWaiting(scope) : new Set()));
  const [settled, setSettled] = useState(false), [heard, setHeard] = useState(false);
  const lastFetchedAt = useRef<number>(0);
  const pullSeqRef = useRef<number>(0);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    if (scope) feedInFlight.delete(scopeKey);
    setTick((n) => n + 1);
  }, [scopeKey]);

  useEffect(() => {
    if (!scope || !enabled) {
      pullSeqRef.current += 1;
      setFeedOwner("");
      setSettledOwner("");
      setRawShared([]);
      setRawArchived([]);
      setWaitingIds(scope ? listItemsWaiting(scope) : new Set());
      setSettled(true); setHeard(false);
      lastFetchedAt.current = 0;
      return;
    }
    let alive = true;
    setWaitingIds(listItemsWaiting(scope));

    const pull = (fresh: boolean) => {
      const seq = ++pullSeqRef.current;
      lastFetchedAt.current = Date.now();
      void loadFeed(scopeKey, fresh)
        .then((feed) => {
          if (!alive || seq !== pullSeqRef.current) return;
          setFeedOwner(scopeKey);
          setSettledOwner(scopeKey);
          setRawShared(feed.shared);
          setRawArchived(feed.archived);
          setSettled(true); setHeard(true);
        })
        .catch(() => {
          if (!alive || seq !== pullSeqRef.current) return;
          setSettledOwner(scopeKey);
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
    if (currentScope.current !== scopeKey) return;
    setRawShared((prev) => prev.filter((item) => item.id !== itemId));
    setRawArchived((prev) => prev.filter((item) => item.id !== itemId));
  }, [scopeKey]);

  const here = enabled && Boolean(scopeKey) && feedOwner === scopeKey;
  return { shared: here ? shared : NO_FEED_ITEMS, archived: here ? archived : NO_FEED_ITEMS, settled: !scope || !enabled || (settledOwner === scopeKey && settled), heard: here && heard, refresh, markSavedLocally };
}
