/**
 * `/admin/c/:groupId` — One program, whole (goal `admin-console`): its join
 * link, its talks, teams, meetings, pods and numbers, and its shared lists.
 *
 * The doors stand ONLY when `activeCohort.runs` is true (`role = 'owner'`).
 * Other admins can still copy the join link and share lists, with one quiet
 * line explaining the owner manages talks, people, and pods.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import {
  archiveAdminCohortList,
  createAdminCohortList,
  fetchAdminCohortLists,
  fetchAdminCohorts,
  publishAdminCohortList,
  updateAdminCohortList,
  type ApiAdminCohort,
  type ApiAuthoredBroadcastList,
  type BroadcastAuthorApi,
} from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import type { ProfileStorageScope } from "../../lib/profile-storage";
import { textLang } from "../../lib/text-lang";
import { useDelayedPending } from "../../lib/use-delayed-pending";
import { BroadcastComposer } from "../BroadcastComposer";
import { JoinLink } from "../console/JoinLink";
import { ProgramDoors } from "../console/ProgramDoors";
import { ProgramSpent } from "../console/ProgramSpent";
import { Door } from "../Door";
import { AdminShell } from "./AdminShell";

export function AdminProgram({
  groupId,
  locale,
  draftScope = null,
}: {
  groupId: string;
  locale: SupportedLocale;
  draftScope?: ProfileStorageScope | null;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const navigate = useNavigate();
  const location = useLocation();
  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
  const showLoadingSkeleton = useDelayedPending(phase === "loading", 200);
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
        if (error instanceof ApiError && error.status === 403) setPhase("closed");
        else if (error instanceof ApiError && error.status === 404) setPhase("off");
        else setPhase("unread");
      });
    return () => controller.abort();
  }, [attempt]);

  const handleAuthError = useCallback(() => setPhase("closed"), []);

  const activeCohort = useMemo(
    () => cohorts.find((cohort) => cohort.id === groupId) ?? null,
    [cohorts, groupId],
  );
  const otherCohorts = useMemo(
    () => cohorts.filter((cohort) => cohort.id !== groupId).map((cohort) => ({ id: cohort.id, name: cohort.name })),
    [cohorts, groupId],
  );

  const api = useMemo<BroadcastAuthorApi>(
    () => ({
      list: async (signal) => (await fetchAdminCohortLists(groupId, signal)).lists,
      create: (input) => createAdminCohortList(groupId, input),
      update: (listId, input) => updateAdminCohortList(groupId, listId, input),
      publish: (listId, expectedRevision) => publishAdminCohortList(groupId, listId, expectedRevision),
      archive: (listId, expectedRevision) => archiveAdminCohortList(groupId, listId, expectedRevision),
    }),
    [groupId],
  );

  const handleCopyToCohort = useCallback(
    async (targetCohortId: string, list: ApiAuthoredBroadcastList) => {
      const target = cohorts.find((cohort) => cohort.id === targetCohortId);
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

  if (phase === "off") {
    return (
      <AdminShell locale={locale} activeNav="programs" cohortsOn={false} dataAttr={{ "data-admin-hub": true }}>
        <div className="waka-adm-card">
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
      <AdminShell locale={locale} activeNav="programs" dataAttr={{ "data-admin-hub": true }}>
        <div className="waka-adm-card">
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

  if (phase === "loading") {
    return (
      <AdminShell locale={locale} activeNav="programs" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-hub": true }}>
        <div className="waka-adm-skel-stack" role="status" data-admin-program-loading>
          <span className="sr-only">{say("worldStillTrying")}</span>
          {showLoadingSkeleton ? (
            <>
              <div className="waka-adm-skel waka-adm-skel--kpi" aria-hidden="true" />
              <div className="waka-adm-skel waka-adm-skel--trend" aria-hidden="true" />
            </>
          ) : (
            <div className="waka-adm-skel--kpi" style={{ visibility: "hidden" }} aria-hidden="true" />
          )}
        </div>
      </AdminShell>
    );
  }

  if (!activeCohort) {
    return (
      <AdminShell locale={locale} activeNav="programs" cohortsOn cohorts={cohorts} dataAttr={{ "data-admin-hub": true }}>
        <div className="waka-adm-card">
          <p className="waka-cohort-saver">{say("adminMembersMissing")}</p>
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      locale={locale}
      activeNav="programs"
      cohortsOn
      cohorts={cohorts}
      activeCohortId={activeCohort.id}
      dataAttr={{ "data-admin-hub": true, "data-admin-cohort": activeCohort.id }}
    >
      <div className="waka-adm-topbar">
        <div>
          <h1 className="waka-adm-title" lang={textLang(activeCohort.name)}>
            {activeCohort.name}
          </h1>
          <p className="waka-adm-sub">
            {activeCohort.people === 1
              ? say("adminProgramOnePerson")
              : formatMessage(locale, "adminProgramPeople", { count: activeCohort.people })}{" "}
            · {activeCohort.timezone}
          </p>
        </div>
        <div className="waka-adm-actions">
          {activeCohort.seated ? (
            <Link to={`/admin/c/${activeCohort.id}/people`} className="waka-adm-btn waka-adm-btn--primary" data-act="open-people">
              {say("adminProgramPeopleDoor")}
            </Link>
          ) : null}
        </div>
      </div>

      {!activeCohort.runs ? (
        <p className="waka-cohort-saver" data-owner-only-note>
          {say("adminProgramOwnerOnly")}
        </p>
      ) : null}

      <div className="waka-adm-card">
        <JoinLink
          cohortId={activeCohort.id}
          joinCode={activeCohort.joinCode}
          joinOpen={activeCohort.joinOpen}
          locale={locale}
          onChanged={(joinOpen) => setCohorts((all) => all.map((one) => (one.id === activeCohort.id ? { ...one, joinOpen } : one)))}
        />
      </div>

      {activeCohort.runs ? (
        <ProgramDoors
          cohortId={activeCohort.id}
          locale={locale}
          lines={{ pods: say("adminPodsHint") }}
          without={["people", "lists"]}
        />
      ) : null}
      <ProgramSpent spent={activeCohort.spent} locale={locale} />

      {copiedBanner ? (
        <p className="waka-bc-error" role="status" data-copied-to-program>
          {formatMessage(locale, "broadcastCopiedTo", { name: copiedBanner })}
        </p>
      ) : null}

      <div className="waka-adm-card">
        <BroadcastComposer
          key={activeCohort.id}
          locale={locale}
          api={api}
          targetLabel={activeCohort.name}
          peopleCount={activeCohort.people}
          canOpen={activeCohort.seated}
          storageId={`cohort:${activeCohort.id}`}
          draftScope={draftScope}
          moments={activeCohort.talks.map((talk) => ({ id: talk.id, title: talk.title }))}
          copyTargets={otherCohorts}
          onCopyToCohort={handleCopyToCohort}
          onAuthError={handleAuthError}
        />
      </div>
    </AdminShell>
  );
}
