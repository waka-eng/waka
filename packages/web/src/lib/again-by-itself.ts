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
import { useEffect, useRef } from "react";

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
