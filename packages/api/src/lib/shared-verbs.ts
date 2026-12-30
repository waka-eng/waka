/**
 * ONE VERB UNDER TWO ENDINGS (2026-12-29). 기다렸다 and 기다리는 are one word
 * to a reader and two strings to code, so two inspirations that met in a verb
 * lit nothing. This finds what a form may be the form OF: its ending is one of
 * a closed list, and its last syllable is opened the few ways Korean closes
 * one (렸 → 리, 난 → 나, 몰라 → 모르). Two forms are one verb only when such a
 * stem, of two syllables or more, is common to both. A stem of one syllable
 * (보다, 가다) is never matched: too many words are spelled so. Nothing
 * unlisted is guessed at: it only ever costs a light. Pure.
 */
const OPEN = 0xac00, isSyllable = (char: string) => char >= '가' && char <= '힣';
/** A syllable as its first letter, vowel and close (0: none). */
const split = (char: string) => { const code = char.charCodeAt(0) - OPEN; return { first: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), close: code % 28 }; };
const join = (first: number, vowel: number, close = 0) => String.fromCharCode(OPEN + first * 588 + vowel * 28 + close);
const set = (words: string) => new Set(words.split(' '));

/** After a stem left as it is. */
const PLAIN = set('고 는 다 지 면 며 게 던 네 니 자 거나 다가 면서 려고 러 지만 지도 지는 지가 는데 는데도 니까 기 기는 기를 기도 기만 기에 고서 고는 도록 네요 는다 는다고 는지 고요 지요 죠 '
  + '은 을 으면 으며 으면서 으려고 으러 으니 으니까 은데 을지 습니다 아 어 아서 어서 아도 어도 아야 어야 아요 어요 았다 었다 았던 었던 았고 었고 았는데 었는데 았지만 었지만 았어요 었어요 았어 었어');
/** After a stem whose last syllable was closed by ㄴ, ㄹ or ㅂ. */
const CLOSED: Record<number, ReadonlySet<string>> = { 4: set(' 다 다고 다는 데 데도 지 채'), 8: set(' 지 까 게 게요 래 때 수록'), 17: set('니다 니까') };
/** After the past (렸, 났, 했) and after what it is without its ㅆ (려, 나, 해). */
const PAST = set('다 던 고 지만 는데 어요 어 을 으면 다고 다는 다가 네 네요 지 습니다 으니 으니까 으며 죠'), JOINED = set(' 서 도 야 요 라');
/** 리 + 어 is 려, 꾸 + 어 is 꿔, 하 + 여 is 해, 보내 + 어 is 보내. */
const UNJOINED: Record<number, number[]> = { 0: [0, 18], 1: [1], 4: [4, 18], 5: [5], 6: [20, 6], 9: [8], 10: [11], 14: [13] };
/** Verbs that hold up another verb, or fit anything: two texts with one share nothing. */
const ANYBODYS = set('그러 이러 저러 어떠 그렇 이렇 어떻 가지 나오 나가 들어가 들어오 지나 보이 말하 생각하 못하 안하 아니 시작하 좋아하 느끼 만하 듯하 계시 버리 주시 때문 만들 만드 '
  /* and one spelling that is two verbs: to call and to be full, to dry and to stop someone */
  + '부르 이르 고르 바르 따르 말리 가리 걸리 빠지 울리 치르 배우');
const RIEUL = 5, IEUNG = 11, HIEUT = 18;

/** How plainly a form is a verb. `bare`: only its last syllable is closed
    (기다린, and also 전환 beside 전화); `soft`: its ending is also a particle a
    noun may carry (기다리는, 전화는); `sure`: nothing else ends so. */
type Form = 'bare' | 'soft' | 'sure';
const FORMS: readonly Form[] = ['bare', 'soft', 'sure'];
const SOFT = set('는 은 을 이 지 요 도 야 라');

