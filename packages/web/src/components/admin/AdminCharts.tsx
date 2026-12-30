/**
 * Visual chart primitives for the desktop Admin Dashboard (`/admin`, `/admin/analytics`).
 *
 * Uses Recharts (lazy-loaded solely inside the `/admin` chunk) alongside crisp
 * semantic-colored meters so every metric category (audience, engagement,
 * inspirations, chat, cohorts, and system health) is unmistakable at a glance.
 */
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { AnalyticsCount, ApiAdminDailyPoint, ApiAdminWeeklyPoint } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";

export type AdminTone = "blue" | "emerald" | "amber" | "violet" | "cyan" | "rose" | "silver";

export const ADM_DOT_CLASS: Record<AdminTone, string> = {
  blue: "waka-adm-dot--blue",
  emerald: "waka-adm-dot--emerald",
  amber: "waka-adm-dot--amber",
  violet: "waka-adm-dot--violet",
  cyan: "waka-adm-dot--cyan",
  rose: "waka-adm-dot--rose",
  silver: "waka-adm-dot--silver",
};

const ADM_FILL_CLASS: Record<AdminTone, string> = {
  blue: "waka-adm-fill--blue",
  emerald: "waka-adm-fill--emerald",
  amber: "waka-adm-fill--amber",
  violet: "waka-adm-fill--violet",
  cyan: "waka-adm-fill--cyan",
  rose: "waka-adm-fill--rose",
  silver: "waka-adm-fill--silver",
};

const ADM_PILL_CLASS: Record<AdminTone, string> = {
  blue: "waka-adm-pill--blue",
  emerald: "waka-adm-pill--emerald",
  amber: "waka-adm-pill--amber",
  violet: "waka-adm-pill--violet",
  cyan: "waka-adm-pill--cyan",
  rose: "waka-adm-pill--rose",
  silver: "waka-adm-pill--silver",
};

const ADM_CHIP_CLASS: Record<DailySeriesKey, string> = {
  activeUsers: "waka-adm-chip--active waka-adm-chip--emerald",
  tookPart: "waka-adm-chip--active waka-adm-chip--violet",
  savedInspirations: "waka-adm-chip--active waka-adm-chip--amber",
  newAccounts: "waka-adm-chip--active waka-adm-chip--blue",
};

