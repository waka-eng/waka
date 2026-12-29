/**
 * THE FILM OF THEIR SEASON: whether it is open, when WAKA may bring it up by
 * itself, and what they did to it on this device.
 *
 * CLOSED UNTIL `VITE_SEASON_FILM=1` at build and `WAKA_REPORT=1` on the server.
 *
 * ON DEMAND, AND ONCE BY ITSELF: the evening the last talk of a program they were
 * in has ended. Never in a hard stretch (`quiet`), and never again after an answer.
 */
import { useCallback, useEffect, useState } from "react";

import type { CohortSeat } from "./cohort-membership";
import { NOTHING_PICKED, type FilmPicks, type Picked } from "../film/pick";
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
/** Whether the server has the film's lines at all. Where it has none its address is not there, and then neither is a way to it. Not known yet, or no answer: not shown. */
export function useFilmIsThere(asks: boolean, profileId: string | undefined): boolean {
  const [known, setKnown] = useState(false);
  useEffect(() => {
    setKnown(false);
    if (!asks || !profileId) return undefined;
    let here = true;
    const answer = there.get(profileId) ?? import("./api/report").then(({ readFilmLines }) => readFilmLines()).then(() => true, (error: { status?: number }) => { if (error?.status !== 404) there.delete(profileId); return false; });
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
    void import("./api/report").then(({ readFilmLines }) => readFilmLines(off.signal)).then(report => { if (!off.signal.aborted && !report.quiet) setReady(ended); }, () => undefined);
    return () => off.abort();
  }, [ended, accountId, profileId]);
  const answered = useCallback(() => {
    if (accountId && profileId && ready) writeProfileText({ accountId, profileId }, `filmAnswered:${ready}`, "1");
    setReady(null);
  }, [accountId, profileId, ready]);
  return { offered: ready !== null && ready === ended, answered };
}

/* What they picked, each with the inspiration it is from: `standing` drops one whose inspiration is gone, as soon as the lines are read. */
const isPick = (one: unknown): one is Picked => typeof (one as Picked | null)?.from === "string" && typeof (one as Picked).words === "string";
export function readFilmPicks(scope: ProfileStorageScope | null): FilmPicks {
  try {
    const kept = JSON.parse(readProfileText(scope, "filmPicks")) as Partial<FilmPicks> | null, last = kept?.last;
    return { goBy: Array.isArray(kept?.goBy) ? kept.goBy.filter(isPick) : [], last: isPick(last) || last?.from === null && typeof last.words === "string" ? last : null };
  } catch { return NOTHING_PICKED; }
}
/** An inspiration they deleted takes its words with it from here too. */
export function forgetFilmPick(scope: ProfileStorageScope | null, inspirationId: string): void {
  const { goBy, last } = readFilmPicks(scope);
  if (goBy.some(one => one.from === inspirationId) || last?.from === inspirationId) keepFilmPicks(scope, { goBy: goBy.filter(one => one.from !== inspirationId), last: last?.from === inspirationId ? null : last });
}
/** Deleted on another device, it is forgotten here when home opens. The whole list is asked for, never the ones picked, and only where something was. */
export async function forgetGoneFilmPicks(scope: ProfileStorageScope, everything: () => Promise<{ inspirations: readonly { id: string }[]; short: boolean }>): Promise<void> {
  const { goBy, last } = readFilmPicks(scope), from = [...goBy, ...(last ? [last] : [])].flatMap(one => one.from ?? []);
  if (!from.length) return;
  const all = await everything().catch(() => null);
  if (!all || all.short) return;
  for (const id of from) if (!all.inspirations.some(one => one.id === id)) forgetFilmPick(scope, id);
}
export const keepFilmPicks = (scope: ProfileStorageScope | null, picks: FilmPicks): void => writeProfileText(scope, "filmPicks", JSON.stringify(picks));
