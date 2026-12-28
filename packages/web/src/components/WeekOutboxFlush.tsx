/**
 * WHAT WAITS IS SENT FROM ANY PAGE, WITH NOBODY PRESSING ANYTHING
 * (`lib/week-outbox`; goal `the-week-comes-home`, E1).
 *
 * Tried on opening, when a save joins the line, when the network returns and
 * when the page is shown again. AND AGAIN ON A CLOCK while something still
 * waits (2026-12-28): a full hall's wifi stays "connected" while nothing gets
 * through, so the browser never says the network returned. The pauses grow,
 * so a phone in a pocket and a busy server are both left alone, and any of
 * the four moments starts them again.
 *
 * Draws nothing (home says what waits), and sends no request for anyone with
 * nothing waiting. Leaving, or another person signing in, stops it mid-send:
 * nothing of one person's is ever sent as another.
 *
 * A chat message that could not leave goes with them once its chat is closed
 * (`lib/chat-outbox`).
 */
import { useEffect } from "react";

import { useAuth } from "../lib/auth-context";
import { cohortPlacementsWaiting, flushCohortPlacements } from "../lib/cohort-placement";
import { chatMessagesWaiting, flushChatMessages, watchChats } from "../lib/chat-outbox";
import { flushWeekOutbox, watchOutbox, weekOutboxWaiting } from "../lib/week-outbox";

const PAUSES_MS = [4_000, 10_000, 30_000, 60_000, 120_000, 300_000];

export function WeekOutboxFlush() {
  const { account, profile } = useAuth();
  const accountId = account?.id;
  const profileId = profile?.id;
  useEffect(() => {
    if (!accountId || !profileId) return;
    const scope = { accountId, profileId };
    const leaving = new AbortController();
    let timer = 0, pause = 0, running = false, asked = false;
    const send = async () => {
      window.clearTimeout(timer);
      if (leaving.signal.aborted || document.visibilityState === "hidden") return;
      if (running) { asked = true; return; }
      /* A save's "in the cohort too" that could not be sent yet
         (`lib/cohort-placement`). */
      if (cohortPlacementsWaiting(scope)) void flushCohortPlacements(scope).catch(() => undefined);
      else if (!weekOutboxWaiting(scope) && !chatMessagesWaiting(scope)) return;
      running = true; asked = false;
      if (weekOutboxWaiting(scope)) await flushWeekOutbox(scope, leaving.signal).catch(() => undefined);
      if (!leaving.signal.aborted && chatMessagesWaiting(scope)) await flushChatMessages(scope, leaving.signal).catch(() => undefined);
      running = false;
      if (leaving.signal.aborted || (!weekOutboxWaiting(scope) && !cohortPlacementsWaiting(scope) && !chatMessagesWaiting(scope))) return;
      if (asked) { void send(); return; }
      timer = window.setTimeout(() => { void send(); }, PAUSES_MS[Math.min(pause, PAUSES_MS.length - 1)]);
      pause += 1;
    };
    const now = () => { pause = 0; void send(); };
    now();
    const stop = watchOutbox((news) => { if (news.kind === "added" && news.scope.accountId === accountId && news.scope.profileId === profileId) now(); });
    const left = watchChats(now);
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      leaving.abort(new Error("Outbox owner changed")); stop(); left(); window.clearTimeout(timer);
      window.removeEventListener("online", now); document.removeEventListener("visibilitychange", now);
    };
  }, [accountId, profileId]);
  return null;
}
