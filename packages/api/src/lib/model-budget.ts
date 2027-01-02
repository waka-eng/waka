/**
 * How much of the shared model key one account may spend in an hour.
 *
 * The pipeline shares model-provider credentials. Most job types
 * use those credits — enrichment describes an image, derivation
 * extracts candidates, embeds them, and sometimes asks the merge judge, and a
 * synthesis writes a whole artifact — so the queue's throughput *is* the key's
 * spend. Until this existed, nothing bounded that per account: one signup
 * could save ten thousand things, watch the queue turn each one into five
 * jobs or more, and take generation down for everybody else on the shared key. The
 * attacker never has to break anything; they only have to use the product
 * enthusiastically.
 *
 * The rule is a sliding window rather than a fixed bucket. A fixed hourly
 * bucket has a seam at the top of the hour where twice the budget can be spent
 * in two minutes, and the whole point here is that a burst is the attack. A
 * sliding window has no seam: the count is always "starts in the last hour",
 * and a slot comes back exactly one hour after the start that took it.
 *
 * What this module deliberately does NOT do is refuse anything. It reports a
 * verdict; the queue defers over-budget work by pushing `run_after`, which is
 * the same mechanism retry backoff already uses. Nobody's memory is dropped
 * for being enthusiastic — it is distilled later.
 */

/** The window every count below is taken over. */
export const MODEL_BUDGET_WINDOW_MS = 60 * 60 * 1_000;

/**
 * Jobs one account may *start* per window.
 *
 * THE ARITHMETIC, COUNTED AGAIN (2026-12-29; it said three jobs a save, from before
 * most of these existed). Every start counts, whatever it costs. One inspiration in
 * words starts five or six: the thought about it (`react_to_save`), its patterns
 * (`derive_signals`), what search reads (`index_embedding`, for it and for a pattern it
 * made or changed), the reading (`refresh_top_of_mind`, one waiting per profile) and,
 * after a new reading, the principles (`refresh_principles`). A picture, a link or a
 * recording adds the read of it; an edit or a delete adds the support reviews. So sixty is about TEN inspirations an hour,
 * not twenty: more than most people make, and fewer than someone emptying a camera roll,
 * whose last ones are then put off for up to an hour.
 *
 * WHAT WAITS LAST. Among what is due, the queue's order gives the next start to a chat
 * reply, then for a minute to the thought about an inspiration just made and to a new account's first read, then to the evening's line
 * and what is left of that thought's ten minutes, and only then to the rest (`rankedRunnableJobs`, queue.ts),
 * and the last few are only for what somebody is waiting on (`MODEL_BUDGET_STARTS_HELD_BACK`). A thought put off past the
 * time anyone waits is said to be (`later`, `routes/inspirations-reaction.ts`): home
 * says it is saved, and brings the thought another time.
 *
 * A module constant and not an environment variable, for the same reason the
 * generation model is pinned in code: a budget that can be raised without a
 * diff is a budget that gets raised at 2am by whoever is being paged, and the
 * thing it protects is shared by every other account.
 */
export const MODEL_BUDGET_JOBS_PER_ACCOUNT = 60;

/**
 * Of those starts, the last ones, which only work a person is looking at the screen for may take.
 *
 * WHY (January 10 walked, 2026-12-30). Two of five said something to WAKA right after ten
 * pictures and were answered an hour later. The reply was first in line; the sixty were
 * already spent, on the pictures. An order cannot help there, so everything nobody is waiting
 * on stops at fifty starts of any kind and goes on as the window frees. What counts as
 * waited on is `someoneIsWaiting` in queue.ts. The ceiling is still sixty for everybody.
 *
 * WHY TEN, from that day's own steps. The talk is three minutes: a turn is some twenty
 * seconds of WAKA's and as much of theirs, so four or five replies, eight at the quickest. The
 * other two are the line about the newest of the pictures and about one more inspiration.
 * Fewer would end the talk before it does; every one more is a picture read an hour later.
 */
export const MODEL_BUDGET_STARTS_HELD_BACK = 10;

/**
 * Nudge the release past the start that frees it.
 *
 * Waking at exactly `oldestStart + window` re-reads a window whose boundary is
 * inclusive, counts that same start one last time, and defers again — a
 * one-second loop that goes nowhere. The queue's local scheduler adds the same
 * kind of margin to its own wake-ups for the same reason.
 */
export const MODEL_BUDGET_RELEASE_MARGIN_MS = 1_000;

/** What an account has already spent inside the current window. */
export interface AccountModelUsage {
  /** Claim/dispatch reservations charged to this account inside the window. */
  startedInWindow: number;
  /**
   * The oldest of those starts, or null when there are none. It is what says
   * *when* the window frees a slot, so a deferral can name a time instead of
   * guessing one.
   */
  oldestStartInWindow: Date | null;
  /** The start whose leaving lets unattended work go on again, when that is not the oldest:
   * at fifty-five starts five more must leave first. */
  unattendedReleaseStart?: Date | null;
}

