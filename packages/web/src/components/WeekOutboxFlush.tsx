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
 * An edit to a note goes with them too (`lib/note-edit-drafts`), and what
 * waits for an agent of theirs goes into that agent's memory (2026-12-29).
 *
 * So does the note of a talk (`lib/talk-notes`).
 *
 * A save an older server kept without its talk is put on the talk's page (`lib/talk-owed`).
 *
 * A chat message that could not leave goes with them once its chat is closed
 * (`lib/chat-outbox`).
 */
import { useEffect } from "react";

import { useAuth } from "../lib/auth-context";
import { cohortPlacementsWaiting, flushCohortPlacements, watchPresses } from "../lib/cohort-placement";
import { chatMessagesWaiting, flushChatMessages, watchChats } from "../lib/chat-outbox";
import { flushNoteEdits, noteEditsWaiting, watchEdits } from "../lib/note-edit-drafts";
import { createInspiration } from "../lib/api";
import { forgetOldOwed, keepOwed, onTalkOwed, payTalksOwed, talksOwed } from "../lib/talk-owed";
import { flushTalkNotes, talkNotesWaiting, watchTalkNotes } from "../lib/talk-notes";
import { flushWeekOutbox, outboxBeginsAnew, outboxOwners, watchOutbox } from "../lib/week-outbox";
import { anotherAccountHere } from "../lib/whose-session";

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
      /* Where a save stands in the cohort, a pod's yes or no and an answer
         after meeting, pressed and not gone yet (`lib/cohort-placement`). */
      if (cohortPlacementsWaiting(scope)) void flushCohortPlacements(scope).catch(() => undefined);
      else if (!outboxOwners(scope).length && !chatMessagesWaiting(scope) && !talkNotesWaiting(scope) && !noteEditsWaiting(accountId) && !talksOwed(scope)) return;
      running = true; asked = false;
      for (const owner of outboxOwners(scope)) if (!leaving.signal.aborted) await flushWeekOutbox(owner, leaving.signal).catch(() => undefined);
      if (!leaving.signal.aborted && chatMessagesWaiting(scope)) await flushChatMessages(scope, leaving.signal).catch(() => undefined);
      if (!leaving.signal.aborted && noteEditsWaiting(accountId)) await flushNoteEdits(accountId, leaving.signal).catch(() => undefined);
      if (!leaving.signal.aborted && talkNotesWaiting(scope)) await flushTalkNotes(scope, leaving.signal).catch(() => undefined);
      if (!leaving.signal.aborted && talksOwed(scope)) await payTalksOwed(scope, leaving.signal, async (owed, signal) =>
        (await createInspiration(owed.input, { profile: profileId, requestId: owed.requestId, signal })).knowsTalks === true, () => anotherAccountHere(accountId));
      running = false;
      if (leaving.signal.aborted || (!outboxOwners(scope).length && !cohortPlacementsWaiting(scope) && !chatMessagesWaiting(scope) && !talkNotesWaiting(scope) && !noteEditsWaiting(accountId) && !talksOwed(scope))) return;
      if (asked) { void send(); return; }
      timer = window.setTimeout(() => { void send(); }, PAUSES_MS[Math.min(pause, PAUSES_MS.length - 1)]);
      pause += 1;
    };
    const now = () => { pause = 0; void send(); };
    forgetOldOwed();
    now();
    const stop = watchOutbox((news) => { if (news.kind === "added" && news.scope.accountId === accountId) now(); });
    const left = watchChats(now);
    /* The page it was saved on tries first; the clock takes it from there. */
    const soon = () => { if (!running) { window.clearTimeout(timer); timer = window.setTimeout(() => { void send(); }, PAUSES_MS[0]); } };
    const edited = watchEdits(soon);
    /* Pressed for the first time since it last went: after that the clock has it. */
    const talks = watchTalkNotes((news) => { if (news.kind === "rests" && talkNotesWaiting(scope)) soon(); });
    const presses = watchPresses((news) => { if (news.now === "kept") { pause = 0; soon(); } });
    const owing = onTalkOwed((whose, one) => { if (whose === profileId) { keepOwed(scope, one); soon(); } });
    const anew = () => outboxBeginsAnew(scope);
    window.addEventListener("online", anew); window.addEventListener("offline", anew);
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      leaving.abort(new Error("Outbox owner changed")); stop(); left(); edited(); presses(); talks(); owing(); window.clearTimeout(timer);
      window.removeEventListener("online", anew); window.removeEventListener("offline", anew);
      window.removeEventListener("online", now); document.removeEventListener("visibilitychange", now);
    };
  }, [accountId, profileId]);
  return null;
}
