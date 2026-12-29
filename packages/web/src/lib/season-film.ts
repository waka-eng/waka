/**
 * THE FILM OF THEIR SEASON: whether it is open, when WAKA may bring it up by
 * itself, and what they did to it on this device.
 *
 * CLOSED UNTIL `VITE_SEASON_FILM=1` at build. The privacy policy has to say first
 * that WAKA keeps reports (docs/goals/a-report-about-me.md, step 5).
 *
 * ON DEMAND, AND ONCE BY ITSELF: the evening the last talk of a program they were
 * in has ended. Never in a hard stretch (`quiet`), and never again after an answer.
 */
import { useCallback, useEffect, useState } from "react";

import type { CohortSeat } from "./cohort-membership";
import type { FilmChoices } from "../film/script";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

/** The page itself is left out of a build where this is not said (`main.tsx`, `vite.config.ts`). */
export const SEASON_FILM_OPEN = import.meta.env.VITE_SEASON_FILM === "1";
export const SEASON_FILM_PATH = "/season-film";

/** How long after the last talk it is still that evening. */
const EVENING_MS = 14 * 60 * 60 * 1000;
/** The program whose last talk has just ended. One talk is not a program, and one taken off the list has not been held. */
export function justEnded(seats: readonly CohortSeat[], now: number): string | null {
  for (const { id, moments } of seats) {
    const held = moments.filter(moment => !(moment as { removed?: true }).removed), last = Math.max(...held.map(moment => Date.parse(moment.endsAt)));
    if (held.length > 1 && last <= now && now - last < EVENING_MS) return id;
  }
  return null;
}

/** Who was already answered, so the list asks once a visit. */
const there = new Map<string, Promise<boolean>>();
/** Whether the server has reports at all. Where it has none its address is not there, and then neither is a way to it. Not known yet, or no answer: not shown. */
export function useFilmIsThere(asks: boolean, profileId: string | undefined): boolean {
  const [known, setKnown] = useState(false);
  useEffect(() => {
    setKnown(false);
    if (!asks || !profileId) return undefined;
    let here = true;
    const answer = there.get(profileId) ?? import("./api/report").then(({ readReport }) => readReport()).then(() => true, (error: { status?: number }) => { if (error?.status !== 404) there.delete(profileId); return false; });
    there.set(profileId, answer);
    void answer.then(yes => { if (here) setKnown(yes); });
    return () => { here = false; };
  }, [asks, profileId]);
  return known;
}

/** The offer on home. `programId` names what was answered, so the next program may ask again. */
export function useSeasonFilmOffer(scope: ProfileStorageScope | null, seats: readonly CohortSeat[]): { offered: boolean; answered: () => void } {
  const [ready, setReady] = useState<string | null>(null), ended = SEASON_FILM_OPEN && scope ? justEnded(seats, Date.now()) : null;
  const accountId = scope?.accountId, profileId = scope?.profileId;
  useEffect(() => {
    setReady(null);
    if (!ended || !accountId || !profileId || readProfileText({ accountId, profileId }, `filmAnswered:${ended}`)) return undefined;
    const off = new AbortController();
    void import("./api/report").then(({ readReport }) => readReport(off.signal)).then(report => { if (!off.signal.aborted && !report.quiet) setReady(ended); }, () => undefined);
    return () => off.abort();
  }, [ended, accountId, profileId]);
  const answered = useCallback(() => {
    if (accountId && profileId && ready) writeProfileText({ accountId, profileId }, `filmAnswered:${ready}`, "1");
    setReady(null);
  }, [accountId, profileId, ready]);
  return { offered: ready !== null && ready === ended, answered };
}

/* ON THIS DEVICE AND NOT WITH THE REPORT. Every line in the report's tables rests on
   an inspiration and goes with it, by the database's own hand (0158); a line they
   typed rests on none, and what they left out would be a second copy of words that
   must go when the inspiration does. What is lost with the device is one short line,
   asked for again, so the page says nothing of it. */
export function readFilmChoices(scope: ProfileStorageScope | null): FilmChoices {
  try {
    const kept = JSON.parse(readProfileText(scope, "filmChoices")) as Partial<FilmChoices> | null;
    return { lines: Object.fromEntries(Object.entries(kept?.lines ?? {}).filter(([, on]) => typeof on === "boolean")), scene: typeof kept?.scene === "string" ? kept.scene : null };
  } catch { return { lines: {}, scene: null }; }
}
export const keepFilmChoices = (scope: ProfileStorageScope | null, choices: FilmChoices): void => writeProfileText(scope, "filmChoices", JSON.stringify(choices));
