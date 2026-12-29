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

import { hasSignedInHere, useAuth } from "../lib/auth-context";
import { onboardingPreviewRequested } from "../lib/onboarding-preview";
import { onboardingExit } from "../lib/onboarding-progress";
import { safeInAppPath } from "../lib/sign-in-destination";
import { currentKeep } from "../lib/onboarding-answers";
import { pendingShare } from "./ShareArrival";
import { LoadingHome } from "./LoadingHome";
import { readStoredLocale, t } from "../lib/locales";
import { inACohort, seatSeen } from "../lib/cohort-membership";

export interface RequireAuthProps {
  children: ReactNode;
  requireAdmin?: boolean;
  /** The cohort's own place (goal `the-week-comes-home`, E): its door, the
      join link with the notice, the yes and a name, is its onboarding. The
      page sends anyone outside a cohort home, where onboarding applies
      (and home lets a cohort member in the same way, below).
      The organizer's console (G1) is a tool, not the product: it shows
      nothing but a refusal to anyone the server does not let organize. */
  cohortPlace?: boolean;
}

export function RequireAuth({ children, requireAdmin = false, cohortPlace = false }: RequireAuthProps): JSX.Element {
  const { isAuthenticated, isLoading, account, profile, serverUnreachable, unanswered, askAgain } = useAuth();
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

  /* SOMEBODY WHO WAS SIGNED IN HERE, AND NOBODY TO ASK (2026-12-29). Neither
     the first screen a stranger meets nor the sign-in door: they are not
     asked to do again what they have done. */
  if (!isAuthenticated && unanswered) return <NotReached askAgain={askAgain} />;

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
       (they are somebody who was signed in). A share handed in is sign-in only where
       somebody has signed in before: from anyone else it is a first visit,
       which gets the same front door, and what they shared waits in this tab
       through it (`pendingShare`; 2026-12-28). */
    const arriving = from === "/" && !owner && !serverUnreachable && !(pendingShare() && hasSignedInHere());
    if (arriving) return <Navigate to="/onboarding" replace />;
    return <Navigate to="/login" replace state={owner ? { from, owner } : { from }} />;
  }

  /* A GUEST SESSION (a first visit the API can still begin when its own
     flag is on; the web screen for it was removed 2026-12-15) has no world
     to enter: it is sent to the sign-in beat. */
  if (account?.guest) {
    return <Navigate to="/login" replace />;
  }

  /* HOME IS HOME FOR EVERYONE (2026-12-28; docs/six-laws.md, Law 2). A cohort
     member's plain open of `/` used to be sent to `/week` ("a cohort member
     opening WAKA lands on the week", 2026-12-23), which is why the week had
     no way back: back was the week again. The redirect is gone. The week is
     a place reached from home by one word in home's corner, and it leaves by
     the "<" every page has.
     A STUDENT WHO JOINED BY LINK NEVER DID ONBOARDING: the notice, the yes
     and a name were their way in. They are let into home as they were let
     into the week; anyone else not yet onboarded goes to onboarding. A seat
     this device has seen answers at once; otherwise the server is asked. */
  if (account && !account.onboardingCompletedAt && location.pathname !== "/onboarding" && !cohortPlace) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    if (!profile) return <Navigate to="/onboarding" replace state={{ from }} />;
    if (!seatSeen({ accountId: account.id, profileId: profile.id })) {
      return (
        <MemberOrOnboarding key={`${account.id}:${profile.id}`} profileId={profile.id} from={from}>
          {requireAdmin && !account.isAdmin ? <Navigate to="/" replace /> : children}
        </MemberOrOnboarding>
      );
    }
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

/** Nobody could be asked who this is. It opens by itself; the press is for someone who would rather not wait. */
export function NotReached({ askAgain }: { askAgain: () => Promise<void> }): JSX.Element {
  const [asking, setAsking] = useState(false);
  const locale = readStoredLocale();
  return <LoadingHome problem={{ message: t(locale, "notReached"), detail: t(locale, "notReachedNote"), actions: [
    { label: t(locale, "worldRetry"), busy: asking, onClick: () => { setAsking(true); void askAgain().finally(() => setAsking(false)); } },
  ] }} />;
}

/** Not yet onboarded: a cohort member is let in, anyone else goes to onboarding. */
function MemberOrOnboarding({ profileId, from, children }: { profileId: string; from: string; children: ReactNode }): JSX.Element {
  const [member, setMember] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void inACohort(profileId).then((yes) => { if (live) setMember(yes); });
    return () => { live = false; };
  }, [profileId]);
  if (member === null) return <LoadingHome />;
  return member ? <>{children}</> : <Navigate to="/onboarding" replace state={{ from }} />;
}
