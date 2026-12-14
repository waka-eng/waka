/**
 * ═══ HOW OFTEN THE ONE QUESTION MAY BE ASKED, IN CODE (journeys audit M3q,
 * 2026-12-06) ═══
 *
 * The question after a save was rare only because the prompt said so ("Ask
 * ONLY when those readings genuinely diverge"). The research behind it
 * (docs/craft/ambition-as-data-research.md) says the rarity has to be code:
 * a model asked to be sparing is not sparing, and an interruption that comes
 * too often teaches people to stop reading the bubble. Founder, same day:
 * "right after saving only if it is high quality question (dont ask if not
 * high quality). also no penalization for not saving."
 *
 * So a question that passed its gate (`gateSaveReactionAsk`) is still held
 * back when any of these says no. The line is said either way; only the
 * question waits. Nothing here is a penalty: an unanswered question costs the
 * person nothing but asks them less often.
 *
 *   HOLDOUT: one save in ten never asks, decided from the save's id, so the
 *   question's worth can be measured against saves that were not asked.
 *   BUDGET: at most ASK.perDay questions in a day.
 *   SPACING: at least ASK.savesBetween saves since the last question, and
 *   twice that for each question in a row left unanswered (up to eight
 *   times), so a person who never answers is asked rarely.
 *   BURST: never in the middle of a run of saves (ASK.burstSaves within
 *   ASK.burstMinutes): someone pouring things in is not asking for a chat.
 *
 * Pure: the history in, a reason or null out. Each number is a starting point
 * to tune against how often questions are answered, not a measured truth.
 */
import { createHash } from 'node:crypto';

export const ASK = {
  perDay: 2,
  savesBetween: 3,
  maxBackoffDoublings: 3,
  burstSaves: 3,
  burstMinutes: 30,
  holdoutPercent: 10,
} as const;

export type AskWithheld = 'holdout' | 'budget' | 'spacing' | 'burst';

export interface AskHistory {
  /** Earlier questions asked, newest first: when, and whether one was picked. */
  asks: ReadonlyArray<{ askedAt: Date; answered: boolean }>;
  /** Saves made after the newest earlier question, this one included. */
  savesSinceLastAsk: number;
  /** When the person's saves before this one were made, newest first (the last hour is enough). */
  savesBefore: readonly Date[];
}

const MS_PER_MINUTE = 60_000;

/** One save in ten, the same every time for the same save. */
export function inAskHoldout(inspirationId: string): boolean {
  if (holdoutForTests) return holdoutForTests(inspirationId);
  return createHash('sha256').update(`save-ask-holdout:${inspirationId}`).digest().readUInt16BE(0) % 100 < ASK.holdoutPercent;
}

let holdoutForTests: ((inspirationId: string) => boolean) | null = null;
/** Tests whose save ids are random pin the holdout; null restores the hash. */
export function setAskHoldoutForTests(decide: ((inspirationId: string) => boolean) | null): void { holdoutForTests = decide; }

/** Why this save's question is held back, or null when it may be asked. */
export function askWithheld(inspirationId: string, savedAt: Date, history: AskHistory): AskWithheld | null {
  if (inAskHoldout(inspirationId)) return 'holdout';
  const at = savedAt.getTime();
  if (history.asks.filter(row => at - row.askedAt.getTime() < 24 * 60 * MS_PER_MINUTE).length >= ASK.perDay) return 'budget';
  if (history.asks.length > 0) {
    let unanswered = 0;
    for (const row of history.asks) { if (row.answered) break; unanswered += 1; }
    const needed = ASK.savesBetween * 2 ** Math.min(unanswered, ASK.maxBackoffDoublings);
    if (history.savesSinceLastAsk < needed) return 'spacing';
  }
  const recent = history.savesBefore.filter(date => at - date.getTime() >= 0 && at - date.getTime() <= ASK.burstMinutes * MS_PER_MINUTE);
  if (recent.length + 1 >= ASK.burstSaves) return 'burst';
  return null;
}
