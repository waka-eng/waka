/**
 * `/cohort-console/c/:groupId` — Program hub (one short phone screen).
 *
 * Shows the join link and seven doors (Talks, Teams buses and tours, Shared lists, Who joined, Meetings,
 * Pods, Numbers), each with a calm one-line status rendered in place from the
 * start so nothing jumps as reads arrive.
 *
 * PRIVACY INVARIANT: never calls `readPodReview` here — every call writes a
 * privacy-ledger row for every student named. `roster.counts` has everything
 * the Pods door needs.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  listCohortMoments,
  readGroupingTotals,
  readCohortRoster,
  readMeetingTotals,
  type ApiCohortMoment,
  type ApiCohortRoster,
  type ApiGroupingTotal,
  type ApiMeetingTotals,
} from "../../lib/api/cohorts";
import { fetchCohortLists, type ApiAuthoredBroadcastList } from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { isOn } from "../../lib/week-moment";
import { ConsoleFrame } from "./ConsoleFrame";
import { JoinLink } from "./JoinLink";

const BLANK = "\u00a0";

export function ConsoleHome({
  cohortId,
  cohortName,
  multiplePrograms,
  locale,
  onBack,
}: {
  cohortId: string;
  cohortName: string;
  multiplePrograms: boolean;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [roster, setRoster] = useState<ApiCohortRoster | null>(null);
  const [talks, setTalks] = useState<ApiCohortMoment[] | null>(null);
  const [groupings, setGroupings] = useState<ApiGroupingTotal[] | null>(null);
  const [lists, setLists] = useState<ApiAuthoredBroadcastList[] | null>(null);
  const [meetings, setMeetings] = useState<ApiMeetingTotals | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setRoster(null);
    setTalks(null);
    setGroupings(null);
    setLists(null);
    setMeetings(null);

    void readCohortRoster(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setRoster(found); })
      .catch(() => undefined);
    void listCohortMoments(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setTalks(found.filter((moment) => !moment.removed)); })
      .catch(() => undefined);
    void readGroupingTotals(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setGroupings(found); })
      .catch(() => undefined);
    void fetchCohortLists(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setLists(found); })
      .catch(() => undefined);
    void readMeetingTotals(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setMeetings(found); })
      .catch(() => undefined);

    return () => controller.abort();
  }, [cohortId]);

  const title = roster?.name || cohortName;
  const base = `/cohort-console/c/${cohortId}`;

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

  const listsLine = (() => {
    if (!lists) return BLANK;
    const published = lists.filter((item) => item.status === "published").length;
    const drafts = lists.filter((item) => item.status === "draft").length;
    if (published === 0 && drafts === 0) return say("consoleHubListsNone");
    if (published > 0 && drafts > 0) {
      return formatMessage(locale, "consoleHubListsBoth", { published, drafts });
    }
    if (published > 0) {
      return formatMessage(locale, "consoleHubListsPublished", { count: published });
    }
    return formatMessage(locale, "consoleHubListsDrafts", { count: drafts });
  })();

  const peopleLine = (() => {
    if (!roster) return BLANK;
    const count = roster.counts.students;
    if (count === 0) return say("consoleHubPeopleNone");
    return count === 1
      ? say("adminProgramOnePerson")
      : formatMessage(locale, "adminProgramPeople", { count });
  })();

  const meetingsLine = (() => {
    if (!meetings) return BLANK;
    const suggested = meetings.suggested ?? 0;
    if (suggested === 0) return say("consoleHubMeetingsNone");
    return formatMessage(locale, "consoleHubMeetingsPairs", { count: suggested });
  })();

  const podsLine = (() => {
    if (!roster) return BLANK;
    return formatMessage(locale, "consoleHubPodsSummary", {
      want: roster.counts.podYes,
      in: roster.counts.inPods,
    });
  })();

  return (
    <ConsoleFrame
      locale={locale}
      back={{ kind: multiplePrograms ? "back" : "close", onBack }}
      gesture={base}
    >
      <h1 className="waka-console-title" lang={textLang(title)}>
        {title}
      </h1>

      <JoinLink joinCode={roster?.joinCode} locale={locale} />

      <ul className="waka-week-list" data-console-hub>
        <li>
          <Link to={`${base}/talks`} className="waka-cohort-moment" data-door="talks">
            <span>{say("consoleHubTalks")}</span>
            <span className="waka-cohort-when" data-hub-status="talks">
              {talksLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/groupings`} className="waka-cohort-moment" data-door="groupings">
            <span>{say("consoleGroupings")}</span>
            <span className="waka-cohort-when" data-hub-status="groupings">
              {groupingsLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/lists`} className="waka-cohort-moment" data-door="lists">
            <span>{say("broadcastHeading")}</span>
            <span className="waka-cohort-when" data-hub-status="lists">
              {listsLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/people`} className="waka-cohort-moment" data-door="people">
            <span>{say("consolePeople")}</span>
            <span className="waka-cohort-when" data-hub-status="people">
              {peopleLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/meetings`} className="waka-cohort-moment" data-door="meetings">
            <span>{say("consoleMeetings")}</span>
            <span className="waka-cohort-when" data-hub-status="meetings">
              {meetingsLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/pods`} className="waka-cohort-moment" data-door="pods">
            <span>{say("consolePods")}</span>
            <span className="waka-cohort-when" data-hub-status="pods">
              {podsLine}
            </span>
          </Link>
        </li>
        <li>
          <Link to={`${base}/numbers`} className="waka-cohort-moment" data-door="numbers">
            <span>{say("consoleNumbers")}</span>
            <span className="waka-cohort-when" data-hub-status="numbers">
              {say("consoleHubNumbersHint")}
            </span>
          </Link>
        </li>
      </ul>

      {/* Under the doors, so nothing above it moves when it arrives. */}
      {roster?.spent ? (
        <p className="waka-cohort-when" role="status" data-program-spent={roster.spent}>
          {say(roster.spent === "all" ? "consoleSpentAll" : roster.spent === "most" ? "consoleSpentMost" : "consoleSpentHalf")}
        </p>
      ) : null}

      {!multiplePrograms ? (
        <div className="waka-console-foot">
          <Link to="/cohort-console/new" className="waka-back-act" data-act="new-cohort">
            {say("consoleNewCohort")}
          </Link>
        </div>
      ) : null}
    </ConsoleFrame>
  );
}
