/**
 * WAKA AS A CARD (docs/goals/waka-as-a-card.md): the lines they put on it, whether it
 * keeps upright, and whether somebody else holds this phone now.
 *
 * CLOSED UNTIL `VITE_WAKA_CARD=1` at build. No server knows of it: what stands on the
 * card is on this device until they change it, sign out, or its inspiration goes.
 */
import { useSyncExternalStore } from "react";

import { profileStorageKey, readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

/** The page is left out of a build where this is not said (`main.tsx`, `vite.config.ts`). */
export const WAKA_CARD_OPEN = import.meta.env.VITE_WAKA_CARD === "1";
export const WAKA_CARD_PATH = "/card";
/** More than three and nobody chooses. */
export const CARD_MOST = 3;
/** As long as the longest line of theirs that is offered. */
export const CARD_LINE_MAX = 60;

/** `from` null: they wrote it for the card, and it rests on no inspiration. */
export interface CardLine { from: string | null; words: string }
const isLine = (one: unknown): one is CardLine => typeof (one as CardLine | null)?.words === "string" && ((one as CardLine).from === null || typeof (one as CardLine).from === "string");
export function readCard(scope: ProfileStorageScope | null): CardLine[] {
  try { const kept: unknown = JSON.parse(readProfileText(scope, "cardLines") || "[]"); return Array.isArray(kept) ? kept.filter(isLine).slice(0, CARD_MOST) : []; }
  catch { return []; }
}
export const keepCard = (scope: ProfileStorageScope | null, lines: readonly CardLine[]): void => writeProfileText(scope, "cardLines", lines.length ? JSON.stringify(lines) : "");
/** Its inspiration was deleted or says something else now: the line goes with it. */
export function forgetCardLine(scope: ProfileStorageScope | null, inspirationId: string): void {
  const lines = readCard(scope), left = lines.filter(line => line.from !== inspirationId);
  if (left.length < lines.length) keepCard(scope, left);
}
/** Deleted on another device, it is forgotten here when home opens. The whole list is asked for, never the lines on the card. */
export async function forgetGoneCardLines(scope: ProfileStorageScope, everything: () => Promise<{ inspirations: readonly { id: string }[]; short: boolean }>): Promise<void> {
  const from = readCard(scope).flatMap(line => line.from ?? []);
  if (!from.length) return;
  const all = await everything().catch(() => null);
  if (!all || all.short) return;
  for (const id of from) if (!all.inspirations.some(one => one.id === id)) forgetCardLine(scope, id);
}

/** They pressed 똑바로 once: it never turns to face the other side by itself again, until they press the other word. */
export const cardKeepsUpright = (scope: ProfileStorageScope): boolean => readProfileText(scope, "cardUpright") === "1";
export const keepCardUpright = (scope: ProfileStorageScope, upright: boolean): void => writeProfileText(scope, "cardUpright", upright ? "1" : "");

/* ═══ WHOSE HANDS IT IS IN ═══
   "theirs" while somebody else holds the phone. "back" from 끝 until its owner presses the "<" of the card's
   own page: they may still be standing there. Of this tab, so a reload comes back to the card and
   no other tab is shut. Where the browser keeps nothing it is held in memory, and lasts as long as the page. */
export type CardHands = "theirs" | "back";
const listeners = new Set<() => void>(), inMemory = new Map<string, CardHands>();
const subscribe = (one: () => void) => { listeners.add(one); return () => { listeners.delete(one); }; };
const heldKey = (scope: ProfileStorageScope | null) => profileStorageKey(scope, "cardHeld");
export function cardHands(scope: ProfileStorageScope | null): CardHands | null {
  const key = heldKey(scope);
  if (!WAKA_CARD_OPEN || !key) return null;
  let kept: string | null = null;
  try { kept = sessionStorage.getItem(key); } catch { /* held in memory */ }
  return inMemory.get(key) ?? (kept === "theirs" || kept === "back" ? kept : null);
}
export function setCardHands(scope: ProfileStorageScope, hands: CardHands | null): void {
  const key = heldKey(scope)!;
  inMemory.delete(key);
  try { if (hands) sessionStorage.setItem(key, hands); else sessionStorage.removeItem(key); } catch { if (hands) inMemory.set(key, hands); }
  for (const one of listeners) one();
}
export const useCardHands = (scope: ProfileStorageScope | null): CardHands | null => useSyncExternalStore(subscribe, () => cardHands(scope));
/** Before it is known who is here: somebody's card is out in this tab. */
export function anyCardHeld(): boolean {
  try { return WAKA_CARD_OPEN && Object.keys(sessionStorage).some(key => key.startsWith("waka.profile:") && key.endsWith(":cardHeld")); } catch { return false; }
}
/** Nobody is signed in: no card is out. */
export function dropHeldCards(): void {
  inMemory.clear();
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("waka.profile:") && key.endsWith(":cardHeld")) sessionStorage.removeItem(key); } catch { /* nothing was kept */ }
}
