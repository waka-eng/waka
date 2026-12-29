/**
 * Visual chart primitives for the desktop Admin Dashboard (`/admin`, `/admin/analytics`).
 *
 * Uses Recharts (lazy-loaded solely inside the `/admin` chunk) alongside crisp
 * Moonlight SVG/CSS meters. Every privacy-suppressed value (`null`) renders a
 * diagonal-hatched bar + `"Held back"` badge — never `0` or an empty misleading bar.
 */
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { AnalyticsCount, ApiAdminDailyPoint } from "../../lib/api/admin-analytics";
import { t, type SupportedLocale } from "../../lib/i18n";

export function formatDuration(ms: number, locale: SupportedLocale): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return locale === "ko-KR" ? `${sec}초` : `${sec} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return locale === "ko-KR" ? `${min}분` : `${min} min`;
  const hr = Math.round(min / 60);
  return locale === "ko-KR" ? `${hr}시간` : `${hr} hr`;
}

export function pctOf(part: AnalyticsCount, total: AnalyticsCount): number | null {
  if (part === null || total === null || total <= 0) return null;
  return Math.round((part / total) * 100);
}

export function HeldPill({ locale }: { locale: SupportedLocale }): JSX.Element {
  return <span className="waka-adm-held-pill">{t(locale, "broadcastHeldBack")}</span>;
}

function HeldBar({ tall = false }: { tall?: boolean }): JSX.Element {
  return <div className={`waka-adm-held-bar${tall ? " waka-adm-held-bar--tall" : ""}`} aria-hidden="true" />;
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
  const suppressed = medianMs === null || p90Ms === null;
  const medPct = suppressed ? 0 : Math.min(96, Math.max(4, (medianMs / scaleMs) * 100));
  const p90Pct = suppressed ? 0 : Math.min(98, Math.max(medPct + 3, (p90Ms / scaleMs) * 100));

  return (
    <div className="waka-adm-stack-sm" title={summaryText}>
      <div className="waka-adm-kv">
        <span className="waka-adm-kv-label">{label}</span>
        <span className="waka-adm-kv-val">
          {suppressed ? <HeldPill locale={locale} /> : summaryText}
        </span>
      </div>
      {suppressed ? (
        <HeldBar />
      ) : (
        <div className="waka-adm-whisker-track" aria-hidden="true">
          <div className="waka-adm-whisker-rail" />
          <div className="waka-adm-whisker-span" style={{ left: `${medPct}%`, width: `${p90Pct - medPct}%` }} />
          <div className="waka-adm-whisker-dot" style={{ left: `${medPct}%` }} />
          <div className="waka-adm-whisker-p90" style={{ left: `${p90Pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function MeterBar({
  valuePct,
  gatePct,
  gateLabel,
  tone = "warm",
  suppressed = false,
  tall = false,
}: {
  valuePct: number | null;
  gatePct?: number;
  gateLabel?: string;
  tone?: "warm" | "silver";
  suppressed?: boolean;
  tall?: boolean;
}): JSX.Element {
  if (suppressed) {
    return <HeldBar tall={tall} />;
  }
  const clamped = valuePct === null ? 0 : Math.max(0, Math.min(100, valuePct));
  return (
    <div className={`waka-adm-track${tall ? " waka-adm-track--tall" : ""}${gateLabel ? " waka-adm-track--labeled" : ""}`}>
      <div
        className={`waka-adm-fill${tone === "silver" ? " waka-adm-fill--silver" : ""}`}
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
  locale,
}: {
  items: readonly SaveMixDatum[];
  locale: SupportedLocale;
}): JSX.Element {
  const heldText = t(locale, "broadcastHeldBack");
  const hasChartData = items.some((item) => item.value !== null && item.value > 0);
  const numericRows = items.map((item) => ({
    label: item.label,
    value: item.value ?? 0,
    suppressed: item.value === null,
    fromList: Boolean(item.fromList),
  }));

  return (
    <div className="waka-adm-stack-sm">
      {hasChartData ? (
        <div className="waka-adm-chart-box" aria-hidden="true">
          <ResponsiveContainer width="100%" height={210} minWidth={220}>
            <BarChart data={numericRows} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
              <XAxis type="number" hide domain={[0, "dataMax"]} />
              <YAxis
                type="category"
                dataKey="label"
                width={108}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--ink-soft)", fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: "color-mix(in srgb, var(--moon-warm) 5%, transparent)" }}
                contentStyle={{
                  background: "var(--bg)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  color: "var(--ink)",
                  fontSize: 12,
                }}
                formatter={(val, _name, entry) => {
                  const row = entry?.payload as { suppressed?: boolean } | undefined;
                  return [row?.suppressed ? heldText : String(val ?? 0), ""];
                }}
              />
              <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={14} isAnimationActive={false}>
                {numericRows.map((entry) => (
                  <Cell
                    key={entry.label}
                    fill={
                      entry.suppressed
                        ? "color-mix(in srgb, var(--ink) 18%, transparent)"
                        : entry.fromList
                          ? "color-mix(in srgb, var(--ink) 62%, transparent)"
                          : "var(--moon-warm)"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : null}

      <div className="waka-adm-stack-sm">
        {items.map((item) => (
          <div key={item.key} className="waka-adm-funnel-row">
            <span className="waka-adm-kv-label">{item.label}</span>
            <MeterBar
              valuePct={item.value === null ? null : item.value > 0 ? 100 : 0}
              suppressed={item.value === null}
              tone={item.fromList ? "silver" : "warm"}
            />
            <span className="waka-adm-funnel-val">
              {item.value === null ? <HeldPill locale={locale} /> : item.value}
            </span>
          </div>
        ))}
      </div>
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
  const suppressed = trueCount === null || partlyCount === null || notTrueCount === null;
  const total = suppressed ? 0 : trueCount + partlyCount + notTrueCount;
  const tPct = total > 0 ? Math.round((trueCount! / total) * 100) : 0;
  const pPct = total > 0 ? Math.round((partlyCount! / total) * 100) : 0;
  const nPct = total > 0 ? Math.max(0, 100 - tPct - pPct) : 0;

  return (
    <div className="waka-adm-stack-sm">
      {suppressed ? (
        <HeldBar tall />
      ) : (
        <div className="waka-adm-seg-wrap">
          <div className="waka-adm-seg-bar" role="img" aria-label={`${say("adminAnalyticsTrue")} ${tPct}%, ${say("adminAnalyticsPartly")} ${pPct}%, ${say("adminAnalyticsNotTrue")} ${nPct}%`}>
            {total > 0 ? (
              <>
                <div className="waka-adm-seg-true" style={{ width: `${tPct}%` }} />
                <div className="waka-adm-seg-partly" style={{ width: `${pPct}%` }} />
                <div className="waka-adm-seg-not" style={{ width: `${nPct}%` }} />
              </>
            ) : null}
          </div>
          <div className="waka-adm-gate-tick" style={{ left: "60%" }}>
            <span className="waka-adm-gate-label">{say("adminChartGate60")}</span>
          </div>
          <div className="waka-adm-gate-tick" style={{ left: "80%" }}>
            <span className="waka-adm-gate-label">{say("adminChartGate20")}</span>
          </div>
        </div>
      )}

      <div className="waka-adm-seg-legend">
        <span>
          {say("adminAnalyticsTrue")}: {trueCount === null ? <HeldPill locale={locale} /> : `${trueCount} (${tPct}%)`}
        </span>
        <span>
          {say("adminAnalyticsPartly")}: {partlyCount === null ? <HeldPill locale={locale} /> : `${partlyCount} (${pPct}%)`}
        </span>
        <span>
          {say("adminAnalyticsNotTrue")}: {notTrueCount === null ? <HeldPill locale={locale} /> : `${notTrueCount} (${nPct}%)`}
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
  const heldText = t(locale, "broadcastHeldBack");
  if (lines.length === 0) return <></>;
  const maxVal = Math.max(...lines.map((line) => line.savers ?? 0), 1);
  const rows = lines.map((line) => ({
    label: `#${line.position + 1}`,
    savers: line.savers,
    plotVal: line.savers === null ? Math.max(1, Math.round(maxVal * 0.35)) : line.savers,
    suppressed: line.savers === null,
  }));

  return (
    <div className="waka-adm-chart-mini">
      <ResponsiveContainer width="100%" height={80} minWidth={180}>
        <BarChart data={rows} margin={{ top: 6, right: 4, left: 4, bottom: 2 }}>
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted)", fontSize: 10 }}
          />
          <Tooltip
            cursor={{ fill: "color-mix(in srgb, var(--moon-warm) 5%, transparent)" }}
            contentStyle={{
              background: "var(--bg)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              color: "var(--ink)",
              fontSize: 11,
            }}
            formatter={(_val, _name, entry) => {
              const row = entry?.payload as { savers: AnalyticsCount } | undefined;
              return [row?.savers === null ? heldText : String(row?.savers ?? 0), t(locale, "broadcastSavedColumn")];
            }}
          />
          <Bar dataKey="plotVal" radius={[4, 4, 2, 2]} maxBarSize={24} isAnimationActive={false}>
            {rows.map((entry) => (
              <Cell
                key={entry.label}
                fill={
                  entry.suppressed
                    ? "color-mix(in srgb, var(--ink) 22%, transparent)"
                    : "var(--moon-warm)"
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type DailySeriesKey = "activeUsers" | "savedInspirations" | "newAccounts";

function shortDayLabel(isoDay: string): string {
  // `YYYY-MM-DD` -> `MM-DD` so every axis tick fits cleanly in both EN & KO
  return isoDay.length >= 10 ? isoDay.slice(5, 10) : isoDay;
}

export function DailyTrendChart({
  points,
  locale,
}: {
  points: readonly ApiAdminDailyPoint[];
  locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const heldText = say("broadcastHeldBack");
  const [series, setSeries] = useState<DailySeriesKey>("activeUsers");

  if (points.length === 0) return <></>;

  const metricLabel =
    series === "activeUsers"
      ? say("adminTrendActive")
      : series === "savedInspirations"
        ? say("adminTrendInspirations")
        : say("adminTrendNewAccounts");

  const maxVisible = Math.max(...points.map((pt) => pt[series] ?? 0), 1);
  const rows = points.map((pt) => {
    const raw = pt[series];
    return {
      day: pt.day,
      label: shortDayLabel(pt.day),
      raw,
      plotVal: raw === null ? Math.max(1, Math.round(maxVisible * 0.25)) : raw,
      suppressed: raw === null,
    };
  });

  const tabs: Array<{ id: DailySeriesKey; label: string }> = [
    { id: "activeUsers", label: say("adminTrendActive") },
    { id: "savedInspirations", label: say("adminTrendInspirations") },
    { id: "newAccounts", label: say("adminTrendNewAccounts") },
  ];

  return (
    <div className="waka-adm-stack-sm" data-daily-trend-chart>
      <div className="waka-adm-chips" role="tablist" aria-label={say("adminTrendTitle")}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={series === tab.id}
            className={`waka-adm-chip${series === tab.id ? " waka-adm-chip--active" : ""}`}
            data-trend-series={tab.id}
            onClick={() => setSeries(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="waka-adm-trend-box">
        <ResponsiveContainer width="100%" height={204} minWidth={240}>
          <BarChart data={rows} margin={{ top: 10, right: 12, left: -12, bottom: 2 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
            />
            <Tooltip
              cursor={{ fill: "color-mix(in srgb, var(--moon-warm) 5%, transparent)" }}
              contentStyle={{
                background: "var(--bg)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                color: "var(--ink)",
                fontSize: 12,
              }}
              labelFormatter={(_label, payload) => {
                const entry = payload?.[0]?.payload as { day?: string } | undefined;
                return entry?.day ?? String(_label);
              }}
              formatter={(_val, _name, entry) => {
                const row = entry?.payload as { raw: AnalyticsCount } | undefined;
                return [row?.raw === null ? heldText : String(row?.raw ?? 0), metricLabel];
              }}
            />
            <Bar dataKey="plotVal" radius={[6, 6, 2, 2]} maxBarSize={44} isAnimationActive={false}>
              {rows.map((entry) => (
                <Cell
                  key={entry.day}
                  fill={
                    entry.suppressed
                      ? "color-mix(in srgb, var(--ink) 20%, transparent)"
                      : series === "savedInspirations"
                        ? "color-mix(in srgb, var(--moon-warm) 84%, var(--ink))"
                        : "var(--moon-warm)"
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
