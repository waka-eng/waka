/**
 * `/admin/programs` — Program list and inline creation form (goal `admin-console`).
 *
 * Moved cleanly from the previous `/admin` root so `/admin` can stay open
 * when `WAKA_COHORTS` is off.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import { createAdminCohort, fetchAdminCohorts, type ApiAdminCohort } from "../../lib/api/lists";
import { forgetCohortMembership } from "../../lib/cohort-membership";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { momentNow } from "../../lib/week-moment";
import { isTimeZone, shortDateIn } from "../../lib/words";
import { Door } from "../Door";
import { AdminShell } from "./AdminShell";

function talkDateSpan(cohort: ApiAdminCohort, locale: SupportedLocale): string {
  if (!cohort.talks.length) return "";
  const firstMs = Date.parse(cohort.talks[0]!.startsAt);
  const lastMs = Date.parse(cohort.talks[cohort.talks.length - 1]!.endsAt);
  if (!Number.isFinite(firstMs)) return "";
  /* On the program's clock, wherever the admin is: a morning in Seoul is the evening before in California. */
  const first = shortDateIn(firstMs, cohort.timezone, locale);
  if (!Number.isFinite(lastMs)) return first;
  const last = shortDateIn(lastMs, cohort.timezone, locale);
  return first === last ? first : formatMessage(locale, "consoleTalkSpan", { start: first, end: last });
}

