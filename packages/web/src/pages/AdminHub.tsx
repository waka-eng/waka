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

import { LoadingHome } from "../components/LoadingHome";
import { SurfaceBoundary } from "../components/SurfaceBoundary";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, type SupportedLocale } from "../lib/i18n";

// Split every admin view into its own lazy chunk so visiting one admin route
// never downloads Recharts (`AdminHome`), `@dnd-kit/core` (`AdminProgramPeople`),
// or sibling studio forms (`AdminSend`, `AdminPush`, `AdminPrograms`, etc.).
const AdminHome = lazy(() => import("../components/admin/AdminHome").then((m) => ({ default: m.AdminHome })));
const AdminProgram = lazy(() => import("../components/admin/AdminProgram").then((m) => ({ default: m.AdminProgram })));
const AdminProgramPeople = lazy(() => import("../components/admin/AdminProgramPeople").then((m) => ({ default: m.AdminProgramPeople })));
const AdminPrograms = lazy(() => import("../components/admin/AdminPrograms").then((m) => ({ default: m.AdminPrograms })));
const AdminPush = lazy(() => import("../components/admin/AdminPush").then((m) => ({ default: m.AdminPush })));
const AdminReports = lazy(() => import("../components/admin/AdminReports").then((m) => ({ default: m.AdminReports })));
const AdminSend = lazy(() => import("../components/admin/AdminSend").then((m) => ({ default: m.AdminSend })));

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

  return (
    <SurfaceBoundary key={resolvedView} surface="admin">
      <Suspense fallback={<LoadingHome />}>{page}</Suspense>
    </SurfaceBoundary>
  );
}
