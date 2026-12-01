/**
 * What a Google or Apple popup from onboarding's remember beat shows when it
 * comes back to this origin (`lib/auth-popup.ts`): nothing but this. It tells
 * the page that opened it (this origin only), done or the error the round
 * trip came back with, and closes. `main.tsx` (and `/login`, as a second
 * signal) boot it only on a popup's return page (`returnPageAttempt`).
 *
 * NEVER A LOOP: the popup's flag is cleared first, so when the window will
 * not close (it was not opened by script, or the browser refuses) the move
 * to `/` lands on an ordinary page and the app renders.
 */
import { useEffect } from "react";

import { forgetPopupFlag, reportAuthDone, returnPageAttempt } from "../lib/auth-popup";

export function AuthDone(): JSX.Element {
  useEffect(() => {
    const attempt = returnPageAttempt();
    forgetPopupFlag();
    if (attempt) reportAuthDone(attempt, new URLSearchParams(window.location.search).get("error"));
    window.close();
    const away = window.setTimeout(() => window.location.replace("/"), 400);
    return () => window.clearTimeout(away);
  }, []);
  return <main className="onb" aria-busy="true" />;
}
