/**
 * `/together` & `/together/c/:groupId[/t/:momentId|/people|/week]`
 * (goal `broadcast-lists` + `the-week-comes-home`).
 *
 * Kept in ONE lazy chunk so every program page opens offline once prefetched.
 * - `/together`:
 *     0 programs -> `/`
 *     1 program  -> `/together/c/:id`
 *     2+ programs -> plain list of programs (name, dot if unread, live talk if any)
 * - `/together/c/:groupId` -> `CohortHome` (doors to Now, Your week, Shared lists, Talks, People)
 * - `/together/c/:groupId/t/:momentId` -> `CohortTalk`
 * - `/together/c/:groupId/people` -> `CohortPeople`
 * - `/together/c/:groupId/week` -> `CohortYourWeek`
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { CohortHome } from "../components/CohortHome";
import { CohortPeople } from "../components/CohortPeople";
import { CohortTalk } from "../components/CohortTalk";
import { CohortYourWeek } from "../components/CohortYourWeek";
import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { useAgainByItself } from "../lib/again-by-itself";
import { fetchReadableLists, type ApiReaderBroadcastListSummary } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { handToHome, type BarPress } from "../lib/bar-handoff";
import { forgetCohortMembership, forgetCohortSeat } from "../lib/cohort-membership";
import { forgetCohortPlacements } from "../lib/cohort-placement";
import { readStoredLocale, t } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { useCohortSeat } from "../lib/use-cohort-seat";
import { forgetTogetherLists } from "../lib/use-together-door";
import { momentNow } from "../lib/week-moment";

export default function Together({
  view = "home",
}: {
  view?: "home" | "talk" | "people" | "week";
}): JSX.Element {
  const { groupId, momentId } = useParams<{ groupId?: string; momentId?: string }>();
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const scope = useMemo(
    () => (account && profile ? { accountId: account.id, profileId: profile.id } : null),
    [account?.id, profile?.id],
  );

  const cohort = useCohortSeat(scope);
  const seats = cohort.seats;
  const owner = scope ? JSON.stringify([scope.accountId, scope.profileId]) : "";
  const [listed, setListed] = useState<{ owner: string; rows: ApiReaderBroadcastListSummary[]; phase: "loading" | "ready" | "unread" }>({ owner: "", rows: [], phase: "loading" });
  const lists = listed.owner === owner && owner ? listed.rows : [];
  const listsPhase = listed.owner === owner && owner ? listed.phase : "loading";
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!scope) return;
    if (cohort.asked && seats.length === 0) {
      setListed({ owner, rows: [], phase: "ready" });
      return;
    }
    const controller = new AbortController();
    setListed((was) => ({ owner, rows: was.owner === owner ? was.rows : [], phase: "loading" }));
    void fetchReadableLists(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setListed({ owner, rows, phase: "ready" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setListed({ owner, rows: [], phase: "unread" });
      });
    return () => controller.abort();
  }, [owner, cohort.asked, seats.length, attempt]);

  const retryLists = useCallback(() => setAttempt((n) => n + 1), []);
  useAgainByItself(listsPhase === "unread", retryLists);

  // Escape on `/together` program list returns Home.
  useEffect(() => {
    if (groupId) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      navigate("/");
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [groupId, navigate]);

  const handleLeaveCohort = useCallback(
    (leftGroupId: string) => {
      if (!scope) return;
      const remaining = seats.filter((s) => s.id !== leftGroupId);
      forgetCohortPlacements(scope, leftGroupId);
      forgetCohortMembership();
      forgetCohortSeat(scope, leftGroupId);
      cohort.forget(leftGroupId);
      forgetTogetherLists(scope.profileId);
      if (remaining.length === 0) {
        navigate("/", { replace: true });
      } else if (remaining.length === 1) {
        navigate(`/together/c/${remaining[0]!.id}`, { replace: true });
      } else {
        navigate("/together", { replace: true });
      }
    },
    [scope, seats, cohort, navigate],
  );

  const handleHandToHome = useCallback(
    (press: BarPress) => {
      if (!scope) return;
      handToHome(press, scope);
      navigate("/");
    },
    [navigate, scope],
  );

  if (!scope) return <LoadingHome />;

  // `/together` (no groupId): 0 -> Home, 1 -> direct to program, 2+ -> plain list of programs
  if (!groupId) {
    if (seats.length === 0) {
      if (!cohort.asked) return <LoadingHome />;
      return <Navigate to="/" replace />;
    }
    if (seats.length === 1) {
      if (!cohort.asked) return <LoadingHome />;
      return <Navigate to={`/together/c/${seats[0]!.id}`} replace />;
    }

    const now = Date.now();
    return (
      <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-together data-held-scroller>
        <div className="waka-week-column">
          <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} gesture="/together" />
          <h1 className="waka-together-title">{say("togetherDoor")}</h1>
          <ul className="waka-week-list" data-program-list>
            {seats.map((seat) => {
              const unread = lists.some((row) => row.groupId === seat.id && row.isNew);
              const liveTalk = momentNow(seat.moments, now);
              return (
                <li key={seat.id} data-program={seat.id}>
                  <Link to={`/together/c/${seat.id}`} className="waka-cohort-moment">
                    <span className="waka-together-row">
                      <span lang={textLang(seat.name)}>{seat.name || say("togetherDoor")}</span>
                      {unread ? (
                        <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
                      ) : null}
                    </span>
                    {liveTalk ? (
                      <span className="waka-cohort-when" lang={textLang(liveTalk.title)}>
                        {say("togetherNowLabel")} · {liveTalk.title}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </main>
    );
  }

  // `/together/c/:groupId` and its sub-pages
  const activeSeat = seats.find((s) => s.id === groupId) ?? null;
  if (!activeSeat) {
    if (!cohort.asked) return <LoadingHome />;
    return <Navigate to={seats.length ? "/together" : "/"} replace />;
  }

  const programPath = `/together/c/${activeSeat.id}`;
  const cohortLists = lists.filter((row) => row.groupId === activeSeat.id);

  if (view === "people") {
    return (
      <CohortPeople
        key={`${owner}:${activeSeat.id}`}
        scope={scope}
        cohortId={activeSeat.id}
        locale={locale}
        onBack={() => navigate(programPath)}
        onLeft={() => handleLeaveCohort(activeSeat.id)}
      />
    );
  }

  if (view === "week") {
    return (
      <CohortYourWeek
        key={`${owner}:${activeSeat.id}`}
        scope={scope}
        cohortId={activeSeat.id}
        locale={locale}
        onBack={() => navigate(programPath)}
      />
    );
  }

  if (view === "talk") {
    const moment = activeSeat.moments.find((m) => m.id === momentId) ?? null;
    if (!moment) {
      if (!cohort.asked) return <LoadingHome />;
      return <Navigate to={programPath} replace />;
    }
    const talkLists = cohortLists.filter((row) => row.groupMomentId === moment.id);
    /* From its session in the program's place, "<" goes back there. */
    const fromPlace = Boolean((location.state as { fromPlace?: boolean } | null)?.fromPlace);
    const focusNote = Boolean((location.state as { focusNote?: boolean } | null)?.focusNote);
    return (
      <CohortTalk
        scope={scope}
        cohortId={activeSeat.id}
        cohortName={activeSeat.name || undefined}
        moment={moment}
        timezone={activeSeat.timezone}
        locale={locale}
        lists={talkLists}
        fromPath={`${programPath}/t/${moment.id}`}
        autoFocusNote={focusNote}
        onBack={() => (fromPlace ? navigate(-1) : navigate(programPath))}
        onHandToHome={handleHandToHome}
      />
    );
  }

  const hasMultiple = seats.length > 1;
  return (
    <CohortHome
      key={`${owner}:${activeSeat.id}`}
      scope={scope}
      told={cohort.again}
      seat={activeSeat}
      lists={cohortLists}
      listsPhase={listsPhase}
      onRetryLists={retryLists}
      backKind={hasMultiple ? "back" : "close"}
      onBack={() => navigate(hasMultiple ? "/together" : "/")}
      locale={locale}
    />
  );
}