function stems(word: string, anybodys = false): Map<string, Form> {
  const out = new Map<string, Form>();
  if (![...word].every(isSyllable)) return out;
  const add = (stem: string, tail: string, past = false) => { if (stem.length >= 2 && ANYBODYS.has(stem) === anybodys && !out.has(stem)) out.set(stem, past ? 'sure' : !tail ? 'bare' : SOFT.has(tail) ? 'soft' : 'sure'); };
  for (let at = 1; at <= word.length; at += 1) {
    const before = word.slice(0, at - 1), last = split(word[at - 1]!), tail = word.slice(at);
    if (tail && PLAIN.has(tail)) add(word.slice(0, at), tail);
    if (CLOSED[last.close]?.has(tail)) add(before + join(last.first, last.vowel), tail);
    const past = last.close === 20 && PAST.has(tail);
    if (!past && !(last.close === 0 && JOINED.has(tail))) continue;
    /* 믿어, 먹었다: the ending on its own syllable, which PLAIN has. */
    if (last.first === IEUNG && before && split(before.at(-1)!).close) continue;
    for (const vowel of last.first === HIEUT && last.vowel === 1 ? [0] : UNJOINED[last.vowel] ?? []) if (past || tail || vowel !== last.vowel) add(before + join(last.first, vowel), tail, past);
    /* 몰라, 불러: the ㄹ before goes back to 르. */
    const held = before ? split(before.at(-1)!) : null;
    if (held?.close === 8 && last.first === RIEUL && (last.vowel === 0 || last.vowel === 4)) add(`${before.slice(0, -1)}${join(held.first, held.vowel)}르`, tail, past || tail === '요');
  }
  return out;
}

/** Whether a form is of one of these: then the very same form in two texts says no
    more than two endings of it do (2026-12-30: 보여 beside 보여, 만들던 beside 만들던). */
export function fitsAnything(word: string): boolean {
  const plainly = (anybodys: boolean) => Math.max(-1, ...[...stems(word, anybodys).values()].map(form => FORMS.indexOf(form)));
  const as = plainly(true);
  return as >= 0 && as >= plainly(false);
}

/** A stem that ends as a verb's does and a noun's hardly ever (멈추, 고치, 담그). */
export const verbLike = (stem: string) => /[추리치키르드그우꾸루누쓰크트]$/u.test(stem);

/** Whether the two forms are one verb. A bare one counts beside a sure one, or
    where the stem could be nothing but a verb. */
export function sameVerb(a: string, b: string): boolean {
  if (a === b) return false;
  const left = stems(a);
  if (left.size) for (const [stem, form] of stems(b)) {
    const other = left.get(stem);
    if (other && (form === 'sure' || other === 'sure' || (form !== 'bare' && other !== 'bare') || (form !== other && verbLike(stem)))) return true;
  }
  return false;
}

/** English: the words a form may be the form of. A short stem that would have
    doubled its last letter did not, so it lost an e: hoped is hope, never hop. */
const NOT_FORMS = set('evening morning meeting building being during wedding ceiling string spring nothing something anything everything hundred thing king ring bring indeed speed feed seed bleed breed need bed news bus this always perhaps');
function plainForms(word: string): string[] {
  const inflected = /^(.*[aeiouy].*?)(?:ing|ed)$/u.exec(word)?.[1];
  if (NOT_FORMS.has(word)) return [word];
  if (inflected && inflected.length >= 2) {
    if (/([bdgklmnprtz])\1$/u.test(inflected)) return [inflected, inflected.slice(0, -1)];
    if (/^[^aeiou]*[aeiouy][^aeiouywx]$/u.test(inflected)) return [`${inflected}e`];
    return /i$/u.test(inflected) ? [`${inflected.slice(0, -1)}y`] : [inflected, `${inflected}e`];
  }
  if (/(?:ch|sh|ss|x|z)es$/u.test(word)) return [word.slice(0, -2)];
  if (/ies$/u.test(word)) return [`${word.slice(0, -3)}y`];
  return /[^su]s$/u.test(word) && word.length >= 4 ? [word, word.slice(0, -1)] : [word];
}
/** `plainly`: both must be past or -ing. Without a line, "the sign" and "he signed" are two words. */
export function sameEnglish(a: string, b: string, plainly = false): boolean {
  const form = (word: string) => /(?:ing|ed)$/u.test(word) && !NOT_FORMS.has(word);
  if (plainly ? !(form(a) && form(b)) : !(form(a) || form(b))) return false;
  const left = plainForms(a);
  return plainForms(b).some(one => left.includes(one));
}
