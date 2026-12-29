/**
 * ═══ WHAT A LINE THAT ASKS RESTS ON, SAID AS A STATEMENT (founder, 2026-12-29:
 * "I feel like the first one should always say top of mind and then show the
 * top of mind") ═══
 *
 * A reading can hold only questions and offers. Then home's first line is not one
 * of them: it is what one of them was written from, a pattern read in the person's own
 * saves, which already stands on its own card and on the "is this you?" question.
 * Nothing is made up and no model is asked.
 *
 * THE `belief` STORED WITH A LINE IS ONE OF THESE. A machine's belief is kept only
 * when it is, word for word, a statement the line cites or the line itself
 * (`machineBelief` in the API), so it is a preference among them and not another
 * source. A belief that matches none has no grounds of its own to show, and is not said.
 *
 * STRICT, BECAUSE IT WAS WRITTEN FOR A CARD. It states; it is in the language of the
 * line it stands in for, with no word of another left in it; it is short enough for the
 * bubble; and it speaks as the person does ("I", or 요), not about them. An
 * undecided one, and one they said no or "not quite" to, is not theirs to be told.
 *
 * The API chooses (`topOfMind.entries[].states`), so that every client agrees; home
 * asks this itself only of a server from before that.
 */
import { asksOrOffers } from './line-asks';
import { askBeyond } from './same-thought';

interface StatedGround { id: string; statement: string; answered: boolean; locked: boolean; contested: boolean }
interface AskingLine { body: string; belief: string | null; citedSignals: readonly StatedGround[] }

/** The bubble's own bounds for its first line (`READING_LEAD_MAX_*`). */
const MAX_WORDS = 28, MAX_KOREAN = 65;
const korean = (text: string) => (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= (text.match(/\p{L}/gu)?.length ?? 0);
const bare = (text: string) => text.normalize('NFC').trim().replace(/["”’'」』)\s.!…。]+$/gu, '');

const letters = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether a pattern's statement can be said to the person as their top of mind. */
export function saysAsTheyDo(statement: string, like: string): boolean {
  const text = statement.normalize('NFC').trim();
  if (!text || asksOrOffers(text) || korean(text) !== korean(like)) return false;
  if (korean(text)) return [...text].length <= MAX_KOREAN && /요$/u.test(bare(text)) && !/사용자|이 사람/u.test(text)
    && !/(?<![\p{L}\p{N}.@/_-])[a-z]{3,}(?![\p{L}\p{N}])/u.test(text.replace(/["“'‘][^"”'’]*["”'’]/gu, ' '));
  return text.split(/\s+/u).length <= MAX_WORDS && /\b(?:i|i'm|i’m|me|my|mine|we|our|you|your)\b/iu.test(text) && !/\bthe (?:user|person)\b/iu.test(text);
}

/** Whether a line WAKA once said, or a principle they hold, can stand first over these: it states, in their
    language, something none of them says already. It was written to be said, so its voice is not judged again. */
export function standsFirstOver(text: string, beside: readonly string[]): boolean {
  return Boolean(beside[0]) && !asksOrOffers(text) && korean(text) === korean(beside[0]!)
    && beside.every(other => letters(other) !== letters(text) && askBeyond(text, [other]) !== null);
}

/** Whether two lines are in one language. */
export const sameLanguage = (a: string, b: string) => korean(a) === korean(b);

/** The pattern to say in place of a line that asks, or null. `may`: what else the asker knows against one. */
export function statedFor(line: AskingLine, others: readonly string[] = [], may: (ground: StatedGround) => boolean = () => true): StatedGround | null {
  if (!asksOrOffers(line.body)) return null;
  const fits = line.citedSignals.filter(row => !row.contested && may(row) && saysAsTheyDo(row.statement, line.body)
    /* Something other than the question beside it, or it is that question twice. */
    && askBeyond(row.statement, [line.body]) !== null && !others.some(other => letters(other) === letters(row.statement)));
  const first = (row: StatedGround) => row.statement === line.belief ? 0 : row.locked ? 1 : row.answered ? 2 : 3;
  return [...fits].sort((a, b) => first(a) - first(b))[0] ?? null;
}
