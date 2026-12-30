import { useEffect, useRef, useState, type MutableRefObject } from 'react';

import { openingDay, opensAnotherDay } from './opening-day';

/**
 * ═══ A PAGE THAT TOOK HOME'S PLACE GIVES IT BACK AS IT WAS (2026-12-30) ═══
 *
 * Most of what home opens stands over it, and home is still there behind. A few pages have
 * an address of their own (`/together`, `/lists`, `/days`, `/card`) and home is gone while
 * they are open: coming back opened on the first line, with the dot they had been reading
 * somewhere behind it. So what is held for the visit (`stay-on-line`, `held-lead`,
 * `guess-turns`, `kept-lines`) is kept here between the two, for one person, in memory.
 *
 * It is a new visit on another day, for another person, in another tab, and once a save was
 * made, changed or deleted in between: then what stood may rest on what is gone.
 */
export type HomeVisit = Map<string, { current: unknown }>;
let last: { owner: string; day: string; /** When it was left. */ at: number; changes: number; visit: HomeVisit; left: boolean } | null = null;
let changes = 0;

/** An inspiration was written, changed or deleted, by whichever page. */
export const savesChanged = (): void => { changes += 1; };
/** The next home is a new visit. */
export const forgetHomeVisit = (): void => { last = null; };

export function useHomeVisit(owner: string): HomeVisit {
  const [visit] = useState(() => {
    const day = openingDay(), same = last?.left && last.owner === owner && !opensAnotherDay(last.day, last.at) && last.changes === changes;
    if (!same) last = { owner, day, at: Date.now(), changes, visit: new Map(), left: false };
    return last!.visit;
  });
  useEffect(() => {
    if (last?.visit === visit) last.left = false;
    return () => { if (last?.visit === visit) Object.assign(last, { left: true, day: openingDay(), at: Date.now(), changes }); };
  }, [visit]);
  return visit;
}

/** A ref that lasts as long as the visit; without one, as long as the page. */
export function useVisitRef<Held>(visit: HomeVisit | undefined, key: string, first: () => Held): MutableRefObject<Held> {
  const own = useRef<MutableRefObject<Held> | null>(null);
  if (!own.current) {
    own.current = (visit?.get(key) as MutableRefObject<Held> | undefined) ?? { current: first() };
    visit?.set(key, own.current);
  }
  return own.current;
}
