/** Whether saves of this person wait on this device, and the oldest one the
 * server refused (`week-outbox`). Two facts, never how many. */
import { useCallback, useSyncExternalStore } from "react";

import { editToLookAt, watchEdits } from "./note-edit-drafts";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";
import type { Help } from "./help-heard";
import { outboxHelp } from "./outbox-help";
import { outboxFailing, refusedSave, watchOutbox, weekOutboxWaiting } from "./week-outbox";

export function useSaveOutbox(scope: ProfileStorageScope | null): { waiting: boolean; /** All that waits was brought in just now. */ bringing: boolean; /** A try with a network did not get through. */ failed: boolean; refused: string | null; /** Some of what waits says that they need somebody. */ help: Help | null } {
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
    return `${weekOutboxWaiting(owner, true) ? "waiting" : weekOutboxWaiting(owner) ? "bringing" : ""}${outboxHelp(owner) ?? ""}${outboxFailing(owner) ? "!" : ""}:${refusedSave(owner) ?? ""}`;
  });
  const at = now.indexOf(":");
  return { waiting: now.startsWith("waiting") || now.startsWith("bringing"), failed: at > 0 && now[at - 1] === "!", bringing: now.startsWith("bringing"), refused: now.slice(at + 1) || null, help: /^\w+now!?:/u.test(now) ? "now" : /^\w+any!?:/u.test(now) ? "any" : null };
}

/** An edit they saved that needs a look before it can be, and whose memory it
    is in (`note-edit-drafts`): theirs, or an agent's of theirs. One, never how many. */
export function useEditToLookAt(accountId: string | undefined): { profileId: string; id: string } | null {
  const subscribe = useCallback((again: () => void) => {
    const elsewhere = (event: StorageEvent) => { if (!event.key || event.key.includes(":noteEdit:")) again(); };
    window.addEventListener("storage", elsewhere);
    const stop = watchEdits(again);
    return () => { stop(); window.removeEventListener("storage", elsewhere); };
  }, []);
  const now = useSyncExternalStore(subscribe, () => { const edit = accountId ? editToLookAt(accountId) : null; return edit ? `${edit.profileId}:${edit.id}` : ""; });
  const at = now.indexOf(":");
  return at < 0 ? null : { profileId: now.slice(0, at), id: now.slice(at + 1) };
}
