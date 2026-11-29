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

/** The cheap half of "specific or silent": a reading must reuse at least one
 * concrete word or name from the saves it rests on (a place, a person, an
 * object, an act), not only abstractions. The model reviewer's `specific`
 * verdict judges the rest; this only catches the readings that name nothing. */
export function reusesConcreteSourceWord(text: string, sources: readonly string[]): boolean {
  const sourceWords = [...new Set(sources.flatMap(readingWords))];
  // Saves with no concrete word give a reading nothing to name: generic.
  if (!sourceWords.length) return false;
  const words = readingWords(text);
  if (words.some(word => sourceWords.some(source => sameStem(word, source)))) return true;
  // A Korean reading of English saves (or the reverse) cannot repeat their
  // words. Only when the two really are in different scripts, and both have
  // letters, does this check stay silent and leave the judgement to the
  // reviewer's `specific` verdict.
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return false;
  const hangul = (word: string) => /\p{Script=Hangul}/u.test(word);
  const readingHangul = (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= letters;
  const lettered = sourceWords.filter(word => /\p{L}/u.test(word));
  return lettered.length > 0 && !lettered.some(source => hangul(source) === readingHangul);
}
