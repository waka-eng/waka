/**
 * Charts of WAKA's pulse (`AdminPulse`), its programs, shared lists and system
 * health (`AdminAnalytics`). Those of how people move are in `AdminJourneyCharts`.
 * Recharts is loaded only inside the `/admin` chunk.
 */
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { AnalyticsCount, ApiAdminActivityPoint } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";

export { ADM_DOT_CLASS, formatDuration, LatencyWhisker, MeterBar, pctOf, type AdminTone } from "./AdminChartPrimitives";

export function LineResonanceChart({
  lines,
  locale,
}: {
  lines: ReadonlyArray<{ position: number; savers: AnalyticsCount }>;
  locale: SupportedLocale;
}): JSX.Element {
  if (lines.length === 0) return <></>;
  const rows = lines.map((line) => ({
    label: `#${line.position + 1}`,
    savers: line.savers ?? 0,
  }));

  return (
    <div className="waka-adm-chart-mini">
      <ResponsiveContainer width="100%" height={80} minWidth={180}>
        <BarChart data={rows} margin={{ top: 6, right: 4, left: 4, bottom: 2 }}>
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#8b9bb4", fontSize: 10 }}
          />
          <Tooltip
            cursor={{ fill: "rgba(167, 139, 250, 0.08)" }}
            contentStyle={{
              background: "#0f1522",
              border: "1px solid rgba(148, 163, 184, 0.24)",
              borderRadius: 8,
              color: "#f1f5f9",
              fontSize: 11,
            }}
            labelStyle={{ color: "#8b9bb4", marginBottom: 2 }}
            itemStyle={{ color: "#f1f5f9" }}
            formatter={(val) => [String(val ?? 0), t(locale, "broadcastSavedColumn")]}
          />
          <Bar dataKey="savers" radius={[4, 4, 2, 2]} maxBarSize={24} fill="#a78bfa" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type ActivityCount = "opened" | "tookPart" | "saved" | "joined";
const ACTIVITY: ReadonlyArray<{ id: ActivityCount; words: Parameters<typeof t>[1]; people: boolean; color: string; dot: string; chip: string; pill: string }> = [
  { id: "opened", words: "adminTrendActive", people: true, color: "#34d399", dot: "waka-adm-dot--emerald", chip: "waka-adm-chip--emerald", pill: "waka-adm-pill--emerald" },
  { id: "tookPart", words: "adminKpiTookPart", people: true, color: "#a78bfa", dot: "waka-adm-dot--violet", chip: "waka-adm-chip--violet", pill: "waka-adm-pill--violet" },
  { id: "saved", words: "adminTrendInspirations", people: false, color: "#fbbf24", dot: "waka-adm-dot--amber", chip: "waka-adm-chip--amber", pill: "waka-adm-pill--amber" },
  { id: "joined", words: "adminTrendNewAccounts", people: false, color: "#60a5fa", dot: "waka-adm-dot--blue", chip: "waka-adm-chip--blue", pill: "waka-adm-pill--blue" },
];

/** One of four counts at a time, for seven days or twelve whole weeks. */
export function ActivityChart({ daily, weekly, since, sinceNote, locale }: {
  daily: readonly ApiAdminActivityPoint[];
  weekly: readonly ApiAdminActivityPoint[];
  /** The first day openings were written down, and the words that say so. */
  since: string | null;
  sinceNote: string;
  locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [span, setSpan] = useState<"days" | "weeks">("days");
  const [chosen, setChosen] = useState<ActivityCount>("opened");
  const one = ACTIVITY.find((count) => count.id === chosen)!;
  const points = span === "weeks" ? weekly : daily;
  /* A day nothing was written down on has no bar: a 0 would say nobody came. */
  const rows = points.map((at) => ({ day: at.from === at.to ? at.from : `${at.from} → ${at.to}`, label: at.from.slice(5), value: at[chosen] }));
  const known = rows.flatMap((row) => (row.value === null ? [] : [row.value]));
  const peak = Math.max(0, ...known);
  /* People who came on two days are one person: only what is counted once can be added up. */
  const summary = known.length === 0 ? say("adminNoDataYet")
    : one.people ? formatMessage(locale, span === "weeks" ? "adminTrendWeeksPeople" : "adminTrendActiveSummary", { peak, yesterday: rows.at(-1)?.value ?? "–" })
      : formatMessage(locale, span === "weeks" ? "adminTrendWeeksSummary" : "adminTrendSummary", { total: known.reduce((all, value) => all + value, 0), peak });

  return (
    <div className="waka-adm-stack-sm" data-activity-chart>
      <div className="waka-adm-trend-bar">
        <div className="waka-adm-chips" role="group" aria-label={say("adminTrendTitle")}>
          {ACTIVITY.map((count) => (
            <button key={count.id} type="button" aria-pressed={count.id === chosen} data-trend-series={count.id}
              className={`waka-adm-chip${count.id === chosen ? ` waka-adm-chip--active ${count.chip}` : ""}`} onClick={() => setChosen(count.id)}>
              <i className={`waka-adm-dot ${count.dot}`} aria-hidden="true" />
              {say(count.words)}
            </button>
          ))}
        </div>
        <div className="waka-adm-chips" role="group" aria-label={say("adminOvPeriod")}>
          {(["days", "weeks"] as const).map((each) => (
            <button key={each} type="button" aria-pressed={each === span} data-trend-span={each}
              className={`waka-adm-chip${each === span ? " waka-adm-chip--active waka-adm-chip--blue" : ""}`} onClick={() => setSpan(each)}>
              {say(each === "days" ? "adminTrendDays" : "adminTrendWeeks")}
            </button>
          ))}
        </div>
        <span className={`waka-adm-pill ${one.pill}`} data-trend-summary>{summary}</span>
      </div>
      <div className="waka-adm-trend-box" role="img" aria-label={`${say(one.words)}: ${rows.map((row) => `${row.day} ${row.value ?? "–"}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height={204} minWidth={240}>
          <BarChart data={rows} margin={{ top: 10, right: 12, left: -12, bottom: 2 }}>
            <CartesianGrid stroke="rgba(148, 163, 184, 0.12)" vertical={false} />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#8b9bb4", fontSize: 11 }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#8b9bb4", fontSize: 11 }} />
            <Tooltip cursor={{ fill: "rgba(148, 163, 184, 0.07)" }}
              contentStyle={{ background: "#0f1522", border: "1px solid rgba(148, 163, 184, 0.24)", borderRadius: 10, color: "#f1f5f9", fontSize: 12 }}
              labelStyle={{ color: "#8b9bb4", marginBottom: 2 }} itemStyle={{ color: "#f1f5f9" }}
              labelFormatter={(label, payload) => (payload?.[0]?.payload as { day?: string } | undefined)?.day ?? String(label)}
              formatter={(value) => [String(value ?? 0), say(one.words)]} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
              {rows.map((row, at) => <Cell key={row.day} fill={one.color} fillOpacity={at === rows.length - 1 ? 1 : 0.72} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Only of the count it is true of: what people saved has always been written down. */}
      {chosen === "opened" && (since === null || since > points[0]!.from) ? <p className="waka-adm-card-meta" data-trend-since>{sinceNote}</p> : null}
    </div>
  );
}
