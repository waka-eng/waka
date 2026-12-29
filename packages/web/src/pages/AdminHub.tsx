/**
 * `/admin` and `/admin/c/:groupId` — Admin broadcast hub (goal `broadcast-lists`).
 *
 * Production-safe admin surface gated server-side by `WAKA_ADMIN_HUB=1`,
 * `WAKA_COHORTS=1`, and `requireAdminUser` (verified allowlisted email).
 * - `/admin` lists every program with its people count, talk dates, and live talk.
 * - `/admin/c/:groupId` opens the paste-first `BroadcastComposer` for that exact
 *   program (with target in the URL, per-program drafts, people count in publish
 *   confirmation, and "Copy to another program").
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { BroadcastComposer } from "../components/BroadcastComposer";
import { JoinLink } from "../components/console/JoinLink";
import { Door } from "../components/Door";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { ApiError } from "../lib/api/http";
import {
  archiveAdminCohortList,
  createAdminCohort,
  createAdminCohortList,
  fetchAdminCohortLists,
  fetchAdminCohorts,
  publishAdminCohortList,
  updateAdminCohortList,
  type ApiAdminCohort,
  type ApiAuthoredBroadcastList,
  type BroadcastAuthorApi,
} from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { formatMessage, readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { momentNow } from "../lib/week-moment";
import { dateWords } from "../lib/words";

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

export default function AdminHub(): JSX.Element {
  const { groupId } = useParams<{ groupId?: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState({ name: "", timezone: "Asia/Seoul" });
  const [makingBusy, setMakingBusy] = useState(false);
  const [makeFailed, setMakeFailed] = useState(false);
  const copiedBanner = (location.state as { copiedToName?: string } | null)?.copiedToName ?? "";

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
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          setPhase("closed");
        } else {
          setPhase("unread");
        }
      });
    return () => controller.abort();
  }, [attempt]);

  const handleAuthError = useCallback(() => setPhase("closed"), []);

  const activeCohort = useMemo(
    () => (groupId ? cohorts.find((c) => c.id === groupId) ?? null : null),
    [cohorts, groupId],
  );
  const otherCohorts = useMemo(
    () => (groupId ? cohorts.filter((c) => c.id !== groupId).map((c) => ({ id: c.id, name: c.name })) : []),
    [cohorts, groupId],
  );

  const api = useMemo<BroadcastAuthorApi | null>(() => {
    if (!groupId) return null;
    return {
      list: async (signal) => (await fetchAdminCohortLists(groupId, signal)).lists,
      create: (input) => createAdminCohortList(groupId, input),
      update: (listId, input) => updateAdminCohortList(groupId, listId, input),
      publish: (listId, expectedRevision) => publishAdminCohortList(groupId, listId, expectedRevision),
      archive: (listId, expectedRevision) => archiveAdminCohortList(groupId, listId, expectedRevision),
    };
  }, [groupId]);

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
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        setPhase("closed");
      } else {
        setMakeFailed(true);
      }
    } finally {
      setMakingBusy(false);
    }
  }, [made, makingBusy, navigate]);

  const handleCopyToCohort = useCallback(
    async (targetCohortId: string, list: ApiAuthoredBroadcastList) => {
      const target = cohorts.find((c) => c.id === targetCohortId);
      await createAdminCohortList(targetCohortId, {
        title: list.title,
        intro: list.intro,
        groupMomentId: null,
        items: list.items.map((item) => ({
          kind: item.kind,
          body: item.body,
          secondaryText: item.secondaryText,
          attribution: item.attribution,
          url: item.kind === "link" ? item.url : null,
        })),
      });
      navigate(`/admin/c/${targetCohortId}`, {
        state: { copiedToName: target?.name ?? "" },
      });
    },
    [cohorts, navigate],
  );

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
      <main className="waka-page waka-console" data-admin-hub data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} gesture="/admin" />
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

  // `/admin/c/:groupId` — single program authoring
  if (groupId && api) {
    if (phase === "loading") {
      return (
        <main className="waka-page waka-console" data-admin-hub data-held-scroller>
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack: () => navigate("/admin") }} gesture={`/admin/c/${groupId}`} />
        </main>
      );
    }
    if (!activeCohort) {
      return (
        <main className="waka-page waka-console" data-admin-hub data-held-scroller>
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack: () => navigate("/admin") }} gesture={`/admin/c/${groupId}`} />
          <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
        </main>
      );
    }
    return (
      <main className="waka-page waka-console" data-admin-hub data-admin-cohort={activeCohort.id} data-held-scroller>
        <SurfaceHeader
          locale={locale}
          back={{ kind: "back", onBack: () => navigate("/admin") }}
          gesture={`/admin/c/${activeCohort.id}`}
        />
        <div className="waka-bc-head">
          <h1 className="waka-console-title" lang={textLang(activeCohort.name)}>
            {activeCohort.name}
          </h1>
          {activeCohort.seated ? (
            <Link to={`/cohort-console/c/${activeCohort.id}`} className="waka-bc-link-button" data-act="open-console">
              {say("adminOpenConsole")}
            </Link>
          ) : null}
        </div>
        <JoinLink joinCode={activeCohort.joinCode} locale={locale} />
        {copiedBanner ? (
          <p className="waka-bc-error" role="status" data-copied-to-program>
            {formatMessage(locale, "broadcastCopiedTo", { name: copiedBanner })}
          </p>
        ) : null}
        <BroadcastComposer
          key={activeCohort.id}
          locale={locale}
          api={api}
          targetLabel={activeCohort.name}
          peopleCount={activeCohort.people}
          canOpen={activeCohort.seated}
          storageId={`cohort:${activeCohort.id}`}
          moments={activeCohort.talks.map((talk) => ({ id: talk.id, title: talk.title }))}
          copyTargets={otherCohorts}
          onCopyToCohort={handleCopyToCohort}
          onAuthError={handleAuthError}
        />
      </main>
    );
  }

  // `/admin` — pick a program or make a new one
  const now = Date.now();
  return (
    <main className="waka-page waka-console" data-admin-hub data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} gesture="/admin" />
      <div className="waka-bc-head">
        <h1 className="waka-console-title">{say("adminHubTitle")}</h1>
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
