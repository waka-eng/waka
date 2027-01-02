/**
 * ═══ THE ADMIN PROGRAM CONSOLE (`/cohort-console*`) ═══════════════════════
 *
 * One short page per subject (Law 5), strictly admin-only:
 *   - `/cohort-console`          — 0 programs -> Make a program; 1 -> redirect to hub; 2+ -> program list
 *   - `/cohort-console/new`      — Make a program
 *   - `/cohort-console/c/:id`    — Program hub (join link + 7 doors; never calls `readPodReview`)
 *   - `…/talks`, `…/talks/new`, `…/talks/:momentId` — Read-first schedule + single talk editor & recording
 *   - `…/talks/new?paste`      — A whole schedule at once
 *   - `…/groupings`              — Teams, buses and tours: names pasted in, how many picked each
 *   - `…/lists`                  — Shared lists (`BroadcastComposer` with shared `cohort:<id>` draft)
 *   - `…/people`                 — Who joined (single consent summary + pod state)
 *   - `…/meetings`               — Evening 1:1 round with plain explanation & 2-press confirm
 *   - `…/pods`                   — 3-step pod workflow (Propose -> Review -> Something to make together)
 *   - `…/numbers`                — Read-only grouped totals
 *
 * TWO ADDRESSES, ONE SET OF PAGES (2026-12-30). A program was run in two
 * places: `/admin/c/:id` had its link, lists and people, and one more button
 * there led out of the admin menu to this console, with no way back but
 * WAKA's home. Talks, groupings, meetings, pods and numbers now also answer at
 * `/admin/c/:id/…`, inside the menu (`console-base.ts`).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { AdminRail, useConsoleBase } from "../components/console/console-base";
import { ConsoleFrame } from "../components/console/ConsoleFrame";
import { Door } from "../components/Door";
import { LoadingHome } from "../components/LoadingHome";
import { NotReached } from "../components/RequireAuth";
import { SurfaceBoundary } from "../components/SurfaceBoundary";

// Split every console sub-view into its own lazy chunk so opening one program
// page never pulls the talks editor, pods workflow, meetings, or composer.
const BroadcastComposer = lazy(() => import("../components/BroadcastComposer").then((m) => ({ default: m.BroadcastComposer })));
const ConsoleGroupings = lazy(() => import("../components/console/ConsoleGroupings").then((m) => ({ default: m.ConsoleGroupings })));
const ConsoleHome = lazy(() => import("../components/console/ConsoleHome").then((m) => ({ default: m.ConsoleHome })));
const ConsoleMeetings = lazy(() => import("../components/console/ConsoleMeetings").then((m) => ({ default: m.ConsoleMeetings })));
const ConsoleNumbers = lazy(() => import("../components/console/ConsoleNumbers").then((m) => ({ default: m.ConsoleNumbers })));
const ConsolePaste = lazy(() => import("../components/console/ConsolePaste").then((m) => ({ default: m.ConsolePaste })));
const ConsolePeople = lazy(() => import("../components/console/ConsolePeople").then((m) => ({ default: m.ConsolePeople })));
const ConsolePods = lazy(() => import("../components/console/ConsolePods").then((m) => ({ default: m.ConsolePods })));
const ConsoleTalk = lazy(() => import("../components/console/ConsoleTalk").then((m) => ({ default: m.ConsoleTalk })));
const ConsoleTalks = lazy(() => import("../components/console/ConsoleTalks").then((m) => ({ default: m.ConsoleTalks })));
import { useAgainByItself } from "../lib/again-by-itself";
import {
  createCohort,
  listCohortMoments,
  listMyCohorts,
  readCohortRoster,
  type ApiCohortMoment,
  type ApiCohortRoster,
} from "../lib/api/cohorts";
import { ApiError } from "../lib/api/http";
import {
  archiveCohortList,
  createCohortList,
  fetchAdminCohorts,
  fetchCohortLists,
  publishCohortList,
  updateCohortList,
  type ApiAdminCohort,
  type ApiAuthoredBroadcastList,
  type BroadcastAuthorApi,
} from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { formatMessage, readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { isTimeZone } from "../lib/words";

export type ConsoleView =
  | "index"
  | "new"
  | "home"
  | "talks"
  | "talk-new"
  | "talk"
  | "groupings"
  | "lists"
  | "people"
  | "meetings"
  | "pods"
  | "numbers";

interface OwnedProgram {
  id: string;
  name: string;
  timezone: string;
}

/** The server said so. A network failure says nothing about who they are. */
const saysNotOrganizer = (error: unknown) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404);

