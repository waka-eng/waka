/**
 * `/auth/done`: where Google or Apple, opened in a popup from the remember
 * beat, land (`lib/auth-popup.ts`). Tells the page that opened it (this
 * origin only), then closes. Reached any other way (no opener, or a window
 * that will not close), it simply goes home.
 */
import { useEffect } from "react";

import { reportAuthDone } from "../lib/auth-popup";

export function AuthDone({ error = null }: { error?: string | null }): JSX.Element {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const attempt = params.get("attempt") ?? new URLSearchParams(params.get("returnTo")?.split("?")[1] ?? "").get("attempt");
    if (attempt) reportAuthDone(attempt, error ?? params.get("error"));
    window.close();
    const away = window.setTimeout(() => window.location.replace("/"), 400);
    return () => window.clearTimeout(away);
  }, [error]);
  return <main className="onb" aria-busy="true" />;
}
