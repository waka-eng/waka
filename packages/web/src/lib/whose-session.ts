/**
 * ANOTHER PERSON IS SIGNED IN HERE NOW (2026-12-29).
 *
 * The cookie is the whole browser's. A page or an outbox that still works for
 * one person is answered "there is no such thing" for everything of theirs
 * once somebody else signs in from another tab, and that was read as "it was
 * deleted": an edit became a new inspiration, a message was moved to a new
 * chat. So before anything is taken for deleted, the server is asked who is
 * here. Only a clear answer counts: with none, "deleted" is believed as before,
 * and the words go on under the same person either way.
 */
import { fetchCurrentViewer } from "./api";

export async function anotherAccountHere(accountId: string): Promise<boolean> {
  try { const now = await fetchCurrentViewer(); return now !== null && now.account.id !== accountId; } catch { return false; }
}
