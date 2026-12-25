/**
 * ONE SAVE HAS ONE PAGE. Pressing a save opens it at `/?open=saves&note=`;
 * a link to it (`/inspirations/:id`) opened an older card over the world,
 * with other controls in other places. The link now lands on the page.
 *
 * A link that names a reflection, or someone else's wall, still opens the
 * card: the page has no place for either.
 *
 * It stands around the world rather than in its route list: the world is the
 * layout and draws no child route, so a redirect placed there never runs.
 */
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { EMPTY_VIEW, readViewLocation, viewHref } from "../lib/view-location";

export function SaveLink({ children }: { children: ReactNode }): JSX.Element {
  const { pathname, search } = useLocation();
  const view = readViewLocation(pathname, search);
  if (!pathname.startsWith("/inspirations/") || !view?.inspirationId || view.reflectionId || new URLSearchParams(search).has("profile")) return <>{children}</>;
  return <Navigate to={viewHref({ ...EMPTY_VIEW, open: "saves", note: view.inspirationId })} replace />;
}
