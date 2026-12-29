/**
 * WHILE SOMEBODY ELSE HOLDS THIS PHONE, THE CARD IS ALL OF WAKA THERE IS.
 *
 * It stands in front of every address instead of being one: Back, a reload, a link
 * or a pressed notice changes the address under it and the card stays. So nothing has
 * to know about it, and nothing of theirs is mounted behind it. After 끝 it is the card's own
 * page that stands there, until its owner presses the "<".
 */
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";

import { useAuth } from "../lib/auth-context";
import { readStoredLocale } from "../lib/locales";
import { anyCardHeld, dropHeldCards, useCardHands } from "../lib/waka-card";
import { LoadingHome } from "./LoadingHome";
import { SurfaceBoundary } from "./SurfaceBoundary";

/* Asked by its own name, so a build that does not say it leaves the pages out. */
const HeldCard = import.meta.env.VITE_WAKA_CARD === "1" ? lazy(() => import("./HeldCard")) : null;
const OwnCard = import.meta.env.VITE_WAKA_CARD === "1" ? lazy(() => import("../pages/WakaCard")) : null;

export function CardGate({ children }: { children: ReactNode }): JSX.Element {
  const { account, profile, isLoading, unanswered } = useAuth();
  const scope = useMemo(() => account && profile ? { accountId: account.id, profileId: profile.id } : null, [account?.id, profile?.id]);
  const hands = useCardHands(scope), nobody = !scope && !isLoading && !unanswered;
  useEffect(() => { if (nobody) dropHeldCards(); }, [nobody]);
  if (!scope && !nobody && anyCardHeld()) return <LoadingHome />;
  if (!HeldCard || !OwnCard || !hands || !scope) return <>{children}</>;
  return <SurfaceBoundary surface="the card in somebody's hands"><Suspense fallback={<LoadingHome />}>{hands === "back" ? <OwnCard /> : <HeldCard scope={scope} locale={profile?.preferredLocale ?? readStoredLocale()} />}</Suspense></SurfaceBoundary>;
}
