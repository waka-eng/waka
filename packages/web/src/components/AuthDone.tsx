/**
 * What a Google or Apple popup from onboarding's remember beat shows when it
 * comes back to this origin (`lib/auth-popup.ts`): nothing but this. It tells
 * the page that opened it (this origin only), done or the error the round
 * trip came back with, and closes. `main.tsx` boots only this in a window
 * that knows it is that popup, whatever address it landed on (`/auth/done`,
 * `/login?error=…`, or `/` when the API dropped the returnTo). Reached as an
 * ordinary page (`/auth/done` typed or bookmarked), it simply goes home.
 */
import { useEffect } from "react";

import { popupAttempt, reportAuthDone } from "../lib/auth-popup";

export function AuthDone(): JSX.Element {
  useEffect(() => {
    const attempt = popupAttempt() ?? new URLSearchParams(window.location.search).get("attempt");
    if (attempt) reportAuthDone(attempt, new URLSearchParams(window.location.search).get("error"));
    window.close();
    const away = window.setTimeout(() => window.location.replace("/"), 400);
    return () => window.clearTimeout(away);
  }, []);
  return <main className="onb" aria-busy="true" />;
}
