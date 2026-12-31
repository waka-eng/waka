/**
 * `/admin`, and `/admin/analytics`, which was a page of its own: what needs doing,
 * then the numbers (`AdminAnalyticsBody`).
 *
 * Fetches `GET /api/admin/analytics` once (no duplicate `/status` round-trip)
 * plus `/people-reports/waiting` for the two who read reports, derives
 * left-rail status and `cohortsOn` from the single payload, and surfaces
 * clear loading, closed, and retryable error states so the workspace never goes blank.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  fetchAdminAnalytics,
  type ApiAdminAnalytics,
  type ApiAdminAnalyticsStatus,
} from "../../lib/api/admin-analytics";
import { ApiError } from "../../lib/api/http";
import { fetchAdminCohorts, type ApiAdminCohort } from "../../lib/api/lists";
import { adminTodos, type AdminTodo } from "../../lib/admin-todo";
import { fetchReportsWaiting } from "../../lib/api/people-reports";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { Door } from "../Door";
import { AdminAnalyticsBody } from "./AdminAnalytics";
import { AdminShell } from "./AdminShell";

function todoWords(todo: AdminTodo, locale: SupportedLocale): string {
  switch (todo.kind) {
    case "reports": return t(locale, todo.late ? "adminTodoReportsLate" : "adminTodoReports");
    case "talks": return todo.count === 1
      ? formatMessage(locale, "adminTodoTalk", { talk: todo.talk })
      : formatMessage(locale, "adminTodoTalks", { count: todo.count });
    case "drafts": return formatMessage(locale, "adminTodoDrafts", { count: todo.count });
    case "noTalks": return t(locale, "adminTodoNoTalks");
    case "nobody": return t(locale, "adminTodoNobody");
  }
}

export function AdminHome({
  locale,
}: {
  locale: SupportedLocale;
  onClose?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [analytics, setAnalytics] = useState<ApiAdminAnalytics | null>(null);
  const [attempt, setAttempt] = useState(0);
  /* Null for everybody but the two who read reports: to them the server says there is no such page, and no door is drawn. */
  const [reports, setReports] = useState<{ waiting: boolean; late: boolean; unreadable: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminAnalytics(controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setAnalytics(found);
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

  const programsOn = Boolean(analytics && analytics.programs.state !== "off");
  /* Null until they are read, or when they could not be: then nothing is said, not "nothing to do". */
  const [cohorts, setCohorts] = useState<ApiAdminCohort[] | null>(null);
  useEffect(() => {
    if (!programsOn) return;
    const controller = new AbortController();
    void fetchAdminCohorts(controller.signal).then((rows) => { if (!controller.signal.aborted) setCohorts(rows); }, () => undefined);
    return () => controller.abort();
  }, [programsOn]);
  const todos = cohorts ? adminTodos(cohorts, reports, Date.now()) : null;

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

  const cohortsOn = analytics ? analytics.programs.state !== "off" : undefined;
  const derivedStatus: ApiAdminAnalyticsStatus | null = analytics
    ? { asOf: analytics.asOf, cohorts: analytics.programs.state !== "off", running: analytics.running }
    : null;

  return (
    <AdminShell
      locale={locale}
      activeNav="overview"
      status={derivedStatus}
      cohortsOn={cohortsOn}
      reports={reports}
      dataAttr={{ "data-admin-home": true }}
    >
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminNavOverview")}</h1>
          <p className="waka-adm-sub">{say("adminDoorAnalyticsHint")}</p>
        </div>
        {analytics ? (
          <span className="waka-adm-fresh-pill" data-analytics-window>
            {formatMessage(locale, "adminAnalyticsWindow", { from: analytics.days.from, to: analytics.days.to })}
          </span>
        ) : null}
      </div>

      {phase === "unread" ? (
        <div className="waka-adm-card" data-admin-home-error>
          <p className="waka-cohort-saver" role="status">
            {say("notReached")}
          </p>
          <button type="button" className="waka-adm-btn" data-act="retry-admin-home" onClick={() => setAttempt((n) => n + 1)}>
            {say("worldRetry")}
          </button>
        </div>
      ) : analytics ? (
        <>
          {todos ? (
            <section className="waka-adm-section" data-admin-todo>
              <header className="waka-adm-section-head">
                <h2 className="waka-adm-section-title">{say("adminTodoTitle")}</h2>
              </header>
              {todos.length === 0 ? <p className="waka-adm-card-meta">{say("adminTodoNone")}</p> : (
                <ul className="waka-adm-todo">
                  {todos.map((todo) => (
                    <li key={todo.kind + todo.to}>
                      <Link to={todo.to} className="waka-adm-todo-row" data-todo={todo.kind}>
                        <span>{todoWords(todo, locale)}</span>
                        {"program" in todo ? <span className="waka-adm-card-meta" lang={textLang(todo.program)}>{todo.program}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          <AdminAnalyticsBody data={analytics} locale={locale} />
        </>
      ) : (
        <div className="waka-adm-card" role="status" data-admin-home-loading>
          <p className="waka-cohort-saver">{say("worldStillTrying")}</p>
        </div>
      )}
    </AdminShell>
  );
}