export function formatDuration(ms: number, locale: SupportedLocale): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return locale === "ko-KR" ? `${sec}초` : `${sec} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return locale === "ko-KR" ? `${min}분` : `${min} min`;
  const hr = Math.round(min / 60);
  return locale === "ko-KR" ? `${hr}시간` : `${hr} hr`;
}

export function pctOf(part: AnalyticsCount, total: AnalyticsCount): number | null {
  if (part === null || total === null) return null;
  if (total <= 0) return part === 0 ? 0 : null;
  return Math.round((part / total) * 100);
}

export function LatencyWhisker({
  label,
  medianMs,
  p90Ms,
  summaryText,
  locale,
}: {
  label: string;
  medianMs: AnalyticsCount;
  p90Ms: AnalyticsCount;
  summaryText: string;
  locale: SupportedLocale;
}): JSX.Element {
  const scaleMs = 60_000;
  const empty = medianMs === null || p90Ms === null;
  const medPct = empty ? 0 : Math.min(96, Math.max(4, (medianMs / scaleMs) * 100));
  const p90Pct = empty ? 0 : Math.min(98, Math.max(medPct + 3, (p90Ms / scaleMs) * 100));

  return (
    <div className="waka-adm-stack-sm" title={summaryText}>
      <div className="waka-adm-kv">
        <span className="waka-adm-kv-label">{label}</span>
        <span className={empty ? "waka-adm-card-meta" : "waka-adm-kv-val"}>
          {empty ? t(locale, "adminNoDataYet") : summaryText}
        </span>
      </div>
      <div className="waka-adm-whisker-track" aria-hidden="true">
        <div className="waka-adm-whisker-rail" />
        {!empty ? (
          <>
            <div className="waka-adm-whisker-span" style={{ left: `${medPct}%`, width: `${p90Pct - medPct}%` }} />
            <div className="waka-adm-whisker-dot" style={{ left: `${medPct}%` }} />
            <div className="waka-adm-whisker-p90" style={{ left: `${p90Pct}%` }} />
          </>
        ) : null}
      </div>
    </div>
  );
}

export function MeterBar({
  valuePct,
  gatePct,
  gateLabel,
  tone = "blue",
  tall = false,
}: {
  valuePct: number | null;
  gatePct?: number;
  gateLabel?: string;
  tone?: AdminTone;
  tall?: boolean;
}): JSX.Element {
  const clamped = valuePct === null ? 0 : Math.max(0, Math.min(100, valuePct));
  return (
    <div className={`waka-adm-track${tall ? " waka-adm-track--tall" : ""}${gateLabel ? " waka-adm-track--labeled" : ""}`}>
      <div
        className={`waka-adm-fill ${ADM_FILL_CLASS[tone]}`}
        style={{ width: `${clamped > 0 ? Math.max(4, clamped) : 0}%` }}
      />
      {gatePct !== undefined ? (
        <div className="waka-adm-gate-tick" style={{ left: `${Math.max(0, Math.min(100, gatePct))}%` }}>
          {gateLabel ? <span className="waka-adm-gate-label">{gateLabel}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export interface SaveMixDatum {
  key: string;
  label: string;
  value: AnalyticsCount;
  fromList?: boolean;
}

export function SaveMixChart({
  items,
}: {
  items: readonly SaveMixDatum[];
  locale?: SupportedLocale;
}): JSX.Element {
  const maxVisible = Math.max(...items.map((item) => item.value ?? 0), 1);
  const ownItems = items.filter((item) => !item.fromList);
  const listItems = items.filter((item) => item.fromList);

  const renderRow = (item: SaveMixDatum) => {
    const val = item.value ?? 0;
    return (
      <div key={item.key} className="waka-adm-funnel-row">
        <span className="waka-adm-kv-label">{item.label}</span>
        <MeterBar
          valuePct={val > 0 ? Math.round((val / maxVisible) * 100) : 0}
          tone={item.fromList ? "violet" : "amber"}
        />
        <span className="waka-adm-funnel-val">{item.value === null ? "—" : val}</span>
      </div>
    );
  };

  return (
    <div className="waka-adm-stack-sm" data-save-mix-chart>
      {ownItems.map(renderRow)}
      {listItems.length > 0 ? (
        <>
          <div className="waka-adm-divider" aria-hidden="true" />
          {listItems.map(renderRow)}
        </>
      ) : null}
    </div>
  );
}

export function TruthfulnessBar({
  trueCount,
  partlyCount,
  notTrueCount,
  locale,
}: {
  trueCount: AnalyticsCount;
  partlyCount: AnalyticsCount;
  notTrueCount: AnalyticsCount;
  locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const tVal = trueCount ?? 0;
  const pVal = partlyCount ?? 0;
  const nVal = notTrueCount ?? 0;
  const total = tVal + pVal + nVal;
  const tPct = total > 0 ? Math.round((tVal / total) * 100) : 0;
  const pPct = total > 0 ? Math.round((pVal / total) * 100) : 0;
  const nPct = total > 0 ? Math.max(0, 100 - tPct - pPct) : 0;
  const goodPct = tPct + pPct;

  return (
    <div className="waka-adm-stack-sm">
      {total === 0 ? (
        <p className="waka-adm-card-meta">{say("adminTruthNoAnswers")}</p>
      ) : (
        <>
          <div className="waka-adm-status-chips">
            <span className={`waka-adm-pill${goodPct >= 60 ? " waka-adm-pill--emerald" : " waka-adm-pill--amber"}`}>
              {formatMessage(locale, "adminTruthTargetGood", { pct: goodPct })}
            </span>
            <span className={`waka-adm-pill${nPct <= 20 ? " waka-adm-pill--emerald" : " waka-adm-pill--rose"}`}>
              {formatMessage(locale, "adminTruthTargetLow", { pct: nPct })}
            </span>
          </div>
          <div
            className="waka-adm-seg-bar"
            role="img"
            aria-label={`${say("adminAnalyticsTrue")} ${tPct}%, ${say("adminAnalyticsPartly")} ${pPct}%, ${say("adminAnalyticsNotTrue")} ${nPct}%`}
          >
            <div className="waka-adm-seg-true" style={{ width: `${tPct}%` }} />
            <div className="waka-adm-seg-partly" style={{ width: `${pPct}%` }} />
            <div className="waka-adm-seg-not" style={{ width: `${nPct}%` }} />
          </div>
        </>
      )}

      <div className="waka-adm-seg-legend">
        <span>
          <i className="waka-adm-dot waka-adm-dot--emerald" aria-hidden="true" />
          {say("adminAnalyticsTrue")}: {`${tVal} (${tPct}%)`}
        </span>
        <span>
          <i className="waka-adm-dot waka-adm-dot--amber" aria-hidden="true" />
          {say("adminAnalyticsPartly")}: {`${pVal} (${pPct}%)`}
        </span>
        <span>
          <i className="waka-adm-dot waka-adm-dot--rose" aria-hidden="true" />
          {say("adminAnalyticsNotTrue")}: {`${nVal} (${nPct}%)`}
        </span>
      </div>
    </div>
  );
}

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

type DailySeriesKey = "activeUsers" | "tookPart" | "savedInspirations" | "newAccounts";

const SERIES_COLOR: Record<DailySeriesKey, string> = {
  activeUsers: "#34d399",
  tookPart: "#a78bfa",
  savedInspirations: "#fbbf24",
  newAccounts: "#60a5fa",
};

const SERIES_TONE: Record<DailySeriesKey, AdminTone> = {
  activeUsers: "emerald",
  tookPart: "violet",
  savedInspirations: "amber",
  newAccounts: "blue",
};

function shortDayLabel(isoDay: string): string {
  return isoDay.length >= 10 ? isoDay.slice(5, 10) : isoDay;
}

export function DailyTrendChart({
  points: daily,
  weekly = [],
  since = null,
  sinceNote = null,
  locale,
}: {
  points: readonly ApiAdminDailyPoint[];
  /** Whole weeks, for a longer look at the same four counts. */
  weekly?: readonly ApiAdminWeeklyPoint[];
  /** The first day openings were written down, and the words that say so. */
  since?: string | null;
  sinceNote?: string | null;
  locale: SupportedLocale;
}): JSX.Element {
  const [span, setSpan] = useState<"days" | "weeks">("days");
  const points: ReadonlyArray<ApiAdminDailyPoint & { to?: string }> =
    span === "weeks" ? weekly.map(({ from, ...week }) => ({ ...week, day: from })) : daily;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [series, setSeries] = useState<DailySeriesKey>("activeUsers");

  if (points.length === 0) return <></>;

  const metricLabel =
    series === "activeUsers"
      ? say("adminTrendActive")
      : series === "tookPart"
        ? say("adminKpiTookPart")
      : series === "savedInspirations"
        ? say("adminTrendInspirations")
        : say("adminTrendNewAccounts");

  const rows = points.map((pt) => ({
    day: pt.to ? `${pt.day} → ${pt.to}` : pt.day,
    label: shortDayLabel(pt.day),
    /* A day nothing was written down on has no bar: a 0 would say nobody came. */
    val: pt[series] ?? null,
  }));

  const tabs: Array<{ id: DailySeriesKey; label: string }> = [
    { id: "activeUsers", label: say("adminTrendActive") },
    ...(points.some((pt) => pt.tookPart !== undefined) ? [{ id: "tookPart" as const, label: say("adminKpiTookPart") }] : []),
    { id: "savedInspirations", label: say("adminTrendInspirations") },
    { id: "newAccounts", label: say("adminTrendNewAccounts") },
  ];

  const nums = rows.flatMap((r) => (r.val === null ? [] : [r.val]));
  const peakVal = Math.max(0, ...nums);
  const sumVal = nums.reduce((acc, v) => acc + v, 0);
  const lastVal = rows[rows.length - 1]?.val ?? "—";
  const summaryText =
    nums.length === 0
      ? say("adminNoDataYet")
      : series === "activeUsers" || series === "tookPart"
        ? formatMessage(locale, span === "weeks" ? "adminTrendWeeksPeople" : "adminTrendActiveSummary", { peak: peakVal, yesterday: lastVal })
        : formatMessage(locale, span === "weeks" ? "adminTrendWeeksSummary" : "adminTrendSummary", { total: sumVal, peak: peakVal });

  const activeColor = SERIES_COLOR[series];
  const activeTone = SERIES_TONE[series];

  return (
    <div className="waka-adm-stack-sm" data-daily-trend-chart>
      <div className="waka-adm-trend-bar">
        <div className="waka-adm-chips" role="tablist" aria-label={say("adminTrendTitle")}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={series === tab.id}
              className={`waka-adm-chip${series === tab.id ? ` ${ADM_CHIP_CLASS[tab.id]}` : ""}`}
              data-trend-series={tab.id}
              onClick={() => setSeries(tab.id)}
            >
              <i className={`waka-adm-dot ${ADM_DOT_CLASS[SERIES_TONE[tab.id]]}`} aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>
        <span className={`waka-adm-pill ${ADM_PILL_CLASS[activeTone]}`}>{summaryText}</span>
        {weekly.length > 0 ? (
          <div className="waka-adm-chips" role="radiogroup" aria-label={say("adminTrendTitle")}>
            {(["days", "weeks"] as const).map((one) => (
              <button key={one} type="button" role="radio" aria-checked={span === one} data-trend-span={one}
                className={`waka-adm-chip${span === one ? " waka-adm-chip--active waka-adm-chip--blue" : ""}`} onClick={() => setSpan(one)}>
                {say(one === "days" ? "adminTrendDays" : "adminTrendWeeks")}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="waka-adm-trend-box">
        <ResponsiveContainer width="100%" height={204} minWidth={240}>
          <BarChart data={rows} margin={{ top: 10, right: 12, left: -12, bottom: 2 }}>
            <CartesianGrid stroke="rgba(148, 163, 184, 0.12)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#8b9bb4", fontSize: 11 }}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#8b9bb4", fontSize: 11 }}
            />
            <Tooltip
              cursor={{ fill: "rgba(148, 163, 184, 0.07)" }}
              contentStyle={{
                background: "#0f1522",
                border: "1px solid rgba(148, 163, 184, 0.24)",
                borderRadius: 10,
                color: "#f1f5f9",
                fontSize: 12,
              }}
              labelStyle={{ color: "#8b9bb4", marginBottom: 2 }}
              itemStyle={{ color: "#f1f5f9" }}
              labelFormatter={(_label, payload) => {
                const entry = payload?.[0]?.payload as { day?: string } | undefined;
                return entry?.day ?? String(_label);
              }}
              formatter={(val) => [String(val ?? 0), metricLabel]}
            />
            <Bar dataKey="val" radius={[6, 6, 2, 2]} maxBarSize={44} isAnimationActive={false}>
              {rows.map((entry, idx) => (
                <Cell
                  key={entry.day}
                  fill={activeColor}
                  fillOpacity={idx === rows.length - 1 ? 1 : 0.72}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Only of the count it is true of: what people saved has always been written down. */}
      {series === "activeUsers" && sinceNote && (!since || since > points[0]!.day) ? <p className="waka-adm-card-meta" data-trend-since>{sinceNote}</p> : null}
    </div>
  );
}
