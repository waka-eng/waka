/**
 * WHAT COULD NOT BE READ IS READ AGAIN, WITH NOBODY PRESSING (2026-12-29).
 *
 * What a person saves or sends has gone again by itself since 2026-12-28
 * (`WeekOutboxFlush`), and what they came to read did not: a list, a page or
 * the whole of home that failed once in a full hall stood on "Try again" after
 * the network was back, for as long as nobody pressed it. This is the same
 * clock for a read: soon, then further apart; at once when the network returns
 * or the page is shown again; nothing while nobody is looking.
 *
 * It says nothing and draws nothing. The page keeps its sentence and its
 * "Try again", for whoever would rather not wait. The pauses are a little
 * uneven, so a hall of phones that failed together does not ask together.
 */
import { useEffect, useRef, useState } from "react";

import { ApiError } from "./api/http";

const PAUSES_MS = [4_000, 10_000, 30_000, 60_000, 120_000];

export function useAgainByItself(failed: boolean, again: () => void | Promise<unknown>): void {
  const ask = useRef(again); ask.current = again;
  /* Kept across tries: a page that goes back to its lights for each one is
     not failing for the first time when it fails again. */
  const tries = useRef(0);
  useEffect(() => {
    if (!failed) return;
    let gone = false, timer = 0;
    const next = () => {
      if (gone) return;
      const pause = PAUSES_MS[Math.min(tries.current, PAUSES_MS.length - 1)]!;
      timer = window.setTimeout(() => { tries.current += 1; run(); }, pause * (0.8 + Math.random() * 0.2));
    };
    const run = () => {
      window.clearTimeout(timer);
      if (gone || document.visibilityState === "hidden") return;
      void Promise.resolve(ask.current()).catch(() => undefined).then(next);
    };
    const now = () => { tries.current = 0; run(); };
    next();
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      gone = true; window.clearTimeout(timer);
      window.removeEventListener("online", now); document.removeEventListener("visibilitychange", now);
    };
  }, [failed]);
}

/** It was the network, or a server that is busy or down: the same thing again may go through. */
export const mayGoYet = (reason: unknown) => !(reason instanceof ApiError) || reason.status < 400 || reason.status === 408 || reason.status === 429 || reason.status >= 500;

/**
 * A PRESS THAT DID NOT GO THROUGH SAYS SO, AND GOES (2026-12-29). A yes, a
 * no, "we met", "make it private": each kept "the press stays available" when
 * the network ate it, which on the screen was a press that did nothing. The
 * last one pressed is sent again by itself while the page is open; one the
 * server refuses is not sent again and asks to be pressed. For presses that
 * say how a thing should BE, so sending one twice changes nothing.
 */
export function usePressGoes() {
  const [trouble, setTrouble] = useState<"waits" | "refused" | null>(null);
  const owed = useRef<(() => Promise<unknown>) | null>(null);
  const go = async (work: () => Promise<unknown>): Promise<void> => {
    owed.current = work;
    try { await work(); if (owed.current === work) { owed.current = null; setTrouble(null); } }
    catch (reason) {
      if (owed.current !== work) return;
      if (!mayGoYet(reason)) owed.current = null;
      setTrouble(owed.current ? "waits" : "refused");
    }
  };
  useAgainByItself(trouble === "waits", () => (owed.current ? go(owed.current) : undefined));
  /** They went on to another answer, or changed the words: the old press is not theirs any more. */
  const forget = () => { owed.current = null; setTrouble(null); };
  return { go, forget, said: trouble === "waits" ? "worldSendsItself" as const : trouble ? "worldPressAgain" as const : null };
}
