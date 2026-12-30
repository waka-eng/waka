import { isHard } from './hard-words';
import { turnMove, isNod } from './turn-move';

/**
 * ═══ WHAT THEY CHOSE TO DO TODAY (walked 2026-12-30) ═══ 🔥 puts "Pick one thing for
 * today" under a thought. They picked one, came back, and the row asked them to pick again:
 * pressed, it began a second talk that knew nothing of the first, and it stood there the
 * next day too.
 *
 * So the talk the row began is found again by its first message, which is ours and is the
 * same every time (`TRY_ASKS`), and what they chose is in their own words: the first thing
 * they said after it that is neither a nod, a no, a question nor a goodbye. With nothing
 * like that yet there is still the one talk to go on with, and no words of theirs are
 * claimed for it. If the talk turned to something hard, none of it is said back on home as
 * a thing to do: the row leads to the talk and no more (`hard-words`). Asked by the server and by the page, so a talk just left and the same
 * talk read on another phone say one thing.
 */
/** What the row sends for them, in each language, and every wording it has had. ONLY GROWS: a chat is known by it for good. */
export const TRY_ASKS: readonly string[] = [
  '이 생각으로 오늘 할 수 있는 작은 것 하나만 같이 골라 줘.',
  'Help me pick one small thing I can do today with this thought.',
];
export interface TriedToday { /** The talk. */ id: string; /** What they chose, in their words. */ said: string | null }

const MOST = 120;
/** `said`: everything of theirs in the talk, the first message first. Null when the row did not begin it. */
export function whatTheyChose(said: readonly string[]): { said: string | null } | null {
  const [asked, ...after] = said.map(one => one.replace(/\s+/gu, ' ').trim());
  if (!asked || !TRY_ASKS.includes(asked)) return null;
  if (after.some(isHard)) return { said: null };
  const chose = after.find(one => one && !isNod(one) && !['no', 'asks', 'ends'].includes(turnMove(one)));
  return { said: chose ? chose.slice(0, MOST) : null };
}
