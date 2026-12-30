/**
 * `/admin` and `/admin/analytics` — Desktop-first visual founder dashboard
 * (Recharts + semantic dark-mode Bento layout).
 *
 * Organized into four color-coded narrative sections so every core metric is
 * scannable at a glance with exact aggregate counts (no under-5 hiding, zero PII):
 *   1. Core pulse (finished Seoul days): 4 semantic KPIs + 7-day trend + 4-layer funnel
 *   2. Activation & memory quality (finished Seoul days): 6-day first-day funnel, signed-out guests, save mix, reading quality
 *   3. Programs & shared lists (when cohorts are on): list funnel + per-line resonance + cohort outcomes
 *   4. System health (live 24h): queue status, latency whiskers, signup peak, cohort model spend
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  fetchAdminAnalytics,
  type AnalyticsCount,
  type ApiAdminAnalytics,
  type ApiAdminAnalyticsStatus,
  type FailedJobKind,
  type NeedsLookReason,
} from "../../lib/api/admin-analytics";
import { ApiError } from "../../lib/api/http";
import { fetchReportsWaiting } from "../../lib/api/people-reports";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { Door } from "../Door";
import {
  ADM_DOT_CLASS,
  DailyTrendChart,
  formatDuration,
  LatencyWhisker,
  LineResonanceChart,
  MeterBar,
  pctOf,
  SaveMixChart,
  TruthfulnessBar,
  type AdminTone,
} from "./AdminCharts";
import { CardQuery, type CardQueries } from "./AdminQuery";
import { AdminShell } from "./AdminShell";

function formatUsd(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function daysBefore(isoDay: string, days: number): string {
  const parsed = Date.parse(`${isoDay}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) return isoDay;
  return new Date(parsed - days * 86_400_000).toISOString().slice(0, 10);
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
  const people = data.people.state === "ok" ? data.people : null;
  const memory = data.memory.state === "ok" ? data.memory : null;

  const lists = data.sharedLists.state === "ok" ? data.sharedLists : null;
  const programs = data.programs.state === "ok" ? data.programs : null;
  const ask = {
    users: { title: "adminKpiTotalUsers", how: "adminHowUsers", from: [people], asks: [["accounts", "adminKpiTotalUsers"], ["guests", "adminGuestsTitle"]] },
    active: { title: "adminKpiActiveUsers", how: "adminHowActive", from: [people], asks: [["active", "adminKpiActiveUsers"]] },
    saved: { title: "adminKpiSavedInspirations", how: "adminHowSaved", from: [memory], asks: [["inspirations", "adminKpiSavedInspirations"]] },
    chats: { title: "adminKpiChatTitle", how: "adminHowChats", from: [memory], asks: [["chats", "adminKpiChatTitle"]] },
    trend: {
      title: "adminTrendTitle", how: "adminHowTrend", from: [people],
      asks: [["dailyActive", "adminTrendActive"], ["active", "adminKpiTookPart"], ["dailySaved", "adminTrendInspirations"], ["dailyAccounts", "adminTrendNewAccounts"]],
    },
    layers: { title: "adminLayersTitle", how: "adminHowLayers", from: [memory], asks: [["layers", "adminLayersTitle"], ["mcp", "adminLayerMcp"]] },
    firstDay: { title: "adminChartFirstDayFunnel", how: "adminHowFirstDay", from: [people], asks: [["accounts", "adminChartFirstDayFunnel"]] },
    guests: { title: "adminGuestsTitle", how: "adminHowGuests", from: [people], people: false, asks: [["guests", "adminGuestsTitle"]] },
    ways: {
      title: "adminChartWaysToSave", how: "adminHowWays", from: [memory],
      asks: [["waysToSave", "adminChartWaysToSave"], ["ownSaves", "adminAnalyticsMedianPerPerson"], ["inspirations", "adminAnalyticsFromLists"]],
    },
    truth: {
      title: "adminChartTruthfulness", how: "adminHowTruth", from: [memory],
      asks: [["answers", "adminChartTruthfulness"], ["weekReadings", "adminAnalyticsWeekAnswered"], ["putRight", "adminAnalyticsPutRight"]],
    },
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
  const firstDayTo =
    people?.daily && people.daily.length >= 2
      ? people.daily[people.daily.length - 2]!.day
      : daysBefore(data.days.to, 1);
  const totalUsers: AnalyticsCount = people?.totalAccounts ?? null;
  /* A week that began before openings were written down says how few days it has, and is no share of anybody. */
  const since = people?.activeSince;
  const wholeWeek = since === undefined || (since !== null && since <= data.days.from);
  const wholeMonth = since === undefined || (since !== null && since <= daysBefore(data.days.to, 27));
  const activeSharePct = people && wholeWeek ? pctOf(people.active.week, totalUsers) : null;
  const sinceNote = since ? formatMessage(locale, "adminActiveSince", { day: since }) : say("adminActiveUnrecorded");
  const avgMessagesPerChatter =
    memory?.chats &&
    memory.chats.messagesWeek !== null &&
    memory.chats.peopleWeek !== null &&
    memory.chats.peopleWeek > 0
      ? (memory.chats.messagesWeek / memory.chats.peopleWeek).toFixed(1)
      : "—";

  const weekAnsPct = memory ? pctOf(memory.weekReadings.answered, memory.weekReadings.given) : null;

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

      {/* SECTION 1: CORE PULSE (4 COLOR-CODED SINGLE-CONCEPT KPIS + 7-DAY ACTIVITY + 4-LAYER MEMORY) */}
      <section className="waka-adm-section">
        <header className="waka-adm-section-head">
          <h2 className="waka-adm-section-title">{say("adminSecPulse")}</h2>
          <span className="waka-adm-fresh">{finishedBadge}</span>
        </header>

        {people || memory ? (
          <div className="waka-adm-grid-4" data-core-kpis>
            <article className="waka-adm-card waka-adm-card--blue">
              <div className="waka-adm-card-head">
                <h3 className="waka-adm-card-title">
                  <i className="waka-adm-dot waka-adm-dot--blue" aria-hidden="true" />
                  {say("adminKpiTotalUsers")}
                </h3>
                <span className="waka-adm-card-aside">
                  <span className="waka-adm-card-meta">{say("adminKpiAllTime")}</span>
                  <CardQuery locale={locale} {...ask.users} />
                </span>
              </div>
              <div className="waka-adm-kpi-num waka-adm-kpi-num--blue">
                {!people ? "—" : people.totalAccounts !== undefined ? showCount(people.totalAccounts) : "—"}
              </div>
              {people ? (
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsNewWeek")}</span>
                    <span className="waka-adm-kv-val">{showCount(people.newAccounts.week)}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsNewYesterday")}</span>
                    <span className="waka-adm-kv-val">{showCount(people.newAccounts.yesterday)}</span>
                  </div>
                  {people.guests ? (
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminKpiGuestsLive")}</span>
                      <span className="waka-adm-kv-val waka-adm-val--cyan">{showCount(people.guests.live)}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </article>

            <article className="waka-adm-card waka-adm-card--emerald">
              <div className="waka-adm-card-head">
                <h3 className="waka-adm-card-title">
                  <i className="waka-adm-dot waka-adm-dot--emerald" aria-hidden="true" />
                  {say("adminKpiActiveUsers")}
                </h3>
                <span className="waka-adm-card-aside">
                  <span className="waka-adm-card-meta">{say("adminKpiThisWeek")}</span>
                  <CardQuery locale={locale} {...ask.active} />
                </span>
              </div>
              <div className="waka-adm-kpi-row">
                <span className="waka-adm-kpi-num waka-adm-kpi-num--emerald">
                  {people ? showCount(people.active.week) : "—"}
                </span>
                {activeSharePct !== null && totalUsers !== null && totalUsers > 0 ? (
                  <span className="waka-adm-pill waka-adm-pill--emerald">
                    {formatMessage(locale, "adminKpiOfUsers", { pct: activeSharePct })}
                  </span>
                ) : null}
              </div>
              {people ? (
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsActiveYesterday")}</span>
                    <span className="waka-adm-kv-val">{showCount(people.active.yesterday)}</span>
                  </div>
                  {people.active.month !== undefined ? (
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminKpiActiveMonth")}</span>
                      <span className="waka-adm-kv-val">{showCount(people.active.month)}</span>
                    </div>
                  ) : null}
                  {people.returningWeek !== undefined ? (
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminKpiReturningWeek")}</span>
                      <span className="waka-adm-kv-val">{showCount(people.returningWeek)}</span>
                    </div>
                  ) : null}
                  {people.tookPart ? (
                    <div className="waka-adm-kv" data-took-part>
                      <span className="waka-adm-kv-label">{say("adminKpiTookPart")}</span>
                      <span className="waka-adm-kv-val">{showCount(people.tookPart.week)}</span>
                    </div>
                  ) : null}
                  {!wholeMonth ? <p className="waka-adm-card-meta" data-active-since>{sinceNote}</p> : null}
                </div>
              ) : null}
            </article>

            <article className="waka-adm-card waka-adm-card--amber">
              <div className="waka-adm-card-head">
                <h3 className="waka-adm-card-title">
                  <i className="waka-adm-dot waka-adm-dot--amber" aria-hidden="true" />
                  {say("adminKpiSavedInspirations")}
                </h3>
                <span className="waka-adm-card-aside">
                  <span className="waka-adm-card-meta">{say("adminKpiAllTime")}</span>
                  <CardQuery locale={locale} {...ask.saved} />
                </span>
              </div>
              <div className="waka-adm-kpi-num waka-adm-kpi-num--amber">
                {!memory ? "—" : memory.inspirations ? showCount(memory.inspirations.total) : "—"}
              </div>
              {memory?.inspirations ? (
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiThisWeek")}</span>
                    <span className="waka-adm-kv-val">{showCount(memory.inspirations.week)}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiYesterday")}</span>
                    <span className="waka-adm-kv-val">{showCount(memory.inspirations.yesterday)}</span>
                  </div>
                  <p className="waka-adm-card-meta">
                    {formatMessage(locale, "adminKpiOwnVsLists", {
                      own: showCount(memory.inspirations.ownWeek),
                      lists: showCount(memory.inspirations.fromListsWeek),
                    })}
                  </p>
                </div>
              ) : null}
            </article>

            <article className="waka-adm-card waka-adm-card--violet">
              <div className="waka-adm-card-head">
                <h3 className="waka-adm-card-title">
                  <i className="waka-adm-dot waka-adm-dot--violet" aria-hidden="true" />
                  {say("adminKpiChatTitle")}
                </h3>
                <span className="waka-adm-card-aside">
                  <span className="waka-adm-card-meta">{say("adminKpiThisWeek")}</span>
                  <CardQuery locale={locale} {...ask.chats} />
                </span>
              </div>
              <div className="waka-adm-kpi-row">
                <span className="waka-adm-kpi-num waka-adm-kpi-num--violet">
                  {!memory ? "—" : memory.chats ? showCount(memory.chats.messagesWeek) : "—"}
                </span>
                {memory?.chats && memory.chats.messagesWeek !== null ? (
                  <span className="waka-adm-kpi-unit">{say("adminKpiMessagesUnit")}</span>
                ) : null}
              </div>
              {memory?.chats ? (
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiChattersWeek")}</span>
                    <span className="waka-adm-kv-val">{showCount(memory.chats.peopleWeek)}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiAvgPerChatter")}</span>
                    <span className="waka-adm-kv-val">{avgMessagesPerChatter}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiTotalMessages")}</span>
                    <span className="waka-adm-kv-val">{showCount(memory.chats.totalMessages)}</span>
                  </div>
                </div>
              ) : null}
            </article>
          </div>
        ) : null}

        {(people?.daily && people.daily.length > 0) || memory?.layers ? (
          <div className="waka-adm-grid-2">
            {people?.daily && people.daily.length > 0 ? (
              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminTrendTitle")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">
                      {data.days.from} → {data.days.to}
                    </span>
                    <CardQuery locale={locale} {...ask.trend} />
                  </span>
                </div>
                <DailyTrendChart points={people.daily} locale={locale} />
                {!wholeWeek ? <p className="waka-adm-card-meta">{sinceNote}</p> : null}
              </article>
            ) : null}

            {memory?.layers ? (
              <article className="waka-adm-card" data-memory-layers>
                <div className="waka-adm-card-head">
                  <div>
                    <h3 className="waka-adm-card-title">{say("adminLayersTitle")}</h3>
                    <p className="waka-adm-sub">{say("adminLayersSub")}</p>
                  </div>
                  <CardQuery locale={locale} {...ask.layers} />
                </div>
                {(() => {
                  const denom = people?.totalAccounts ?? memory.layers.peopleWithInspirations;
                  const coreLayers: Array<{
                    key: string;
                    label: string;
                    count: AnalyticsCount;
                    tone: AdminTone;
                    artifact?: string;
                  }> = [
                    {
                      key: "l1",
                      label: say("adminLayer1"),
                      count: memory.layers.peopleWithInspirations,
                      tone: "amber",
                    },
                    {
                      key: "l2",
                      label: say("adminLayer2"),
                      count: memory.layers.peopleWithSignals,
                      tone: "blue",
                      artifact:
                        memory.layers.activeSignals !== null
                          ? formatMessage(locale, "adminLayerArtifactsSignals", { count: memory.layers.activeSignals })
                          : undefined,
                    },
                    {
                      key: "l3",
                      label: say("adminLayer3"),
                      count: memory.layers.peopleWithTopOfMind,
                      tone: "violet",
                    },
                    {
                      key: "l4",
                      label: say("adminLayer4"),
                      count: memory.layers.peopleWithPrinciples,
                      tone: "emerald",
                      artifact:
                        memory.layers.heldPrinciples !== null
                          ? formatMessage(locale, "adminLayerArtifactsPrinciples", { count: memory.layers.heldPrinciples })
                          : undefined,
                    },
                  ];
                  const renderLayerRow = (row: {
                    key: string;
                    label: string;
                    count: AnalyticsCount;
                    tone: AdminTone;
                    artifact?: string;
                  }) => {
                    const share = pctOf(row.count, denom);
                    return (
                      <div key={row.key} className="waka-adm-layer-row">
                        <span className="waka-adm-kv-label">
                          <i className={`waka-adm-dot ${ADM_DOT_CLASS[row.tone]}`} aria-hidden="true" />
                          {row.label}
                        </span>
                        <MeterBar valuePct={share} tone={row.tone} />
                        <span className="waka-adm-funnel-val">
                          {row.count === null ? (
                            "—"
                          ) : (
                            <>
                              {row.count}
                              {share !== null ? <span className="waka-adm-card-meta"> ({share}%)</span> : null}
                            </>
                          )}
                          {row.artifact ? <span className="waka-adm-card-meta"> · {row.artifact}</span> : null}
                        </span>
                      </div>
                    );
                  };
                  return (
                    <div className="waka-adm-stack-sm">
                      {coreLayers.map(renderLayerRow)}
                      {memory.mcp ? (
                        <>
                          <div className="waka-adm-divider" aria-hidden="true" />
                          {renderLayerRow({
                            key: "mcp",
                            label: say("adminLayerMcp"),
                            count: memory.mcp.peopleMonth,
                            tone: "cyan",
                            artifact:
                              memory.mcp.readsMonth !== null
                                ? formatMessage(locale, "adminLayerArtifactsMcp", { count: memory.mcp.readsMonth })
                                : undefined,
                          })}
                        </>
                      ) : null}
                    </div>
                  );
                })()}
              </article>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* SECTION 2: ACTIVATION & MEMORY QUALITY */}
      <section className="waka-adm-section">
        <header className="waka-adm-section-head">
          <h2 className="waka-adm-section-title">{say("adminSecActivation")}</h2>
          <span className="waka-adm-fresh">{finishedBadge}</span>
        </header>

        <div data-number-group="people">
          {data.people.state === "failed" ? (
            <div className="waka-adm-card">
              <h3 className="waka-adm-card-title">{say("adminAnalyticsPeople")}</h3>
              <p className="waka-cohort-saver" role="status" data-group-failed="people">
                {say("consoleNumbersFailed")}
              </p>
            </div>
          ) : people ? (
            <div className="waka-adm-grid-2">
              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminChartFirstDayFunnel")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">
                      {formatMessage(locale, "adminFirstDayRange", { from: data.days.from, to: firstDayTo })}
                    </span>
                    <CardQuery locale={locale} {...ask.firstDay} />
                  </span>
                </div>
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-funnel-row">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsNewEarlier")}</span>
                    <MeterBar
                      valuePct={people.newAccounts.earlier !== null && people.newAccounts.earlier > 0 ? 100 : 0}
                      tone="blue"
                      tall
                    />
                    <span className="waka-adm-funnel-val">{showCount(people.newAccounts.earlier)}</span>
                  </div>
                  <div className="waka-adm-funnel-row">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsFirstDaySaved")}</span>
                    <MeterBar valuePct={pctOf(people.firstDay.saved, people.newAccounts.earlier)} tone="amber" tall />
                    <span className="waka-adm-funnel-val">
                      {formatCountPct(people.firstDay.saved, people.newAccounts.earlier)}
                    </span>
                  </div>
                  <div className="waka-adm-funnel-row">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsFirstDayLine")}</span>
                    <MeterBar valuePct={pctOf(people.firstDay.gotLine, people.newAccounts.earlier)} tone="emerald" tall />
                    <span className="waka-adm-funnel-val">
                      {formatCountPct(people.firstDay.gotLine, people.newAccounts.earlier)}
                    </span>
                  </div>
                </div>
              </article>

              {people.guests ? (
                <article className="waka-adm-card waka-adm-card--cyan" data-guest-metrics>
                  <div className="waka-adm-card-head">
                    <h3 className="waka-adm-card-title">
                      <i className="waka-adm-dot waka-adm-dot--cyan" aria-hidden="true" />
                      {say("adminGuestsTitle")}
                    </h3>
                    <span className="waka-adm-card-aside">
                      <span className="waka-adm-card-meta">{say("adminGuestsLiveBadge")}</span>
                      <CardQuery locale={locale} {...ask.guests} />
                    </span>
                  </div>
                  <div className="waka-adm-kpi-row">
                    <span className="waka-adm-kpi-num waka-adm-kpi-num--cyan">{showCount(people.guests.live)}</span>
                    {people.guests.live !== null ? (
                      <span className="waka-adm-kpi-unit">{say("adminGuestsUnit")}</span>
                    ) : null}
                  </div>
                  <div className="waka-adm-stack-sm">
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminGuestsWithSaves")}</span>
                      <span className="waka-adm-kv-val">
                        {formatCountPct(people.guests.withSaves, people.guests.live)}
                      </span>
                    </div>
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminGuestsTotalSaves")}</span>
                      <span className="waka-adm-kv-val">{showCount(people.guests.saves)}</span>
                    </div>
                    <div className="waka-adm-kv">
                      <span className="waka-adm-kv-label">{say("adminGuestsStartedYesterday")}</span>
                      <span className="waka-adm-kv-val">{showCount(people.guests.startedYesterday)}</span>
                    </div>
                    <MeterBar valuePct={pctOf(people.guests.withSaves, people.guests.live)} tone="cyan" />
                  </div>
                </article>
              ) : null}
            </div>
          ) : null}
        </div>

        <div data-number-group="memory">
          {data.memory.state === "failed" ? (
            <div className="waka-adm-card">
              <h3 className="waka-adm-card-title">{say("adminAnalyticsMemory")}</h3>
              <p className="waka-cohort-saver" role="status" data-group-failed="memory">
                {say("consoleNumbersFailed")}
              </p>
            </div>
          ) : memory ? (
            <div className="waka-adm-grid-2">
              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminChartWaysToSave")}</h3>
                  <div className="waka-adm-actions">
                    <span className="waka-adm-pill waka-adm-pill--amber">
                      {say("adminAnalyticsOwnSavers")}: {showCount(memory.savers)}
                    </span>
                    <span className="waka-adm-pill">
                      {say("adminAnalyticsMedianPerPerson")}: {showCount(memory.medianPerSaver)}
                    </span>
                    <CardQuery locale={locale} {...ask.ways} />
                  </div>
                </div>
                <SaveMixChart
                  locale={locale}
                  items={[
                    { key: "words", label: say("adminAnalyticsWayWords"), value: memory.waysToSave.words },
                    { key: "photo", label: say("adminAnalyticsWayPhoto"), value: memory.waysToSave.photo },
                    { key: "link", label: say("adminAnalyticsWayLink"), value: memory.waysToSave.link },
                    { key: "voice", label: say("adminAnalyticsWayVoice"), value: memory.waysToSave.voice },
                    { key: "chat", label: say("adminAnalyticsWayChat"), value: memory.waysToSave.chat },
                    { key: "file", label: say("adminAnalyticsWayFile"), value: memory.waysToSave.file },
                    { key: "lists", label: say("adminAnalyticsFromLists"), value: memory.fromSharedLists, fromList: true },
                  ]}
                />
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h3 className="waka-adm-card-title">{say("adminChartTruthfulness")}</h3>
                  <span className="waka-adm-card-aside">
                    <span className="waka-adm-card-meta">{say("adminKpiThisWeek")}</span>
                    <CardQuery locale={locale} {...ask.truth} />
                  </span>
                </div>
                <TruthfulnessBar
                  trueCount={memory.answers.true}
                  partlyCount={memory.answers.partly}
                  notTrueCount={memory.answers.notTrue}
                  locale={locale}
                />
                <div className="waka-adm-well">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">
                      {say("adminAnalyticsWeekAnswered")} / {say("adminAnalyticsWeekGiven")}
                    </span>
                    <span className="waka-adm-kv-val">
                      {showCount(memory.weekReadings.answered)} / {showCount(memory.weekReadings.given)}
                      {weekAnsPct !== null && memory.weekReadings.given !== null && memory.weekReadings.given > 0 ? (
                        <span className="waka-adm-card-meta"> ({weekAnsPct}%)</span>
                      ) : null}
                    </span>
                  </div>
                  <MeterBar
                    valuePct={weekAnsPct}
                    gatePct={60}
                    gateLabel={say("adminChartGate60")}
                    tone={weekAnsPct !== null && weekAnsPct >= 60 ? "emerald" : "blue"}
                  />
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsPutRight")}</span>
                    <span className="waka-adm-pill waka-adm-pill--violet">{showCount(memory.putRight)}</span>
                  </div>
                </div>
              </article>
            </div>
          ) : null}
        </div>
      </section>

      {/* SECTION 3: PROGRAMS & SHARED LISTS (WHEN COHORTS ON) */}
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
                          <LineResonanceChart lines={list.lines} locale={locale} />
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

      {/* SECTION 4: SYSTEM HEALTH (LIVE · 24H) */}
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

export function AdminAnalytics({
  locale,
}: {
  locale: SupportedLocale;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [data, setData] = useState<ApiAdminAnalytics | null>(null);
  const [reports, setReports] = useState<{ waiting: boolean; late: boolean; unreadable: boolean } | null>(null);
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
    void fetchReportsWaiting(controller.signal).then((found) => {
      if (!controller.signal.aborted) setReports(found);
    }, () => undefined);
    return () => controller.abort();
  }, [attempt]);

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

  const cohortsOn = data ? data.programs.state !== "off" : undefined;
  const derivedStatus: ApiAdminAnalyticsStatus | null = data
    ? { asOf: data.asOf, cohorts: data.programs.state !== "off", running: data.running }
    : null;

  return (
    <AdminShell
      locale={locale}
      activeNav="overview"
      status={derivedStatus}
      cohortsOn={cohortsOn}
      reports={reports}
      dataAttr={{ "data-admin-analytics": true }}
    >
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminNavOverview")}</h1>
          <p className="waka-adm-sub">{say("adminDoorAnalyticsHint")}</p>
        </div>
        {data ? (
          <span className="waka-adm-fresh-pill" data-analytics-window>
            {formatMessage(locale, "adminAnalyticsWindow", { from: data.days.from, to: data.days.to })}
          </span>
        ) : null}
      </div>

      {phase === "unread" ? (
        <div className="waka-adm-card">
          <p className="waka-cohort-saver" role="status">
            {say("notReached")}
          </p>
          <button type="button" className="waka-adm-btn" onClick={() => setAttempt((n) => n + 1)}>
            {say("worldRetry")}
          </button>
        </div>
      ) : data ? (
        <AdminAnalyticsBody data={data} locale={locale} />
      ) : (
        <div className="waka-adm-card" role="status">
          <p className="waka-cohort-saver">{say("worldStillTrying")}</p>
        </div>
      )}
    </AdminShell>
  );
}
