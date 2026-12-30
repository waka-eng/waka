/**
 * A program's own pages, each with one calm line of how it stands. Both of a
 * program's homes draw them: `/cohort-console/c/:id` all seven, and
 * `/admin/c/:id` the ones it does not already show on the page.
 *
 * Each line is read by itself and drawn in place, so nothing jumps. One that
 * could not be read is read again by itself (2026-12-30: a read that failed
 * once left its line blank for good, and took the join link with it).
 *
 * PRIVACY INVARIANT: never calls `readPodReview` here, for every call writes a
 * privacy-ledger row for every student named. The roster names everybody too,
 * so it is read only by the home that needs its counts, and handed in.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAgainByItself } from "../../lib/again-by-itself";
import {
  listCohortMoments,
  readGroupingTotals,
  readMeetingTotals,
  type ApiCohortMoment,
  type ApiGroupingTotal,
  type ApiMeetingTotals,
} from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { isOn } from "../../lib/week-moment";
import { useConsoleBase } from "./console-base";

const BLANK = "\u00a0";
type DoorName = "talks" | "groupings" | "lists" | "people" | "meetings" | "pods" | "numbers";

/** One read that tries again by itself until it has an answer. */
export function useRead<T>(read: (signal: AbortSignal) => Promise<T>): T | null {
  const [found, setFound] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const ask = useCallback(async (signal: AbortSignal) => {
    try {
      const answer = await read(signal);
      if (!signal.aborted) { setFound(answer); setFailed(false); }
    } catch {
      if (!signal.aborted) setFailed(true);
    }
  }, [read]);
  useEffect(() => {
    const controller = new AbortController();
    setFound(null);
    setFailed(false);
    void ask(controller.signal);
    return () => controller.abort();
  }, [ask]);
  useAgainByItself(failed, () => ask(new AbortController().signal));
  return found;
}

export function ProgramDoors({
  cohortId,
  locale,
  lines = {},
  without = [],
}: {
  cohortId: string;
  locale: SupportedLocale;
  /** How the doors stand that this home reads for itself. */
  lines?: Partial<Record<DoorName, string>>;
  /** Doors whose page this home already is, or already opens. */
  without?: readonly DoorName[];
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const talks: ApiCohortMoment[] | null = useRead(useCallback(
    async (signal) => (await listCohortMoments(cohortId, signal)).filter((moment) => !moment.removed), [cohortId]));
  const groupings: ApiGroupingTotal[] | null = useRead(useCallback((signal) => readGroupingTotals(cohortId, signal), [cohortId]));
  const meetings: ApiMeetingTotals | null = useRead(useCallback((signal) => readMeetingTotals(cohortId, signal), [cohortId]));

  const talksLine = (() => {
    if (!talks) return BLANK;
    if (talks.length === 0) return say("consoleHubTalksNone");
    const live = talks.find((talk) => isOn(talk, Date.now()));
    const countLabel =
      talks.length === 1
        ? say("consoleHubTalksOne")
        : formatMessage(locale, "consoleHubTalksCount", { count: talks.length });
    return live
      ? formatMessage(locale, "consoleHubTalksNow", { countLabel, title: live.title })
      : countLabel;
  })();

  const groupingsLine = (() => {
    if (!groupings) return BLANK;
    if (groupings.length === 0) return say("consoleGroupingsNone");
    const many = (kind: ApiGroupingTotal["kind"]) => groupings.filter((one) => one.kind === kind).length;
    return formatMessage(locale, "consoleGroupingsSummary", { team: many("team"), bus: many("bus"), tour: many("tour") });
  })();

  const meetingsLine = (() => {
    if (!meetings) return BLANK;
    const suggested = meetings.suggested ?? 0;
    if (suggested === 0) return say("consoleHubMeetingsNone");
    return formatMessage(locale, "consoleHubMeetingsPairs", { count: suggested });
  })();

  const doors: ReadonlyArray<{ name: DoorName; title: string; line: string }> = [
    { name: "talks", title: say("consoleHubTalks"), line: talksLine },
    { name: "groupings", title: say("consoleGroupings"), line: groupingsLine },
    { name: "lists", title: say("broadcastHeading"), line: lines.lists ?? BLANK },
    { name: "people", title: say("consolePeople"), line: lines.people ?? BLANK },
    { name: "meetings", title: say("consoleMeetings"), line: meetingsLine },
    { name: "pods", title: say("consolePods"), line: lines.pods ?? BLANK },
    { name: "numbers", title: say("consoleNumbers"), line: say("consoleHubNumbersHint") },
  ];

  return (
    <ul className="waka-week-list" data-console-hub>
      {doors.filter((door) => !without.includes(door.name)).map((door) => (
        <li key={door.name}>
          <Link to={`${base}/${door.name}`} className="waka-cohort-moment" data-door={door.name}>
            <span>{door.title}</span>
            <span className="waka-cohort-when" data-hub-status={door.name}>
              {door.line}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
