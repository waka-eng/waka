/**
 * `/admin` — Desktop-first Visual Admin Dashboard home.
 *
 * Calls `GET /api/admin/analytics/status` first (never touches cohort routes
 * when `WAKA_COHORTS` is off) and loads `GET /api/admin/analytics` directly
 * into the live visual Bento workspace so the founder lands straight on charts,
 * health meters, and left-rail workspace navigation.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  fetchAdminAnalytics,
  fetchAdminAnalyticsStatus,
  type ApiAdminAnalytics,
  type ApiAdminAnalyticsStatus,
} from "../../lib/api/admin-analytics";
import { ApiError } from "../../lib/api/http";
import { t, type SupportedLocale } from "../../lib/i18n";
import { Door } from "../Door";
import { AdminAnalyticsBody } from "./AdminAnalytics";
import { AdminShell } from "./AdminShell";

export function AdminHome({
  locale,
}: {
  locale: SupportedLocale;
  onClose?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [status, setStatus] = useState<ApiAdminAnalyticsStatus | null>(null);
  const [analytics, setAnalytics] = useState<ApiAdminAnalytics | null>(null);
  const [attempt, setAttempt] = useState(0);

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

    void Promise.resolve(fetchAdminAnalytics(controller.signal))
      .then((found) => {
        if (found && !controller.signal.aborted) setAnalytics(found);
      })
      .catch(() => {
        // Status query drives top-level closed/unread state; analytics loads progressively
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

  const cohortsOn = Boolean(status?.cohorts);

  return (
    <AdminShell
      locale={locale}
      activeNav="overview"
      status={status}
      cohortsOn={cohortsOn}
      dataAttr={{ "data-admin-home": true }}
    >
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminNavOverview")}</h1>
          <p className="waka-adm-sub">{say("adminDoorAnalyticsHint")}</p>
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
      ) : analytics ? (
        <AdminAnalyticsBody data={analytics} locale={locale} />
      ) : null}
    </AdminShell>
  );
}
