/**
 * THE FIRST THING HOME SAYS IS A STATEMENT (founder, 2026-12-28: "top of
 * mind는 확실히 질문이 아닌 top of mind가 있어야하고"). A reading written before
 * that can hold nothing but questions and offers, and with nothing new saved
 * it would be kept as it is. So it is written again, by the ordinary refresh.
 *
 * ONE STATEMENT ANYWHERE IS ENOUGH: home puts it first. A line the person
 * kept, pinned or said yes to is theirs, and with one of those in it the
 * reading stands. AT MOST ONCE A DAY once a reading has been
 * written: finding nothing it can state is a reading too, and the next look
 * waits. A run that failed writes none, so the next ordinary refresh, itself
 * asked for by something and under the spending ceilings, tries again.
 */
import { asksOrOffers } from '../../../web/src/lib/line-asks.js';

interface StandingLine { body: string; dismissedAt: Date | null; lockedAt: Date | null; pinnedAt: Date | null }

const DAY_MS = 86_400_000;

export function nothingStated(entries: readonly StandingLine[], writtenAt: Date | null, now: Date): boolean {
  const shown = entries.filter(entry => entry.dismissedAt === null);
  return writtenAt !== null && now.getTime() - writtenAt.getTime() >= DAY_MS
    && shown.length > 0 && shown.every(entry => entry.lockedAt === null && entry.pinnedAt === null && asksOrOffers(entry.body));
}
