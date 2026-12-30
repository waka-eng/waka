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

/** What is still owed under one key. A row too old, or that cannot be read, is taken off the
    device there and then: it holds their words. */
function readAt(key: string): Owed[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return [];
    let kept: unknown; try { kept = JSON.parse(raw); } catch { kept = null; }
    const all = Array.isArray(kept) ? kept as Owed[] : [], rows = all.filter((row) => typeof row?.requestId === "string" && row.input && Date.now() - row.at < OWED_FOR_MS);
    if (rows.length !== all.length || !rows.length) writeAt(key, rows);
    return rows;
  } catch { return []; }
}
function writeAt(key: string, rows: Owed[]): void {
  try { if (rows.length) localStorage.setItem(key, JSON.stringify(rows)); else localStorage.removeItem(key); } catch { /* the save itself is safe */ }
}
const read = (scope: ProfileStorageScope): Owed[] => readAt(profileStorageKey(scope, "talksOwed")!);
const write = (scope: ProfileStorageScope, rows: Owed[]): void => writeAt(profileStorageKey(scope, "talksOwed")!, rows);
/** Everybody's on this device: one who never came back leaves none of their words here for it. */
export function forgetOldOwed(): void {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith("waka.profile:") && key.endsWith(":talksOwed")) readAt(key); } catch { /* nothing readable is here */ }
}
export const talksOwed = (scope: ProfileStorageScope): boolean => read(scope).length > 0;
export function keepOwed(scope: ProfileStorageScope, owed: Owed): void {
  const rows = read(scope);
  if (!rows.some((row) => row.requestId === owed.requestId)) write(scope, [...rows, owed]);
}
/** `again`: the same save, sent once more; it answers whether the server knows of talks. `somebodyElse`: another
    account is signed in here now (`whose-session`, handed in: the save's own file imports this one). */
export async function payTalksOwed(scope: ProfileStorageScope, signal: AbortSignal, again: (owed: Owed, signal: AbortSignal) => Promise<boolean>, somebodyElse: () => Promise<boolean>): Promise<void> {
  for (const owed of read(scope)) {
    if (signal.aborted) return;
    let over: boolean;
    try { over = await again(owed, signal); }
    catch (error) {
      if (signal.aborted) return;
      const status = error instanceof ApiError ? error.status : null;
      /* No line, signed out, too many at once: the ones behind it would fare no better. */
      if (status !== null && [0, 401, 408, 429].includes(status)) return;
      /* Somebody else signed in here from another tab: all of it waits for the one it is of. */
      if (status !== null && [403, 404].includes(status) && await somebodyElse()) return;
      /* Taken away since, or not to be had: there is nothing to put anywhere. */
      over = status !== null && status >= 400 && status < 500 && (error as ApiError).code !== "save_in_progress";
      /* The server fails on this one: it waits, and holds back none behind it. */
      if (!over) continue;
    }
    if (!over) return; /* still the older one */
    write(scope, read(scope).filter((row) => row.requestId !== owed.requestId));
  }
}
