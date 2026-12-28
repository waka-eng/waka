/**
 * ═══ TWO LINES, ONE THOUGHT (2026-12-28) ══════════════════════════════════
 *
 * Founder, of a question with the same question in other words under it: "저걸
 * 왜 눌러야 되는지 사실 감이 안 잡히거든." The API already kept two such lines out
 * of one reading; the page a line opens now asks it of the question under the
 * line (`askBeyond`), so the check lives here and both import it (as `line-asks` is).
 */

/* SPECIFIC OR SILENT (insight goal, phase 2): words that carry no particular
   thing. Function words, plus the trait and value vocabulary a horoscope is
   made of. A reading resting only on these names nothing from its saves. */
const ABSTRACT_WORDS = new Set(`a an the and or but nor so yet if then than that this these those there here
of to in on at by for from with without into onto over under about after before between through around
is are was were be been being am do does did done have has had having can could will would shall should may might must
not no yes very more most less least much many some any all every each both either neither other another
own same such just only also even still again ever never always often sometimes really quite rather
it its i me my mine we us our you your yours they them their he him his she her who whom whose what which when where why how
keep keeps kept keeping save saves saved saving find finds found finding look looks looking feel feels felt feeling
want wants wanted seem seems seemed make makes made thing things something anything everything someone anyone everyone
people person life lives time times world day days way ways part parts kind lot
value values valued growth grow growing meaning meaningful purpose connection connections connected balance
journey change changes changing self yourself authentic authenticity deep deeply deeper inner true truth
important matter matters care cares caring drawn searching search seeking seek beauty beautiful simple simplicity
moments moment experiences experience reflective curious curiosity heart open mind new ideas idea`.split(/\s+/).filter(Boolean));

const HANGUL_ABSTRACT = new Set(['당신은', '당신', '자신', '자신의', '자신을', '마음', '마음을', '마음이', '의미', '의미를', '의미가',
  '성장', '성장을', '성장에', '가치', '가치를', '삶', '삶을', '삶의', '사람', '사람들', '사람들과', '사람과', '것', '것을', '것이', '것에',
  '무언가', '무언가를', '진정한', '깊은', '깊이', '연결', '연결을', '균형', '균형을', '변화', '변화를', '찾고', '찾는', '원해요',
  '있어요', '있는', '중요한', '소중한', '좋아해요', '좋아하는', '아름다운', '새로운', '순간', '순간을', '모든', '그리고', '하지만',
  '그런', '이런', '저장한', '저장하는', '계속', '늘', '항상', '더', '잘', '너무', '정말', '조금']);

/* A Hangul word that is an inflected verb or adjective rather than a thing:
   one of the commonest stems (있다, 하다, 되다, 같다, 좋다, 많다, 없다, 싶다 and
   their past forms) followed by an ending. "있었어요" names nothing, and its
   first two syllables would otherwise match any other "있었..." in a save. */
const HANGUL_VERB_STEMS = new Set(['있', '했', '하', '해', '되', '됐', '돼', '같', '좋', '많', '없', '싶', '찾', '봤', '갔', '왔']);
const HANGUL_VERB_ENDING = /(?:었어요|았어요|였어요|어요|아요|해요|세요|어|아|고|는|은|던|게|지|다|요|죠|네|서|면|니|며|지만|는데|은데|을|을까|ㄹ까)$/u;

/* The whole rest of the word must be the ending (있+었어요, 하+고, 했+던): a
   noun that merely starts with one of these syllables (해변에서, 하늘은,
   하와이는) is a thing, not a verb (code review, 2026-11-28). */
const HANGUL_VERB_REST = new RegExp(`^(?:${HANGUL_VERB_ENDING.source.replace(/^\(\?:/, '').replace(/\)\$$/, '')})$`, 'u');
export function hangulVerbForm(word: string): boolean {
  const syllables = [...word];
  return syllables.length >= 2 && HANGUL_VERB_STEMS.has(syllables[0]!) && HANGUL_VERB_REST.test(syllables.slice(1).join(''));
}

export function readingWords(text: string): string[] {
  return (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => /\p{Script=Hangul}/u.test(word) ? !HANGUL_ABSTRACT.has(word) && word.length >= 2 && !hangulVerbForm(word)
      : !ABSTRACT_WORDS.has(word) && (word.length >= 3 || /\p{N}/u.test(word)));
}

/** What a Latin word may add to its stem and still be the same word. */
const LATIN_INFLECTIONS = new Set(['s', 'es', 'ed', 'd', 'ing', 'er', 'ers', 'ies', 'ied', 'ier', 'iest', 'est', 'ly']);

/** Two words share a stem: identical; Hangul words whose first two
 * syllables agree ("제주에서", "제주를"), which absorbs particles; or a Latin
 * pair sharing at least five leading letters that cover most of the shorter
 * word (80%) with only an inflection or a few letters after it
 * ("hospital", "hospitals"; "refasten", "refastening"). "understand" and
 * "underwater" share five letters and are different words; so are
 * "present" and "presentation". */
export function sameStem(left: string, right: string): boolean {
  if (left === right) return true;
  const hangul = /\p{Script=Hangul}/u;
  if (hangul.test(left) && hangul.test(right)) {
    return [...left].slice(0, 2).join('') === [...right].slice(0, 2).join('');
  }
  if (hangul.test(left) || hangul.test(right)) return false;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  let prefix = 0;
  while (prefix < shorter.length && shorter[prefix] === longer[prefix]) prefix += 1;
  if (prefix < 5 || prefix < shorter.length * 0.8) return false;
  const shortRest = shorter.slice(prefix), longRest = longer.slice(prefix);
  if (!['', 'e', 'y'].includes(shortRest)) return false;
  return LATIN_INFLECTIONS.has(longRest) || longRest.length <= 2;
}

/** Whether two lines are about the same thing: nearly half of the shorter
 * one's own words are in the other. Two lines a person reads one after the
 * other must be two thoughts. */
export const SAME_THOUGHT_SHARE = 0.45;
export function sameThought(a: string, b: string): boolean {
  const [left, right] = [a, b].map(text => [...new Set(readingWords(text))]) as [string[], string[]];
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  if (!short.length) return true;
  return short.filter(word => long.some(other => sameStem(word, other))).length / short.length >= SAME_THOUGHT_SHARE;
}

/** Whether a question under a line is that line again in other words. Stricter
 * than `sameThought`, which keeps apart two lines read one after the other: a
 * next question is ABOUT its line, so naming its subject is what it should do
 * ("You guard your evenings." "What are the evenings for?"). It is the line
 * again when nearly half of the LONGER one is in the other, by two words or more. */
export function rewords(line: string, ask: string): boolean {
  const [a, b] = [line, ask].map(text => [...new Set(readingWords(text))]) as [string[], string[]];
  const shared = b.filter(word => a.some(other => sameStem(word, other))).length;
  if (shared === a.length && shared === b.length) return true;
  return shared >= 2 && shared / Math.max(a.length, b.length) >= SAME_THOUGHT_SHARE;
}

/** The first of their next questions that is not the line over it said again. */
export const askBeyond = (line: string, asks: readonly string[] | null | undefined): string | null => asks?.find(ask => !rewords(line, ask)) ?? null;
