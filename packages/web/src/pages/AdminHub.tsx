/**
 * `/admin` — Admin hub shell (goal `broadcast-lists`, Phase 5).
 *
 * Production-safe admin surface gated server-side by `WAKA_ADMIN_HUB=1` and
 * `requireAdminUser` (verified allowlisted email). Ships the Broadcasts tab
 * for publishing global lists (`audience = 'everyone'`).
 */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { BroadcastComposer } from "../components/BroadcastComposer";
import { Door } from "../components/Door";
import { SurfaceHeader } from "../components/SurfaceHeader";
import {
  archiveAdminList,
  createAdminList,
  fetchAdminLists,
  publishAdminList,
  updateAdminList,
  type BroadcastAuthorApi,
} from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t, type SupportedLocale } from "../lib/i18n";

export default function AdminHub(): JSX.Element {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [closed, setClosed] = useState(false);

  const api = useMemo<BroadcastAuthorApi>(
    () => ({
      list: (signal) => fetchAdminLists(signal),
      create: (input) => createAdminList(input),
      update: (listId, input) => updateAdminList(listId, input),
      publish: (listId, expectedRevision) => publishAdminList(listId, expectedRevision),
      archive: (listId, expectedRevision) => archiveAdminList(listId, expectedRevision),
    }),
    [],
  );

  if (closed) {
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

  return (
    <main className="waka-page waka-console" data-admin-hub data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} />
      <h1 className="waka-console-title">{say("adminHubTitle")}</h1>
      <nav className="waka-broadcast-tabs" aria-label={say("adminHubTitle")}>
        <button type="button" className="waka-broadcast-tab" data-active="1">
          {say("adminHubTabBroadcasts")}
        </button>
      </nav>
      <BroadcastComposer locale={locale} api={api} onAuthError={() => setClosed(true)} />
    </main>
  );
}
