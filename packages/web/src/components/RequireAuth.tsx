/**
 * <RequireAuth> — protected route guard.
 *
 * Wrapping a route element in this component ensures the underlying page
 * renders only when the AuthContext reports an authenticated user. The guard
 * has three observable states:
 *
 *   1. `isLoading` is true → render a neutral placeholder. We must NOT
 *      redirect here because that would bounce a logged-in visitor to /login
 *      every time they hard-reload (the cookie -> /auth/me round-trip has
 *      not finished yet, and the cached user is only an optimistic hint).
 *
 *   2. `isAuthenticated` is false → redirect to /login, recording the
 *      pathname the user *tried* to reach in `location.state.from`. The
 *      login page reads that field on success so the visitor lands back on
 *      their original destination instead of always being dumped onto "/".
 *
 *   3. otherwise → render the protected children as-is.
 *
 * The guard intentionally renders nothing (other than a tiny "Loading…"
 * affordance) during state #1: showing the protected UI prematurely would
 * leak its layout to anonymous visitors for one frame, and showing /login
 * would flash the wrong page to authenticated visitors. A minimal neutral
 * frame is the only honest answer.
 */

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../lib/auth-context";
import { onboardingPreviewRequested } from "../lib/onboarding-preview";
import { onboardingExit } from "../lib/onboarding-progress";
import { safeInAppPath } from "../lib/sign-in-destination";
import { currentKeep } from "../lib/onboarding-answers";
import { pendingShare } from "./ShareArrival";
import { LoadingHome } from "./LoadingHome";
import { inACohort } from "../lib/cohort-membership";
import { readProfileText } from "../lib/profile-storage";

export interface RequireAuthProps {
  children: ReactNode;
  requireAdmin?: boolean;
  /** The cohort's own place (goal `the-week-comes-home`, E): its door, the
      join link with the notice, the yes and a name, is its onboarding. The
      page sends anyone outside a cohort home, where onboarding applies.
      The organizer's console (G1) is a tool, not the product: it shows
      nothing but a refusal to anyone the server does not let organize. */
  cohortPlace?: boolean;
}

export function RequireAuth({ children, requireAdmin = false, cohortPlace = false }: RequireAuthProps): JSX.Element {
  const { isAuthenticated, isLoading, account, profile, serverUnreachable } = useAuth();
  const location = useLocation();
  /* The account this guard has seen CONFIRMED (`/auth/me` answered, not the
     cached hint). When it ends, the place it ended is that account's, so the
     bounce names it as `owner` and only the same account returns there
     (`resolveRedirect`). Read here, never on a sign-out path, so no sign-out
     ordering changes. See docs/plans/session-expiry.md. */
  const confirmedRef = useRef<string | null>(null);
  if (!isLoading && account) confirmedRef.current = account.id;

  if (isLoading) {
    // The splash was a white page with a word on it — the product changing
    // clothes between the door and the world (founder, 2026-08-27: "loading
    // page should be this black color … can we have the character already
    // there"). It is the world's own early face now, shared with Home's
    // pre-ready frame, so the way in never flashes.
    return <LoadingHome />;
  }

  if (!isAuthenticated) {
    // Preserve the attempted destination so the login page can send the
    // visitor back after a successful auth round-trip. `pathname + search +
    // hash` together form the smallest faithful round-trip key — anything
    // less drops query params and fragment-based UI state.
    const from = `${location.pathname}${location.search}${location.hash}`;
    const owner = confirmedRef.current;
    /* THE FRONT DOOR IS ONBOARDING (founder, 2026-11-30). A visitor who
       simply arrives — `/`, nothing asked for, no session ever confirmed
       here — meets onboarding's first screen, which carries the sign-in
       line. A link that needs an account (any other address, or `/` with a
       view in its query) goes to the sign-in beat with its destination kept,
       and so does a session that just ended or a server that did not answer
       (they are somebody who was signed in). A share handed in from the share sheet
       or the bookmarklet is somebody who already uses WAKA: sign in. */
    const arriving = from === "/" && !owner && !serverUnreachable && !pendingShare();
    if (arriving) return <Navigate to="/onboarding" replace />;
    return <Navigate to="/login" replace state={owner ? { from, owner } : { from }} />;
  }

  /* A GUEST SESSION (a first visit the API can still begin when its own
     flag is on; the web screen for it was removed 2026-12-15) has no world
     to enter: it is sent to the sign-in beat. */
  if (account?.guest) {
    return <Navigate to="/login" replace />;
  }

  /* A COHORT MEMBER OPENING WAKA LANDS ON THE WEEK (goal `the-week-comes-home`;
     audit 2026-12-23 finding 6). The home-screen icon opens `/`, and a
     student who joined by link never did onboarding: they were sent there,
     or to a world that is not their week. A plain open (`/`, nothing asked
     for) goes to /week when this device has seen their seat; one not yet
     onboarded asks the server first, then goes to /week or onboarding. The
     week sends anyone outside a cohort home, so a stale seat costs one hop. */
  const plainOpen = location.pathname === "/" && !location.search && !location.hash;
  if (plainOpen && account && profile && readProfileText({ accountId: account.id, profileId: profile.id }, "weekSeat")) {
    return <Navigate to="/week" replace />;
  }
  if (plainOpen && account && profile && !account.onboardingCompletedAt) {
    return <WeekOrOnboarding profileId={profile.id} />;
  }

  if (account && !account.onboardingCompletedAt && location.pathname !== "/onboarding" && !cohortPlace) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/onboarding" replace state={{ from }} />;
  }

  /* A dev server's `?preview=1` lets an onboarded account walk the flow; it
     saves nothing and stamps nothing (`lib/onboarding-preview.ts`). */
  /* An account that already existed, met from "Want me to remember this?"
     (Google that already had a WAKA, Sign in instead), stays on onboarding
     just long enough to receive the answers held in memory (`onboarding-answers.ts`). */
  if (account?.onboardingCompletedAt && location.pathname === "/onboarding" && !onboardingPreviewRequested(location.search) && !currentKeep()) {
    /* Onboarding names where it is going before it stamps itself done (Talk
       about this opens a chat), so the stamp lands the person there rather
       than racing a second navigation to it. */
    const leavingTo = safeInAppPath(onboardingExit()) ?? "/";
    return <Navigate to={leavingTo} replace />;
  }

  if (requireAdmin && !account?.isAdmin) {
    return <Navigate to="/" replace />;
  }

  // A different identity receives fresh route state, caches and pending work.
  return <Fragment key={`${account?.id ?? ""}:${profile?.id ?? ""}`}>{children}</Fragment>;
}

/** Not yet onboarded, opening `/`: a cohort member goes to the week, anyone else to onboarding. */
function WeekOrOnboarding({ profileId }: { profileId: string }): JSX.Element {
  const [member, setMember] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void inACohort(profileId).then((yes) => { if (live) setMember(yes); });
    return () => { live = false; };
  }, [profileId]);
  if (member === null) return <LoadingHome />;
  return member ? <Navigate to="/week" replace /> : <Navigate to="/onboarding" replace state={{ from: "/" }} />;
}
