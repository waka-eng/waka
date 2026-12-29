/**
 * `/admin/analytics` — Privacy-safe founder analytics (goal `admin-console`).
 *
 * One calm column in contract order (Running, People, Memory, Shared lists,
 * Programs) with no charts, filters, or date pickers. Every suppressed count
 * (`null`) prints `"Held back"` / `"비공개"`, never `0`, with one quiet line
 * explaining the 5-person floor and complement rule. Each section fails
 * independently without blanking the rest of the page.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  fetchAdminAnalytics,
  type AnalyticsCount,
  type ApiAdminAnalytics,
  type FailedJobKind,
  type NeedsLookReason,
} from "../../lib/api/admin-analytics";
import { ApiError } from "../../lib/api/http";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { Door } from "../Door";
import { NumberGroup, type NumberGroupRow } from "../NumberGroup";
import { SurfaceHeader } from "../SurfaceHeader";

function formatDuration(ms: number, locale: SupportedLocale): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return locale === "ko-KR" ? `${sec}초` : `${sec} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return locale === "ko-KR" ? `${min}분` : `${min} min`;
  const hr = Math.round(min / 60);
  return locale === "ko-KR" ? `${hr}시간` : `${hr} hr`;
}

function formatUsd(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function AdminAnalytics({
  locale,
  onBack,
}: {
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [data, setData] = useState<ApiAdminAnalytics | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminAnalytics(controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setData(found);
        setPhase("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          setPhase("closed");
        } else {
          setPhase("unread");
        }
      });
    return () => controller.abort();
  }, [attempt]);

  const showCount = (value: AnalyticsCount): string =>
    value === null ? say("broadcastHeldBack") : String(value);

  const kindLabel = (kind: FailedJobKind): string => {
    if (kind === "reading") return say("adminAnalyticsKindReading");
    if (kind === "replies") return say("adminAnalyticsKindReplies");
    if (kind === "lines") return say("adminAnalyticsKindLines");
    if (kind === "pictures") return say("adminAnalyticsKindPictures");
    return say("adminAnalyticsKindOther");
  };

  const needLabel = (reason: NeedsLookReason): string => {
    if (reason === "waiting") return say("adminAnalyticsNeedWaiting");
    if (reason === "failed") return say("adminAnalyticsNeedFailed");
    if (reason === "signups") return say("adminAnalyticsNeedSignups");
    return say("adminAnalyticsNeedSpend");
  };

  if (phase === "closed") {
    return (
      <Door
        lang={locale === "ko-KR" ? "ko" : "en"}
        say={{ key: "admin-closed", line: say("adminHubClosed") }}
        act={
          <Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">
            {say("cohortJoinContinue")}
          </Link>
        }
      />
    );
  }

  if (phase === "unread") {
    return (
      <main className="waka-page waka-console" data-admin-analytics data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/analytics" />
        <h1 className="waka-console-title">{say("adminAnalyticsTitle")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  const runningRows: NumberGroupRow[] =
    data?.running.state === "ok"
      ? (() => {
          const r = data.running;
          const waitingParts: string[] = [];
          if (r.waiting.overdue > 0) {
            waitingParts.push(
              formatMessage(locale, "adminAnalyticsWaitingCount", {
                count: r.waiting.overdue,
                age: formatDuration(r.waiting.oldestMs, locale),
              }),
            );
          }
          if (r.waiting.stuck > 0) {
            waitingParts.push(formatMessage(locale, "adminAnalyticsStuckCount", { count: r.waiting.stuck }));
          }
          const waitingText = waitingParts.length > 0 ? waitingParts.join(" · ") : say("adminAnalyticsNoneLate");

          const failedText =
            r.failed.length === 0
              ? say("adminAnalyticsNone")
              : r.failed.map((item) => `${item.jobs} ${kindLabel(item.kind)}`).join(" · ");

          const latencyText = (pair: { medianMs: AnalyticsCount; p90Ms: AnalyticsCount }) =>
            pair.medianMs === null || pair.p90Ms === null
              ? say("broadcastHeldBack")
              : formatMessage(locale, "adminAnalyticsLatency", {
                  median: formatDuration(pair.medianMs, locale),
                  p90: formatDuration(pair.p90Ms, locale),
                });

          const signupText =
            r.signups.mode === "closed"
              ? say("adminAnalyticsSignupsClosed")
              : r.signups.mode === "limited" && r.signups.limit !== null
                ? formatMessage(locale, "adminAnalyticsSignupsOf", {
                    count: showCount(r.signups.busiestHour),
                    limit: r.signups.limit,
                  })
                : showCount(r.signups.busiestHour);

          return [
            { label: say("adminAnalyticsWaiting"), value: waitingText },
            { label: say("adminAnalyticsFailed"), value: failedText },
            { label: say("adminAnalyticsLineTime"), value: latencyText(r.answerTime.line) },
            { label: say("adminAnalyticsReplyTime"), value: latencyText(r.answerTime.reply) },
            { label: say("adminAnalyticsHourlyLimit"), value: showCount(r.atHourlyLimit) },
            { label: say("adminAnalyticsSignups"), value: signupText },
            ...r.spend.map((item) => ({
              key: `spend-${item.groupId}`,
              label: formatMessage(locale, "adminAnalyticsSpend", { name: item.name }),
              value:
                item.usd === null || item.paceUsd === null
                  ? say("broadcastHeldBack")
                  : formatMessage(locale, "adminAnalyticsSpendValue", {
                      usd: formatUsd(item.usd),
                      ceiling: formatUsd(item.ceilingUsd),
                      pace: formatUsd(item.paceUsd),
                    }),
            })),
          ];
        })()
      : [];

  const peopleRows: NumberGroupRow[] =
    data?.people.state === "ok"
      ? [
          { label: say("adminAnalyticsNewYesterday"), value: showCount(data.people.newAccounts.yesterday) },
          { label: say("adminAnalyticsNewEarlier"), value: showCount(data.people.newAccounts.earlier) },
          { label: say("adminAnalyticsNewWeek"), value: showCount(data.people.newAccounts.week) },
          { label: say("adminAnalyticsFirstDaySaved"), value: showCount(data.people.firstDay.saved) },
          { label: say("adminAnalyticsFirstDayLine"), value: showCount(data.people.firstDay.gotLine) },
          { label: say("adminAnalyticsActiveYesterday"), value: showCount(data.people.active.yesterday) },
          { label: say("adminAnalyticsActiveWeek"), value: showCount(data.people.active.week) },
        ]
      : [];

  const memoryRows: NumberGroupRow[] =
    data?.memory.state === "ok"
      ? [
          { label: say("adminAnalyticsOwnSavers"), value: showCount(data.memory.savers) },
          { label: say("adminAnalyticsMedianPerPerson"), value: showCount(data.memory.medianPerSaver) },
          { label: say("adminAnalyticsWayWords"), value: showCount(data.memory.waysToSave.words) },
          { label: say("adminAnalyticsWayLink"), value: showCount(data.memory.waysToSave.link) },
          { label: say("adminAnalyticsWayPhoto"), value: showCount(data.memory.waysToSave.photo) },
          { label: say("adminAnalyticsWayVoice"), value: showCount(data.memory.waysToSave.voice) },
          { label: say("adminAnalyticsWayFile"), value: showCount(data.memory.waysToSave.file) },
          { label: say("adminAnalyticsWayChat"), value: showCount(data.memory.waysToSave.chat) },
          { label: say("adminAnalyticsFromLists"), value: showCount(data.memory.fromSharedLists) },
          { label: say("adminAnalyticsTrue"), value: showCount(data.memory.answers.true) },
          { label: say("adminAnalyticsPartly"), value: showCount(data.memory.answers.partly) },
          { label: say("adminAnalyticsNotTrue"), value: showCount(data.memory.answers.notTrue) },
          { label: say("adminAnalyticsWeekGiven"), value: showCount(data.memory.weekReadings.given) },
          { label: say("adminAnalyticsWeekAnswered"), value: showCount(data.memory.weekReadings.answered) },
          { label: say("adminAnalyticsPutRight"), value: showCount(data.memory.putRight) },
        ]
      : [];

  const afterSavingRows: NumberGroupRow[] =
    data?.sharedLists.state === "ok"
      ? [
          { label: say("adminAnalyticsAfterSavers"), value: showCount(data.sharedLists.afterSaving.savers) },
          { label: say("adminAnalyticsAfterThought"), value: showCount(data.sharedLists.afterSaving.withThought) },
          { label: say("adminAnalyticsAfterSettled"), value: showCount(data.sharedLists.afterSaving.settled) },
          { label: say("adminAnalyticsAfterOwn"), value: showCount(data.sharedLists.afterSaving.ownSaveWithin7Days) },
        ]
      : [];

  const needsLookCaption =
    data?.running.state === "ok" && data.running.needsLook.length > 0
      ? formatMessage(locale, "adminAnalyticsNeedsLookLine", {
          reasons: data.running.needsLook.map(needLabel).join(" · "),
        })
      : undefined;

  return (
    <main className="waka-page waka-console" data-admin-analytics data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/analytics" />
      <h1 className="waka-console-title">{say("adminAnalyticsTitle")}</h1>
      {data ? (
        <p className="waka-cohort-saver" data-analytics-held-note>
          {say("adminAnalyticsHeldBackNote")}
        </p>
      ) : null}

      {data ? (
        <>
          <NumberGroup
            title={say("adminAnalyticsRunning")}
            mark="running"
            rows={runningRows}
            caption={needsLookCaption}
            failed={data.running.state === "failed"}
            locale={locale}
          />

          <NumberGroup
            title={say("adminAnalyticsPeople")}
            mark="people"
            rows={peopleRows}
            caption={formatMessage(locale, "adminAnalyticsWindow", { from: data.days.from, to: data.days.to })}
            failed={data.people.state === "failed"}
            locale={locale}
          />

          <NumberGroup
            title={say("adminAnalyticsMemory")}
            mark="memory"
            rows={memoryRows}
            caption={say("adminAnalyticsAnswersBar")}
            failed={data.memory.state === "failed"}
            locale={locale}
          />

          {data.sharedLists.state !== "off" ? (
            <NumberGroup
              title={say("adminAnalyticsSharedLists")}
              mark="shared-lists"
              rows={afterSavingRows}
              failed={data.sharedLists.state === "failed"}
              locale={locale}
            >
              {data.sharedLists.state === "ok" ? (
                data.sharedLists.lists.length === 0 ? (
                  <p className="waka-cohort-saver">{say("adminAnalyticsNoPublishedLists")}</p>
                ) : (
                  <ul className="waka-week-list" data-analytics-lists>
                    {data.sharedLists.lists.map((list) => (
                      <li key={list.id} className="waka-bc-card" data-analytics-list={list.id}>
                        <strong className="waka-bc-card-title" lang={textLang(list.title)}>
                          {list.title}
                        </strong>
                        <span className="waka-cohort-saver" lang={textLang(list.programName)}>
                          {list.programName}
                        </span>
                        <p className="waka-bc-counts">
                          {formatMessage(locale, "adminAnalyticsListReach", {
                            could: showCount(list.couldOpen),
                            opened: showCount(list.opened),
                            saved: showCount(list.saved),
                          })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </NumberGroup>
          ) : null}

          {data.programs.state !== "off" ? (
            <section className="waka-console-part" data-number-group="programs">
              <h2 className="waka-became-what">{say("adminAnalyticsPrograms")}</h2>
              {data.programs.state === "failed" ? (
                <p className="waka-cohort-saver" role="status" data-group-failed="programs">
                  {say("consoleNumbersFailed")}
                </p>
              ) : data.programs.rows.length === 0 ? (
                <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
              ) : (
                <div className="waka-analytics-programs" data-analytics-programs>
                  {data.programs.rows.map((program) => {
                    const header = (
                      <div className="waka-bc-head">
                        <strong className="waka-bc-card-title" lang={textLang(program.name)}>
                          {program.name}
                        </strong>
                        <span className="waka-cohort-saver">
                          {say("adminAnalyticsProgramJoined")}: {showCount(program.students)}
                        </span>
                      </div>
                    );
                    return (
                      <article key={program.id} className="waka-bc-card" data-analytics-program={program.id}>
                        {program.runs ? (
                          <Link
                            to={`/cohort-console/c/${program.id}/numbers`}
                            className="waka-analytics-program-link"
                            data-program-numbers-link={program.id}
                          >
                            {header}
                          </Link>
                        ) : (
                          header
                        )}
                        {program.belowFloor || !program.figures ? (
                          <p className="waka-cohort-saver">{say("adminAnalyticsBelowFloor")}</p>
                        ) : (
                          <dl className="waka-console-counts">
                            <div>
                              <dt>{say("adminAnalyticsProgramSaved")}</dt>
                              <dd>{showCount(program.figures.saved)}</dd>
                            </div>
                            <div>
                              <dt>{say("adminAnalyticsProgramTrue")}</dt>
                              <dd>{showCount(program.figures.readingTrueOrPartly)}</dd>
                            </div>
                            <div>
                              <dt>{say("adminAnalyticsProgramMet")}</dt>
                              <dd>{showCount(program.figures.metSomeone)}</dd>
                            </div>
                            <div>
                              <dt>{say("adminAnalyticsProgramKeepTalking")}</dt>
                              <dd>{showCount(program.figures.bothKeepTalking)}</dd>
                            </div>
                            <div>
                              <dt>{say("adminAnalyticsProgramInPod")}</dt>
                              <dd>{showCount(program.figures.inPod)}</dd>
                            </div>
                            <div>
                              <dt>
                                {say("adminAnalyticsProgramPodTwice")}
                                <span className="waka-analytics-bar"> · {say("adminAnalyticsProgramPodBar")}</span>
                              </dt>
                              <dd>{showCount(program.figures.podMetTwice)}</dd>
                            </div>
                            <div>
                              <dt>{say("adminAnalyticsProgramPodMade")}</dt>
                              <dd>{showCount(program.figures.podMadeSomething)}</dd>
                            </div>
                          </dl>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
