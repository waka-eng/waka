import { useEffect, useMemo, useRef, useState } from 'react';

import type { Entry } from './data';
import { stoodHere } from './guess-turns';
import { homeLines } from './home-lines';
import { lineMark } from './line-mark';
import { readBefore, standsOn, standsSince } from './lines-read';
import { openingDay } from './opening-day';

/**
 * ═══ A NEW LINE: HELD WHILE YOU LOOK, LIT ONCE WHEN YOU MEET IT ═══════════
 * (founder, 2026-12-26: the person finds out the top of mind changed by "a
 * soft glow, once".)
 *
 * NOTHING MOVES UNLESS THE USER MOVED IT. The reading is rewritten in the
 * background (after a save, on a schedule). If a new line landed while the
 * person was reading the old one, the sentence would change under their
 * eyes. So a line that is on screen stays until home is left and come back
 * to: an overlay opened over it, another section, or the window hidden.
 * What the person did themselves (Not quite, an edit, a re-read they asked
 * for) is their own move and shows at once.
 *
 * COMING BACK IS THEIR MOVE TOO. A tab left open for a day asks for the
 * newest line when it is looked at again, and the answer takes a moment to
 * land. Without the few seconds below it was held as if they had been
 * reading the old one, so an open tab kept yesterday's line (2026-12-28).
 *
 * THE WHOLE READING IS HELD, NOT ITS FIRST LINE (2026-12-28). Holding only the
 * first line put it beside the dots of the reading that had just landed: a
 * second dot said the held line word for word, and a dot being read went.
 * What stands is one reading, and the first line and the dots both come from it.
 *
 * LIGHT IS THE ONLY MEANING CHANNEL. The new line is simply there next time,
 * and the bubble glows once, the first time that wording is seen on this
 * device. No badge, no words.
 */

/** How long after the person's own act a new line still counts as theirs. */
export const LEAD_OWN_MOVE_MS = 20_000;
/** Away at least this long, coming back asks for the newest line. */
export const LEAD_AWAY_MS = 30_000;
/** And this long after coming back, that line may still take its place. */
export const LEAD_RETURN_MS = 3_000;
/** How long the bubble carries the glow mark; the light itself is CSS. */
export const LEAD_GLOW_MS = 2_400;

/** Whether "Is this you?" has asked this pattern here. */
const patternAsked = (scope: string, day: string) => { const was = stoodHere(scope, day, 'pattern-asked'); return (body: string) => was(body).today || was(body).days.length > 0; };

type Lines = ReturnType<typeof homeLines>;
const each = ({ first, behind }: Lines) => first ? [first, ...behind] : [];
/** The same lines in the same places, whatever else about them is newer. */
const sameLines = (left: Entry[], right: Entry[]) => left.length === right.length && left.every((row, at) => row.id === right[at]!.id || row.body === right[at]!.body);

/**
 * The first line and those behind it, of the reading to show. `away`: home's
 * bubble is not being looked at (something is open over it, or another section
 * is). `moving`: the person is in the middle of changing the reading themselves.
 * `scope`: whose, so the first line stands its days, and a later one opens on a line they
 * have not read (`lines-read`). `asked`: this reading is the one they asked to have read again.
 */
export function useHeldReading(entries: readonly Entry[] | null, state: { away: boolean; moving: boolean; asked?: boolean; scope?: string | null }): Lines {
  const scope = state.scope ?? null, day = openingDay(), asked = state.asked === true;
  const latest = useMemo(() => homeLines(entries, scope ? readBefore(scope, day) : undefined, scope && !asked ? standsOn(scope, day) : undefined, scope ? day : undefined, scope && !asked ? standsSince(scope) : null, scope ? patternAsked(scope, day) : undefined), [entries, scope, day, asked]);
  const shown = useRef(latest);
  const movedAt = useRef(Number.NEGATIVE_INFINITY);
  const leftWindow = useRef(false);
  const hiddenAt = useRef<number | null>(null);
  const backAt = useRef(Number.NEGATIVE_INFINITY);
  const [, comeBack] = useState(0);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { leftWindow.current = true; hiddenAt.current = Date.now(); return; }
      if (hiddenAt.current !== null && Date.now() - hiddenAt.current >= LEAD_AWAY_MS) backAt.current = Date.now();
      hiddenAt.current = null;
      /* Back in the window: render once so a held line takes its place. */
      comeBack(count => count + 1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const now = Date.now();
  if (state.moving) movedAt.current = now;
  const held = shown.current;
  if (!held.first || !latest.first || sameLines(each(held), each(latest)) || state.away || state.moving || leftWindow.current || document.visibilityState === 'hidden' || now - movedAt.current < LEAD_OWN_MOVE_MS || now - backAt.current < LEAD_RETURN_MS) {
    shown.current = latest;
  }
  leftWindow.current = false;
  /* Whether all of it was read is said of the newest one, never of the one held. */
  return { ...shown.current, allRead: latest.allRead };
}

export { lineMark } from './line-mark';

const seenKey = (scope: string) => `waka:lead-seen:${scope}`;

/**
 * True for a moment the first time this wording is looked at on this device,
 * and never again for it. `scope` is the profile; `looking` is false while
 * the bubble is not in front of the person, so a line that arrives behind an
 * overlay still gets its glow when they come back.
 */
export function useLeadGlow(scope: string | null, body: string | null, looking: boolean): boolean {
  const [lit, setLit] = useState<string | null>(null);
  const mark = body ? lineMark(body) : null;
  useEffect(() => {
    if (!scope || !mark || !looking) return;
    try {
      if (localStorage.getItem(seenKey(scope)) === mark) return;
      /* Written before the light plays: a reload mid-glow must not replay it. */
      localStorage.setItem(seenKey(scope), mark);
    } catch { return; }
    setLit(mark);
  }, [scope, mark, looking]);
  useEffect(() => {
    if (!lit) return;
    const timer = window.setTimeout(() => setLit(null), LEAD_GLOW_MS);
    return () => window.clearTimeout(timer);
  }, [lit]);
  return lit !== null && lit === mark;
}
