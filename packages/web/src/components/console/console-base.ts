/**
 * WHERE A PROGRAM'S PAGES LIVE. The same pages answer at two addresses:
 * `/admin/c/:id/…`, inside the admin menu, and `/cohort-console/c/:id/…`, by
 * themselves, for an organizer of a site whose admin hub is off
 * (`docs/operations/the-week-runbook.md`, "The one switch"). A page asks here,
 * so whoever came in by one address never leaves it for the other.
 */
import { createContext } from "react";
import { useLocation } from "react-router-dom";

import type { ApiAdminCohort } from "../../lib/api/lists";

export function useConsoleBase(cohortId: string): { base: string; admin: boolean } {
  const admin = useLocation().pathname.startsWith("/admin/");
  return { base: `${admin ? "/admin" : "/cohort-console"}/c/${cohortId}`, admin };
}

/** The admin menu's own list of programs, read once for all of a program's pages. */
export const AdminRail = createContext<{ cohorts?: ApiAdminCohort[]; cohortId?: string }>({});
