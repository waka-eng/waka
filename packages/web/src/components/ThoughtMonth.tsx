/**
 * THEIR THOUGHTS BY DATE (2026-12-31), for somebody with too many to step through: one month, and light on each day that
 * had one. A press on it, and WAKA says that day's thought. It stands on the page of past thoughts (`PastThoughts`),
 * over WAKA, in place of the bubble; the list of them all that was there on 12-29 does not come back.
 *
 * NOT A RECORD OF HOW OFTEN. A day without a thought is its number, faint, with nothing round it to be filled; a month
 * without one is passed over; nothing is counted, and today is not marked. A day whose thought is not shown on the page
 * is as any other day: the server does not name it (`api/lib/past-thoughts`).
 */
import { useEffect, useRef } from 'react';

import { t, type SupportedLocale } from '../lib/locales';
import type { PastDay } from '../lib/api/top-of-mind';
import { thatDay } from '../lib/past-thoughts';
import { dateWords, monthOver, weekdayLetter } from '../lib/words';

/** From this many on, one press after another is no longer enough. */
export const MANY_THOUGHTS = 10;

/** Months since year nought, where they are. */
export const monthOf = (at: string): number => { const day = new Date(at); return day.getFullYear() * 12 + day.getMonth(); };
/** The months that have a thought, the first of them first. */
export const monthsOf = (days: readonly PastDay[]): number[] => [...new Set(days.map(one => monthOf(one.at)))].sort((a, b) => a - b);

export function ThoughtMonth({ days, month, said, locale, onMonth, onDay }: {
  /** Newest first, as on the page. */
  days: readonly PastDay[];
  month: number;
  /** The one WAKA said last, or was just asked for. */
  said: string | null;
  locale: SupportedLocale; onMonth: (month: number) => void; onDay: (id: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const months = monthsOf(days), before = months.filter(one => one < month).at(-1), after = months.find(one => one > month);
  const year = Math.floor(month / 12), first = new Date(year, month % 12, 1), length = new Date(year, month % 12 + 1, 0).getDate();
  /* Of two on one day the first that day is said, and "그다음" goes on to the other (`PastThoughts`). */
  const on = new Map<number, PastDay>(), lit = days.find(one => one.id === said);
  for (const one of days) if (monthOf(one.at) === month) on.set(new Date(one.at).getDate(), thatDay(days, one)[0]!);
  const litDay = lit && monthOf(lit.at) === month ? new Date(lit.at).getDate() : null;
  const grid = useRef<HTMLDivElement>(null);
  /* It took the place of the button that opened it. Where the month is taller than the page the day is brought up in it, and nothing else is moved. */
  useEffect(() => { const day = grid.current?.querySelector<HTMLElement>('[aria-current]') ?? grid.current?.querySelector('button'); day?.focus({ preventScroll: true });
    const view = grid.current?.closest('.waka-month')?.parentElement; if (day && view) view.scrollTop += Math.max(0, day.getBoundingClientRect().bottom + day.offsetHeight - view.getBoundingClientRect().bottom); }, []);
  const turn = (name: 'monthBefore' | 'monthAfter', to: number | undefined, path: string) => <button type="button" className="waka-month-turn" aria-label={say(name)} aria-disabled={to === undefined || undefined} onClick={() => { if (to !== undefined) onMonth(to); }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={path} /></svg></button>;
  return <div className="waka-month">
    <div className="waka-month-of">{turn('monthBefore', before, 'm14 6.5-5.5 5.5 5.5 5.5')}<h3 aria-live="polite">{monthOver(first.getTime(), locale)}</h3>{turn('monthAfter', after, 'm10 6.5 5.5 5.5-5.5 5.5')}</div>
    {/* 1 February 2026 was a Sunday. */}
    <div className="waka-month-week" aria-hidden="true">{Array.from({ length: 7 }, (_, at) => <span key={at}>{weekdayLetter(new Date(2026, 1, 1 + at).getTime(), locale)}</span>)}</div>
    <div key={month} ref={grid} className="waka-month-days" role="group" aria-label={say('pastDays')}>{Array.from({ length }, (_, at) => {
      const thought = on.get(at + 1), start = at === 0 ? { gridColumnStart: first.getDay() + 1 } : undefined;
      return thought ? <button key={at} type="button" style={start} aria-current={litDay === at + 1 ? 'true' : undefined /* not 'date', which is read out as today */} aria-label={dateWords(Date.parse(thought.at), Date.now(), locale)} onClick={() => onDay(thought.id)}><span>{at + 1}</span></button>
        : <span key={at} style={start} aria-hidden="true">{at + 1}</span>;
    })}</div>
  </div>;
}
