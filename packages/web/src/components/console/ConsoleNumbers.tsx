/**
 * `/cohort-console/c/:groupId/numbers` — Read-only grouped totals.
 *
 * Groups counts by subject (People, Made public, Saved, Evening lines,
 * The week in one sentence, Meetings), drops the duplicate "Students" row,
 * moves `minSaves` to a plain caption, explains when no talks are scheduled,
 * and shows a visible failure line whenever a group could not be read.
 */
import { useCallback, useEffect, useState } from "react";

import { useAgainByItself } from "../../lib/again-by-itself";
import {
  listCohortMoments,
  readCohortRoster,
  readMeetingTotals,
  readProgramMonthOn,
  readReadingTotals,
  type ApiCohortMoment,
  type ApiCohortRoster,
  type ApiMeetingTotals,
  type ApiProgramMonthOn,
  type ApiReadingTotals,
} from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { ConsoleFrame } from "./ConsoleFrame";

type LoadState<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "failed" };

function NumberGroup({
  title,
  mark,
  rows,
  caption,
  failed,
  locale,
}: {
  title: string;
  mark: string;
  rows: Array<{ label: string; value: number | string }>;
  caption?: string;
  failed?: boolean;
  locale: SupportedLocale;
}): JSX.Element {
  return (
    <section className="waka-console-part" data-number-group={mark}>
      <h2 className="waka-became-what">{title}</h2>
      {failed ? (
        <p className="waka-cohort-saver" role="status" data-group-failed={mark}>
          {t(locale, "consoleNumbersFailed")}
        </p>
      ) : rows.length > 0 ? (
        <dl className="waka-console-counts">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {caption ? (
        <p className="waka-cohort-saver" data-group-caption={mark}>
          {caption}
        </p>
      ) : null}
    </section>
  );
}

export function ConsoleNumbers({
  cohortId,
  programName,
  locale,
  onBack,
}: {
  cohortId: string;
  programName: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [roster, setRoster] = useState<LoadState<ApiCohortRoster>>({ kind: "loading" });
  const [talks, setTalks] = useState<LoadState<ApiCohortMoment[]>>({ kind: "loading" });
  const [readings, setReadings] = useState<LoadState<ApiReadingTotals>>({ kind: "loading" });
  const [meetings, setMeetings] = useState<LoadState<ApiMeetingTotals>>({ kind: "loading" });

  const [monthOn, setMonthOn] = useState<LoadState<ApiProgramMonthOn>>({ kind: "loading" });

  const load = useCallback(
    async (signal?: AbortSignal) => {
      void readCohortRoster(cohortId, signal)
        .then((data) => { if (!signal?.aborted) setRoster({ kind: "ok", data }); })
        .catch(() => { if (!signal?.aborted) setRoster({ kind: "failed" }); });
      void listCohortMoments(cohortId, signal)
        .then((data) => { if (!signal?.aborted) setTalks({ kind: "ok", data }); })
        .catch(() => { if (!signal?.aborted) setTalks({ kind: "failed" }); });
      void readReadingTotals(cohortId, signal)
        .then((data) => { if (!signal?.aborted) setReadings({ kind: "ok", data }); })
        .catch(() => { if (!signal?.aborted) setReadings({ kind: "failed" }); });
      void readMeetingTotals(cohortId, signal)
        .then((data) => { if (!signal?.aborted) setMeetings({ kind: "ok", data }); })
        .catch(() => { if (!signal?.aborted) setMeetings({ kind: "failed" }); });
      void readProgramMonthOn(cohortId, signal)
        .then((data) => { if (!signal?.aborted) setMonthOn({ kind: "ok", data }); })
        .catch(() => { if (!signal?.aborted) setMonthOn({ kind: "failed" }); });
    },
    [cohortId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setRoster({ kind: "loading" });
    setTalks({ kind: "loading" });
    setReadings({ kind: "loading" });
    setMeetings({ kind: "loading" });
    setMonthOn({ kind: "loading" });
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const anyFailed =
    roster.kind === "failed" ||
    talks.kind === "failed" ||
    readings.kind === "failed" ||
    meetings.kind === "failed" ||
    monthOn.kind === "failed";
  useAgainByItself(anyFailed, () => load());

  const hasTalks = talks.kind === "ok" ? talks.data.length > 0 : true;

  const peopleRows =
    roster.kind === "ok"
      ? [
          { label: say("consoleCountStudents"), value: roster.data.counts.students },
          { label: say("consoleCountConsented"), value: roster.data.counts.consented },
          { label: say("consoleCountPodYes"), value: roster.data.counts.podYes },
          { label: say("consoleCountInPods"), value: roster.data.counts.inPods },
        ]
      : [];

  const publicRows =
    roster.kind === "ok"
      ? [
          { label: say("consoleCountCohortSaves"), value: roster.data.counts.cohortSaves },
          { label: say("consoleCountStudentsWhoPlaced"), value: roster.data.counts.studentsWhoPlaced },
        ]
      : [];

  const savedRows =
    readings.kind === "ok" && hasTalks
      ? (
          [
            ["saves", "consoleCountSaves"],
            ["readSaves", "consoleCountReadSaves"],
            ["days", "consoleCountDays"],
          ] as const
        ).flatMap(([key, label]) =>
          key in readings.data ? [{ label: say(label), value: readings.data[key] }] : [],
        )
      : [];

  const eveningRows =
    readings.kind === "ok"
      ? (
          [
            ["eveningsRead", "consoleCountEveningsRead"],
            ["eveningsSaid", "consoleCountEveningsSaid"],
            ["eveningsTrue", "consoleCountEveningsTrue"],
            ["eveningsPartly", "consoleCountEveningsPartly"],
            ["eveningsNotTrue", "consoleCountEveningsNotTrue"],
          ] as const
        ).flatMap(([key, label]) =>
          key in readings.data ? [{ label: say(label), value: readings.data[key] }] : [],
        )
      : [];

  const hasKeepers = readings.kind === "ok" && (readings.data.keepers ?? 0) > 0;
  const weekRows =
    readings.kind === "ok" && hasKeepers
      ? (
          [
            ["keepers", "consoleCountKeepers"],
            ["read", "consoleCountRead"],
            ["answered", "consoleCountAnswered"],
            ["true", "consoleCountTrue"],
            ["partly", "consoleCountPartly"],
            ["notTrue", "consoleCountNotTrue"],
            ["knew", "consoleCountKnew"],
            ["new", "consoleCountNew"],
          ] as const
        ).flatMap(([key, label]) =>
          key in readings.data ? [{ label: say(label), value: readings.data[key] }] : [],
        )
      : [];

  const meetingRows =
    meetings.kind === "ok"
      ? (
          [
            ["suggested", "consoleCountSuggested"],
            ["answered", "consoleCountMeetingAnswered"],
            ["mutual", "consoleCountMutual"],
            ["people", "consoleCountPeople"],
          ] as const
        ).flatMap(([key, label]) =>
          key in meetings.data ? [{ label: say(label), value: meetings.data[key] }] : [],
        )
      : [];

  /* One that is too small to tell says so: these are read together, and beside how many never opened WAKA. */
  const monthOnRows =
    monthOn.kind === "ok" && monthOn.data.state === "counted"
      ? (
          [
            ["neverOpened", "consoleCountNeverOpened"],
            ["asked", "consoleCountMonthAsked"],
            ["answered", "consoleCountMonthAnswered"],
            ["did", "consoleCountMonthDid"],
            ["still", "consoleCountMonthStill"],
            ["both", "consoleCountMonthBoth"],
          ] as const
        ).map(([key, label]) => ({ label: say(label), value: (monthOn.data as Record<typeof key, number | null>)[key] ?? say("consoleCountHeld") }))
      : [];

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`/cohort-console/c/${cohortId}/numbers`}
    >
      <h1 className="waka-console-title">{say("consoleNumbers")}</h1>

      <NumberGroup
        title={say("consoleGroupPeople")}
        mark="people"
        rows={peopleRows}
        failed={roster.kind === "failed"}
        locale={locale}
      />

      <NumberGroup
        title={say("consoleGroupPublic")}
        mark="public"
        rows={publicRows}
        failed={roster.kind === "failed"}
        locale={locale}
      />

      <NumberGroup
        title={say("consoleGroupSaved")}
        mark="saved"
        rows={savedRows}
        caption={
          readings.kind === "ok"
            ? hasTalks
              ? say("consoleGroupSavedCaption")
              : say("consoleGroupSavedNoTalks")
            : undefined
        }
        failed={readings.kind === "failed"}
        locale={locale}
      />

      <NumberGroup
        title={say("consoleGroupEvenings")}
        mark="evenings"
        rows={eveningRows}
        caption={readings.kind === "ok" ? say("consoleGroupEveningsCaption") : undefined}
        failed={readings.kind === "failed"}
        locale={locale}
      />

      <section className="waka-console-part" data-number-group="week">
        <h2 className="waka-became-what">{say("consoleGroupWeek")}</h2>
        {readings.kind === "failed" ? (
          <p className="waka-cohort-saver" role="status" data-group-failed="week">
            {say("consoleNumbersFailed")}
          </p>
        ) : readings.kind === "ok" ? (
          hasKeepers ? (
            <>
              <dl className="waka-console-counts">
                {weekRows.map((row) => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="waka-cohort-saver" data-group-caption="week">
                {formatMessage(locale, "consoleGroupWeekCaption", { count: readings.data.minSaves })}
              </p>
            </>
          ) : (
            <p className="waka-cohort-saver" data-uncounted>
              {formatMessage(locale, "consoleReadingsUncounted", { count: readings.data.minSaves })}
            </p>
          )
        ) : null}
      </section>

      <NumberGroup
        title={say("consoleMeetings")}
        mark="meetings"
        rows={meetingRows}
        caption={meetings.kind === "ok" && meetingRows.length === 0 ? say("consoleHubMeetingsNone") : undefined}
        failed={meetings.kind === "failed"}
        locale={locale}
      />

      <NumberGroup
        title={say("consoleGroupMonth")}
        mark="month-on"
        rows={monthOnRows}
        caption={monthOn.kind !== "ok" ? undefined : say(monthOn.data.state === "early" ? "consoleGroupMonthEarly" : monthOn.data.state === "too_few" ? "consoleGroupMonthFew" : "consoleGroupMonthCaption")}
        failed={monthOn.kind === "failed"}
        locale={locale}
      />
    </ConsoleFrame>
  );
}
