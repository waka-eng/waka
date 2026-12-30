/**
 * WAKA RESTS (2026-12-30). When a program has used what WAKA may do in a month, what
 * they save is kept and nothing new is written about it. Home went on saying that it was
 * still reading. The server says yes or no with what it says of home anyway
 * (`api/still`), and never why. Held in memory only: it is asked at every coming back.
 */
import { useSyncExternalStore } from 'react';

const rests = new Set<string>(), hears = new Set<() => void>();
export function heardResting(profile: string, is: boolean): void {
  if (rests.has(profile) === is) return;
  if (is) rests.add(profile); else rests.delete(profile);
  hears.forEach(hear => hear());
}
export const useResting = (profile: string | null): boolean => useSyncExternalStore(
  on => { hears.add(on); return () => { hears.delete(on); }; }, () => profile !== null && rests.has(profile));