function ConsoleListsPage({
  cohortId,
  programName,
  otherPrograms,
  draftScope,
  locale,
  onBack,
  onCopiedTo,
}: {
  cohortId: string;
  programName: string;
  otherPrograms: OwnedProgram[];
  draftScope: ProfileStorageScope | null;
  locale: SupportedLocale;
  onBack: () => void;
  onCopiedTo: (targetId: string, targetName: string) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const location = useLocation();
  const [roster, setRoster] = useState<ApiCohortRoster | null>(null);
  const [moments, setMoments] = useState<ApiCohortMoment[]>([]);
  const copiedBanner = (location.state as { copiedToName?: string } | null)?.copiedToName ?? "";

  useEffect(() => {
    const controller = new AbortController();
    void readCohortRoster(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setRoster(found); })
      .catch(() => undefined);
    void listCohortMoments(cohortId, controller.signal)
      .then((found) => { if (!controller.signal.aborted) setMoments(found); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [cohortId]);

  const broadcastApi = useMemo<BroadcastAuthorApi>(
    () => ({
      list: (signal) => fetchCohortLists(cohortId, signal),
      create: (input) => createCohortList(cohortId, input),
      update: (listId, input) => updateCohortList(cohortId, listId, input),
      publish: (listId, expectedRevision) => publishCohortList(cohortId, listId, expectedRevision),
      archive: (listId, expectedRevision) => archiveCohortList(cohortId, listId, expectedRevision),
    }),
    [cohortId],
  );

  const handleCopyToCohort = useCallback(
    async (targetCohortId: string, list: ApiAuthoredBroadcastList) => {
      const target = otherPrograms.find((item) => item.id === targetCohortId);
      await createCohortList(targetCohortId, {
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
      onCopiedTo(targetCohortId, target?.name ?? "");
    },
    [onCopiedTo, otherPrograms],
  );

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`/cohort-console/c/${cohortId}/lists`}
    >
      <h1 className="waka-console-title">{say("broadcastHeading")}</h1>
      {copiedBanner ? (
        <p className="waka-bc-error" role="status" data-copied-to-program>
          {formatMessage(locale, "broadcastCopiedTo", { name: copiedBanner })}
        </p>
      ) : null}
      <section data-broadcasts>
        <BroadcastComposer
          key={cohortId}
          locale={locale}
          api={broadcastApi}
          targetLabel={programName}
          peopleCount={roster?.counts.students}
          hideHeading
          storageId={`cohort:${cohortId}`}
          draftScope={draftScope}
          moments={moments.map((talk) => ({ id: talk.id, title: talk.title }))}
          copyTargets={otherPrograms.map((item) => ({ id: item.id, name: item.name }))}
          onCopyToCohort={otherPrograms.length ? handleCopyToCohort : undefined}
        />
      </section>
    </ConsoleFrame>
  );
}

export default function CohortConsole({ view = "index" }: { view?: ConsoleView }): JSX.Element {
  const { groupId } = useParams<{ groupId?: string }>();
  const { admin } = useConsoleBase(groupId ?? "");
  const [cohorts, setCohorts] = useState<ApiAdminCohort[] | undefined>();
  /* The menu's own list. The page does not wait for it, and says nothing if it does not come. */
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    void fetchAdminCohorts(controller.signal).then((found) => { if (!controller.signal.aborted) setCohorts(found); }, () => undefined);
    return () => controller.abort();
  }, [admin]);
  const rail = useMemo(() => ({ cohorts, cohortId: groupId }), [cohorts, groupId]);
  return <AdminRail.Provider value={rail}><ConsolePages view={view} /></AdminRail.Provider>;
}

function ConsolePages({ view }: { view: ConsoleView }): JSX.Element {
  const { groupId, momentId } = useParams<{ groupId?: string; momentId?: string }>();
  const { profile, account } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base, admin } = useConsoleBase(groupId ?? "");
  /** Where the programs are, on the side they came in by. */
  const programs = admin ? "/admin/programs" : "/cohort-console";

  const accountId = account?.id;
  const profileId = profile?.id;
  const scope = useMemo(
    () => (accountId && profileId ? { accountId, profileId } : null),
    [accountId, profileId],
  );

  const [state, setState] = useState<"asking" | "none" | "not-organizer" | "unreached" | "in">("asking");
  const [owned, setOwned] = useState<OwnedProgram[]>([]);
  const [made, setMade] = useState({ name: "", timezone: "Asia/Seoul" });
  const [makingBusy, setMakingBusy] = useState(false);
  const makingBusyRef = useRef(false);
  const [makeAgain, setMakeAgain] = useState<"" | "again" | "timezone">("");

  const notAdmin = account?.isAdmin === false;

  const ask = useCallback(async () => {
    if (notAdmin) {
      setState("not-organizer");
      return;
    }
    try {
      const cohorts = await listMyCohorts();
      const mine = cohorts
        .filter((cohort) => cohort.role === "owner")
        .map((cohort) => ({ id: cohort.id, name: cohort.name, timezone: cohort.timezone || "Asia/Seoul" }));
      setOwned(mine);
      if (!mine.length) {
        setState(cohorts.length ? "not-organizer" : "none");
        return;
      }
      setState("in");
    } catch (error) {
      setState(saysNotOrganizer(error) ? "not-organizer" : "unreached");
    }
  }, [notAdmin]);

  useEffect(() => {
    void ask();
  }, [ask]);
  useAgainByItself(state === "unreached", ask);

  const make = async () => {
    if (!made.name.trim() || makingBusyRef.current) return;
    const timezone = made.timezone.trim() || "Asia/Seoul";
    if (!isTimeZone(timezone)) return setMakeAgain("timezone");
    makingBusyRef.current = true;
    setMakingBusy(true);
    setMakeAgain("");
    try {
      const { cohort } = await createCohort(made.name.trim(), timezone);
      forgetCohortMembership();
      const created: OwnedProgram = {
        id: cohort.id,
        name: cohort.name,
        timezone: cohort.timezone || timezone,
      };
      setOwned((prev) => [...prev.filter((item) => item.id !== created.id), created]);
      setMade({ name: "", timezone: created.timezone });
      setState("in");
      navigate(`/cohort-console/c/${created.id}`, { replace: state === "none" });
    } catch (error) {
      if (saysNotOrganizer(error)) setState("not-organizer");
      else setMakeAgain(error instanceof ApiError && error.status === 400 ? "timezone" : "again");
    } finally {
      makingBusyRef.current = false;
      setMakingBusy(false);
    }
  };

  if (state === "asking") {
    return (
      <ConsoleFrame locale={locale} back={admin ? { kind: "back", onBack: () => navigate(base) } : { kind: "close", onBack: () => navigate("/") }} gesture={admin ? base : "/cohort-console"}>
        {null}
      </ConsoleFrame>
    );
  }

  if (state === "unreached") return <NotReached askAgain={ask} />;

  if (state === "not-organizer") {
    return (
      <Door
        lang={locale === "ko-KR" ? "ko" : "en"}
        say={{ key: "not-organizer", line: say("consoleNotOrganizer") }}
        act={
          <Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">
            {say("cohortJoinContinue")}
          </Link>
        }
      />
    );
  }

  const makeForm = (backKind: "close" | "back", onBack: () => void, gesture: string) => (
    <ConsoleFrame locale={locale} back={{ kind: backKind, onBack }} gesture={gesture}>
      <h1 className="waka-console-title">{say("consoleMake")}</h1>
      <section className="waka-console-part" data-make-program>
        <label className="waka-console-field">
          <span>{say("consoleName")}</span>
          <input
            className="field-input"
            value={made.name}
            placeholder={say("consoleName")}
            lang={textLang(made.name)}
            onChange={(event) => {
              setMade((prev) => ({ ...prev, name: event.target.value }));
              if (makeAgain) setMakeAgain("");
            }}
          />
        </label>
        <label className="waka-console-field">
          <span>{say("consoleTimezone")}</span>
          <input
            className="field-input"
            value={made.timezone}
            placeholder={say("consoleTimezone")}
            onChange={(event) => {
              setMade((prev) => ({ ...prev, timezone: event.target.value }));
              if (makeAgain) setMakeAgain("");
            }}
          />
        </label>
        <div className="waka-console-row">
          <button
            type="button"
            className="waka-console-button"
            data-act="make"
            aria-busy={makingBusy || undefined}
            disabled={makingBusy || !made.name.trim()}
            onClick={() => void make()}
          >
            {say("consoleMake")}
          </button>
        </div>
        {makeAgain ? (
          <p className="waka-cohort-saver" role="status">
            {say(makeAgain === "timezone" ? "consoleTimezoneUnknown" : "worldPressAgain")}
          </p>
        ) : null}
      </section>
    </ConsoleFrame>
  );

  if (state === "none") {
    if (view !== "index" && view !== "new") return <Navigate to={programs} replace />;
    return makeForm("close", () => navigate("/"), "/cohort-console");
  }

  if (view === "new") {
    return makeForm(
      "back",
      () => navigate(owned.length === 1 ? `/cohort-console/c/${owned[0]!.id}` : "/cohort-console"),
      "/cohort-console/new",
    );
  }

  if (view === "index") {
    if (owned.length === 1) {
      return <Navigate to={`/cohort-console/c/${owned[0]!.id}`} replace />;
    }
    return (
      <ConsoleFrame locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} gesture="/cohort-console">
        <h1 className="waka-console-title">{say("consoleTitle")}</h1>
        <ul className="waka-week-list" data-console-programs>
          {owned.map((program) => (
            <li key={program.id} data-console-program={program.id}>
              <Link to={`/cohort-console/c/${program.id}`} className="waka-cohort-moment">
                <span lang={textLang(program.name)}>{program.name}</span>
                <span className="waka-cohort-when">{program.timezone}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="waka-console-foot">
          <Link to="/cohort-console/new" className="waka-bc-link-button" data-act="new-cohort">
            {say("consoleNewCohort")}
          </Link>
        </div>
      </ConsoleFrame>
    );
  }

  const active = owned.find((program) => program.id === groupId) ?? null;
  if (!active) {
    return <Navigate to={admin ? base : programs} replace />;
  }

  const hubPath = base;
  const otherPrograms = owned.filter((program) => program.id !== active.id);

  let page: JSX.Element;
  if (view === "home") {
    page = (
      <ConsoleHome
        cohortId={active.id}
        cohortName={active.name}
        multiplePrograms={owned.length > 1}
        locale={locale}
        onBack={() => navigate(owned.length > 1 ? "/cohort-console" : "/")}
      />
    );
  } else if (view === "talks") {
    page = (
      <ConsoleTalks
        cohortId={active.id}
        programName={active.name}
        timezone={active.timezone}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  } else if (view === "talk-new" && new URLSearchParams(search).has("paste")) {
    page = (
      <ConsolePaste
        cohortId={active.id}
        programName={active.name}
        timezone={active.timezone}
        locale={locale}
        onBack={() => navigate(`${hubPath}/talks`)}
        onDone={() => navigate(`${hubPath}/talks`, { replace: true })}
      />
    );
  } else if (view === "talk-new") {
    page = (
      <ConsoleTalk
        scope={scope}
        cohortId={active.id}
        programName={active.name}
        timezone={active.timezone}
        locale={locale}
        onBack={() => navigate(`${hubPath}/talks`)}
        onDone={() => navigate(`${hubPath}/talks`, { replace: true })}
      />
    );
  } else if (view === "talk") {
    page = (
      <ConsoleTalk
        scope={scope}
        cohortId={active.id}
        programName={active.name}
        timezone={active.timezone}
        momentId={momentId}
        locale={locale}
        onBack={() => navigate(`${hubPath}/talks`)}
        onDone={() => navigate(`${hubPath}/talks`, { replace: true })}
      />
    );
  } else if (view === "groupings") {
    page = (
      <ConsoleGroupings
        cohortId={active.id}
        programName={active.name}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  } else if (view === "lists") {
    page = (
      <ConsoleListsPage
        cohortId={active.id}
        programName={active.name}
        otherPrograms={otherPrograms}
        draftScope={scope}
        locale={locale}
        onBack={() => navigate(hubPath)}
        onCopiedTo={(targetId, targetName) =>
          navigate(`/cohort-console/c/${targetId}/lists`, { state: { copiedToName: targetName } })
        }
      />
    );
  } else if (view === "people") {
    page = (
      <ConsolePeople
        cohortId={active.id}
        programName={active.name}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  } else if (view === "meetings") {
    page = (
      <ConsoleMeetings
        cohortId={active.id}
        programName={active.name}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  } else if (view === "pods") {
    page = (
      <ConsolePods
        cohortId={active.id}
        programName={active.name}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  } else {
    page = (
      <ConsoleNumbers
        cohortId={active.id}
        programName={active.name}
        locale={locale}
        onBack={() => navigate(hubPath)}
      />
    );
  }

  return (
    <SurfaceBoundary key={view} surface="console">
      <Suspense fallback={<LoadingHome />}>{page}</Suspense>
    </SurfaceBoundary>
  );
}
