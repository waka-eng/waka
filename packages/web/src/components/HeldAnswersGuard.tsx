/**
 * THE ONE AUTHORITY OVER HELD ANSWERS WHEN THIS TAB'S ACCOUNT CHANGES.
 *
 * Coordinator's decision after the reviews of 66ab4335 and a2c62a27: answers
 * held before an account exists belong to this tab (`held-answers.ts`), and
 * whenever the signed-in account in this tab changes (a session restored on
 * load, signing in or up, signing out, switching account, a session that
 * expired, the app's session-expired event) they are cleared, UNLESS the
 * change is the account action this tab started on its remember beat (a
 * pending keep). With one, the signed-in onboarding uploads them and ends it.
 * Renders nothing.
 */
import { useEffect, useRef } from "react";

import { useAuth } from "../lib/auth-context";
import { clearHeldAnswers, pendingKeep } from "../lib/held-answers";

export function HeldAnswersGuard(): null {
  const { account, isLoading } = useAuth();
  /* undefined: this page has not seen a settled account yet */
  const seen = useRef<string | null | undefined>(undefined);
  const now = isLoading ? undefined : account && !account.guest ? account.id : null;
  useEffect(() => {
    if (now === undefined) return;
    const before = seen.current;
    seen.current = now;
    /* the first settled answer is a change only when it is an account (a
       session restored, or the remember beat's account coming back) */
    if (before === undefined && now === null) return;
    if (before === now) return;
    if (now !== null && pendingKeep()) return;
    void clearHeldAnswers();
  }, [now]);
  return null;
}
