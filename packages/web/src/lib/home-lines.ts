/**
 * ═══ WHAT HOME SAYS FIRST, AND WHAT COMES AFTER (founder, 2026-12-28) ═════
 *
 * "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런
 * thought provoking questions and claims 있으면 좋을 듯." The first line is what
 * has been on their mind, stated. What asks or suggests goes behind it, one to
 * a bubble. Which is which is `asksOrOffers`, and nowhere else.
 */
import type { Entry } from './data';
import { asksOrOffers } from './line-asks';
import { sameWords } from './same-words';

/** How many of the lines behind it get a dot of their own. */
const BEHIND = 2;

/** `first`: the top of mind when one is stated, else the first line there is.
    `behind`: the others, in the reading's own order. */
export function homeLines(entries: readonly Entry[] | null): { first: Entry | null; behind: Entry[] } {
  const order = [...(entries ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);
  const first = order.find(row => !asksOrOffers(row.body)) ?? order[0] ?? null;
  const behind: Entry[] = [];
  for (const row of order) if (row !== first && behind.length < BEHIND && ![first!, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  return { first, behind };
}