export function AdminPrograms({
  locale,
}: {
  locale: SupportedLocale;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const navigate = useNavigate();

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState({ name: "", timezone: "Asia/Seoul" });
  const [makingBusy, setMakingBusy] = useState(false);
  const makingBusyRef = useRef(false);
  const [makeFailed, setMakeFailed] = useState<"" | "again" | "timezone">("");

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminCohorts(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setCohorts(rows);
        setPhase("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) setPhase("closed");
        else if (error instanceof ApiError && error.status === 404) setPhase("off");
        else setPhase("unread");
      });
    return () => controller.abort();
  }, [attempt]);

  const handleCreateCohort = useCallback(async () => {
    const name = made.name.trim();
    const timezone = made.timezone.trim() || "Asia/Seoul";
    if (!name || makingBusyRef.current) return;
    if (!isTimeZone(timezone)) return setMakeFailed("timezone");
    makingBusyRef.current = true;
    setMakingBusy(true);
    setMakeFailed("");
    try {
      const created = await createAdminCohort(name, timezone);
      forgetCohortMembership();
      setCohorts((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      setMade({ name: "", timezone });
      setMaking(false);
      navigate(`/admin/c/${created.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setPhase("closed");
      else if (error instanceof ApiError && error.status === 404) setPhase("off");
      else setMakeFailed(error instanceof ApiError && error.status === 400 ? "timezone" : "again");
    } finally {
      makingBusyRef.current = false;
      setMakingBusy(false);
    }
  }, [made, navigate]);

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

  if (phase === "off") {
    return (
      <AdminShell locale={locale} activeNav="programs" cohortsOn={false} dataAttr={{ "data-admin-programs": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminDoorPrograms")}</h1>
          <p className="waka-cohort-saver" data-programs-off>
            {say("adminProgramsOff")}
          </p>
          <Link to="/admin" className="waka-adm-btn">
            {say("adminBackToAdmin")}
          </Link>
        </div>
      </AdminShell>
    );
  }

  if (phase === "unread") {
    return (
      <AdminShell locale={locale} activeNav="programs" dataAttr={{ "data-admin-programs": true }}>
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminDoorPrograms")}</h1>
          <p className="waka-cohort-saver" role="status">
            {say("notReached")}
          </p>
          <button type="button" className="waka-adm-btn" onClick={() => setAttempt((n) => n + 1)}>
            {say("worldRetry")}
          </button>
        </div>
      </AdminShell>
    );
  }

  const now = Date.now();
  return (
    <AdminShell locale={locale} activeNav="programs" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-programs": true }}>
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title">{say("adminDoorPrograms")}</h1>
          <p className="waka-adm-sub">
            {say("adminDoorProgramsHint")} · {say("adminPickProgram")}
          </p>
        </div>
        <button
          type="button"
          className="waka-adm-btn waka-adm-btn--primary"
          data-act="new-program"
          onClick={() => {
            setMakeFailed("");
            setMaking((was) => !was);
          }}
        >
          {say("consoleNewCohort")}
        </button>
      </div>

      {making ? (
        <section className="waka-adm-card" data-admin-new-program>
          <h2 className="waka-adm-card-title">{say("consoleMake")}</h2>
          <div className="waka-adm-grid-2">
            <label className="waka-console-field">
              <span>{say("consoleName")}</span>
              <input
                className="waka-adm-input"
                value={made.name}
                placeholder={say("consoleName")}
                lang={textLang(made.name)}
                onChange={(event) => {
                  setMade((prev) => ({ ...prev, name: event.target.value }));
                  if (makeFailed) setMakeFailed("");
                }}
              />
            </label>
            <label className="waka-console-field">
              <span>{say("consoleTimezone")}</span>
              <input
                className="waka-adm-input"
                value={made.timezone}
                placeholder={say("consoleTimezone")}
                onChange={(event) => {
                  setMade((prev) => ({ ...prev, timezone: event.target.value }));
                  if (makeFailed) setMakeFailed("");
                }}
              />
            </label>
          </div>
          <div className="waka-adm-actions">
            <button
              type="button"
              className="waka-adm-btn waka-adm-btn--primary"
              data-act="make-program"
              aria-busy={makingBusy || undefined}
              disabled={makingBusy || !made.name.trim()}
              onClick={() => void handleCreateCohort()}
            >
              {say("consoleMake")}
            </button>
            <button
              type="button"
              className="waka-adm-btn"
              disabled={makingBusy}
              onClick={() => {
                setMaking(false);
                setMakeFailed("");
              }}
            >
              {say("broadcastCancelEdit")}
            </button>
          </div>
          {makeFailed ? (
            <p className="waka-bc-error" role="alert">
              {say(makeFailed === "timezone" ? "consoleTimezoneUnknown" : "worldPressAgain")}
            </p>
          ) : null}
        </section>
      ) : null}

      {phase === "ready" && cohorts.length === 0 ? (
        <div className="waka-adm-card">
          <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
        </div>
      ) : (
        <div className="waka-adm-grid-3" data-admin-program-list>
          {cohorts.map((cohort) => {
            const live = momentNow(cohort.talks, now);
            const dates = talkDateSpan(cohort, locale);
            return (
              <article key={cohort.id} className="waka-adm-card" data-admin-program={cohort.id}>
                <div className="waka-adm-card-head">
                  <strong className="waka-adm-bucket-name" lang={textLang(cohort.name)}>
                    {cohort.name}
                  </strong>
                  <span className={`waka-adm-pill${cohort.runs ? " waka-adm-pill--warm" : ""}`}>
                    {cohort.runs ? say("adminMembersOwnerBadge") : say("adminHubTitle")}
                  </span>
                </div>
                <p className="waka-adm-card-meta">
                  {cohort.people === 1
                    ? say("adminProgramOnePerson")
                    : formatMessage(locale, "adminProgramPeople", { count: cohort.people })}
                  {dates ? ` · ${dates}` : ""}
                  {live ? ` · ${say("togetherNowLabel")}: ${live.title}` : ""}
                </p>
                <div className="waka-adm-kv">
                  <span className="waka-adm-kv-label">{cohort.timezone}</span>
                  {cohort.joinOpen === false ? <span data-link-closed>{say("adminPeopleJoinLinkClosed")}</span> : <span className="waka-adm-mono">{cohort.joinCode}</span>}
                </div>
                <div className="waka-adm-actions">
                  <Link to={`/admin/c/${cohort.id}`} className="waka-adm-btn waka-adm-btn--primary">
                    {say("adminSendOpenProgram")}
                  </Link>
                  {cohort.seated ? (
                    <Link to={`/admin/c/${cohort.id}/people`} className="waka-adm-btn">
                      {say("adminProgramPeopleDoor")}
                    </Link>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
