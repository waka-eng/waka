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
 * AND NOT PAST SOMETHING NEW OF THEIRS (2026-12-30). The days are days of opening WAKA, so
 * whoever comes seldom kept an old line longest: day 3's stood on day 12, over a reading of
 * what they saved on day 8. From the day after it first stood, a line of the newest reading
 * that rests on a later save goes first (`since`). Never on that first day itself: that was "so fast".
 * It goes sooner otherwise only by their own act: a no, a line taken away, a reading asked for
 * again, or a save under it that is gone. Then the server no longer sends it.
 *
 * A BARE PATTERN IS NOT A THOUGHT (2026-12-30). It was written for a card, and on day 12 one from
 * day 3 opened home under "top of mind" with the new reading behind it. So one goes first only when it
 * rests on something saved since the reading, or when no line states; and one that "Is this
 * you?" has asked (`asked`) is not said again as a plain line, first or behind. With a single
 * line to say, one not asked yet still takes a turn: a month on one sentence is worse.
 *
 * BEHIND IT NOTHING SAID THE OLD WAY (founder, 2026-12-30, of a 또 드는 생각 that hedged and gave a
 * riddle for a reason). One that states and supposes, permits or hedges is not shown behind the first
 * (`notBehind`, from the server; never one that is theirs), and one that stood second takes no turn
 * as the first. The reading's own first line keeps its place, so home is never left with nothing.
 *
 * OR AS THEY FELT AT IT (`line-reactions`; `placeFor`). One that moved them stands longer,
 * on every device, and first of all; one they are trying stands that day. One they are thinking over gives its place at once,
 * is not behind another either, and comes back for one day once nothing stands and
 * nothing is unread. It is the same for one that asks (2026-12-30), which is never first:
 * what is said of it is true of its place behind.
 */
import type { ApiStates } from './api/top-of-mind';
import type { Entry } from './data';
import { asksOrOffers } from './line-asks';
import { askBeyond } from './same-thought';
import { placeFor } from './line-reactions';
import { openingDay } from './opening-day';
import { sameWords } from './same-words';
import { standsFirstOver, statedFor } from './stated-for';

/** A principle is not a top of mind: a face keeps it near, and never first (`felt-near`). */
const leads = (row: Entry) => row.from !== 'principle';
/** How many of the lines behind it get a dot of their own. */
const BEHIND = 2;
/** The id of the first line when nothing can be stated; it has no page and no words of its own here. */
const NOTHING_STATED = 'nothing-stated';
/** They felt something at it, so they read it, on whichever device: before any day this one knows. */
const READ = '0';

/** When the newest save under a line was made; 0 when it is not known. */
const savedLast = (row: Entry) => Math.max(0, ...(row.groundSaves ?? []).map(save => Date.parse(save.savedAt) || 0));

/** What stands in for a line that asks: the server's choice, or this page's own with an older server. */
function insteadOf(entry: Entry, bodies: readonly string[]): Entry | null {
  /* An older server says only that they answered a pattern, never what: one answered is left out, unless the words are theirs. */
  const chosen: ApiStates | null = entry.states !== undefined ? entry.states : (() => {
    const found = statedFor(entry, bodies, row => !row.answered || row.locked);
    return found && { signalId: found.id, text: found.statement, groundSaves: undefined };
  })();
  return chosen && asksOrOffers(entry.body) && !asksOrOffers(chosen.text) ? said(entry, chosen) : null;
}
/** A line of its own, in the place of one of the reading's. */
function said(entry: Entry, chosen: ApiStates): Entry | null {
  const id = chosen.signalId ?? chosen.entryId ?? chosen.principleId ?? chosen.guessId;
  if (!id) return null;
  return { ...entry, id, from: chosen.signalId ? 'signal' : chosen.entryId ? 'earlier' : chosen.principleId ? 'principle' : 'guess', saveIds: chosen.saveIds, body: chosen.text, old: chosen.old, type: 'pattern', belief: null, prompt: null, states: null, also: undefined, notBehind: chosen.notBehind, locked: false, pinned: false,
    citedSignals: entry.citedSignals.filter(row => row.id === id), groundSaves: chosen.groundSaves, inCommon: chosen.inCommon, reaction: chosen.reaction, does: chosen.does, asks: [], chatId: chosen.chatId ?? null };
}

/** `first`: their top of mind, which never asks; null only with no line at all.
    `read`: when each was last read on an earlier day (`lines-read`). One that was gives
    its place to one that was not, or was longer ago, and stands behind it; one they
    pinned gives its place to nothing. A question they pinned is the first of those behind.
    `stands`: whether a line is the one that stands first now (`standsOn`); one they pinned still goes before it.
    `since`: the day the one that stands first stood, so a newer save's line can end it.
    `asked`: whether "Is this you?" has asked a pattern on this device.
    `day`: today, as home counts it, for what a reaction makes of a line's place.
    `behind`: the others, in the reading's own order, after one not read yet that waits for its turn.
    `allRead`: whatever of this reading can stand first was read on an earlier day. */
