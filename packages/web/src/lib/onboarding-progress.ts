/**
 * ═══ WHERE A PERSON IS IN ONBOARDING, AND HOW THEY GET BACK THERE ════════
 *
 * Onboarding is: the name and language, then the four intro frames, then
 * home. It asks nothing else (founder, 2026-12-15: "we should just not ask
 * for the things"): home's creature asks for the first save itself, glasses
 * on, once the person is there. It survives being left halfway — a person who
 * closes the app after the name comes back to the intro, not to the start.
 *
 * THE BROWSER IS THE RECORD OF THE TWO STEPS THAT SAVE NOTHING — the name was
 * confirmed, the intro was seen. Scoped to the ACCOUNT, because onboarding is
 * stamped per account (`accounts.onboarding_completed_at`). Losing it costs
 * one screen shown twice, never an answer.
 */

export type OnboardingStep =
  | { kind: "name" }
  | { kind: "intro" }
  | { kind: "done" };

export interface OnboardingMarker {
  /** The name and language were confirmed (here, or at password signup). */
  named?: boolean;
  /** The four intro frames were passed. */
  introSeen?: boolean;
}

const key = (accountId: string) => `waka.onboarding:${encodeURIComponent(accountId)}`;

export function readOnboardingMarker(accountId: string | null | undefined): OnboardingMarker {
  if (!accountId) return {};
  try {
    const raw = window.localStorage.getItem(key(accountId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    const value = parsed as Record<string, unknown>;
    return { named: value.named === true, introSeen: value.introSeen === true };
  } catch {
    return {};
  }
}

export function writeOnboardingMarker(accountId: string | null | undefined, patch: OnboardingMarker): void {
  if (!accountId) return;
  try {
    const next = { ...readOnboardingMarker(accountId), ...patch };
    window.localStorage.setItem(key(accountId), JSON.stringify(next));
  } catch {
    /* A blocked store costs a repeated screen, never an answer. */
  }
}

/* THE INTRO SEEN BEFORE THE ACCOUNT (founder, 2026-12-14: the intro, then
   the account, then the first saves). The signed-out intro is passed before
   any account id exists, so it is marked in this tab's session; the
   signed-in onboarding reads it and does not show the intro twice. */
const INTRO_BEFORE_ACCOUNT = "waka.onboarding.intro-before-account";
export function markIntroSeenBeforeAccount(): void {
  try { window.sessionStorage.setItem(INTRO_BEFORE_ACCOUNT, "1"); } catch { /* costs the intro once more, never an answer */ }
}
export function introSeenBeforeAccount(): boolean {
  try { return window.sessionStorage.getItem(INTRO_BEFORE_ACCOUNT) === "1"; } catch { return false; }
}

/** Finished onboarding leaves nothing behind for the next person on this machine. */
export function clearOnboardingMarker(accountId: string | null | undefined): void {
  if (!accountId) return;
  try { window.localStorage.removeItem(key(accountId)); } catch { /* nothing to keep */ }
}

/**
 * The step to show. Any save at all means the person is past the name and the
 * intro (an account from before the questions were dropped), so the server
 * count wins over a marker that was lost.
 */
export function onboardingStep(input: { saved: number; marker: OnboardingMarker; hasName: boolean }): OnboardingStep {
  /* A NAME BEFORE ANYTHING ELSE, whatever has been saved: finishing sends the
     profile's name, and an empty one is refused — so a nameless profile let
     past this would be stuck at the end for good. */
  if (!input.hasName) return { kind: "name" };
  if (input.saved > 0) return { kind: "done" };
  /* A NAME ALREADY GIVEN IS NOT ASKED AGAIN (founder, 2026-12-15): Google
     and Apple hand one over, and the language was chosen on the intro's
     first screen, so the name screen only stands where there is no name. */
  if (!input.marker.introSeen) return { kind: "intro" };
  return { kind: "done" };
}

/* WHERE ONBOARDING IS GOING AS IT FINISHES. The moment onboarding is stamped
   done, the route guard sends a finished account away from /onboarding — and
   it renders before any navigation onboarding queued after the stamp (route
   changes are transitions; the session update is not). So onboarding names
   its destination here first, synchronously, and the guard sends the person
   there instead of home.

   READ WITHOUT BEING CONSUMED. The guard reads this during render, and
   StrictMode renders twice: a read that cleared it handed the second render
   nothing, and Talk about this landed at home. Onboarding clears it itself —
   when it leaves the screen, or when the stamp fails. */
let leavingTo: string | null = null;
export function leaveOnboardingFor(destination: string): void { leavingTo = destination; }
export function onboardingExit(): string | null { return leavingTo; }
export function clearOnboardingExit(): void { leavingTo = null; }
