/**
 * The week's waiting saves arrive from any page (goal `the-week-comes-home`,
 * E1). `/week` flushes its own outbox while open; this does it everywhere
 * else, on opening, when the network returns and when the page is shown
 * again, so a student who left `/week` (or left the cohort) still has the
 * saves they pressed arrive. Draws nothing. Does nothing while the outbox is
 * empty, so it sends no request for anyone who never used the week.
 */
import { useEffect } from "react";

import { useAuth } from "../lib/auth-context";
import { flushWeekOutbox, weekOutboxWaiting } from "../lib/week-outbox";

export function WeekOutboxFlush() {
  const { account, profile } = useAuth();
  const accountId = account?.id;
  const profileId = profile?.id;
  useEffect(() => {
    if (!accountId || !profileId) return;
    const scope = { accountId, profileId };
    const flush = () => {
      if (document.visibilityState === "hidden") return;
      try { if (!weekOutboxWaiting(scope)) return; } catch { return; }
      void flushWeekOutbox(scope).catch(() => undefined);
    };
    flush();
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", flush);
    return () => { window.removeEventListener("online", flush); document.removeEventListener("visibilitychange", flush); };
  }, [accountId, profileId]);
  return null;
}