export function homeLines(entries: readonly Entry[] | null, read?: (body: string) => string | null, stands?: (row: Entry) => boolean, day?: string, since?: string | null, asked?: (body: string) => boolean): { first: Entry | null; behind: Entry[]; allRead?: boolean } {
  const order = [...(entries ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);
  if (!order.length) return { first: null, behind: [] };
  const bodies = order.map(row => row.body), stated = order.filter(row => !asksOrOffers(row.body)), says = stated.map(row => row.body);
  const instead = order.flatMap(row => insteadOf(row, bodies) ?? []).filter(row => !says.length || standsFirstOver(row.body, says));
  /* What they put right stands before a pattern and before an earlier line, which they have said nothing of. */
  const others = order.flatMap(row => (row.also ?? []).flatMap(one => said(row, one) ?? [])), also = others.filter(row => !asksOrOffers(row.body)), right = [...instead, ...also].filter(row => row.old);
  const all = [...stated, ...right, ...instead, ...also].filter((row, at, rows) => rows.findIndex(one => sameWords(one.body, row.body)) === at);
  const written = Math.max(0, ...stated.map(row => row.createdMs || 0));
  const bare = (row: Entry) => row.from === 'signal' && !row.old && !(day && ['stays', 'back'].includes(placeFor(row.reaction, day) ?? '')), wasAsked = (row: Entry) => bare(row) && Boolean(asked?.(row.body));
  const thoughts = all.filter(row => !bare(row) || !wasAsked(row) && (!stated.length || savedLast(row) > written)), unasked = all.filter(row => !wasAsked(row));
  const could = thoughts.length > 1 ? thoughts : unasked.length ? unasked : all;
  /* Second in this reading and said the old way: first only when nothing else can be, or while it already stands. */
  const fit = could.filter(row => !row.notBehind || row.from || row === stated[0] || stands?.(row)), can = fit.some(row => !day || placeFor(row.reaction, day) !== 'rests') ? fit : could;
  /* Their own words are no news to them, and still have a day of standing here before they wait their turn. */
  const when = new Map(can.map(row => { const on = read?.(row.body) ?? ''; return [row, row.old && on.endsWith(' ') ? '' : on || (row.reaction ? READ : '')]; }));
  const places = new Map(day ? order.concat(can, others).map(row => [row, placeFor(row.reaction, day)]) : []), rests = (row: Entry) => places.get(row) === 'rests';
  const turns = [...can].sort((a, b) => Number(rests(a)) - Number(rests(b)) || (when.get(a)! < when.get(b)! ? -1 : when.get(a)! > when.get(b)! ? 1 : 0));
  const kept = can.filter(row => leads(row) && places.get(row) === 'stays').sort((a, b) => Date.parse(b.reaction!.at) - Date.parse(a.reaction!.at));
  const back = can.find(row => leads(row) && places.get(row) === 'back'), today = back && back.reaction!.days.includes(day!) ? back : undefined;
  /* A reaction has said how long: this device's own count does not begin again after it. */
  const counted = (row: Entry) => !day || !(leads(row) && row.reaction?.kind === 'moved') && row.reaction?.kind !== 'think';
  const standing = stands && can.find(row => counted(row) && stands(row));
  const newer = standing && day && since && day > since ? stated.find(row => row !== standing && !rests(row) && savedLast(row) > savedLast(standing) && openingDay(savedLast(row)) >= since && askBeyond(standing.body, [row.body]) !== null) : undefined;
  const stood = stands && (kept[0] ?? today ?? (newer ? undefined : standing));
  const returns = !stood && back && turns[0] && when.get(turns[0]) !== '' ? back : undefined;
  const first: Entry = (stated[0]?.pinned ? stated[0] : stood ?? newer ?? returns ?? turns[0])
    ?? { ...order[0]!, id: NOTHING_STATED, from: 'nothing', body: '', belief: null, prompt: null, locked: false, pinned: false, citedSignals: [], groundSaves: [], inCommon: null, asks: [], chatId: null, reaction: undefined };
  /* A newer reading can say the line that stands again in other words: that is not something new behind it. */
  const again = (row: Entry) => first === stood && row.body !== first.body && askBeyond(first.body, [row.body]) === null;
  const next = first === stood ? turns.find(row => row !== first && !row.notBehind && when.get(row) === '' && !rests(row) && !again(row)) : undefined;
  const behind: Entry[] = [], most = first.from || next?.from ? BEHIND + 1 : BEHIND;
  /* One that asks and moved them, or that they asked to hear again, is the next of those behind. */
  const near = order.concat(others).filter(row => (asksOrOffers(row.body) || !leads(row)) && ['stays', 'back'].includes(places.get(row) ?? ''));
  for (const row of [...(next ? [next] : []), ...near, ...order]) if (row !== first && !row.notBehind && !rests(row) && behind.length < most && !(first.from && again(row)) && ![first, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  const own = [...stated, ...instead].filter(row => row === first || row === stated[0] || !row.notBehind || row.from);
  return { first, behind, allRead: Boolean(read) && own.length > 0 && !stated[0]?.pinned && own.every(row => read!(row.body) !== null) };
}
