/**
 * `/cohort-console/c/:groupId/talks` — Read-first schedule list.
 *
 * Zero input fields: talks are grouped by calendar day on the program's clock,
 * and tapping any row opens that single talk's edit + recording page.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAgainByItself } from "../../lib/again-by-itself";
import { listCohortMoments, readGroupingTotals, type ApiCohortMoment } from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { isOn } from "../../lib/week-moment";
import { dateIn, timeIn } from "../../lib/words";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

export function ConsoleTalks({
  cohortId,
  programName,
  timezone,
  locale,
  onBack,
}: {
  cohortId: string;
  programName: string;
  timezone: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [talks, setTalks] = useState<ApiCohortMoment[] | null>(null);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [unread, setUnread] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const rows = (await listCohortMoments(cohortId, signal)).filter((moment) => !moment.removed);
        if (signal?.aborted) return;
        setTalks(rows);
        setUnread(false);
        /* whose each is, when any is for one team, bus or tour; the schedule never waits for it */
        if (rows.some((row) => row.groupingId)) void readGroupingTotals(cohortId, signal).then((found) => { if (!signal?.aborted) setNames(new Map(found.map((one) => [one.id, one.label]))); }, () => undefined);
      } catch {
        if (!signal?.aborted) setUnread(true);
      }
    },
    [cohortId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setTalks(null);
    setUnread(false);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useAgainByItself(unread, () => load());

  const { base } = useConsoleBase(cohortId);
  const now = Date.now();

  const days: Array<{ label: string; items: ApiCohortMoment[] }> = [];
  for (const talk of talks ?? []) {
    const label = dateIn(Date.parse(talk.startsAt), timezone, locale);
    const group = days.find((entry) => entry.label === label);
    if (group) group.items.push(talk);
    else days.push({ label, items: [talk] });
  }

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`${base}/talks`}
    >
      <div className="waka-bc-head">
        <h1 className="waka-console-title">{say("consoleHubTalks")}</h1>
        <div className="waka-bc-acts">
          <Link to={`${base}/talks/new?paste`} className="waka-bc-link-button" data-act="paste-schedule">
            {say("consolePasteTitle")}
          </Link>
          <Link to={`${base}/talks/new`} className="waka-bc-link-button" data-act="add-talk">
            {say("consoleAddTalk")}
          </Link>
        </div>
      </div>
      <p className="waka-cohort-saver">{formatMessage(locale, "consoleTalksZone", { timezone })}</p>

      {unread ? (
        <section className="waka-console-part" data-talks-unread>
          <p className="waka-cohort-saver" role="status">
            {say("worldReadsItself")}
          </p>
        </section>
      ) : talks && talks.length === 0 ? (
        <p className="waka-cohort-saver" data-talks-empty>
          {say("consoleHubTalksNone")}
        </p>
      ) : (
        <div className="waka-console-days" data-schedule>
          {days.map((day) => (
            <section key={day.label} className="waka-console-part" data-talk-day>
              <h2 className="waka-became-what">{day.label}</h2>
              <ul className="waka-week-list">
                {day.items.map((talk) => {
                  const start = timeIn(Date.parse(talk.startsAt), timezone, locale);
                  const end = timeIn(Date.parse(talk.endsAt), timezone, locale);
                  const meta = [
                    formatMessage(locale, "consoleTalkSpan", { start, end }),
                    (talk.groupingId && names.get(talk.groupingId)) || null,
                    talk.speaker?.trim() || null,
                    talk.recording ? say("consoleTalkRecordingBadge") : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={talk.id}>
                      <Link
                        to={`${base}/talks/${talk.id}`}
                        className="waka-cohort-moment"
                        data-talk={talk.id}
                      >
                        <span className="waka-together-row">
                          <span lang={textLang(talk.title)}>{talk.title}</span>
                          {isOn(talk, now) ? (
                            <span className="waka-together-now-label" data-talk-now>
                              <span className="waka-door-dot" aria-hidden="true" />
                              {say("togetherNowLabel")}
                            </span>
                          ) : null}
                        </span>
                        <span className="waka-cohort-when" lang={textLang(meta)}>
                          {meta}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </ConsoleFrame>
  );
}
