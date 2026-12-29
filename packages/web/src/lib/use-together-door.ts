/**
 * Reader broadcast feed hook (goal `broadcast-lists`).
 *
 * Fetches `/api/lists/items` (`shared` unconfirmed + `archived` passed
 * broadcasted inspirations) for Home's center character and the Inspirations
 * overlay (`Saved · Shared · Archived`), syncing across mounts via
 * `notifyBroadcastFeedChanged`.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchBroadcastFeed,
  type ApiReaderBroadcastFeed,
  type ApiReaderBroadcastFeedItem,
} from "./api/lists";
import type { ProfileStorageScope } from "./profile-storage";

const VISIBILITY_REFRESH_MS = 5_000;
const feedInFlight = new Map<string, Promise<ApiReaderBroadcastFeed>>();
const feedListeners = new Set<(profileId?: string) => void>();

function loadFeed(profileId: string, fresh = false): Promise<ApiReaderBroadcastFeed> {
  if (fresh) feedInFlight.delete(profileId);
  let req = feedInFlight.get(profileId);
  if (!req) {
    req = fetchBroadcastFeed()
      .then((feed) => {
        feedInFlight.delete(profileId);
        return feed;
      })
      .catch(() => {
        feedInFlight.delete(profileId);
        throw new Error("feed_unreached");
      });
    feedInFlight.set(profileId, req);
  }
  return req;
}

/** Forget in-flight feed requests (after opening a list, saving, passing, or in tests). */
export function forgetTogetherLists(profileId?: string): void {
  if (profileId) feedInFlight.delete(profileId);
  else feedInFlight.clear();
}

/** Notify active `useBroadcastFeed` hooks to refresh immediately after a Save or Pass. */
export function notifyBroadcastFeedChanged(profileId?: string): void {
  forgetTogetherLists(profileId);
  for (const listener of feedListeners) listener(profileId);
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
  const [shared, setShared] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [archived, setArchived] = useState<ApiReaderBroadcastFeedItem[]>([]);
  const [settled, setSettled] = useState(false);
  const lastFetchedAt = useRef<number>(0);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    if (scope) feedInFlight.delete(scope.profileId);
    setTick((n) => n + 1);
  }, [scope?.profileId]);

  useEffect(() => {
    if (!scope || !enabled) {
      setShared([]);
      setArchived([]);
      setSettled(true);
      lastFetchedAt.current = 0;
      return;
    }
    let alive = true;
    const pull = (fresh: boolean) => {
      lastFetchedAt.current = Date.now();
      void loadFeed(scope.profileId, fresh)
        .then((feed) => {
          if (!alive) return;
          setShared(feed.shared);
          setArchived(feed.archived);
          setSettled(true);
        })
        .catch(() => {
          if (!alive) return;
          setSettled(true);
        });
    };

    pull(tick > 0);

    const onChanged = (changedProfileId?: string) => {
      if (changedProfileId && changedProfileId !== scope.profileId) return;
      pull(true);
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastFetchedAt.current < VISIBILITY_REFRESH_MS) return;
      pull(true);
    };
    feedListeners.add(onChanged);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      feedListeners.delete(onChanged);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scopeKey, scope?.accountId, scope?.profileId, enabled, tick]);

  const markSavedLocally = useCallback((itemId: string) => {
    setShared((prev) => prev.filter((item) => item.id !== itemId));
    setArchived((prev) => prev.filter((item) => item.id !== itemId));
  }, []);

  const markArchivedLocally = useCallback((itemId: string) => {
    setShared((prev) => {
      const target = prev.find((item) => item.id === itemId);
      if (target) {
        const archivedCopy: ApiReaderBroadcastFeedItem = {
          ...target,
          dismissedAt: new Date().toISOString(),
        };
        setArchived((arch) => [archivedCopy, ...arch.filter((item) => item.id !== itemId)]);
      }
      return prev.filter((item) => item.id !== itemId);
    });
  }, []);

  return { shared, archived, settled, refresh, markSavedLocally, markArchivedLocally };
}
