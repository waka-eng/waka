import { useEffect, useMemo, useRef, useState } from 'react';

import type { Entry } from './data';
import { stoodHere } from './guess-turns';
import { homeLines } from './home-lines';
import { useLastPress } from './last-press';
import { lineMark } from './line-mark';
import { readBefore, standsOn, standsSince } from './lines-read';
import { openingDay, opensAnotherDay } from './opening-day';
import { useVisitRef, type HomeVisit } from './home-visit';
import { sameWords } from './same-words';

/**
 * ═══ A NEW LINE: HELD WHILE YOU LOOK, LIT ONCE WHEN YOU MEET IT ═══════════
 * (founder, 2026-12-26: the person finds out the top of mind changed by "a
 * soft glow, once".)
 *
 * NOTHING MOVES UNLESS THE USER MOVED IT. The reading is rewritten in the
 * background (after a save, on a schedule), and the same reading is read again
 * every half minute. Its first line, those behind it and their order are held
 * for the visit (founder, 2026-12-30: "아니 2번째꺼 이거 읽는데 자꾸 1번으로
 * 넘어가ㅡㅡ 그러지마."). It was let go when home was left and come back to: a page
 * opened over it, or another window in front for a moment, and the line they
 * were reading behind the first stood as the first.
 * What the person did themselves (Not quite, an edit, a re-read they asked
 * for, a save) is their own move and shows at once.
 *
 * WHAT IS NEW WAITS. When they press on, lines not said yet come behind those
 * that stood. A line behind never becomes the first before WAKA is opened anew:
 * a load, or a later day come back to (a tab left open kept yesterday's line,
 * 2026-12-28).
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
/** A later day come back to opens on what is newest, if that is heard within this and before a press. */
const LATER_DAY_MS = 600;
/** How many lines may stand behind the first once new ones came. */
const MOST_BEHIND = 4;
/** How long the bubble carries the glow mark; the light itself is CSS. */
export const LEAD_GLOW_MS = 2_400;

/** Whether "Is this you?" has asked this pattern here. */
const signalAsked = (scope: string, day: string) => { const was = stoodHere(scope, day, 'pattern-asked'); return (body: string) => was(body).today || was(body).days.length > 0; };

type Lines = ReturnType<typeof homeLines>;
const each = ({ first, behind }: Lines) => first ? [first, ...behind] : [];
const sameRows = (left: readonly Entry[], right: readonly Entry[]) => left.length === right.length && left.every((row, at) => row === right[at]);

/**
 * The first line and those behind it, of the reading to show. `moving`: the person is in
 * the middle of changing the reading themselves. `scope`: whose, so the first line stands
 * its days, and a later one opens on a line they have not read (`lines-read`). `asked`:
 * this reading is the one they asked to have read again. `owner`: whose wall. `presses`:
 * how often they pressed on; `saves`: how often they saved. `gone`: a line they said no to,
 * or whose inspiration they deleted. `taken`: a guess, or a question, stands where the first line would.
 */
