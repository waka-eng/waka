/**
 * ═══ A THOUGHT THAT TAKES LONGER THAN A MINUTE IS HEARD IN THE SAME VISIT (2026-12-31) ═══
 *
 * When a hall saves at once the last thought is written after four minutes, and home
 * stopped looking after one: most of them had theirs the next time they came. So the
 * saves of the last five minutes that have no answer yet are asked about a few more
 * times, further and further apart and never at the very same second as the person
 * beside them, and once when they come back to the page: a phone in a pocket stops
 * its clock, so the times alone would pass it by.
 *
 * What comes is one more dot (`arrive`, `lib/kept-lines`). It is never said over what
 * they read, and nothing moves.
 *
 * No looking on a quiet home (`still-days`), nor for five minutes after they wrote of
 * something hard: that is "Saved", and is left alone. None past the hour's work, where
 * the answer is up to an hour away. None once each has its answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchSaveReaction, type SaveReaction } from './api';
import { isHard } from './hard-words';
import { useVisitRef, type HomeVisit } from './home-visit';
import { momentSettled } from './kept-bubble';
import type { KeptSave } from './kept-lines';

/** After the save, in order; the first minute has looks of its own (`reactionLooks`). */
export const SLOW_LOOKS_MS: readonly number[] = [75_000, 100_000, 130_000, 170_000, 215_000, 270_000];
/** Each a little sooner or later than that. */
const SLOW_UNEVEN = 0.05;
const slowTimes = () => SLOW_LOOKS_MS.map(ms => Math.round(ms * (1 - SLOW_UNEVEN + Math.random() * 2 * SLOW_UNEVEN)));
const SLOW_LOOKS_END_MS = 300_000;
/** The newest this many: a look holds one place on the server, for this many answers at most. */
const SLOW_LOOKS_OF = 3;
/** Back and forth between two pages is one coming back. */
export const AGAIN_MS = 5_000;

type Owed = { save: KeptSave; at: number; times: readonly number[] };

export function useSlowLooks(state: { visit?: HomeVisit; owner: string | null; profileId: string | null; online: boolean; /** A quiet home. */ quiet: boolean;
  /** Being looked at already, as a save just made is. */ busy: (id: string) => boolean; arrive: (save: KeptSave, answer: SaveReaction) => void }) {
  const owed = useVisitRef<Owed[]>(state.visit, 'owed', () => []), hushed = useVisitRef(state.visit, 'hushed', () => 0);
  const [turn, setTurn] = useState(0), to = useRef(state); to.current = state;
  const set = useCallback((next: Owed[]) => { if (next.length === owed.current.length && next.every((one, at) => one === owed.current[at])) return; owed.current = next; setTurn(count => count + 1); }, [owed]);
  /** It has its answer, or none will come soon enough to wait for. */
  const over = useCallback((id: string) => set(owed.current.filter(one => one.save.id !== id)), [owed, set]);
  /** They wrote of something hard: nothing more is looked for. */
  const hush = useCallback(() => { hushed.current = Date.now(); set([]); }, [hushed, set]);
  const saved = useCallback((save: KeptSave) => {
    if (isHard(save.own)) { hush(); return; }
    if (Date.now() - hushed.current < SLOW_LOOKS_END_MS) return;
    set([...owed.current.filter(one => one.save.id !== save.id && one.save.owner === save.owner), { save, at: Date.now(), times: slowTimes() }].slice(-SLOW_LOOKS_OF));
  }, [hush, hushed, owed, set]);
  /** What the server said of one, by whichever look. */
  const heard = useCallback((id: string, answer: SaveReaction) => {
    if (answer.phase === 'none' && (answer.still || answer.help)) hush();
    else if (momentSettled(answer) || answer.phase === 'pending' && answer.later) over(id);
  }, [hush, over]);

  const { owner, profileId, online, quiet } = state, replan = useRef(() => {});
  useEffect(() => {
    if (!owner || !online || quiet) return undefined;
    let live = true, timer = 0, last = 0, asking = false;
    const mine = () => owed.current.filter(one => one.save.owner === owner && Date.now() - one.at < SLOW_LOOKS_END_MS);
    const plan = () => {
      window.clearTimeout(timer);
      /* By the newest one's times: one look asks for all of them. */
      const newest = mine().at(-1), next = newest?.times.map(ms => newest.at + ms).find(at => at > Math.max(Date.now(), last + 1_000));
      if (next !== undefined) timer = window.setTimeout(() => { void look(); }, next - Date.now());
    };
    const look = async () => {
      /* Out of sight nothing is asked: coming back is. */
      if (asking || document.visibilityState === 'hidden') return;
      asking = true; last = Date.now();
      for (const { save } of mine().reverse()) {
        /* Over by now: they wrote of something hard, or deleted it, while another was asked for. */
        if (to.current.busy(save.id) || !owed.current.some(one => one.save.id === save.id)) continue;
        const answer = await fetchSaveReaction(save.id, profileId ? { profile: profileId } : {}).catch((error: { status?: number }) => { if (live && error?.status === 404) over(save.id); return null; });
        if (!live) return;
        if (!answer || !owed.current.some(one => one.save.id === save.id)) continue;
        heard(save.id, answer);
        if (momentSettled(answer)) to.current.arrive(save, answer);
      }
      asking = false; plan();
    };
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > AGAIN_MS && mine().length) void look(); };
    replan.current = plan; plan();
    document.addEventListener('visibilitychange', back);
    return () => { live = false; replan.current = () => {}; window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [owner, profileId, online, quiet, owed, over, heard]);
  /* One more or one fewer is only another time to look at: a look under way goes on. Begun again for each, it threw away the
     second answer it had just heard, and after the last time nothing asked for it. */
  useEffect(() => { replan.current(); }, [turn]);
  return { saved, heard, over };
}

/**
 * THE GUESS THAT RESTS ON THE SAVE COMES BY THE SAME BEAT (2026-12-31, `pollHunch` in Home). It is
 * written after the save has been read, so behind a slow reader it was ready at about the minute home
 * stopped asking. Looked for only while `goesOn`: "Saved" still stands and they have not pressed on.
 * Out of sight nothing is asked; coming back is. `from`: when the save was made.
 */
export function onSlowBeat(from: number, goesOn: () => boolean, look: () => void): () => void {
  const times = slowTimes();
  let timer = 0, last = Date.now(), turn = 0;
  const stop = () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  const ask = () => { if (document.visibilityState === 'hidden') return; last = Date.now(); look(); };
  const plan = () => {
    window.clearTimeout(timer);
    while (turn < times.length && from + times[turn]! <= Math.max(Date.now(), last + 1_000)) turn += 1;
    if (turn === times.length || !goesOn()) { stop(); return; }
    timer = window.setTimeout(() => { turn += 1; if (goesOn()) ask(); plan(); }, from + times[turn]! - Date.now());
  };
  const back = () => { if (document.visibilityState === 'hidden' || Date.now() - last <= AGAIN_MS) return; if (goesOn() && Date.now() - from < SLOW_LOOKS_END_MS) ask(); plan(); };
  document.addEventListener('visibilitychange', back); plan();
  return stop;
}
