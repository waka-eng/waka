/**
 * ═══ THE THREE ANSWERS, HELD IN THIS PAGE'S MEMORY ONLY ══════════════════
 *
 * Founder, 2026-12-14: the account now comes right after the intro, so
 * nothing is answered before an account exists and nothing is held here any
 * more. What stays is the keep (which account the remember beat made) and
 * the upload path, which with nothing held ends at once.
 *
 * Founder, 2026-11-30 (the order this replaced): onboarding comes first and
 * the sign up is its last beat, so the three answers exist before any
 * account does. Coordinator's
 * decision after four review rounds of persisted designs (IndexedDB, claims,
 * nonces, tab ids): they live ONLY in this page's memory. Nothing is
 * written to the device and nothing is sent before an account exists. A
 * reload or a new tab starts the questions fresh; "Not now" and signing out
 * discard them.
 *
 * WHO RECEIVES THEM is decided by the remember beat alone, in this page:
 *   - the beat starts an account action (`keepPending`), which never
 *     navigates the page away: email and "Sign in instead" run in-page, and
 *     Google or Apple on the web run in a popup (`AuthDone`);
 *   - the action's own result names the account (`keepFor(profileId)`);
 *   - the signed-in onboarding uploads only when the session's profile is
 *     exactly that one (`uploadKeptAnswers`), and says so when it is not.
 *
 * Every answer carries its own request id, so the upload is idempotent per
 * account; object receipts are kept here for a retry in the same page.
 */
import { useSyncExternalStore } from "react";

import { saveAnswer, type AnswerMedia } from "./onboarding-save";

export interface HeldAnswer {
  /** Which question: 0, 1 or 2. */
  index: number;
  requestId: string;
  text: string;
  /** The question, in the words it was asked in. */
  prompt: string;
  media: AnswerMedia[];
  /** Confirmed by the server, for this profile. */
  savedTo?: string;
}

/** `pending`: an action started on the remember beat and has not answered.
    `for`: it answered with this account. `native`: the app's own Google
    sheet is open (set only once it really started); its answer arrives by a
    deep link, and `MobileShell` binds the account that exchange returned. */
export type Keep = { state: "pending" } | { state: "native" } | { state: "for"; profileId: string };

let answers: HeldAnswer[] = [];
let keep: Keep | null = null;
let version = 0;
const listeners = new Set<() => void>();
function changed(): void { version += 1; listeners.forEach((listener) => listener()); }

export function heldCount(): number { return answers.length; }
/** Forget the answers and any keep on them. */
export function discardHeldAnswers(): void {
  if (!answers.length && !keep) return;
  answers = []; keep = null;
  changed();
}

export function keepPending(): void { keep = { state: "pending" }; changed(); }
export function keepNative(): void { keep = { state: "native" }; changed(); }
export function keepFor(profileId: string): void { keep = { state: "for", profileId }; changed(); }
/** The action ended without an account (refused, cancelled, closed). */
export function endKeep(): void { if (!keep) return; keep = null; changed(); }
export function currentKeep(): Keep | null { return keep; }

/** Re-render on any change to the answers or the keep. */
export function useHeldAnswersVersion(): number {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => version, () => version);
}

/* One upload per page: StrictMode and a Retry while it runs join it. */
let running: { profileId: string; signal: AbortSignal; work: Promise<void> } | null = null;

/** Upload the held answers to `profileId`, which must be the account the
    remember beat's action returned. Ends the keep and forgets the answers
    once every one is confirmed. */
export function uploadKeptAnswers(profileId: string, signal: AbortSignal): Promise<void> {
  if (running?.profileId === profileId && !running.signal.aborted) return running.work;
  const work = upload(profileId, signal).finally(() => { if (running?.work === work) running = null; });
  running = { profileId, signal, work };
  return work;
}

async function upload(profileId: string, signal: AbortSignal): Promise<void> {
  for (const answer of answers) {
    signal.throwIfAborted();
    if (answer.savedTo === profileId) continue;
    const saved = await saveAnswer({
      profileId, requestId: answer.requestId, text: answer.text, prompt: answer.prompt, media: answer.media, signal,
      /* receipts stay in memory so a retry sends the same objects */
      onUploaded: (at, receipt) => { answer.media = answer.media.map((item, index) => (index === at ? { ...item, uploaded: receipt } : item)); },
      onNewRequestId: (fresh) => { answer.requestId = fresh; },
    });
    if (saved) answer.savedTo = profileId;
  }
  answers = []; keep = null;
  changed();
}

/* The first shapes of this held answers on the device. Nothing in them is
   kept: deleted once per page load (`main.tsx`). */
export function forgetLegacyHeldStores(): void {
  try {
    if (typeof indexedDB !== "undefined") {
      indexedDB.deleteDatabase("waka-held-answers");
      indexedDB.deleteDatabase("waka-held-answers-v2");
    }
  } catch { /* never there */ }
  try { for (const key of ["waka.held.keep", "waka.held.tab", "waka.held.claim"]) window.sessionStorage.removeItem(key); } catch { /* nothing */ }
  try { window.localStorage.removeItem("waka.held.claim"); } catch { /* nothing */ }
}
