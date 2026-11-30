/**
 * ANSWERS HELD ON THIS DEVICE NEVER GO TO AN ACCOUNT THAT DID NOT CLAIM THEM,
 * AND DO NOT WAIT ON ITS DEVICE EITHER.
 *
 * Code review of 1a6e3a45: on a shared device, A answers the three questions
 * and leaves at "Not now"; B then signs in. Binding is by nonce
 * (`held-answers.ts`), so B's account can never receive them whatever way B
 * came in. This only tidies: when a real account is present on an address
 * that carries no claim of this tab, held answers that nobody is claiming are
 * cleared. It leaves them alone while another tab holds the upload lock, and
 * never touches rows under a live claim (they still expire with their day).
 * Logout clears everything (`draft-eviction.ts`). Renders nothing.
 */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { useAuth } from "../lib/auth-context";
import { claimOnAddress, clearUnclaimedHeldAnswers } from "../lib/held-answers";
import { HELD_LOCK } from "../lib/held-upload";

async function anotherTabUploading(): Promise<boolean> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks?.query) return false;
  try {
    const state = await locks.query();
    return [...(state.held ?? []), ...(state.pending ?? [])].some((lock) => lock.name === HELD_LOCK);
  } catch { return true; }
}

export function HeldAnswersGuard(): null {
  const { account, isLoading } = useAuth();
  const { search } = useLocation();
  const accountId = !isLoading && account && !account.guest ? account.id : null;
  useEffect(() => {
    if (!accountId || claimOnAddress(search)) return;
    void anotherTabUploading().then((busy) => { if (!busy) void clearUnclaimedHeldAnswers(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);
  return null;
}
