/**
 * `/admin/c/:groupId` — One program's join link, shared lists, and owner link
 * into `/cohort-console/c/:groupId` (goal `admin-console`).
 *
 * Shows "Manage program" ONLY when `activeCohort.runs` is true (`role = 'owner'`).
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
import { BroadcastComposer } from "../BroadcastComposer";
import { JoinLink } from "../console/JoinLink";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

export function AdminProgram({
  groupId,
  locale,
  draftScope = null,
  onBack,
}: {
  groupId: string;
  locale: SupportedLocale;
  draftScope?: ProfileStorageScope | null;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const navigate = useNavigate();
  const location = useLocation();
  const [cohorts, setCohorts] = useState<ApiAdminCohort[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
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
      <main className="waka-page waka-console" data-admin-hub data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}`} />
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
      <main className="waka-page waka-console" data-admin-hub data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}`} />
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  if (phase === "loading") {
    return (
      <main className="waka-page waka-console" data-admin-hub data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}`} />
      </main>
    );
  }

  if (!activeCohort) {
    return (
      <main className="waka-page waka-console" data-admin-hub data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}`} />
        <p className="waka-cohort-saver">{say("adminProgramNone")}</p>
      </main>
    );
  }

  return (
    <main className="waka-page waka-console" data-admin-hub data-admin-cohort={activeCohort.id} data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${activeCohort.id}`} />
      <div className="waka-bc-head">
        <h1 className="waka-console-title" lang={textLang(activeCohort.name)}>
          {activeCohort.name}
        </h1>
        <div className="waka-bc-acts">
          {activeCohort.seated ? (
            <Link to={`/admin/c/${activeCohort.id}/people`} className="waka-bc-link-button" data-act="open-people">
              {say("adminProgramPeopleDoor")}
            </Link>
          ) : null}
          {activeCohort.runs ? (
            <Link to={`/cohort-console/c/${activeCohort.id}`} className="waka-bc-link-button" data-act="open-console">
              {say("adminOpenConsole")}
            </Link>
          ) : null}
        </div>
      </div>
      {!activeCohort.runs ? (
        <p className="waka-cohort-saver" data-owner-only-note>
          {say("adminProgramOwnerOnly")}
        </p>
      ) : null}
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
        draftScope={draftScope}
        moments={activeCohort.talks.map((talk) => ({ id: talk.id, title: talk.title }))}
        copyTargets={otherCohorts}
        onCopyToCohort={handleCopyToCohort}
        onAuthError={handleAuthError}
      />
    </main>
  );
}
