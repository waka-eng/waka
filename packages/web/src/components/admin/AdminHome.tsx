/**
 * `/admin` — Unified Admin Console home (goal `admin-console`).
 *
 * Calls `GET /api/admin/analytics/status` and, for the two who read reports,
 * whether any waits (`/people-reports/waiting`); never a cohort route, so
 * turning `WAKA_COHORTS` off leaves `/admin` open with its status line and
 * `Analytics` door alone. Fits one phone screen and shows states, not numbers.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchAdminAnalyticsStatus, type ApiAdminAnalyticsStatus } from "../../lib/api/admin-analytics";
import { ApiError } from "../../lib/api/http";
import { fetchReportsWaiting } from "../../lib/api/people-reports";
import { t, type SupportedLocale } from "../../lib/i18n";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

export function AdminHome({
  locale,
  onClose,
}: {
  locale: SupportedLocale;
  onClose: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [status, setStatus] = useState<ApiAdminAnalyticsStatus | null>(null);
  const [attempt, setAttempt] = useState(0);
  /* Null for everybody but the two who read reports: to them the server says there is no such page, and no door is drawn. */
  const [reports, setReports] = useState<{ waiting: boolean; late: boolean; unreadable: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminAnalyticsStatus(controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setStatus(found);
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
    void fetchReportsWaiting(controller.signal).then((found) => { if (!controller.signal.aborted) setReports(found); }, () => undefined);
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

  if (phase === "unread") {
    return (
      <main className="waka-page waka-console" data-admin-home data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "close", onBack: onClose }} gesture="/admin" />
        <h1 className="waka-console-title">{say("adminHubTitle")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  const runningState =
    !status
      ? "\u00a0"
      : status.running.state === "failed"
        ? say("adminStatusUnknown")
        : status.running.needsLook.length > 0
          ? say("adminStatusNeedsLook")
          : say("adminStatusOk");
  const needsLook = Boolean(status && status.running.state === "ok" && status.running.needsLook.length > 0);
  const cohortsOn = Boolean(status?.cohorts);

  return (
    <main className="waka-page waka-console" data-admin-home data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "close", onBack: onClose }} gesture="/admin" />
      <h1 className="waka-console-title">{say("adminHubTitle")}</h1>
      <p
        className={`waka-admin-status${needsLook ? " waka-admin-status--look" : ""}`}
        data-admin-status={needsLook ? "look" : status?.running.state === "failed" ? "failed" : "ok"}
      >
        {runningState}
      </p>

      {phase === "ready" ? (
        <ul className="waka-week-list" data-admin-doors>
          <li>
            <Link to="/admin/analytics" className="waka-cohort-moment" data-door="analytics">
              <span>{say("adminDoorAnalytics")}</span>
              <span className="waka-cohort-when">{say("adminDoorAnalyticsHint")}</span>
            </Link>
          </li>
          {reports ? (
            <li>
              <Link to="/admin/reports" className="waka-cohort-moment" data-door="reports">
                <span>{say("reportsTitle")}</span>
                <span className="waka-cohort-when" data-reports-state={reports.unreadable ? "unreadable" : reports.late ? "late" : reports.waiting ? "waiting" : "none"}>
                  {say(reports.unreadable ? "reportsUnreadable" : reports.late ? "reportsDoorLate" : reports.waiting ? "reportsDoorWaiting" : "reportsNone")}
                </span>
              </Link>
            </li>
          ) : null}
          {cohortsOn ? (
            <>
              <li>
                <Link to="/admin/send" className="waka-cohort-moment" data-door="send">
                  <span>{say("adminDoorSend")}</span>
                  <span className="waka-cohort-when">{say("adminDoorSendHint")}</span>
                </Link>
              </li>
              <li>
                <Link to="/admin/programs" className="waka-cohort-moment" data-door="programs">
                  <span>{say("adminDoorPrograms")}</span>
                  <span className="waka-cohort-when">{say("adminDoorProgramsHint")}</span>
                </Link>
              </li>
            </>
          ) : null}
        </ul>
      ) : null}
    </main>
  );
}
