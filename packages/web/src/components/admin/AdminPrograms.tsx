/**
 * `/admin/programs` — Program list and inline creation form (goal `admin-console`).
 *
 * Moved cleanly from the previous `/admin` root so `/admin` can stay open
 * when `WAKA_COHORTS` is off.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import { createAdminCohort, fetchAdminCohorts, type ApiAdminCohort } from "../../lib/api/lists";
import { forgetCohortMembership } from "../../lib/cohort-membership";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { momentNow } from "../../lib/week-moment";
import { dateWords } from "../../lib/words";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

function talkDateSpan(cohort: ApiAdminCohort, locale: SupportedLocale): string {
  if (!cohort.talks.length) return "";
  const firstMs = Date.parse(cohort.talks[0]!.startsAt);
  const lastMs = Date.parse(cohort.talks[cohort.talks.length - 1]!.endsAt);
  if (!Number.isFinite(firstMs)) return "";
  const now = Date.now();
  const first = dateWords(firstMs, now, locale);
  if (!Number.isFinite(lastMs)) return first;
  const last = dateWords(lastMs, now, locale);
  return first === last ? first : `${first} · ${last}`;
}

export function AdminPrograms({
  locale,
  onBack,
}: {
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const navigate = useNavigate();

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState({ name: "", timezone: "Asia/Seoul" });
  const [makingBusy, setMakingBusy] = useState(false);
  const [makeFailed, setMakeFailed] = useState(false);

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
    if (!name || makingBusy) return;
    setMakingBusy(true);
    setMakeFailed(false);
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
      else setMakeFailed(true);
    } finally {
      setMakingBusy(false);
    }
  }, [made, makingBusy, navigate]);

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
      <main className="waka-page waka-console" data-admin-programs data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/programs" />
        <h1 className="waka-console-title">{say("adminDoorPrograms")}</h1>
        <p className="waka-cohort-saver" data-programs-off>
          {say("adminProgramsOff")}
        </p>
        <Link to="/admin" className="waka-bc-link-button">
          {say("adminBackToAdmin")}
        </Link>
      </main>
    );
  }

  if (phase === "unread") {
    return (
      <main className="waka-page waka-console" data-admin-programs data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/programs" />
        <h1 className="waka-console-title">{say("adminDoorPrograms")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  const now = Date.now();
  return (
    <main className="waka-page waka-console" data-admin-programs data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/programs" />
      <div className="waka-bc-head">
        <h1 className="waka-console-title">{say("adminDoorPrograms")}</h1>
        <button
          type="button"
          className="waka-console-button"
          data-act="new-program"
          onClick={() => {
            setMakeFailed(false);
            setMaking((was) => !was);
          }}
        >
          {say("consoleNewCohort")}
        </button>
      </div>
      {making ? (
        <section className="waka-console-part" data-admin-new-program>
          <span className="waka-became-what">{say("consoleMake")}</span>
          <label className="waka-console-field">
            <span>{say("consoleName")}</span>
            <input
              className="field-input"
              value={made.name}
              placeholder={say("consoleName")}
              lang={textLang(made.name)}
              onChange={(event) => setMade((prev) => ({ ...prev, name: event.target.value }))}
            />
          </label>
          <label className="waka-console-field">
            <span>{say("consoleTimezone")}</span>
            <input
              className="field-input"
              value={made.timezone}
              placeholder={say("consoleTimezone")}
              onChange={(event) => setMade((prev) => ({ ...prev, timezone: event.target.value }))}
            />
          </label>
          <div className="waka-console-row">
            <button
              type="button"
              className="waka-console-button"
              data-act="make-program"
              disabled={makingBusy || !made.name.trim()}
              onClick={() => void handleCreateCohort()}
            >
              {say("consoleMake")}
            </button>
            <button
              type="button"
              className="waka-console-button"
              disabled={makingBusy}
              onClick={() => {
                setMaking(false);
                setMakeFailed(false);
              }}
            >
              {say("broadcastCancelEdit")}
            </button>
          </div>
          {makeFailed ? (
            <p className="waka-bc-error" role="alert">
              {say("worldPressAgain")}
            </p>
          ) : null}
        </section>
      ) : null}
      <p className="waka-cohort-saver">{say("adminPickProgram")}</p>
      {phase === "ready" && cohorts.length === 0 ? (
        <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
      ) : (
        <ul className="waka-week-list" data-admin-program-list>
          {cohorts.map((cohort) => {
            const live = momentNow(cohort.talks, now);
            const dates = talkDateSpan(cohort, locale);
            return (
              <li key={cohort.id} data-admin-program={cohort.id}>
                <Link to={`/admin/c/${cohort.id}`} className="waka-cohort-moment">
                  <span lang={textLang(cohort.name)}>{cohort.name}</span>
                  <span className="waka-cohort-when">
                    {cohort.people === 1
                      ? say("adminProgramOnePerson")
                      : formatMessage(locale, "adminProgramPeople", { count: cohort.people })}
                    {dates ? ` · ${dates}` : ""}
                    {live ? ` · ${say("togetherNowLabel")}: ${live.title}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
