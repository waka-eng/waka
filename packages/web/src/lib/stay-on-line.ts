import { useEffect, useRef } from 'react';

import { useVisitRef, type HomeVisit } from './home-visit';

/**
 * ═══ THE THOUGHT ON SCREEN CHANGES ONLY BY THEIR PRESS (founder, 2026-12-30: "아니
 * 2번째꺼 이거 읽는데 자꾸 1번으로 넘어가ㅡㅡ 그러지마.") ═══
 *
 * What stands behind the dots comes from a dozen places, and each could take its row out
 * by itself: the row went, and home fell back to its first line under somebody reading
 * the second. So everything that has stood on a dot is held here, with its row, for the
 * visit. What is new is one more dot behind. The reading is held the same way, in
 * `useHeldReading`, and what was said of a save in `useKeptLines`.
 *
 * A row goes by their own act: they answered it (any press in it, `spend`), saved, pressed
 * on after answering, opened WAKA on another day, or changed walls. On the days nothing is
 * asked (`still-days`) nothing is held.
 */
export interface Stays {
  /** What stands in a place: the newest until something stood, then that. `gone`: what it rests on was taken away; it goes, and what comes next is a dot of its own. */
  one: <Row>(place: string, now: Row | null, key: string, gone?: boolean) => Row | null;
  /** The dots, in the order they stood; one that is new comes behind the one being read. `opening`: nothing was read yet, so each goes where it belongs. */
  order: <Kind extends string>(now: readonly Kind[], at: Kind, opening?: boolean) => Kind[];
  /** They answered what stands there: it goes as its own rules say. */
  spend: (...places: string[]) => void;
  /** They pressed on, and what they had answered is over. */
  pressedOn: () => void;
  /** What they saved is said now: each dot goes where it belongs. */
  placed: () => void;
  /** A save, or another day: everything is as it is now. */
  anew: () => void;
}

/** Keeps the order something stood in. New ones go where they belong, but never before the one being read. */
export function keptOrder<Kind extends string>(stood: readonly Kind[], now: readonly Kind[], at: Kind): Kind[] {
  const order = stood.filter(kind => now.includes(kind));
  now.forEach((kind, place) => {
    if (order.includes(kind)) return;
    const before = place ? order.indexOf(now[place - 1]!) : -1;
    order.splice(Math.max(before, order.indexOf(at)) + 1, 0, kind);
  });
  return order;
}

export function useStays(owner: string, free: boolean, visit?: HomeVisit): Stays {
  const held = useVisitRef(visit, 'stays', () => ({ owner, rows: new Map<string, { key: string; row: unknown }>(), spent: new Set<string>(), order: [] as string[] }));
  if (held.current.owner !== owner) held.current = { owner, rows: new Map(), spent: new Set(), order: [] };
  const open = useRef(free); open.current = free;
  return useRef<Stays>({
    one: (place, now, key, gone) => {
      const { rows, spent } = held.current, was = rows.get(place);
      if (was && gone) { rows.delete(place); return null; }
      if (was && was.key !== key && !open.current && !spent.has(place)) return was.row as typeof now;
      if (now === null) rows.delete(place); else rows.set(place, { key, row: now });
      return now;
    },
    order: (now, at, opening = false) => {
      const order = open.current || opening ? [...now] : keptOrder(held.current.order as readonly string[] as typeof now, now, at);
      held.current.order = order;
      return order;
    },
    spend: (...places) => places.forEach(place => held.current.spent.add(place)),
    pressedOn: () => held.current.spent.clear(),
    placed: () => { held.current.order = []; },
    anew: () => { held.current.rows.clear(); held.current.spent.clear(); held.current.order = []; },
  }).current;
}

/** A press in what is being said, or on a page of it, may answer it; one on a dot, on WAKA, on a face, in home's bar or on the way back does not. */
export function useAnswersSpend(places: () => string[], spend: Stays['spend']): void {
  const at = useRef(places); at.current = places;
  useEffect(() => {
    const press = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.closest('button, a, [role="button"]') || event.target.closest('.jar-char-line-go, .jar-char-press, [data-surface-back], .waka-surface-back, .waka-home-bar-row, .waka-feel, .waka-felt')) return;
      spend(...at.current());
    };
    document.addEventListener('click', press, true);
    return () => document.removeEventListener('click', press, true);
  }, [spend]);
}

/** The same list while it says the same, so nothing that hears of it is told twice. */
export function useSameLines<Kind extends string>(lines: Kind[]): Kind[] {
  const was = useRef(lines);
  if (was.current.length !== lines.length || was.current.some((kind, at) => kind !== lines[at])) was.current = lines;
  return was.current;
}