export type ModelBudgetVerdict =
  | { withinBudget: true; remaining: number }
  | { withinBudget: false; retryAfter: Date };

/** How many starts of the hour work may take: all of them when somebody waits on it. */
export const modelBudgetStarts = (waited: boolean): number =>
  MODEL_BUDGET_JOBS_PER_ACCOUNT - (waited ? 0 : MODEL_BUDGET_STARTS_HELD_BACK);

/** The start of the window a usage count must be taken over. */
export function modelBudgetWindowStart(now: Date): Date {
  return new Date(now.getTime() - MODEL_BUDGET_WINDOW_MS);
}

/**
 * Decide whether this account may start another job right now, and if not,
 * when it may. `waited`: a person is looking at the screen for this one, so
 * the starts held back are for it too.
 *
 * Pure on purpose. Reading the usage needs a database and deferring the work
 * needs a write, but *the rule itself* is arithmetic, and arithmetic that only
 * runs against a live Postgres is arithmetic nobody has watched hold.
 */
export function assessModelBudget(usage: AccountModelUsage, now: Date, waited: boolean): ModelBudgetVerdict {
  const startedInWindow = Math.max(0, usage.startedInWindow);
  const allowed = modelBudgetStarts(waited);
  if (startedInWindow < allowed) {
    return { withinBudget: true, remaining: allowed - startedInWindow };
  }

  // The oldest start is the one whose slot returns first. Without one — a
  // count that disagrees with its own minimum, which should not happen — wait
  // a whole window rather than assuming the budget is free: guessing high
  // costs one account some latency, guessing low costs everyone the key.
  const freeing = (waited ? null : usage.unattendedReleaseStart) ?? usage.oldestStartInWindow;
  const release = freeing
    ? freeing.getTime() + MODEL_BUDGET_WINDOW_MS
    : now.getTime() + MODEL_BUDGET_WINDOW_MS;

  return {
    withinBudget: false,
    retryAfter: new Date(
      Math.max(release, now.getTime()) + MODEL_BUDGET_RELEASE_MARGIN_MS,
    ),
  };
}

/** Recording length one account may have written out per window: an hour, or
 * twelve recordings of the longest kind. About US$0.36 at the price measured
 * on 2026-12-30. Enforced by `transcription-allowance.ts`. */
export const TRANSCRIPTION_SECONDS_PER_ACCOUNT = 60 * 60;
/** The window that hour is counted in. It opens with a recording, not at midnight. */
export const TRANSCRIPTION_WINDOW_MS = 24 * 60 * 60 * 1_000;

/**
 * A cohort's monthly model ceilings in US dollars (ruling 4 of goal
 * `the-week-comes-home`), read by `cohort-spend.ts`.
 *
 * SET 2026-12-27 as proposed, by the builder at the founder's instruction to decide open items (the founder has not reviewed the numbers): US$1 an account, US$35 a cohort, a
 * calendar month (UTC). The cohort's $35 is the least the goal's cost table
 * says January needs (about $30 for 150 students, plus recordings); the
 * account's $1 is five times one student's estimated week. A change is a
 * diff here, for the reason given at the hourly budget above.
 *
 * WHAT THEY STOP. Queued work (readings, signals, chat replies, picture and
 * voice reading) waits at a ceiling and is looked at again within the hour.
 * A model call made while answering a signed-in request (search by meaning,
 * recall) cannot wait, so it is refused, unsent. A save is never refused.
 *
 * WHO THEY COVER. A member of a cohort, while `WAKA_COHORTS` is on. An
 * account in no cohort has no dollar ceiling: the ledger is a cohort's
 * (`cohort_model_spend`), and only the hourly counts above and the chat and
 * recall limits bound it.
 */
export const COHORT_MODEL_CEILING_USD = { account: 1, cohort: 35 } as const;

/** How long work held at a cohort ceiling waits before the ceiling is read again. */
export const COHORT_SPEND_RECHECK_MS = 60 * 60 * 1_000;

/**
 * Universal monthly model spend ceiling in US dollars for every account
 * (security review, 2027-01-02; founder decision: US$10/account/month, UTC).
 * Cohort members remain bounded by the stricter of this ceiling and
 * `COHORT_MODEL_CEILING_USD`. A save is never refused; queued model work waits
 * and synchronous model requests fail closed once reached.
 */
export const ACCOUNT_MONTHLY_MODEL_CEILING_USD = 10;

/** How long queued work held at the account monthly ceiling waits before rechecking. */
export const ACCOUNT_SPEND_RECHECK_MS = 60 * 60 * 1_000;
