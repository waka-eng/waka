import { useCallback, useEffect, useRef, useState } from 'react';

import { answerBroughtBack, fetchBroughtBack, reportBroughtShown, type BroughtAnswer, type BroughtBack, type BroughtItem } from './api/brought-back';
import { dayKey } from './archive-days';
import { LINE_MET_MS, whenInFront } from './line-met';

/**
 * WHAT HOME BRINGS BACK OF THEIR OWN, AND WHAT THEY PRESSED IN THIS VISIT (2026-12-29).
 * Read once a day, and again when home is come back to on another day. What they pressed
 * is shown at once and sent behind it; one that did not go is taken off again and said.
 * It stands until they leave home, so the last press can be taken back.
 */
export interface Brought {
  back: BroughtBack;
  /** The one in front of them: the first with no press. Null once each has one. */
  item: BroughtItem | null;
  /** The last one pressed in this visit, which can still be changed. */
  last: BroughtItem | null;
  /** The last press did not reach the server. */
  lost: boolean;
  press: (item: BroughtItem, answer: BroughtAnswer) => void;
  takeBack: () => void;
}

export function useBroughtBack(profileId: string | null, home: boolean): Brought | null {
  const [held, setHeld] = useState<{ owner: string; day: string; back: BroughtBack | null; last: string | null; lost: boolean } | null>(null);
  const day = dayKey(Date.now()), here = held && held.owner === profileId ? held : null;
  const pressed = Boolean(here?.last), read = here?.day === day;
  useEffect(() => {
    if (!profileId || !home || read) return undefined;
    const stop = new AbortController();
    void fetchBroughtBack(stop.signal).then(back => { if (!stop.signal.aborted) setHeld({ owner: profileId, day, back, last: null, lost: false }); })
      .catch(() => { /* Nothing is brought back today; home says what it says. */ });
    return () => stop.abort();
  }, [profileId, home, read, day]);
  /* Left with a press in it, it is over: the next visit asks the server what still stands. */
  useEffect(() => { if (!home && pressed) setHeld(null); }, [home, pressed]);

  const turn = useRef(0), sending = useRef<Promise<unknown>>(Promise.resolve());
  const kind = here?.back?.kind;
  const say = useCallback((item: BroughtItem, answer: BroughtAnswer | null) => {
    if (!kind) return;
    const mine = ++turn.current, put = (value: BroughtAnswer | null, lost: boolean) => setHeld(now => !now?.back ? now : { ...now, last: value && item.id, lost,
      back: { ...now.back, items: now.back.items.map(row => row.id === item.id ? { ...row, answer: value } : row) } });
    put(answer, false);
    /* One after another, so a press and its undoing arrive in the order they were made. */
    sending.current = sending.current.then(() => answerBroughtBack(kind, item.id, answer)).catch(() => { if (mine === turn.current) put(item.answer, true); });
  }, [kind]);
  if (!here?.back) return null;
  const { back } = here, last = back.items.find(row => row.id === here.last) ?? null;
  const item = last?.answer === 'picked' ? null : back.items.find(row => !row.answer) ?? null;
  /* Every one passed: there is nothing more to say of it. */
  if (!item && (!last || last.answer === 'passed')) return null;
  return { back, item, last, lost: here.lost, press: say, takeBack: () => { if (last) say(last, null); } };
}

/** It counts as shown once it has been in front of them for a moment. */
export function useBroughtShown(brought: Brought | null, looking: boolean): void {
  const kind = brought?.back.kind, id = brought?.item?.id;
  const told = useRef('');
  useEffect(() => {
    if (!kind || !id || !looking || told.current === `${kind}:${id}`) return undefined;
    return whenInFront(LINE_MET_MS, () => { told.current = `${kind}:${id}`; void reportBroughtShown(kind, id).catch(() => { told.current = ''; }); });
  }, [kind, id, looking]);
}
