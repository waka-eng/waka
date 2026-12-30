/**
 * `/cohort-console/c/:groupId` — Program hub (one short phone screen).
 *
 * Shows the join link and seven doors (`ProgramDoors`: Talks, Teams buses and
 * tours, Shared lists, Who joined, Meetings, Pods, Numbers). Reads the roster
 * for the link and its counts, and never `readPodReview`.
 */
import { useCallback } from "react";
import { Link } from "react-router-dom";

import { readCohortRoster } from "../../lib/api/cohorts";
import { fetchCohortLists } from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { ConsoleFrame } from "./ConsoleFrame";
import { JoinLink } from "./JoinLink";
import { ProgramDoors, useRead } from "./ProgramDoors";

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
  const roster = useRead(useCallback((signal) => readCohortRoster(cohortId, signal), [cohortId]));
  const lists = useRead(useCallback((signal) => fetchCohortLists(cohortId, signal), [cohortId]));
  const title = roster?.name || cohortName;

  const listsLine = (() => {
    if (!lists) return undefined;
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
    if (!roster) return undefined;
    const count = roster.counts.students;
    if (count === 0) return say("consoleHubPeopleNone");
    return count === 1
      ? say("adminProgramOnePerson")
      : formatMessage(locale, "adminProgramPeople", { count });
  })();

  const podsLine = roster
    ? formatMessage(locale, "consoleHubPodsSummary", { want: roster.counts.podYes, in: roster.counts.inPods })
    : undefined;

  return (
    <ConsoleFrame
      locale={locale}
      back={{ kind: multiplePrograms ? "back" : "close", onBack }}
      gesture={`/cohort-console/c/${cohortId}`}
    >
      <h1 className="waka-console-title" lang={textLang(title)}>
        {title}
      </h1>

      <JoinLink joinCode={roster?.joinCode} locale={locale} />

      <ProgramDoors cohortId={cohortId} locale={locale} lines={{ lists: listsLine, people: peopleLine, pods: podsLine }} />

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
