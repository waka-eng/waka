/**
 * Unified Admin Console router (`/admin*`, goal `admin-console`).
 *
 * One lazy chunk hosting six calm pages (Law 5: one page, one subject):
 * - `/admin`              — Home: status line + Analytics / Share a list / Programs
 * - `/admin/analytics`    — Privacy-safe analytics (works even when cohorts are off)
 * - `/admin/send`         — Write once, share with 1+ programs atomically
 * - `/admin/programs`     — Program list and inline creation form
 * - `/admin/c/:groupId`   — One program: join link, its own pages, and lists. Those pages
 *   (`…/talks`, `groupings`, `meetings`, `pods`, `numbers`) are `CohortConsole`'s, in this menu
 * - `/admin/reports`      — What people reported, for the two who read it
 */
import { useNavigate, useParams } from "react-router-dom";

import { AdminAnalytics } from "../components/admin/AdminAnalytics";
import { AdminHome } from "../components/admin/AdminHome";
import { AdminProgram } from "../components/admin/AdminProgram";
import { AdminProgramPeople } from "../components/admin/AdminProgramPeople";
import { AdminPrograms } from "../components/admin/AdminPrograms";
import { AdminReports } from "../components/admin/AdminReports";
import { AdminSend } from "../components/admin/AdminSend";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, type SupportedLocale } from "../lib/i18n";

type AdminView = "home" | "analytics" | "people" | "send" | "programs" | "program" | "program-people" | "reports";

export default function AdminHub({ view }: { view?: AdminView } = {}): JSX.Element {
  const { groupId } = useParams<{ groupId?: string }>();
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const draftScope = account && profile ? { accountId: account.id, profileId: profile.id } : null;

  const resolvedView: AdminView = view ?? (groupId ? "program" : "home");

  if (resolvedView === "analytics") {
    return <AdminAnalytics locale={locale} onBack={() => navigate("/admin")} />;
  }
  if (resolvedView === "people") {
    return <AdminProgramPeople locale={locale} onBack={() => navigate("/admin")} />;
  }
  if (resolvedView === "reports") {
    return <AdminReports locale={locale} onBack={() => navigate("/admin")} />;
  }
  if (resolvedView === "send") {
    return <AdminSend locale={locale} draftScope={draftScope} onBack={() => navigate("/admin")} />;
  }
  if (resolvedView === "programs") {
    return <AdminPrograms locale={locale} onBack={() => navigate("/admin")} />;
  }
  if (resolvedView === "program-people" && groupId) {
    return <AdminProgramPeople key={groupId} groupId={groupId} locale={locale} onBack={() => navigate(`/admin/c/${groupId}`)} />;
  }
  if (resolvedView === "program" && groupId) {
    return <AdminProgram groupId={groupId} locale={locale} draftScope={draftScope} onBack={() => navigate("/admin/programs")} />;
  }
  return <AdminHome locale={locale} onClose={() => navigate("/")} />;
}
