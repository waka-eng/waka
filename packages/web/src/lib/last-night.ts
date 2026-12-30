/**
 * LAST NIGHT'S LINE, FOR HOME (2026-12-30). A program writes a student one line
 * about their day at nine; it stood only on the week's page, and nothing on home
 * led there. The day after, and that day only, it is one dot behind WAKA's
 * thought. By the program's own clock, so it is gone at that place's midnight.
 *
 * Asked once a day and only for somebody with a seat. Nothing of it is kept on
 * the device: what it says is on the server until they answer it there, and an
 * answered one has been read, so it is not brought up again.
 */
import { useEffect, useMemo, useState } from "react";

import { readTonightLine } from "./api/cohorts";
import type { CohortSeat } from "./cohort-membership";
import type { ProfileStorageScope } from "./profile-storage";

export interface LastNight { groupId: string; id: string; body: string; evening: string }

const DAY_MS = 86_400_000;
/** The date it was a day ago where the program is, as the server writes an evening. */
export function yesterdayIn(timezone: string, now: number): string {
  const said = (zone?: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now - DAY_MS));
  try { return said(timezone); } catch { return said(); }
}

export function useLastNight(scope: ProfileStorageScope | null, seats: readonly CohortSeat[]): LastNight | null {
  const profileId = scope?.profileId ?? null;
  const zones = seats.map((seat) => `${seat.id} ${seat.timezone}`).join("|");
  const programs = useMemo(() => zones ? zones.split("|").map((one) => { const at = one.indexOf(" "); return { id: one.slice(0, at), timezone: one.slice(at + 1) }; }) : [], [zones]);
  const [found, setFound] = useState<{ profileId: string; timezone: string; line: LastNight } | null>(null);
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  /* a page left open over a night looks again when it is come back to */
  useEffect(() => {
    if (!programs.length) return undefined;
    const back = () => { if (document.visibilityState === "visible") setMinute(Math.floor(Date.now() / 60_000)); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [programs]);
  const evenings = programs.map((one) => yesterdayIn(one.timezone, minute * 60_000)).join("|");
  useEffect(() => {
    if (!profileId || !programs.length) { setFound(null); return undefined; }
    const off = new AbortController();
    void Promise.all(programs.map((one) => readTonightLine(one.id, off.signal).then(
      (line) => line && !line.verdict && line.evening === yesterdayIn(one.timezone, Date.now())
        ? { profileId, timezone: one.timezone, line: { groupId: one.id, id: line.id, body: line.body, evening: line.evening } } : null,
      () => null)))
      .then((all) => { if (!off.signal.aborted) setFound(all.find(Boolean) ?? null); });
    return () => off.abort();
  }, [profileId, programs, evenings]);
  return found && found.profileId === profileId && found.line.evening === yesterdayIn(found.timezone, Date.now()) ? found.line : null;
}
