/**
 * THE ONE BAR, PRESSED AWAY FROM HOME (2026-12-28). The cohort's week wears
 * home's bar; its three doors (words, a picture, the voice) open home's note
 * screen, which lives on home. The press is handed over here, in memory, and
 * home takes it as it arrives: one tab, one press, taken once. Nothing is
 * stored, so a reload hands over nothing.
 */
import { holdTheKeyboard } from "./desk-focus";
import type { ProfileStorageScope } from "./profile-storage";

export type BarPress =
  | { kind: "write"; /** typed while home was still coming */ words?: string; groupId?: string }
  | { kind: "photos"; files: File[]; groupId?: string; /** the talk whose page it was pressed on */ momentId?: string }
  | { kind: "say"; groupId?: string; momentId?: string };

let waiting: { press: BarPress; at: number; owner: ProfileStorageScope | null; typed?: () => string } | null = null;
/** A press older than this was not this arrival's. Pictures already chosen
    wait longer: on a slow hall's network home can take a while to be ready,
    and a photo picked must not be dropped for it. */
const FRESH_MS = 15_000, PICTURES_FRESH_MS = 120_000;

export function handToHome(press: BarPress, scope?: ProfileStorageScope): void {
  waiting = { press, at: Date.now(), owner: scope ? { accountId: scope.accountId, profileId: scope.profileId } : null, ...(press.kind === "write" ? { typed: holdTheKeyboard() } : {}) };
}

export function takeHandedToHome(scope?: ProfileStorageScope): BarPress | null {
  const held = waiting;
  waiting = null;
  const typed = held?.typed?.();
  // Clear the keyboard handoff even on a mismatch, but never give one's words
  // or photos to a different signed-in profile.
  if (held?.owner && (held.owner.accountId !== scope?.accountId || held.owner.profileId !== scope?.profileId)) return null;
  if (held?.press.kind === "write" && typed) held.press.words = typed;
  /* and so do words: nothing typed is dropped for a slow home */
  return held && Date.now() - held.at < (held.press.kind === "photos" || typed ? PICTURES_FRESH_MS : FRESH_MS) ? held.press : null;
}
