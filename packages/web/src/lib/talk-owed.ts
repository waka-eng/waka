/**
 * A SAVE FROM A TALK'S PAGE THAT AN OLDER SERVER KEPT WITHOUT ITS TALK (2026-12-30).
 *
 * For the minutes of a release the server can be the one before (`api/older-server.ts`).
 * The save is there; the page it was taken from has nothing of it. So the very same save is
 * asked for again, under its own id, until a server answers that knows of talks: it makes no
 * second one, and puts the first where it was taken (`inspirations-capture.ts`). Nobody
 * presses anything and nothing is said: there is nothing for them to do.
 *
 * Kept with the account it is of, and gone when they sign out: what they saved is safe.
 */
import type { CreateInspirationRequest } from "./api/inspirations";
import { ApiError } from "./api/http";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";

export interface Owed { requestId: string; input: CreateInspirationRequest; at: number }
/** A release takes minutes. After this it is let go. */
const OWED_FOR_MS = 2 * 86_400_000;

const listening = new Set<(profileId: string, owed: Owed) => void>();
/** The app's shell knows whose device this is (`WeekOutboxFlush`). */
export function onTalkOwed(hear: (profileId: string, owed: Owed) => void): () => void {
  listening.add(hear);
  return () => { listening.delete(hear); };
}
export function talkOwed(profileId: string, requestId: string, input: CreateInspirationRequest): void {
  for (const hear of [...listening]) hear(profileId, { requestId, input, at: Date.now() });
}

function read(scope: ProfileStorageScope): Owed[] {
  try {
    const rows = JSON.parse(localStorage.getItem(profileStorageKey(scope, "talksOwed")!) ?? "[]") as Owed[];
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.requestId === "string" && row.input && Date.now() - row.at < OWED_FOR_MS) : [];
  } catch { return []; }
}
function write(scope: ProfileStorageScope, rows: Owed[]): void {
  const key = profileStorageKey(scope, "talksOwed")!;
  try { if (rows.length) localStorage.setItem(key, JSON.stringify(rows)); else localStorage.removeItem(key); } catch { /* the save itself is safe */ }
}
export const talksOwed = (scope: ProfileStorageScope): boolean => read(scope).length > 0;
export function keepOwed(scope: ProfileStorageScope, owed: Owed): void {
  const rows = read(scope);
  if (!rows.some((row) => row.requestId === owed.requestId)) write(scope, [...rows, owed]);
}
/** `again`: the same save, sent once more; it answers whether the server knows of talks. */
export async function payTalksOwed(scope: ProfileStorageScope, signal: AbortSignal, again: (owed: Owed, signal: AbortSignal) => Promise<boolean>): Promise<void> {
  for (const owed of read(scope)) {
    if (signal.aborted) return;
    let over: boolean;
    try { over = await again(owed, signal); }
    catch (error) {
      if (signal.aborted) return;
      /* Taken away since, or not to be had: there is nothing to put anywhere. The rest is a bad line or a busy server. */
      over = error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status) && error.code !== "save_in_progress";
      if (!over) return;
    }
    if (!over) return; /* still the older one */
    write(scope, read(scope).filter((row) => row.requestId !== owed.requestId));
  }
}
