/**
 * `/admin` and `/admin/analytics` — Desktop-first visual privacy-safe founder
 * dashboard (Recharts + Moonlight Bento layout).
 *
 * Zero personal data, zero date pickers/filters, strict 5-person privacy floor
 * with complement suppression (`null` renders hatched bars + `"Held back"` /
 * `"비공개"`, never `0`), and independent per-section fault isolation.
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
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { Door } from "../Door";
import {
  DailyTrendChart,
  formatDuration,
  HeldPill,
  LatencyWhisker,
  LineResonanceChart,
  MeterBar,
  pctOf,
  SaveMixChart,
  TruthfulnessBar,
} from "./AdminCharts";
import { AdminShell } from "./AdminShell";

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

  const running = data.running.state === "ok" ? data.running : null;
  const people = data.people.state === "ok" ? data.people : null;
  const memory = data.memory.state === "ok" ? data.memory : null;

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
  const waitingText = waitingParts.length > 0 ? waitingParts.join(" · ") : say("adminAnalyticsNoneLate");

  const latencySummary = (pair: { medianMs: AnalyticsCount; p90Ms: AnalyticsCount }) =>
    pair.medianMs === null || pair.p90Ms === null
      ? say("broadcastHeldBack")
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

  const progCell = (value: AnalyticsCount, total: AnalyticsCount) => {
    if (value === null) return <HeldPill locale={locale} />;
    const pct = pctOf(value, total);
    return (
      <div>
        <strong>{value}</strong>
        {pct !== null ? <span className="waka-adm-card-meta"> {pct}%</span> : null}
        {pct !== null ? (
          <div className="waka-adm-mini-bar" aria-hidden="true">
            <div className="waka-adm-mini-fill" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="waka-adm-stack">
      <p className="waka-adm-sub" data-analytics-held-note>
        {say("adminAnalyticsHeldBackNote")} ·{" "}
        {formatMessage(locale, "adminAnalyticsWindow", { from: data.days.from, to: data.days.to })}
      </p>

      {/* BAND 0: CORE PRODUCT KPI HERO STRIP (USERS, ACTIVE DAU/WAU/MAU, SAVED INSPIRATIONS, CHATS & PRINCIPLES) */}
      {people || memory ? (
        <section className="waka-adm-grid-4" data-core-kpis>
          <article className="waka-adm-card">
            <div className="waka-adm-card-head">
              <h2 className="waka-adm-card-title">{say("adminKpiTotalUsers")}</h2>
              <span className="waka-adm-card-meta">{say("adminKpiAllTime")}</span>
            </div>
            <div className="waka-adm-kpi-num">
              {!people ? "—" : people.totalAccounts !== undefined ? showCount(people.totalAccounts) : say("broadcastHeldBack")}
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
                    <span className="waka-adm-kv-val">{showCount(people.guests.live)}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </article>

          <article className="waka-adm-card">
            <div className="waka-adm-card-head">
              <h2 className="waka-adm-card-title">{say("adminKpiActiveUsers")}</h2>
              <span className="waka-adm-card-meta">{say("adminAnalyticsActiveWeek")}</span>
            </div>
            <div className="waka-adm-kpi-num">
              {people ? showCount(people.active.week) : "—"}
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
              </div>
            ) : null}
          </article>

          <article className="waka-adm-card">
            <div className="waka-adm-card-head">
              <h2 className="waka-adm-card-title">{say("adminKpiSavedInspirations")}</h2>
              <span className="waka-adm-card-meta">{say("adminKpiAllTime")}</span>
            </div>
            <div className="waka-adm-kpi-num">
              {!memory ? "—" : memory.inspirations ? showCount(memory.inspirations.total) : say("broadcastHeldBack")}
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

          <article className="waka-adm-card">
            <div className="waka-adm-card-head">
              <h2 className="waka-adm-card-title">{say("adminKpiChatsAndPrinciples")}</h2>
              <span className="waka-adm-card-meta">{say("adminKpiThisWeek")}</span>
            </div>
            <div className="waka-adm-kpi-num">
              {!memory ? "—" : memory.chats ? showCount(memory.chats.messagesWeek) : say("broadcastHeldBack")}
            </div>
            {memory?.chats ? (
              <div className="waka-adm-stack-sm">
                <div className="waka-adm-kv">
                  <span className="waka-adm-kv-label">{say("adminKpiChattersWeek")}</span>
                  <span className="waka-adm-kv-val">{showCount(memory.chats.peopleWeek)}</span>
                </div>
                <div className="waka-adm-kv">
                  <span className="waka-adm-kv-label">{say("adminKpiTotalMessages")}</span>
                  <span className="waka-adm-kv-val">{showCount(memory.chats.totalMessages)}</span>
                </div>
                {memory.layers ? (
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminKpiHeldPrinciples")}</span>
                    <span className="waka-adm-kv-val">{showCount(memory.layers.heldPrinciples)}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </article>
        </section>
      ) : null}

      {/* BAND 0.5: 7-DAY DAILY TREND (RECHARTS) & 4-LAYER MEMORY PROGRESSION */}
      {(people?.daily && people.daily.length > 0) || memory?.layers ? (
        <div className="waka-adm-grid-2">
          {people?.daily && people.daily.length > 0 ? (
            <article className="waka-adm-card">
              <div className="waka-adm-card-head">
                <h2 className="waka-adm-card-title">{say("adminTrendTitle")}</h2>
                <span className="waka-adm-card-meta">
                  {data.days.from} → {data.days.to}
                </span>
              </div>
              <DailyTrendChart points={people.daily} locale={locale} />
            </article>
          ) : null}

          {memory?.layers ? (
            <article className="waka-adm-card" data-memory-layers>
              <div className="waka-adm-card-head">
                <div>
                  <h2 className="waka-adm-card-title">{say("adminLayersTitle")}</h2>
                  <p className="waka-adm-sub">{say("adminLayersSub")}</p>
                </div>
              </div>
              {(() => {
                const denom = people?.totalAccounts ?? memory.layers.peopleWithInspirations;
                const rows: Array<{ key: string; label: string; count: AnalyticsCount; artifact?: string }> = [
                  {
                    key: "l1",
                    label: say("adminLayer1"),
                    count: memory.layers.peopleWithInspirations,
                  },
                  {
                    key: "l2",
                    label: say("adminLayer2"),
                    count: memory.layers.peopleWithSignals,
                    artifact:
                      memory.layers.activeSignals !== null
                        ? formatMessage(locale, "adminLayerArtifactsSignals", { count: memory.layers.activeSignals })
                        : undefined,
                  },
                  {
                    key: "l3",
                    label: say("adminLayer3"),
                    count: memory.layers.peopleWithTopOfMind,
                  },
                  {
                    key: "l4",
                    label: say("adminLayer4"),
                    count: memory.layers.peopleWithPrinciples,
                    artifact:
                      memory.layers.heldPrinciples !== null
                        ? formatMessage(locale, "adminLayerArtifactsPrinciples", { count: memory.layers.heldPrinciples })
                        : undefined,
                  },
                  ...(memory.mcp
                    ? [
                        {
                          key: "mcp",
                          label: say("adminLayerMcp"),
                          count: memory.mcp.peopleMonth,
                          artifact:
                            memory.mcp.readsMonth !== null
                              ? formatMessage(locale, "adminLayerArtifactsMcp", { count: memory.mcp.readsMonth })
                              : undefined,
                        },
                      ]
                    : []),
                ];
                return (
                  <div className="waka-adm-stack-sm">
                    {rows.map((row) => (
                      <div key={row.key} className="waka-adm-layer-row">
                        <span className="waka-adm-kv-label">{row.label}</span>
                        <MeterBar
                          valuePct={pctOf(row.count, denom)}
                          suppressed={row.count === null}
                          tone={row.key === "mcp" ? "silver" : "warm"}
                        />
                        <span className="waka-adm-funnel-val">
                          {row.count === null ? <HeldPill locale={locale} /> : row.count}
                          {row.artifact ? <span className="waka-adm-card-meta"> · {row.artifact}</span> : null}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </article>
          ) : null}
        </div>
      ) : null}

      {/* BAND 1: OPERATIONS STRIP */}
      <section className="waka-adm-stack-sm" data-number-group="running">
        {data.running.state === "failed" ? (
          <div className="waka-adm-card">
            <h2 className="waka-adm-card-title">{say("adminAnalyticsRunning")}</h2>
            <p className="waka-cohort-saver" role="status" data-group-failed="running">
              {say("consoleNumbersFailed")}
            </p>
          </div>
        ) : running ? (
          <>
            {needsLookCaption ? (
              <p className="waka-admin-status waka-admin-status--look">{needsLookCaption}</p>
            ) : null}
            <div className="waka-adm-grid-4">
              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminAnalyticsRunning")}</h2>
                  <span className={`waka-adm-pill${running.needsLook.length > 0 ? " waka-adm-pill--warm" : ""}`}>
                    {running.needsLook.length > 0 ? say("adminNeedsLookShort") : say("adminHealthy")}
                  </span>
                </div>
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsWaiting")}</span>
                    <span className="waka-adm-kv-val">{waitingText}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminAnalyticsFailed")}</span>
                    <span className="waka-adm-kv-val">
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
                    <span className="waka-adm-kv-val">
                      {running.atHourlyLimit === null ? <HeldPill locale={locale} /> : running.atHourlyLimit}
                    </span>
                  </div>
                </div>
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminAnalyticsLineTime")}</h2>
                  <span className="waka-adm-card-meta">{say("adminChartMedianP90")}</span>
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
                  <h2 className="waka-adm-card-title">{say("adminAnalyticsSignups")}</h2>
                  {running.signups.limit !== null ? (
                    <span className="waka-adm-card-meta">
                      {formatMessage(locale, "adminChartSignupCap", { limit: running.signups.limit })}
                    </span>
                  ) : null}
                </div>
                <div className="waka-adm-kpi-num">{signupText}</div>
                {running.signups.mode === "limited" || running.signups.busiestHour === null ? (
                  <MeterBar
                    valuePct={signupPct}
                    gatePct={running.signups.mode === "limited" ? 80 : undefined}
                    suppressed={running.signups.busiestHour === null}
                  />
                ) : null}
              </article>

              <article className="waka-adm-card">
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminAnalyticsNeedSpend")}</h2>
                  <span className="waka-adm-card-meta">{say("adminChartSpendPace")}</span>
                </div>
                {running.spend.length === 0 ? (
                  <p className="waka-adm-card-meta">{say("adminProgramNone")}</p>
                ) : (
                  <div className="waka-adm-stack-sm">
                    {running.spend.map((item) => {
                      const suppressed = item.usd === null || item.paceUsd === null;
                      const usdPct = suppressed ? null : Math.round((item.usd! / item.ceilingUsd) * 100);
                      const pacePct = suppressed ? undefined : Math.round((item.paceUsd! / item.ceilingUsd) * 100);
                      return (
                        <div key={item.groupId} className="waka-adm-stack-sm">
                          <div className="waka-adm-kv">
                            <span className="waka-adm-kv-label" lang={textLang(item.name)}>
                              {formatMessage(locale, "adminAnalyticsSpend", { name: item.name })}
                            </span>
                            <span className="waka-adm-kv-val">
                              {suppressed ? (
                                <HeldPill locale={locale} />
                              ) : (
                                formatMessage(locale, "adminAnalyticsSpendValue", {
                                  usd: formatUsd(item.usd!),
                                  ceiling: formatUsd(item.ceilingUsd),
                                  pace: formatUsd(item.paceUsd!),
                                })
                              )}
                            </span>
                          </div>
                          <MeterBar valuePct={usdPct} gatePct={pacePct} suppressed={suppressed} />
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

      {/* BAND 2: FIRST-DAY ACTIVATION & SIGNED-OUT GUESTS (no duplication of Band 0 KPIs) */}
      <section data-number-group="people">
        {data.people.state === "failed" ? (
          <div className="waka-adm-card">
            <h2 className="waka-adm-card-title">{say("adminAnalyticsPeople")}</h2>
            <p className="waka-cohort-saver" role="status" data-group-failed="people">
              {say("consoleNumbersFailed")}
            </p>
          </div>
        ) : people ? (
          <div className="waka-adm-grid-2">
            <article className="waka-adm-card">
              <div className="waka-adm-card-head">
                <h2 className="waka-adm-card-title">{say("adminChartFirstDayFunnel")}</h2>
                <span className="waka-adm-card-meta">
                  {formatMessage(locale, "adminAnalyticsWindow", { from: data.days.from, to: data.days.to })}
                </span>
              </div>
              <div className="waka-adm-stack-sm">
                <div className="waka-adm-funnel-row">
                  <span className="waka-adm-kv-label">{say("adminAnalyticsNewEarlier")}</span>
                  <MeterBar
                    valuePct={people.newAccounts.earlier === null ? null : people.newAccounts.earlier > 0 ? 100 : 0}
                    suppressed={people.newAccounts.earlier === null}
                    tone="silver"
                    tall
                  />
                  <span className="waka-adm-funnel-val">{showCount(people.newAccounts.earlier)}</span>
                </div>
                <div className="waka-adm-funnel-row">
                  <span className="waka-adm-kv-label">{say("adminAnalyticsFirstDaySaved")}</span>
                  <MeterBar
                    valuePct={pctOf(people.firstDay.saved, people.newAccounts.earlier)}
                    suppressed={people.firstDay.saved === null}
                    tall
                  />
                  <span className="waka-adm-funnel-val">{showCount(people.firstDay.saved)}</span>
                </div>
                <div className="waka-adm-funnel-row">
                  <span className="waka-adm-kv-label">{say("adminAnalyticsFirstDayLine")}</span>
                  <MeterBar
                    valuePct={pctOf(people.firstDay.gotLine, people.newAccounts.earlier)}
                    suppressed={people.firstDay.gotLine === null}
                    tall
                  />
                  <span className="waka-adm-funnel-val">{showCount(people.firstDay.gotLine)}</span>
                </div>
              </div>
            </article>

            {people.guests ? (
              <article className="waka-adm-card" data-guest-metrics>
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminGuestsTitle")}</h2>
                  {people.guests.saves !== null ? (
                    <span className="waka-adm-card-meta">
                      {formatMessage(locale, "adminGuestsSavesCount", { count: people.guests.saves })}
                    </span>
                  ) : null}
                </div>
                <div className="waka-adm-kpi-num">{showCount(people.guests.live)}</div>
                <div className="waka-adm-stack-sm">
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminGuestsWithSaves")}</span>
                    <span className="waka-adm-kv-val">{showCount(people.guests.withSaves)}</span>
                  </div>
                  <div className="waka-adm-kv">
                    <span className="waka-adm-kv-label">{say("adminGuestsStartedYesterday")}</span>
                    <span className="waka-adm-kv-val">{showCount(people.guests.startedYesterday)}</span>
                  </div>
                  <MeterBar
                    valuePct={pctOf(people.guests.withSaves, people.guests.live)}
                    tone="silver"
                    suppressed={people.guests.withSaves === null || people.guests.live === null}
                  />
                </div>
              </article>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* BAND 3: MEMORY HEALTH (RECHARTS + TRUTHFULNESS BAR) */}
      <section data-number-group="memory">
        {data.memory.state === "failed" ? (
          <div className="waka-adm-card">
            <h2 className="waka-adm-card-title">{say("adminAnalyticsMemory")}</h2>
            <p className="waka-cohort-saver" role="status" data-group-failed="memory">
              {say("consoleNumbersFailed")}
            </p>
          </div>
        ) : memory ? (
          <div className="waka-adm-grid-2">
            <article className="waka-adm-card">
              <div className="waka-adm-card-head">
                <h2 className="waka-adm-card-title">{say("adminChartWaysToSave")}</h2>
                <div className="waka-adm-actions">
                  <span className="waka-adm-pill waka-adm-pill--warm">
                    {say("adminAnalyticsOwnSavers")}: {showCount(memory.savers)}
                  </span>
                  <span className="waka-adm-pill">
                    {say("adminAnalyticsMedianPerPerson")}: {showCount(memory.medianPerSaver)}
                  </span>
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
                <h2 className="waka-adm-card-title">{say("adminChartTruthfulness")}</h2>
                <span className="waka-adm-card-meta">{say("adminAnalyticsAnswersBar")}</span>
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
                  </span>
                </div>
                <MeterBar
                  valuePct={pctOf(memory.weekReadings.answered, memory.weekReadings.given)}
                  gatePct={60}
                  gateLabel={say("adminChartGate60")}
                  suppressed={memory.weekReadings.answered === null || memory.weekReadings.given === null}
                />
                <div className="waka-adm-kv">
                  <span className="waka-adm-kv-label">{say("adminAnalyticsPutRight")}</span>
                  <span className="waka-adm-pill waka-adm-pill--warm">{showCount(memory.putRight)}</span>
                </div>
              </div>
            </article>
          </div>
        ) : null}
      </section>

      {/* BAND 4: SHARED LISTS (SPARK VS NOISE + RECHARTS PER-LINE RESONANCE) */}
      {data.sharedLists.state !== "off" ? (
        <section className="waka-adm-card" data-number-group="shared-lists">
          <div className="waka-adm-card-head">
            <div>
              <h2 className="waka-adm-card-title">{say("adminAnalyticsSharedLists")}</h2>
              <p className="waka-adm-sub">{say("adminChartSparkFlow")}</p>
            </div>
            {data.sharedLists.state === "ok" ? (
              <div className="waka-adm-actions">
                <span className="waka-adm-pill">
                  {say("adminAnalyticsAfterSavers")}: {showCount(data.sharedLists.afterSaving.savers)}
                </span>
                <span className="waka-adm-pill">
                  {say("adminAnalyticsAfterThought")}: {showCount(data.sharedLists.afterSaving.withThought)}
                </span>
                <span className="waka-adm-pill">
                  {say("adminAnalyticsAfterSettled")}: {showCount(data.sharedLists.afterSaving.settled)}
                </span>
                <span className="waka-adm-pill waka-adm-pill--warm">
                  {say("adminAnalyticsAfterOwn")}: {showCount(data.sharedLists.afterSaving.ownSaveWithin7Days)}
                </span>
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
                    <span className="waka-adm-card-meta" lang={textLang(list.programName)}>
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
                      <MeterBar valuePct={pctOf(list.opened, list.couldOpen)} suppressed={list.opened === null} tone="silver" />
                      <span className="waka-adm-funnel-val">{showCount(list.opened)}</span>
                    </div>
                    <div className="waka-adm-funnel-row">
                      <span className="waka-adm-kv-label">{say("broadcastSavers")}</span>
                      <MeterBar valuePct={pctOf(list.saved, list.couldOpen)} suppressed={list.saved === null} />
                      <span className="waka-adm-funnel-val">{showCount(list.saved)}</span>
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
        </section>
      ) : null}

      {/* BAND 5: PROGRAMS COMPARISON MATRIX */}
      {data.programs.state !== "off" ? (
        <section className="waka-adm-card" data-number-group="programs">
          <div className="waka-adm-card-head">
            <h2 className="waka-adm-card-title">{say("adminAnalyticsPrograms")}</h2>
            <span className="waka-adm-card-meta">{say("adminAnalyticsProgramPodBar")}</span>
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
                    <th>{say("adminAnalyticsProgramPodTwice")}</th>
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
                            to={`/cohort-console/c/${program.id}/numbers`}
                            className="waka-analytics-program-link"
                            data-program-numbers-link={program.id}
                          >
                            <strong lang={textLang(program.name)}>{program.name}</strong>
                          </Link>
                        ) : (
                          <strong lang={textLang(program.name)}>{program.name}</strong>
                        )}
                      </td>
                      <td>{program.students === null ? <HeldPill locale={locale} /> : program.students}</td>
                      {program.belowFloor || !program.figures ? (
                        <td colSpan={7}>
                          <span className="waka-adm-held-pill">{say("adminAnalyticsBelowFloor")}</span>
                        </td>
                      ) : (
                        <>
                          <td>{progCell(program.figures.saved, program.students)}</td>
                          <td>{progCell(program.figures.readingTrueOrPartly, program.students)}</td>
                          <td>{progCell(program.figures.metSomeone, program.students)}</td>
                          <td>{progCell(program.figures.bothKeepTalking, program.students)}</td>
                          <td>{progCell(program.figures.inPod, program.students)}</td>
                          <td>{progCell(program.figures.podMetTwice, program.students)}</td>
                          <td>{progCell(program.figures.podMadeSomething, program.students)}</td>
                        </>
                      )}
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
        </section>
      ) : null}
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
      dataAttr={{ "data-admin-analytics": true }}
    >
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminAnalyticsTitle")}</h1>
        </div>
        {cohortsOn ? (
          <div className="waka-adm-actions">
            <Link to="/admin/people" className="waka-adm-btn waka-adm-btn--primary">
              {say("adminNavPeople")}
            </Link>
            <Link to="/admin/send" className="waka-adm-btn">
              {say("adminDoorSend")}
            </Link>
          </div>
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
      ) : null}
    </AdminShell>
  );
}
