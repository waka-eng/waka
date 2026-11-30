/**
 * ANSWERS HELD ON THIS DEVICE NEVER OUTLIVE AN ACCOUNT THAT DID NOT CLAIM THEM.
 *
 * Code review of 1a6e3a45: on a shared device, A answers the three questions
 * and leaves at "Not now"; B then signs in. B must never receive A's answers,
 * and A's answers should not wait on B's device either. So the moment any
 * real account is present without a fresh claim from this tab's remember
 * beat (`freshHeldClaim`), whatever is held is cleared. With a claim, the
 * signed-in onboarding uploads them (`held-upload.ts`) and clears them there.
 * Logout clears them too (`draft-eviction.ts`). Renders nothing.
 */
import { useEffect } from "react";

import { useAuth } from "../lib/auth-context";
import { clearHeldAnswers, freshHeldClaim } from "../lib/held-answers";

export function HeldAnswersGuard(): null {
  const { account, isLoading } = useAuth();
  const accountId = !isLoading && account && !account.guest ? account.id : null;
  useEffect(() => {
    if (accountId && !freshHeldClaim()) void clearHeldAnswers();
  }, [accountId]);
  return null;
}
