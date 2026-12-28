/** Whether saves of this person wait on this device, and the oldest one the
 * server refused (`week-outbox`). Two facts, never how many. */
import { useCallback, useSyncExternalStore } from "react";

import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";
import { refusedSave, watchOutbox, weekOutboxWaiting } from "./week-outbox";

export function useSaveOutbox(scope: ProfileStorageScope | null): { waiting: boolean; refused: string | null } {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const subscribe = useCallback((again: () => void) => {
    const name = accountId && profileId ? profileStorageKey({ accountId, profileId }, "weekOutbox") : null;
    const elsewhere = (event: StorageEvent) => { if (!event.key || event.key === name) again(); };
    window.addEventListener("storage", elsewhere);
    const stop = watchOutbox(again);
    return () => { stop(); window.removeEventListener("storage", elsewhere); };
  }, [accountId, profileId]);
  const now = useSyncExternalStore(subscribe, () => {
    if (!accountId || !profileId) return ":";
    const owner = { accountId, profileId };
    return `${weekOutboxWaiting(owner) ? "waiting" : ""}:${refusedSave(owner) ?? ""}`;
  });
  const at = now.indexOf(":");
  return { waiting: at > 0, refused: now.slice(at + 1) || null };
}
