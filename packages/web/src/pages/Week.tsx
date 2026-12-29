/**
 * `/week` — legacy cohort address. Redirects cleanly into the program page
 * (`/together/c/:id`), the program list (`/together`), or Home (`/`).
 */
import { useMemo } from "react";
import { Navigate } from "react-router-dom";

import { LoadingHome } from "../components/LoadingHome";
import { useAuth } from "../lib/auth-context";
import { useCohortSeat } from "../lib/use-cohort-seat";

export default function Week(): JSX.Element | null {
  const { account, profile } = useAuth();
  const scope = useMemo(
    () => (account && profile ? { accountId: account.id, profileId: profile.id } : null),
    [account?.id, profile?.id],
  );
  const cohort = useCohortSeat(scope);

  if (!scope) return null;
  if (cohort.seats.length === 1) {
    return <Navigate to={`/together/c/${cohort.seats[0]!.id}`} replace />;
  }
  if (cohort.seats.length > 1) {
    return <Navigate to="/together" replace />;
  }
  if (!cohort.asked) return <LoadingHome />;
  return <Navigate to="/" replace />;
}
