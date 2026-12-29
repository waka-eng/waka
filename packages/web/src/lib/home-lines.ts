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
 *   what they put right in this place, in their words (`earlier-statement`);
 *   the pattern one of its questions was written from (`stated-for`);
 *   the newest line of an earlier reading that still holds, then a principle they
 *   said yes to (both chosen by the server, `earlier-statement`);
 *   plainly, that it is too soon to say it in one line (`from: 'nothing'`; home has the words).
 *
 * AND A DAY OPENS ON ONE THEY HAVE NOT JUST READ (2026-12-29). With no new save the
 * reading stands, and home said its one sentence every day of a month. So once every
 * line that states was read on an earlier day, all of the above take turns: one never
 * read, then the one read longest ago. The day decides, and nothing within it. What they
 * put right counts as read from the start, and stands first for one day all the same: a
 * reading written on their answer can land over it before it ever stood.
 *
 * BUT NOT BEFORE IT WAS ENJOYED (founder, 2026-12-29: "i really liked these but they're
 * gone already omg why switched so fast?"). The line that stands first stands three days
 * of being opened (`STANDS_DAYS`), over a newer reading and over the turns above. What
 * would have stood is the first dot behind it, so home still has something new each day.
 * It goes sooner only by their own act: a no, a line taken away, a reading asked for
 * again, or a save under it that is gone. Then the server no longer sends it.
 */
import type { ApiStates } from './api/top-of-mind';
import type { Entry } from './data';
import { asksOrOffers } from './line-asks';
import { askBeyond } from './same-thought';
import { sameWords } from './same-words';
import { standsFirstOver, statedFor } from './stated-for';

/** How many of the lines behind it get a dot of their own. */
const BEHIND = 2;
/** The id of the first line when nothing can be stated; it has no page and no words of its own here. */
const NOTHING_STATED = 'nothing-stated';

/** What stands in for a line that asks: the server's choice, or this page's own with an older server. */
function insteadOf(entry: Entry, bodies: readonly string[]): Entry | null {
  /* An older server says only that they answered a pattern, never what: one answered is left out, unless the words are theirs. */
  const chosen: ApiStates | null = entry.states !== undefined ? entry.states : (() => {
    const found = statedFor(entry, bodies, row => !row.answered || row.locked);
    return found && { signalId: found.id, text: found.statement, groundSaves: undefined };
  })();
  return chosen && asksOrOffers(entry.body) ? said(entry, chosen) : null;
}
/** A line of its own, in the place of one of the reading's. */
function said(entry: Entry, chosen: ApiStates): Entry | null {
  const id = chosen.signalId ?? chosen.entryId ?? chosen.principleId;
  if (!id || asksOrOffers(chosen.text)) return null;
  return { ...entry, id, from: chosen.signalId ? 'signal' : chosen.entryId ? 'earlier' : 'principle', body: chosen.text, old: chosen.old, type: 'pattern', belief: null, prompt: null, states: null, also: undefined, locked: false, pinned: false,
    citedSignals: entry.citedSignals.filter(row => row.id === id), groundSaves: chosen.groundSaves, asks: [], chatId: null };
}

/** `first`: their top of mind, which never asks; null only with no line at all.
    `read`: when each was last read on an earlier day (`lines-read`). One that was gives
    its place to one that was not, or was longer ago, and stands behind it; one they
    pinned gives its place to nothing. A question they pinned is the first of those behind.
    `stands`: whether a line is the one that stands first now (`standsOn`); one they pinned still goes before it.
    `behind`: the others, in the reading's own order, after one not read yet that waits for its turn.
    `allRead`: whatever of this reading can stand first was read on an earlier day. */
export function homeLines(entries: readonly Entry[] | null, read?: (body: string) => string | null, stands?: (row: Entry) => boolean): { first: Entry | null; behind: Entry[]; allRead?: boolean } {
  const order = [...(entries ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);
  if (!order.length) return { first: null, behind: [] };
  const bodies = order.map(row => row.body), stated = order.filter(row => !asksOrOffers(row.body)), says = stated.map(row => row.body);
  const instead = order.flatMap(row => insteadOf(row, bodies) ?? []).filter(row => !says.length || standsFirstOver(row.body, says));
  /* What they put right stands before a pattern and before an earlier line, which they have said nothing of. */
  const also = order.flatMap(row => (row.also ?? []).flatMap(one => said(row, one) ?? [])), right = [...instead, ...also].filter(row => row.old);
  const can = [...stated, ...right, ...instead, ...also]
    .filter((row, at, all) => all.findIndex(one => sameWords(one.body, row.body)) === at);
  /* Their own words are no news to them, and still have a day of standing here before they wait their turn. */
  const when = new Map(can.map(row => { const on = read?.(row.body) ?? ''; return [row, row.old && on.endsWith(' ') ? '' : on]; }));
  const turns = [...can].sort((a, b) => when.get(a)! < when.get(b)! ? -1 : when.get(a)! > when.get(b)! ? 1 : 0), stood = stands && can.find(stands);
  const first: Entry = (stated[0]?.pinned ? stated[0] : stood ?? turns[0])
    ?? { ...order[0]!, id: NOTHING_STATED, from: 'nothing', body: '', belief: null, prompt: null, locked: false, pinned: false, citedSignals: [], groundSaves: [], asks: [], chatId: null };
  /* A newer reading can say the line that stands again in other words: that is not something new behind it. */
  const again = (row: Entry) => first === stood && row.body !== first.body && askBeyond(first.body, [row.body]) === null;
  const next = first === stood ? turns.find(row => row !== first && when.get(row) === '' && !again(row)) : undefined;
  const behind: Entry[] = [], most = first.from || next?.from ? BEHIND + 1 : BEHIND;
  for (const row of next ? [next, ...order] : order) if (row !== first && behind.length < most && !(first.from && again(row)) && ![first, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  const own = [...stated, ...instead];
  return { first, behind, allRead: Boolean(read) && own.length > 0 && !stated[0]?.pinned && own.every(row => read!(row.body) !== null) };
}
