/**
 * Unified Admin Console router (`/admin*`, goal `admin-console`).
 *
 * One lazy chunk hosting five calm pages (Law 5: one page, one subject):
 * - `/admin`              — Analytics (works even when cohorts are off).
 *   `/admin/analytics` was the same numbers at a second address, and opens this
 * - `/admin/send`         — Write once, share with 1+ programs atomically
 * - `/admin/programs`     — Program list and inline creation form
 * - `/admin/c/:groupId`   — One program: join link, its own pages, and lists. Those pages
 *   (`…/talks`, `groupings`, `meetings`, `pods`, `numbers`) are `CohortConsole`'s, in this menu
 * - `/admin/reports`      — What people reported, for the two who read it
 */
import { lazy, Suspense } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { AdminProgram } from "../components/admin/AdminProgram";
import { AdminProgramPeople } from "../components/admin/AdminProgramPeople";
import { AdminPrograms } from "../components/admin/AdminPrograms";
import { AdminPush } from "../components/admin/AdminPush";
import { AdminReports } from "../components/admin/AdminReports";
import { AdminSend } from "../components/admin/AdminSend";
import { LoadingHome } from "../components/LoadingHome";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, type SupportedLocale } from "../lib/i18n";

// Split only the heavy Recharts analytics view (`AdminHome`, ~490 kB) into its own
// lazy chunk; splitting the smaller admin views fragments shared `files.app` chunks
// and inflates `index.html` past `HELLO_BUDGET` when dev flags are enabled.
const AdminHome = lazy(() => import("../components/admin/AdminHome").then((m) => ({ default: m.AdminHome })));

type AdminView = "home" | "analytics" | "people" | "send" | "push" | "programs" | "program" | "program-people" | "reports";

export default function AdminHub({ view }: { view?: AdminView } = {}): JSX.Element {
  const { groupId } = useParams<{ groupId?: string }>();
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const draftScope = account && profile ? { accountId: account.id, profileId: profile.id } : null;

  const resolvedView: AdminView = view ?? (groupId ? "program" : "home");

  let page: JSX.Element;
  if (resolvedView === "people") {
    page = <AdminProgramPeople locale={locale} onBack={() => navigate("/admin")} />;
  } else if (resolvedView === "reports") {
    page = <AdminReports locale={locale} onBack={() => navigate("/admin")} />;
  } else if (resolvedView === "send") {
    page = <AdminSend locale={locale} draftScope={draftScope} onBack={() => navigate("/admin")} />;
  } else if (resolvedView === "push") {
    page = <AdminPush locale={locale} onBack={() => navigate("/admin")} />;
  } else if (resolvedView === "programs") {
    page = <AdminPrograms locale={locale} onBack={() => navigate("/admin")} />;
  } else if (resolvedView === "program-people" && groupId) {
    page = <AdminProgramPeople key={groupId} groupId={groupId} locale={locale} onBack={() => navigate(`/admin/c/${groupId}`)} />;
  } else if (resolvedView === "program" && groupId) {
    page = <AdminProgram groupId={groupId} locale={locale} draftScope={draftScope} onBack={() => navigate("/admin/programs")} />;
  } else {
    page = <AdminHome locale={locale} onClose={() => navigate("/")} />;
  }

  return <Suspense fallback={<LoadingHome />}>{page}</Suspense>;
}
