/**
 * Desktop-first left-rail shell for the unified Admin Dashboard (`/admin*`).
 *
 * Uses WAKA's Moonlight tokens (`--bg`, `--moon-warm`, `--ink`, `--line`) with
 * a persistent navigation rail, live system pulse, optional cohort drop-targets
 * when viewing People & Cohorts, and a one-click return to WAKA home.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { fetchAdminAnalyticsStatus, type ApiAdminAnalyticsStatus } from "../../lib/api/admin-analytics";
import type { ApiAdminCohort } from "../../lib/api/lists";
import { t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import "../../styles/admin.css";

export type AdminShellNav = "overview" | "people" | "send" | "push" | "programs" | "reports";

function RailCohortItem({
  cohort,
  active,
  onSelect,
}: {
  cohort: ApiAdminCohort;
  active: boolean;
  onSelect?: (groupId: string) => void;
}): JSX.Element {
  const className = `waka-adm-nav-link${active ? " waka-adm-nav-link--active" : ""}`;
  if (onSelect) {
    return (
      <button
        type="button"
        className={className}
        data-rail-cohort={cohort.id}
        onClick={() => onSelect(cohort.id)}
      >
        <span className="waka-adm-nav-name" lang={textLang(cohort.name)}>
          {cohort.name}
        </span>
        <span className="waka-adm-badge">{cohort.people}</span>
      </button>
    );
  }
  return (
    <Link
      to={`/admin/c/${cohort.id}/people`}
      className={className}
      data-rail-cohort={cohort.id}
    >
      <span className="waka-adm-nav-name" lang={textLang(cohort.name)}>
        {cohort.name}
      </span>
      <span className="waka-adm-badge">{cohort.people}</span>
    </Link>
  );
}

export function AdminShell({
  locale,
  activeNav,
  status: providedStatus,
  cohortsOn: providedCohortsOn,
  reports,
  cohorts,
  activeCohortId,
  onSelectCohort,
  dataAttr,
  children,
}: {
  locale: SupportedLocale;
  activeNav: AdminShellNav;
  status?: ApiAdminAnalyticsStatus | null;
  cohortsOn?: boolean;
  reports?: { waiting: boolean; late: boolean; unreadable: boolean } | null;
  cohorts?: readonly ApiAdminCohort[];
  activeCohortId?: string | null;
  onSelectCohort?: (groupId: string) => void;
  dataAttr?: Record<string, string | boolean | undefined>;
  children: ReactNode;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [fetchedStatus, setFetchedStatus] = useState<ApiAdminAnalyticsStatus | null>(null);
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (providedStatus !== undefined) return;
    const controller = new AbortController();
    void Promise.resolve(fetchAdminAnalyticsStatus(controller.signal))
      .then((found) => {
        if (found && !controller.signal.aborted) { setFetchedStatus(found); setUnread(false); }
      })
      .catch(() => {
        // The page's own loader says why. This box says only that it does not know.
        if (!controller.signal.aborted) setUnread(true);
      });
    return () => controller.abort();
  }, [providedStatus]);

  const status = providedStatus !== undefined ? providedStatus : fetchedStatus;
  const cohortsOn = providedCohortsOn !== undefined ? providedCohortsOn : Boolean(status?.cohorts ?? (cohorts && cohorts.length > 0));
  const needsLook = Boolean(status && status.running.state === "ok" && status.running.needsLook.length > 0);
  const statusKind = needsLook ? "look" : unread || status?.running.state === "failed" ? "failed" : status ? "ok" : "waiting";
  const statusLabel =
    statusKind === "waiting"
      ? "\u00a0"
      : statusKind === "failed"
        ? say("adminStatusUnknown")
        : needsLook
          ? say("adminStatusNeedsLook")
          : say("adminStatusOk");

  const rootProps: Record<string, string | boolean | undefined> = {};
  if (dataAttr) {
    for (const [k, v] of Object.entries(dataAttr)) {
      if (v !== undefined && v !== false) rootProps[k] = v === true ? "" : v;
    }
  }

  return (
    <div className="waka-adm-shell" data-admin-shell {...rootProps}>
      <aside className="waka-adm-rail">
        <div className="waka-adm-brand">
          <div className="waka-adm-brand-left">
            <span className="waka-adm-orb" aria-hidden="true" />
            <span className="waka-adm-wordmark">WAKA</span>
          </div>
          <span className="waka-adm-tag">{say("adminHubTitle")}</span>
        </div>

        <Link
          to="/admin"
          className={`waka-adm-pulse${needsLook ? " waka-adm-pulse--look" : ""}`}
          data-admin-status={statusKind}
        >
          <span className="waka-adm-pulse-dot" aria-hidden="true" />
          <span>{statusLabel}</span>
        </Link>

        <div className="waka-adm-rail-group">
          <span className="waka-adm-rail-label">{say("adminNavWorkspace")}</span>
          <nav className="waka-adm-nav" data-admin-doors>
            <Link
              to="/admin"
              className={`waka-adm-nav-link${activeNav === "overview" ? " waka-adm-nav-link--active" : ""}`}
              data-door="analytics"
            >
              <span className="waka-adm-nav-name">{say("adminNavAnalytics")}</span>
            </Link>
            <Link
              to="/admin/push"
              className={`waka-adm-nav-link${activeNav === "push" ? " waka-adm-nav-link--active" : ""}`}
              data-door="push"
            >
              <span className="waka-adm-nav-name">{say("adminNavPush")}</span>
            </Link>
            {reports ? (
              <Link
                to="/admin/reports"
                className={`waka-adm-nav-link${activeNav === "reports" ? " waka-adm-nav-link--active" : ""}`}
                data-door="reports"
              >
                <span className="waka-adm-nav-name">{say("reportsTitle")}</span>
                <span
                  className="waka-adm-badge"
                  data-reports-state={reports.unreadable ? "unreadable" : reports.late ? "late" : reports.waiting ? "waiting" : "none"}
                >
                  {say(reports.unreadable ? "reportsUnreadable" : reports.late ? "reportsDoorLate" : reports.waiting ? "reportsDoorWaiting" : "reportsNone")}
                </span>
              </Link>
            ) : null}
            {cohortsOn ? (
              <>
                <Link
                  to="/admin/people"
                  className={`waka-adm-nav-link${activeNav === "people" ? " waka-adm-nav-link--active" : ""}`}
                  data-door="people"
                >
                  <span className="waka-adm-nav-name">{say("adminNavPeople")}</span>
                </Link>
                <Link
                  to="/admin/send"
                  className={`waka-adm-nav-link${activeNav === "send" ? " waka-adm-nav-link--active" : ""}`}
                  data-door="send"
                >
                  <span className="waka-adm-nav-name">{say("adminDoorSend")}</span>
                </Link>
                <Link
                  to="/admin/programs"
                  className={`waka-adm-nav-link${activeNav === "programs" ? " waka-adm-nav-link--active" : ""}`}
                  data-door="programs"
                >
                  <span className="waka-adm-nav-name">{say("adminDoorPrograms")}</span>
                  {cohorts ? <span className="waka-adm-badge">{cohorts.length}</span> : null}
                </Link>
              </>
            ) : null}
          </nav>
        </div>

        {cohortsOn && cohorts && cohorts.length > 0 ? (
          <div className="waka-adm-rail-group">
            <span className="waka-adm-rail-label">
              <span>{say("adminNavCohorts")}</span>
            </span>
            <div className="waka-adm-nav">
              {cohorts.map((cohort) => (
                <RailCohortItem
                  key={cohort.id}
                  cohort={cohort}
                  active={activeCohortId === cohort.id}
                  onSelect={onSelectCohort}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="waka-adm-rail-foot">
          <Link to="/" className="waka-adm-back" data-act="back-to-waka">
            ← {say("adminBackToWaka")}
          </Link>
        </div>
      </aside>

      <main className="waka-adm-main" data-held-scroller>
        {children}
      </main>
    </div>
  );
}
