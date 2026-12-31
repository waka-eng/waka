/**
 * ═══ A SAVE STILL BEING READ, KNOWN WHEREVER HOME IS OPENED (2026-12-31) ═══
 *
 * A save is answered before anything older is asked (`lib/save-first`), and home knew of it only while it stood open:
 * loaded again, or opened on another phone, it asked about yesterday's save while today's was being read. The server says
 * so with what home asks at every opening (`api/lib/still-days`), and on the device it was saved with, home knows before
 * that answer. It ends as soon as the save has been read, and a minute after it was made at the latest.
 *
 * Kept on the device: which save, and until when. Nothing of what it says. It goes at sign-out (`lib/draft-eviction`).
 */
import { useSyncExternalStore } from 'react';

import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

/** `until`, `at`: by this device's clock. */
export interface UnreadSave { id: string; until: number; at: number }
const KEPT = 'save:unread', FOR_MS = 60_000;
const now = new Map<string, UnreadSave>(), late = new Map<string, UnreadSave>(), said = new Map<string, UnreadSave | null>(), looked = new Set<string>(), hears = new Set<() => void>();
const tell = () => hears.forEach(hear => hear());
const hear = (on: () => void) => { hears.add(on); return () => { hears.delete(on); }; };

/** What the server said, for whoever asked it (`tookUnread`). */
export const heardUnread = (profile: string, one: { id: string; for: number } | null, asked: number): void => { said.set(profile, one && one.for > 0 ? { id: one.id, until: asked + Math.min(one.for, FOR_MS), at: asked } : null); };
/** `opens`: home was come back to. `under`: and they are reading a line by now: it waits until they press or look away. `else`: asked for
    something done here, and what was saved here is known here: only that it is over is heard. */
export function tookUnread(profile: string, asked: number, how: 'opens' | 'under' | 'else'): void {
  const one = said.get(profile), has = now.get(profile);
  if (one === undefined) return;
  said.delete(profile); late.delete(profile); looked.add(profile);
  /* Saved after it was asked: that answer knows nothing of it. */
  if (has && has.at > asked && one?.id !== has.id) return;
  if (one && how !== 'opens' && one.id !== has?.id) { if (how === 'under') late.set(profile, one); return; }
  if (one) now.set(profile, one); else now.delete(profile);
  tell();
}
/** They pressed for the next line, or looked away. */
export function turnedToUnread(profile: string): void { const one = late.get(profile); if (!one) return; late.delete(profile); if (one.until > Date.now()) { now.set(profile, one); tell(); } }
/** One of theirs was saved here, at `at`: its minute is counted from then, however late it is marked. */
export function savedUnread(scope: ProfileStorageScope, id: string, at = Date.now()): void {
  const one = { id, until: Math.min(at, Date.now()) + FOR_MS, at };
  if (now.get(scope.profileId)?.id === id || one.until <= Date.now()) return;
  now.set(scope.profileId, one); late.delete(scope.profileId); looked.add(scope.profileId);
  writeProfileText(scope, KEPT, `${one.until} ${id}`); tell();
}
/** They signed out here. What was still on its way as they did lands all the same, and leaves no mark after them. */
let leaves = 0;
export function leftUnread(scope: ProfileStorageScope): void { leaves += 1; for (const map of [now, late, said, looked]) map.delete(scope.profileId); writeProfileText(scope, KEPT, ''); tell(); }
/** For a save that begins now, away from home: how it is marked once it is made. */
export function marksUnread(scope: ProfileStorageScope): (id: string) => void { const was = leaves; return id => { if (was === leaves) savedUnread(scope, id); }; }
/** It has its answer. */
export function readUnread(scope: ProfileStorageScope, id: string): void {
  if (readProfileText(scope, KEPT).split(' ')[1] === id) writeProfileText(scope, KEPT, '');
  if (now.get(scope.profileId)?.id === id) { now.delete(scope.profileId); tell(); }
}
export function forgetUnread(): void { now.clear(); late.clear(); said.clear(); looked.clear(); tell(); }

function standing(scope: ProfileStorageScope | null): UnreadSave | null {
  if (!scope) return null;
  const profile = scope.profileId;
  if (!looked.has(profile)) { looked.add(profile);
    const [until, id] = readProfileText(scope, KEPT).split(' '), left = Number(until) - Date.now();
    /* A clock put right in between is allowed for; more than that is no minute of ours. */
    if (id && left > 0 && left < 2 * FOR_MS) now.set(profile, { id, until: Date.now() + Math.min(left, FOR_MS), at: 0 }); }
  return now.get(profile) ?? null;
}
export const useUnreadSave = (scope: ProfileStorageScope | null): UnreadSave | null => useSyncExternalStore(hear, () => standing(scope));
