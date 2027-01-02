/**
 * WHAT `/admin` SHOWS (goal `admin-console`): the numbers (`AdminOverview`), then
 * the programs and shared lists while they are on, then how WAKA itself is
 * running. Exact counts of groups, never a person.
 */
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";

import type { AnalyticsCount, ApiAdminAnalytics, FailedJobKind, NeedsLookReason } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { SurfaceBoundary } from "../SurfaceBoundary";
import { formatDuration, LatencyWhisker, MeterBar, pctOf, type AdminTone } from "./AdminChartPrimitives";
import { AdminOverview } from "./AdminOverview";
import { CardQuery, type CardQueries } from "./AdminQuery";

const LineResonanceChart = lazy(() => import("./AdminCharts").then((m) => ({ default: m.LineResonanceChart })));

function formatUsd(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function AdminAnalyticsBody({
  data,
  locale,
}: {
  data: ApiAdminAnalytics;
  locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const showCount = (value: AnalyticsCount): string =>
    value === null ? "—" : String(value);

  const formatCountPct = (part: AnalyticsCount, total: AnalyticsCount): JSX.Element => {
    if (part === null) return <>—</>;
    const pct = pctOf(part, total);
    return (
      <>
        {part}
        {pct !== null ? <span className="waka-adm-card-meta"> · {pct}%</span> : null}
      </>
    );
  };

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

  const running = data.running.state === "ok" ? data.running : null;

  const lists = data.sharedLists.state === "ok" ? data.sharedLists : null;
  const programs = data.programs.state === "ok" ? data.programs : null;
  const ask = {
    lists: {
      title: "adminAnalyticsSharedLists", how: "adminHowLists", from: [lists], ran: "adminQueryRanRows",
      asks: [["listMembers", "adminQueryListMembers"], ["listOpens", "broadcastOpeners"], ["listSaves", "broadcastSavers"], ["listDismissals", "adminQueryListDismissals"], ["afterSaving", "adminQueryAfterSaving"]],
    },
    programs: { title: "adminAnalyticsPrograms", how: "adminHowPrograms", from: [programs], ran: "adminQueryRanEach", asks: [["programs", "adminAnalyticsPrograms"]] },
    running: {
      title: "adminAnalyticsRunning", how: "adminHowRunning", from: [running], people: false, live: true,
      asks: [["waiting", "adminAnalyticsWaiting"], ["failed", "adminAnalyticsFailed"], ["hourlyLimit", "adminAnalyticsHourlyLimit"]],
    },
    times: {
      title: "adminAnalyticsLineTime", how: "adminHowTimes", from: [running], live: true,
      asks: [["lineTime", "adminAnalyticsLineTime"], ["replyTime", "adminAnalyticsReplyTime"]],
    },
    signups: { title: "adminAnalyticsSignups", how: "adminHowSignups", from: [running], people: false, live: true, asks: [["signups", "adminAnalyticsSignups"]] },
    spend: { title: "adminAnalyticsNeedSpend", how: "adminHowSpend", from: [running], people: false, live: true, asks: [["spend", "adminAnalyticsNeedSpend"]] },
  } satisfies Record<string, CardQueries>;

  const waitingParts: string[] = [];
  if (running) {
    if (running.waiting.overdue > 0) {
      waitingParts.push(
        formatMessage(locale, "adminAnalyticsWaitingCount", {
          count: running.waiting.overdue,
          age: formatDuration(running.waiting.oldestMs, locale),
        }),
      );
    }
    if (running.waiting.stuck > 0) {
      waitingParts.push(formatMessage(locale, "adminAnalyticsStuckCount", { count: running.waiting.stuck }));
    }
  }
  const hasWaitingIssue = waitingParts.length > 0;
  const waitingText = hasWaitingIssue ? waitingParts.join(" · ") : say("adminAnalyticsNoneLate");

  const latencySummary = (pair: { medianMs: AnalyticsCount; p90Ms: AnalyticsCount }) =>
    pair.medianMs === null || pair.p90Ms === null
      ? say("adminNoDataYet")
      : formatMessage(locale, "adminAnalyticsLatency", {
          median: formatDuration(pair.medianMs, locale),
          p90: formatDuration(pair.p90Ms, locale),
        });

  const signupText =
    !running
      ? ""
      : running.signups.mode === "closed"
        ? say("adminAnalyticsSignupsClosed")
        : running.signups.mode === "limited" && running.signups.limit !== null
          ? formatMessage(locale, "adminAnalyticsSignupsOf", {
              count: showCount(running.signups.busiestHour),
              limit: running.signups.limit,
            })
          : showCount(running.signups.busiestHour);

  const signupPct =
    running && running.signups.mode === "limited" && running.signups.limit && running.signups.busiestHour !== null
      ? Math.round((running.signups.busiestHour / running.signups.limit) * 100)
      : null;

  const needsLookCaption =
    running && running.needsLook.length > 0
      ? formatMessage(locale, "adminAnalyticsNeedsLookLine", {
          reasons: running.needsLook.map(needLabel).join(" · "),
        })
      : null;

  const finishedBadge = formatMessage(locale, "adminBadgeFinished", { from: data.days.from, to: data.days.to });
  const progCell = (value: AnalyticsCount, total: AnalyticsCount, highlightGoal25 = false) => {
    if (value === null) return <span className="waka-adm-card-meta">—</span>;
    const pct = pctOf(value, total);
    const hitGoal = highlightGoal25 && pct !== null && pct >= 25;
    return (
      <div>
        <strong className={hitGoal ? "waka-adm-val--emerald" : undefined}>{value}</strong>
        {pct !== null ? (
          <span className={hitGoal ? "waka-adm-val--emerald" : "waka-adm-card-meta"}> {pct}%</span>
        ) : null}
        {pct !== null ? (
          <div className="waka-adm-mini-bar" aria-hidden="true">
            <div
              className={`waka-adm-mini-fill${pct > 0 ? " waka-adm-mini-fill--emerald" : ""}`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="waka-adm-sections">
      {/* CONDITIONAL TOP ALERT BANNER (ONLY WHEN OPS NEEDS A LOOK) */}
      {needsLookCaption ? (
        <div className="waka-adm-alert" role="status" data-admin-alert>
          <span className="waka-adm-alert-text">
            <i className="waka-adm-dot waka-adm-dot--rose" aria-hidden="true" />
            {needsLookCaption}
          </span>
          <a href="#admin-system-health" className="waka-adm-btn waka-adm-btn--alert">
            {say("adminJumpHealth")}
          </a>
        </div>
      ) : null}

      <AdminOverview data={data} locale={locale} />

      {/* PROGRAMS & SHARED LISTS (WHEN COHORTS ON) */}
      {data.sharedLists.state !== "off" || data.programs.state !== "off" ? (
        <section className="waka-adm-section">
          <header className="waka-adm-section-head">
            <h2 className="waka-adm-section-title">{say("adminSecCohorts")}</h2>
            <span className="waka-adm-fresh">{finishedBadge}</span>
          </header>

          {data.sharedLists.state !== "off" ? (
            <div className="waka-adm-card" data-number-group="shared-lists">
              <div className="waka-adm-card-head">
                <div>
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsSharedLists")}</h3>
                  <p className="waka-adm-sub">{say("adminChartSparkFlow")}</p>
                </div>
                {data.sharedLists.state === "ok" ? (
                  <div className="waka-adm-actions">
                    <span className="waka-adm-pill">
                      {say("adminAnalyticsAfterSavers")}: {showCount(data.sharedLists.afterSaving.savers)}
                    </span>
                    <span className="waka-adm-pill">
                      {say("adminAnalyticsAfterThought")}:{" "}
                      {formatCountPct(data.sharedLists.afterSaving.withThought, data.sharedLists.afterSaving.savers)}
                    </span>
                    <span className="waka-adm-pill">
                      {say("adminAnalyticsAfterSettled")}: {showCount(data.sharedLists.afterSaving.settled)}
                    </span>
                    <span className="waka-adm-pill waka-adm-pill--violet">
                      {say("adminAnalyticsAfterOwn")}:{" "}
                      {formatCountPct(data.sharedLists.afterSaving.ownSaveWithin7Days, data.sharedLists.afterSaving.settled)}
                    </span>
                    <CardQuery locale={locale} {...ask.lists} />
                  </div>
                ) : null}
              </div>

              {data.sharedLists.state === "failed" ? (
                <p className="waka-cohort-saver" role="status" data-group-failed="shared-lists">
                  {say("consoleNumbersFailed")}
                </p>
              ) : data.sharedLists.lists.length === 0 ? (
                <p className="waka-adm-card-meta">{say("adminAnalyticsNoPublishedLists")}</p>
              ) : (
                <div className="waka-adm-grid-2" data-analytics-lists>
                  {data.sharedLists.lists.map((list) => (
                    <article key={list.id} className="waka-adm-well" data-analytics-list={list.id}>
                      <div className="waka-adm-card-head">
                        <strong className="waka-bc-card-title" lang={textLang(list.title)}>
                          {list.title}
                        </strong>
                        <span className="waka-adm-pill waka-adm-pill--violet" lang={textLang(list.programName)}>
                          {list.programName}
                        </span>
                      </div>
                      <p className="waka-adm-card-meta">
                        {formatMessage(locale, "adminAnalyticsListReach", {
                          could: showCount(list.couldOpen),
                          opened: showCount(list.opened),
                          saved: showCount(list.saved),
                        })}
                      </p>
                      <div className="waka-adm-stack-sm">
                        <div className="waka-adm-funnel-row">
                          <span className="waka-adm-kv-label">{say("broadcastOpeners")}</span>
                          <MeterBar valuePct={pctOf(list.opened, list.couldOpen)} tone="blue" />
                          <span className="waka-adm-funnel-val">{formatCountPct(list.opened, list.couldOpen)}</span>
                        </div>
                        <div className="waka-adm-funnel-row">
                          <span className="waka-adm-kv-label">{say("broadcastSavers")}</span>
                          <MeterBar valuePct={pctOf(list.saved, list.couldOpen)} tone="violet" />
                          <span className="waka-adm-funnel-val">{formatCountPct(list.saved, list.couldOpen)}</span>
                        </div>
                      </div>
                      {list.lines.length > 0 ? (
                        <div className="waka-adm-stack-sm">
                          <span className="waka-adm-card-meta">
                            {formatMessage(locale, "adminChartSaversPerLine", { count: list.lines.length })}
                          </span>
                          <SurfaceBoundary surface="line chart">
                            <Suspense fallback={<div className="waka-adm-chart-mini" style={{ minHeight: 80 }} aria-busy="true" />}>
                              <LineResonanceChart lines={list.lines} locale={locale} />
                            </Suspense>
                          </SurfaceBoundary>
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {data.programs.state !== "off" ? (
            <div className="waka-adm-card" data-number-group="programs">
              <div className="waka-adm-card-head">
                <div>
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsPrograms")}</h3>
                  <p className="waka-adm-sub">{say("adminProgramsConsentNote")}</p>
                </div>
                {programs ? <CardQuery locale={locale} {...ask.programs} /> : null}
              </div>
              {data.programs.state === "failed" ? (
                <p className="waka-cohort-saver" role="status" data-group-failed="programs">
                  {say("consoleNumbersFailed")}
                </p>
              ) : data.programs.rows.length === 0 ? (
                <p className="waka-adm-card-meta">{say("adminProgramNone")}</p>
              ) : (
                <div className="waka-adm-table-wrap" data-analytics-programs>
                  <table className="waka-adm-table">
                    <thead>
                      <tr>
                        <th>{say("adminAnalyticsPrograms")}</th>
                        <th>{say("adminAnalyticsProgramJoined")}</th>
                        <th>{say("adminAnalyticsProgramSaved")}</th>
                        <th>{say("adminAnalyticsProgramTrue")}</th>
                        <th>{say("adminAnalyticsProgramMet")}</th>
                        <th>{say("adminAnalyticsProgramKeepTalking")}</th>
                        <th>{say("adminAnalyticsProgramInPod")}</th>
                        <th>
                          {say("adminAnalyticsProgramPodTwice")}
                          <span className="waka-adm-th-sub">{say("adminProgramGoal25")}</span>
                        </th>
                        <th>{say("adminAnalyticsProgramPodMade")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.programs.rows.map((program) => (
                        <tr key={program.id} data-analytics-program={program.id}>
                          <td>
                            {program.runs ? (
                              <Link
                                to={`/admin/c/${program.id}/numbers`}
                                className="waka-analytics-program-link"
                                data-program-numbers-link={program.id}
                              >
                                <strong lang={textLang(program.name)}>{program.name}</strong>
                              </Link>
                            ) : (
                              <strong lang={textLang(program.name)}>{program.name}</strong>
                            )}
                          </td>
                          <td>
                            <strong>{showCount(program.students)}</strong>
                          </td>
                          <td>{progCell(program.figures?.saved ?? null, program.students)}</td>
                          <td>{progCell(program.figures?.readingTrueOrPartly ?? null, program.figures?.answeredReading ?? null)}</td>
                          <td>{progCell(program.figures?.metSomeone ?? null, program.students)}</td>
                          <td>{progCell(program.figures?.bothKeepTalking ?? null, program.figures?.metSomeone ?? null)}</td>
                          <td>{progCell(program.figures?.inPod ?? null, program.students)}</td>
                          <td>{progCell(program.figures?.podMetTwice ?? null, program.students, true)}</td>
                          <td>{progCell(program.figures?.podMadeSomething ?? null, program.students)}</td>
                          <td>
                            <Link to={`/admin/c/${program.id}/people`} className="waka-adm-btn">
                              {say("adminChartManagePeople")}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* SYSTEM HEALTH (LIVE · 24H) */}
      <section className="waka-adm-section" id="admin-system-health" data-number-group="running">
        <header className="waka-adm-section-head">
          <div className="waka-adm-actions">
            <h2 className="waka-adm-section-title">{say("adminSecHealth")}</h2>
            {running ? (
              <span
                className={`waka-adm-pill${running.needsLook.length > 0 ? " waka-adm-pill--rose" : " waka-adm-pill--emerald"}`}
              >
                {running.needsLook.length > 0 ? say("adminNeedsLookShort") : say("adminHealthy")}
              </span>
            ) : null}
          </div>
          <span className="waka-adm-fresh waka-adm-fresh--live">
            <i className="waka-adm-dot waka-adm-dot--emerald" aria-hidden="true" />
            {say("adminBadgeLive")}
          </span>
        </header>

        {data.running.state === "failed" ? (
          <div className="waka-adm-card">
            <h3 className="waka-adm-card-title">{say("adminAnalyticsRunning")}</h3>
            <p className="waka-cohort-saver" role="status" data-group-failed="running">
              {say("consoleNumbersFailed")}
            </p>
          </div>
        ) : running ? (
          <>
            {needsLookCaption ? (
              <p className="waka-adm-inline-alert">{needsLookCaption}</p>
            ) : null}
            <div className="waka-adm-grid-4">
              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsRunning")}</h3>
                  <CardQuery locale={locale} {...ask.running} />
                </div>
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsWaiting")}</span>
                    <span className={`waka-adm-kv-val${hasWaitingIssue ? " waka-adm-val--rose" : " waka-adm-val--emerald"}`}>
                      {waitingText}
                    </span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsFailed")}</span>
                    <span className={`waka-adm-kv-val${running.failed.length > 0 ? " waka-adm-val--rose" : " waka-adm-val--emerald"}`}>
                      {running.failed.length === 0
                        ? say("adminAnalyticsNone")
                        : running.failed
                            .map((item) =>
                              locale === "ko-KR"
                                ? `${kindLabel(item.kind)} ${item.jobs}`
                                : `${item.jobs} ${kindLabel(item.kind)}`,
                            )
                            .join(" · ")}
                    </span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsHourlyLimit")}</span>
                    <span className={`waka-adm-kv-val${(running.atHourlyLimit ?? 0) > 0 ? " waka-adm-val--amber" : ""}`}>
                      {showCount(running.atHourlyLimit)}
                    </span>
                  </div>
                </div>
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsLineTime")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">{say("adminChartMedianP90")}</span>
                    <CardQuery locale={locale} {...ask.times} />
                  </span>
                </div>
                <div className="waka-adm-stack-sm">
                  <LatencyWhisker
                    label={say("adminAnalyticsLineTime")}
                    medianMs={running.answerTime.line.medianMs}
                    p90Ms={running.answerTime.line.p90Ms}
                    summaryText={latencySummary(running.answerTime.line)}
                    locale={locale}
                  />
                  <LatencyWhisker
                    label={say("adminAnalyticsReplyTime")}
                    medianMs={running.answerTime.reply.medianMs}
                    p90Ms={running.answerTime.reply.p90Ms}
                    summaryText={latencySummary(running.answerTime.reply)}
                    locale={locale}
                  />
                </div>
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsSignups")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">
                      {running.signups.limit !== null
                        ? formatMessage(locale, "adminChartSignupCap", { limit: running.signups.limit })
                        : running.signups.mode === "unlimited"
                          ? say("adminSignupsNoCap")
                          : say("adminAnalyticsSignupsClosed")}
                    </span>
                    <CardQuery locale={locale} {...ask.signups} />
                  </span>
                </div>
                <div
                  className={`waka-adm-kpi-num${
                    signupPct !== null && signupPct >= 80 ? " waka-adm-kpi-num--rose" : " waka-adm-kpi-num--blue"
                  }`}
                >
                  {signupText}
                </div>
                {running.signups.mode === "limited" ? (
                  <MeterBar
                    valuePct={signupPct}
                    gatePct={80}
                    tone={signupPct !== null && signupPct >= 80 ? "rose" : "blue"}
                  />
                ) : null}
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminAnalyticsNeedSpend")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">{say("adminChartSpendPace")}</span>
                    <CardQuery locale={locale} {...ask.spend} />
                  </span>
                </div>
                {running.spend.length === 0 ? (
                  <p className="waka-adm-card-meta">{say("adminProgramNone")}</p>
                ) : (
                  <div className="waka-adm-stack-sm">
                    {running.spend.map((item) => {
                      const usd = item.usd ?? 0;
                      const paceUsd = item.paceUsd ?? 0;
                      const usdPct = Math.round((usd / item.ceilingUsd) * 100);
                      const pacePct = Math.round((paceUsd / item.ceilingUsd) * 100);
                      const spendTone: AdminTone = pacePct > 100 ? "rose" : pacePct >= 75 ? "amber" : "emerald";
                      return (
                        <div key={item.groupId} className="waka-adm-spend-item">
                          <div className="waka-adm-kv">
                            <span className="waka-adm-kv-val waka-adm-spend-name" lang={textLang(item.name)}>
                              {item.name}
                            </span>
                            <span className={`waka-adm-card-meta${pacePct > 100 ? " waka-adm-val--rose" : ""}`}>
                              {pacePct}%
                            </span>
                          </div>
                          <span className="waka-adm-card-meta">
                            {formatMessage(locale, "adminAnalyticsSpendValue", {
                              usd: formatUsd(usd),
                              ceiling: formatUsd(item.ceilingUsd),
                              pace: formatUsd(paceUsd),
                            })}
                          </span>
                          <MeterBar valuePct={usdPct} gatePct={Math.min(100, pacePct)} tone={spendTone} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}
