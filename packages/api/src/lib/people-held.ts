/**
 * WHAT IS NOT SENT BETWEEN PEOPLE, read before it is saved, so nobody ever sees it
 * (docs/goals/people-you-share-it-with.md). The lists are `people-held-words.ts`.
 *
 * WORDS ONLY, HERE, IN CODE: no model reads them and nothing leaves the server. What is
 * held is not kept: only which list it was is counted, never by whom or what.
 *
 * SOMEBODY'S OWN PAIN COMES FIRST. If they write that they want to die or are being
 * hurt, nothing in the message is held, and what they get back is where help is
 * (`PEOPLE_HELP`). That is not counted or logged at all.
 */
import { no, type Refusal } from "./people-base.js";
import { HELD_WORDS, NEEDS_HELP, SPELLINGS, type HeldList, type WordList } from "./people-held-words.js";
import { weary } from "./weary-words.js";

/* ── reading past what is done to get round a list ─────────────────────── */

/** Letters with where each came from, so a hit can be taken out of what was written. */
interface Read { text: string; at: number[] }
const FIRST = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", VOWELS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", LAST = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
const inSet = (set: string, ch: string | undefined): boolean => ch !== undefined && ch !== " " && set.includes(ch);
const syllable = (ch: string | undefined): boolean => ch !== undefined && ch >= "가" && ch <= "힣";
const isOpen = (ch: string) => (ch.charCodeAt(0) - 0xac00) % 28 === 0;

/** Another spelling of a listed word, as that word. The same length, so nothing after it moves. Jamo alone count only where no other stands beside them. */
const spelled = (said: string) => SPELLINGS.reduce((text, [word, ways]) => text.replace(new RegExp(ways.map((way) => (/[ㄱ-ㅎ]/.test(way) ? `(?<![ㄱ-ㅊㅌㅍㅏ-ㅣ])${way}(?![ㄱ-ㅊㅌㅍㅏ-ㅛㅡ-ㅣ])` : way)).join("|"), "g"), word), said);

