/**
 * Lightweight, zero-dependency chart primitives and formatting helpers shared
 * across `/admin` views. Kept separate from `AdminCharts.tsx` so `recharts`
 * only loads asynchronously when chart canvases actually mount.
 */
import type { AnalyticsCount } from "../../lib/api/admin-analytics";
import { t, type SupportedLocale } from "../../lib/i18n";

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
