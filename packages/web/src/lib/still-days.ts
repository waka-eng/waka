/**
 * ═══ HOME ASKS FOR NOTHING, THAT DAY AND THE NEXT (2026-12-29) ═══════════
 *
 * After they said or saved that they may not want to go on, home went on: "캡처나
 * 카톡에 적어 둔 메모도 있죠?", "오늘 할 것 하나 고르기", "내 얘기 같아요?". Now a thought may
 * stand, with nothing under it, or WAKA is simply there (`pages/Home`).
 *
 * Whether it is so is the server's to say, and it never says why (`api/lib/still-days`):
 * asked once as home opens, and told by the answer to a save or a message as it lands, so
 * nothing asks in the minute between. Held in memory only: no trace of it on the device.
 */
import { useEffect, useSyncExternalStore } from 'react';

import { getJson, apiPath } from './api/http';

const still = new Set<string>(), asked = new Map<string, number>(), hears = new Set<() => void>();
const told = new Map<string, number>(), waiting = new Set<string>();
/** Left open for days, it is asked again when come back to. */
const AGAIN_MS = 6 * 3_600_000;
const tell = () => hears.forEach(hear => hear());
/** It has been asked and has not answered: a new chat opened just then opens empty, rather than on a thought that may have no place. */
export const stillUnheard = (profile: string | null | undefined): boolean => Boolean(profile) && waiting.has(profile!);
/** An answer of the server said so. */
export function markStill(profile: string): void { told.set(profile, Date.now()); if (!still.has(profile)) { still.add(profile); tell(); } }
export function forgetStill(): void { still.clear(); asked.clear(); told.clear(); waiting.clear(); tell(); }
const hear = (on: () => void) => { hears.add(on); return () => { hears.delete(on); }; };

export function useStillDays(profile: string | null): boolean {
  const is = useSyncExternalStore(hear, () => profile !== null && still.has(profile));
  useEffect(() => {
    if (!profile) return undefined;
    const ask = () => {
      if (document.visibilityState === 'hidden' || Date.now() - (asked.get(profile) ?? 0) < AGAIN_MS) return;
      const at = Date.now(); asked.set(profile, at); waiting.add(profile);
      void getJson<{ still: boolean }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.')
        /* What an answer told meanwhile is newer than this one. */
        .then(body => { if (body.still === true) markStill(profile); else if (still.has(profile) && (told.get(profile) ?? 0) < at) { still.delete(profile); tell(); } })
        .catch(() => { asked.delete(profile); }).finally(() => { waiting.delete(profile); });
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, [profile]);
  return is;
}
