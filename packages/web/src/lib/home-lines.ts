/**
 * ═══ WHAT HOME SAYS FIRST, AND WHAT COMES AFTER (founder, 2026-12-28) ═════
 *
 * "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런
 * thought provoking questions and claims 있으면 좋을 듯." The first line is what
 * has been on their mind, stated. What asks or suggests goes behind it, one to
 * a bubble. Which is which is `asksOrOffers`, and nowhere else.
 *
 * ALWAYS (founder, 2026-12-29: "I feel like the first one should always say top
 * of mind and then show the top of mind"). With only questions in the reading, a
 * question led, unnamed. Now the first line is, in this order:
 *   a line of the reading that states;
 *   the pattern one of its questions was written from (`stated-for`);
 *   plainly, that it is too soon to say it in one line (`from: 'nothing'`; home has the words).
 */
import type { Entry } from './data';
import { asksOrOffers } from './line-asks';
import { sameWords } from './same-words';
import { statedFor } from './stated-for';

/** How many of the lines behind it get a dot of their own. */
const BEHIND = 2;
/** The id of the first line when nothing can be stated; it has no page and no words of its own here. */
const NOTHING_STATED = 'nothing-stated';

/** What stands in for a line that asks: the server's choice, or this page's own with an older server. */
function signalUnder(entry: Entry, bodies: readonly string[]): Entry | null {
  /* An older server says only that they answered a pattern, never what: one answered is left out, unless the words are theirs. */
  const chosen = entry.states !== undefined ? entry.states : (() => {
    const found = statedFor(entry, bodies, row => !row.answered || row.locked);
    return found && { signalId: found.id, text: found.statement, groundSaves: undefined };
  })();
  if (!chosen || !asksOrOffers(entry.body) || asksOrOffers(chosen.text)) return null;
  return { ...entry, id: chosen.signalId, from: 'signal', body: chosen.text, type: 'pattern', belief: null, prompt: null, states: null, locked: false, pinned: false,
    citedSignals: entry.citedSignals.filter(row => row.id === chosen.signalId), groundSaves: chosen.groundSaves, asks: [], chatId: null };
}

/** `first`: their top of mind, which never asks; null only with no line at all.
    One read on an earlier day (`read`) gives its place to one that was not,
    and stands behind it; one they pinned gives its place to nothing. A question
    they pinned is the first of those behind.
    `behind`: the others, in the reading's own order. */
export function homeLines(entries: readonly Entry[] | null, read?: (body: string) => boolean): { first: Entry | null; behind: Entry[] } {
  const order = [...(entries ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);
  if (!order.length) return { first: null, behind: [] };
  const bodies = order.map(row => row.body), stated = order.filter(row => !asksOrOffers(row.body));
  const can = stated.length ? stated : order.flatMap(row => signalUnder(row, bodies) ?? []);
  const first: Entry = (stated[0]?.pinned ? stated[0] : can.find(row => !read?.(row.body)) ?? can[0])
    ?? { ...order[0]!, id: NOTHING_STATED, from: 'nothing', body: '', belief: null, prompt: null, locked: false, pinned: false, citedSignals: [], groundSaves: [], asks: [], chatId: null };
  const behind: Entry[] = [], most = first.from ? BEHIND + 1 : BEHIND;
  for (const row of order) if (row !== first && behind.length < most && ![first, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  return { first, behind };
}