export function useHeldReading(entries: readonly Entry[] | null, state: { visit?: HomeVisit; /** Which reading these are of. */ reading?: string | null; /** How often the newest one was heard. */ heard?: number; /** The same line in words they put in its place on another device. */ right?: (row: Entry, reading: string | null) => Entry | null; moving: boolean; /** When they last answered something that brings another reading. */ movedAt?: number; asked?: boolean; scope?: string | null; owner?: string; presses?: number; saves?: number; gone?: (row: Entry, reading: string | null) => boolean; taken?: boolean }): Lines & { /** Whose lines stand, by their id. */ of: ReadonlyMap<string, string | null>; /** One came for the first place, where a guess or a question stands. */ waits: boolean } {
  const scope = state.scope ?? null, day = openingDay(), asked = state.asked === true, { owner = '', presses = 0, saves = 0, reading = null, heard = 0 } = state;
  const latest = useMemo(() => homeLines(entries, scope ? readBefore(scope, day) : undefined, scope && !asked ? standsOn(scope, day) : undefined, scope ? day : undefined, scope && !asked ? standsSince(scope) : null, scope ? signalAsked(scope, day) : undefined), [entries, scope, day, asked]);
  const shown = useVisitRef(state.visit, 'lines', () => ({ lines: latest, owner, day, presses, saves, of: new Map<string, string | null>() }));
  /** Come back to on a later day: how much had been heard by then. */
  const opens = useRef<{ heard: number; at: number } | null>(null);
  const movedAt = useRef(Number.NEGATIVE_INFINITY);
  /** They pressed on since: what they did before it is over, and what it brings waits like anything else. */
  const over = useRef<{ moving: boolean; at: number }>({ moving: false, at: Number.NEGATIVE_INFINITY });
  const cameBack = useRef(false), lastPress = useLastPress();
  const [, comeBack] = useState(0);
  useEffect(() => {
    /* Back in the window on another day: render once, so that day opens. */
    const onVisibility = () => { if (document.visibilityState !== 'hidden') { cameBack.current = true; comeBack(count => count + 1); } };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const now = Date.now(), was = shown.current;
  const pressed = was.presses !== presses;
  if (pressed) over.current = { moving: state.moving, at: now };
  else if (!state.moving) over.current.moving = false;
  const moving = state.moving && !over.current.moving;
  if (moving) movedAt.current = now;
  const ownMove = Math.max(movedAt.current, state.movedAt ?? Number.NEGATIVE_INFINITY), anotherDay = cameBack.current && !pressed && opensAnotherDay(was.day, lastPress.current, now);
  if (anotherDay) opens.current = { heard, at: now };
  else if (pressed || opens.current && now - opens.current.at > LATER_DAY_MS) opens.current = null;
  const newest = opens.current !== null && opens.current.heard !== heard;
  if (newest) opens.current = null;
  const lines = was.owner !== owner || was.saves !== saves || anotherDay || newest || moving || ownMove > over.current.at && now - ownMove < LEAD_OWN_MOVE_MS ? latest
    : was.lines.first ? holds(was.lines, latest, pressed, row => state.gone?.(row, was.of.get(row.id) ?? null) === true, row => state.right?.(row, was.of.get(row.id) ?? null) ?? null) : state.taken && !pressed ? was.lines : latest;
  cameBack.current = false;
  const live = new Set<Entry>(each(latest)), of = new Map(each(lines).map(row => [row.id, live.has(row) || !was.of.has(row.id) ? reading : was.of.get(row.id)!]));
  shown.current = { of, lines, owner, presses, saves, day: anotherDay || was.owner !== owner || lines === latest ? day : was.day };
  /* Whether all of it was read is said of the newest one, never of the one held. */
  return { ...lines, allRead: latest.allRead, of, waits: !lines.first && latest.first !== null && latest.first.from !== 'nothing' };
}

/**
 * What stood, each line as it is known now, less what was taken away; `pressed`: and what is
 * new behind it. With the first one gone the newest's first stands there, and what they may
 * be reading behind it stays.
 */
function holds(stood: Lines, latest: Lines, pressed: boolean, gone: (row: Entry) => boolean, right: (row: Entry) => Entry | null): Lines {
  if (pressed && stood.first!.from === 'nothing') return latest;
  const live = each(latest), fresh = (row: Entry) => right(row) ?? live.find(one => one.id === row.id && one.body === row.body) ?? row;
  const rest = stood.behind.filter(row => !gone(row)).map(fresh), first = gone(stood.first!) ? latest.first ?? rest[0] ?? null : fresh(stood.first!);
  const behind = rest.filter(row => row !== first && !(first !== stood.first && first && sameWords(row.body, first.body)));
  if (pressed || first && gone(stood.first!)) for (const row of live) if (first && behind.length < (pressed ? MOST_BEHIND : latest.behind.length) && row.from !== 'nothing' && ![first, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  return first === stood.first && sameRows(behind, stood.behind) ? stood : { ...stood, first, behind: sameRows(behind, stood.behind) ? stood.behind : behind };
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