/** Every letter plainly: small, whole syllables where jamo were typed apart, "|" where a sentence ended, a space for anything else. */
function plainly(said: string): Read {
  const letters: Array<[string, number]> = [];
  for (let i = 0; i < said.length;) {
    const ch = String.fromCodePoint(said.codePointAt(i)!), next = i + ch.length;
    if (syllable(ch) || inSet(FIRST, ch) || inSet(VOWELS, ch)) letters.push([ch, i]);
    else if (/[\p{L}\p{N}]/u.test(ch)) for (const one of ch.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()) letters.push([one, i]);
    else if (!/['’‘`\p{M}\u00ad\u200c\u200d]/u.test(ch)) letters.push([ch === "\n" || (/[.!?…。]/u.test(ch) && !/\S/u.test(said[next] ?? " ")) ? "|" : " ", i]);
    i = next;
  }
  const out: Read = { text: "", at: [] }, put = (ch: string, at: number) => { out.text += ch; for (let k = 0; k < ch.length; k += 1) out.at.push(at); };
  put("|", 0);
  for (let i = 0; i < letters.length; i += 1) {
    const [ch, at] = letters[i]!, of = (n: number) => letters[i + n]?.[0];
    let whole: string | null = null, typed = false;
    if (inSet(FIRST, ch) && inSet(VOWELS, of(1))) { whole = String.fromCharCode(0xac00 + (FIRST.indexOf(ch) * 21 + VOWELS.indexOf(of(1)!)) * 28); typed = true; i += 1; }
    else if (syllable(ch)) whole = ch;
    /* A consonant left standing goes under the syllable before it, but not "ㅋㅋ" and not one that begins the next. */
    if (whole && isOpen(whole) && inSet(LAST, of(1)) && !/[ㅋㅎ]/.test(of(1)!) && !inSet(VOWELS, of(2)) && (syllable(of(2)) || inSet(FIRST, of(2)) && inSet(VOWELS, of(3)) || typed && (!inSet(FIRST, of(2)) || /[ㅋㅎ]/.test(of(2)!)))) { whole = String.fromCharCode(whole.charCodeAt(0) + LAST.indexOf(of(1)!)); i += 1; }
    put(whole ?? (inSet(FIRST, ch) || inSet(VOWELS, ch) ? " " : ch), at);
  }
  put("|", Math.max(0, said.length - 1));
  return out;
}
const without = (read: Read, drop: (i: number) => boolean): Read => { const keep = read.at.map((_, i) => i).filter((i) => !drop(i)); return { text: keep.map((i) => read.text[i]).join(""), at: keep.map((i) => read.at[i]!) }; };
/** A letter held down: "killlll" is read as "kill" and as "kil". */
const held = (read: Read, most: number) => without(read, (i) => { let from = i, to = i; while (read.text[from - 1] === read.text[i]) from -= 1; while (read.text[to + 1] === read.text[i]) to += 1; return to - from >= 2 && i - from >= most; });
const both = (read: Read): Read[] => /([^\s|])\1\1/u.test(read.text) ? [held(read, 2), held(read, 1)] : [read];
/** Korean with no spaces at all. */
const korean = (read: Read) => without(read, (i) => read.text[i] === " ");
/** English as words with one space between, and "k i l l" as one word. */
function english(read: Read): Read {
  const words = { ...read, text: read.text.replace(/[^a-z0-9|]/g, " ") }, spaced = without(words, (i) => words.text[i] === " " && (i === 0 || words.text[i - 1] === " "));
  const apart = new Set([...spaced.text.matchAll(/(?<![a-z0-9])(?:[a-z0-9] ){2,}[a-z0-9](?![a-z0-9])/g)].flatMap((hit) => [...hit[0]].flatMap((ch, i) => (ch === " " ? [hit.index + i] : []))));
  return without(spaced, (i) => apart.has(i));
}

/* ── the lists ─────────────────────────────────────────────────────────── */

const isKorean = (phrase: string) => /[가-힣]/.test(phrase);
interface Ready { ko: RegExp | null; en: RegExp | null }
/** Longest first, and each found wherever it begins, also inside another. */
function ready(phrases: readonly string[]): Ready {
  const longest = (list: string[]) => list.sort((a, b) => b.length - a.length).join("|");
  const ko = phrases.filter(isKorean).map((one) => one.replace(/ /g, "").replace(/\.$/, "\\|")), en = phrases.filter((one) => !isKorean(one)).map((one) => (one.includes(" ") ? one.replace(/ /g, " ?") : `${one}s?`));
  return { ko: ko.length ? new RegExp(`(?=(${longest(ko)}))`, "g") : null, en: en.length ? new RegExp(`(?<![a-z0-9])(?=((?:${longest(en)})(?![a-z0-9])))`, "g") : null };
}
interface Hit { from: number; to: number; /** As it was read. */ word: string; before: string; after: string }
const spans = (read: Read, by: RegExp | null) => (by ? [...read.text.matchAll(by)].map((hit) => ({ from: hit.index, to: hit.index + hit[1]!.length })) : []);
/** Where a list's words stand in it, but for those inside a phrase that is let through. */
function hitsOf(list: { stop: Ready; pass: Ready }, ways: { ko: Read[]; en: Read[] }): Hit[] {
  return (["ko", "en"] as const).flatMap((way) => ways[way].flatMap((read) => {
    const passes = spans(read, list.pass[way]);
    return spans(read, list.stop[way]).filter((hit) => !passes.some((pass) => pass.from <= hit.from && pass.to >= hit.to))
      .map((hit) => ({ from: read.at[hit.from]!, to: read.at[hit.to - 1]! + 1, word: read.text.slice(hit.from, hit.to), before: read.text.slice(Math.max(0, hit.from - 40), hit.from), after: read.text.slice(hit.to, hit.to + 24) }));
  }));
}
const prepare = (list: WordList) => ({ stop: ready(list.stop), pass: ready(list.pass) });
const LISTS = Object.entries(HELD_WORDS).map(([name, list]) => [name as HeldList, prepare(list)] as const), HELP = prepare(NEEDS_HELP);

/** Somebody else's words, told: "나가 죽어라고 했어", "he said I will kill you". And said to the writer: that is being hurt. */
const TOLD_AFTER = /^(?:라고|라는|래|대|다고|거라고|야라고|고|는|이래|그래|이랬|그랬|하는|했)/, TOLD_BEFORE = /\b(?:said|says|saying|yelled|texted|wrote|(?:told|tells?|telling) (?:me|him|her|them|us|you)(?: to)?|(?:tells?|telling|told) people to) $/;
/** A slur told, or said of oneself, is aimed at nobody here: "깜둥이라고 놀림받았어", "나 진짜 병신이야". */
const CALLED = /^(?:이)?(?:라고(?:했|하|한|해|놀|불|부르|그|들|욕)|(?:라는|란)(?:말|소리|욕|단어|표현))|^(?:이)?래|^(?:단어|표현|혐오|비하)|^[가-힣]{0,6}(?:같은|이런|라는)(?:말|단어|표현|소리|욕)|^소리(?:를|도|는)?(?:들|듣|하지|그만)/;
const OF_ME = /\|(?:아|하)?(?:나|난|나는|내가|저|전|저는|제가|우리|우린|우리는)(?:진짜|완전|정말|그냥|너무|참|다)*$/;
/** The same in English: "he called me a …", "the word …", "don't say …", "I am a …". Not "I called you" and not "you are". */
const CALLED_EN = /\b(?:call(?:s|ed|ing)? (?:me|him|her|them|us|people|someone|somebody|my [a-z]+)(?: an?| the| all)?|(?:gets?|got|getting|being|been|was|were) called(?: an?| the)?|(?:the|a|that|this) (?:word|slur|term)|(?:say|says|said|saying|yell|yelled|yelling|shouted|heard|hear)(?: the (?:word|slur))?|(?:i am|im)(?: not)? an?|as an?|(?:slurs|words) (?:such as|like)) $/;
/** The word itself is what is spoken of: "… is a slur", "… is what they sent me", "… was written on my door". */
const SPOKEN_OF = /^s? (?:is|was) (?:(?:a |an )?(?:slur|hate|hateful|racist|homophobic|offensive)|what (?:they|he|she|people|someone)|written|on my)/;
/** Something died, or would: "꽃이 죽어버려", "떨어지면 죽어버려". Not "네가". */
const IT_DIED = /(?:(?<![네니너])[이가]|면|자꾸|배터리|폰|핸드폰|노트북|식물|화분|전쟁|전쟁터)$/;
/** Nobody's death: "모기 다 죽여버릴 거야". */
const NOT_SOMEBODY = /(?:모기|벌레|파리|개미|거미|버그|에러|보스|좀비|몹|시간)(?:를|을)?(?:다|진짜|싹|좀|또|꼭)*$/;
const TO_ME = /(?:나보고|저보고|나더러|저더러)[가-힣]{0,12}$|\b(?:told|tells?|telling|texted) me(?: to)? $/;
/** Dying, asked of the other or held over them, is not the writer's own. */
const OF_THEM = /죽고 ?싶(?:냐|니|나(?=[\s?!]|$)|어\s*\?|지\s*\?|게 ?(?:만들어|해) ?(?:줄|주))|\b(?:do |did |are )?(?:you|u)(?:'re|’re| are)?(?: really| gonna| going to| will)? (?:want to|wanna) die\b|\b(?:make|making) (?:you|u) (?:want to|wanna) die\b/giu;

const LINK = /\bhttps?:\/\/|\bwww\.\S|(?<![\p{L}\p{N}@.])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|kr|io|me|co|ly|gg|xyz|link|shop|site|app|im|info|biz|top|club|online|page|dev|ai)(?![a-z0-9-]|\.[a-z0-9])/iu;

export type HeldBy = HeldList | "link";
/** `links`: whether this one may send a link here. */
export function readWords(words: string, links = true): { held: HeldBy | null; help: boolean } {
  const said = words.normalize("NFC"), read = plainly(spelled(said)), ways = { ko: both(korean(read)), en: both(read).map(english) };
  let rest = said, by: HeldList | null = null, help = hitsOf(HELP, ways).length > 0;
  for (const [name, list] of LISTS) for (const hit of hitsOf(list, ways)) {
    /* What is told to the other is not read as the writer's own wish to die. */
    if (name === "urging") rest = rest.slice(0, hit.from) + " ".repeat(hit.to - hit.from) + rest.slice(hit.to);
    if (name !== "sexual" && SPOKEN_OF.test(hit.after)) continue;
    if (name === "sexual" && !hit.word.includes("따먹") && TOLD_AFTER.test(hit.after)) continue;
    if (name === "violence" && NOT_SOMEBODY.test(hit.before) || name === "urging" && /^(?:죽어버려|가서죽어|나가죽어)$/.test(hit.word) && IT_DIED.test(hit.before)) continue;
    if (name === "urging" || name === "violence") {
      if (TO_ME.test(hit.before)) { help = true; continue; }
      if (TOLD_AFTER.test(hit.after) || TOLD_BEFORE.test(hit.before)) continue;
    }
    if (name === "slurs" && (CALLED.test(hit.after) || OF_ME.test(hit.before) || CALLED_EN.test(hit.before))) continue;
    by ??= name;
  }
  /* Only what is said plainly: "다 그만두고 싶어" is a question WAKA asks alone with somebody, not between friends. Read as written, and with jamo typed apart put together. */
  const own = rest.replace(OF_THEM, " ");
  help ||= weary(own) === "plain" || /[ㅏ-ㅣ]/u.test(own) && weary(plainly(spelled(own)).text.replaceAll("|", " ").trim()) === "plain";
  return { held: help ? null : by ?? (!links && LINK.test(said) ? "link" : null), help };
}

/** Before a person's words are saved where others will read them. Held: the refusal. Not: whether the writer is shown where help is. */
export function checkWords(words: string, links: boolean): Refusal | { ok: true; help: boolean } {
  const { held: by, help } = readWords(words, links);
  if (!by) return { ok: true, help };
  console.info("[people-held]", JSON.stringify({ list: by }));
  return no(400, by === "link" ? "link_held" : "words_held");
}
/** A name as others see it. One with a held word in it is not shown: they are their colour. */
export const nameShown = (name: string): string | null => { const plain = name.trim(); return plain && !readWords(plain).held ? plain : null; };
