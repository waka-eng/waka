/**
 * WHAT IS NOT SENT BETWEEN PEOPLE, read before it is saved, so nobody ever sees it
 * (docs/goals/people-you-share-it-with.md). The lists are `people-held-words.ts`.
 *
 * WORDS ONLY, HERE, IN CODE: no model reads them and nothing leaves the server. What is
 * held is not kept: only which list it was is counted, never by whom or what.
 *
 * SOMEBODY'S OWN PAIN IS NEVER WHY SOMETHING IS HELD. If they write that they want to
 * die or are being hurt, what they get back is where help is (`PEOPLE_HELP`), sent or
 * not. That is not counted or logged at all. But it does not open the door: hate or a
 * threat aimed at a person is held whatever else is said beside it.
 */
import { no, type Refusal } from "./people-base.js";
import { graveFirst } from "./grave-danger.js";
import { DONE_IN_KOREAN, HELD_WORDS, HURT_BY, HURT_KINDS, HURT_SHAPES, IN_KOREAN, NEEDS_HELP, SPELLINGS, type HeldList, type WordList } from "./people-held-words.js";
import { weary } from "./weary-words.js";

/* ── reading past what is done to get round a list ─────────────────────── */

/* A CURFEW (2026-12-30). "my mom wont let me out after ten" is a rule of a house, until there is fear, a lock, a blow or days in it. And only of a parent's: a husband or a boyfriend sets nobody a curfew. */
const HOURS = "(?:\\d{1,2}|six|seven|eight|nine|ten|eleven|twelve|dark|midnight|dinner|sunset|curfew)", CURFEW = new RegExp(`\\b(?:wont|will not|wouldnt|doesnt|does not|didnt|never|dont) (?:ever )?lets? me (?:(?:leave|go|stay|get)(?: out(?:side)?)?|out)(?: (?:the|of the) house)? (?:(?:after|past|later than|before|until|till) (?:${HOURS}|i (?:finish|do|did|eat|clean)|my homework)|without (?:a|an|my|any) (?:\\w+ )?(?:jacket|coat|hat|scarf|umbrella|sweater|helmet|phone|breakfast|mask|sunscreen|socks)|on (?:a )?(?:school|week) ?(?:nights?|days?))|(?:\\d{1,2}|여섯|일곱|여덟|아홉|열|열한|열두) ?시[^.!?]{0,12}(?:못|안) ?(?:나가게|나가|내보내)[가-힣]*|(?:밤에|밤늦게|늦게|통금|숙제|시험|감기|외투|잠바|패딩|우산)[^.!?]{0,14}(?:못|안) ?(?:나가게|내보내)[가-힣]*`, "gu");
const NO_CURFEW = /남편|아내|와이프|남친|여친|애인|(?:남자|여자) ?친구|뺏|뺐|멍|만[지져졌]|이틀|사흘|무서|무섭|두려|겁|잠그|잠갔|잠궈|잠궜|잠가|가[두둬뒀둔]|때리|때려|때렸|맞[아았을는]|며칠|[일주달]째|굶|묶|칼|죽|협박|던[지져졌]|소리|욕|막[아았고]|\b(?:husband|wife|boyfriend|girlfriend|bf|gf|partner|fiance|ex|bruis\w*|marks|track\w*|took|takes|punch\w*|chok\w*|touch\w*|he wants|floor|scar(?!f)\w*|afraid|terrif\w*|lock\w*|hit\w*|hurt\w*|beat\w*|slap\w*|days|weeks?|months?|starv\w*|tied|threat\w*|kill\w*|cry\w*|scream\w*|trapped|knife|gun|block\w*|grab\w*)\b/u;
const pastCurfew = (words: string): string => { const said = words.toLowerCase().replace(/[’'‘`]/gu, "").replace(/\s+/gu, " "); return !NO_CURFEW.test(said) && said.search(CURFEW) >= 0 ? said.replace(CURFEW, " , ") : words; };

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
const held = (read: Read, most: number) => {
  /* Where each run begins and ends, walked once: for each letter anew, one letter held down for a whole message took ten seconds. */
  const from: number[] = [], to: number[] = [];
  for (let i = 0; i < read.text.length; i += 1) from[i] = i > 0 && read.text[i - 1] === read.text[i] ? from[i - 1]! : i;
  for (let i = read.text.length - 1; i >= 0; i -= 1) to[i] = read.text[i + 1] === read.text[i] ? to[i + 1]! : i;
  return without(read, (i) => to[i]! - from[i]! >= 2 && i - from[i]! >= most);
};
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
const TOLD_AFTER = /^(?:라고|라는|래|대|다고|거라고|야라고|고|는|이래|그래|이랬|그랬|하는|했|면서)/, TOLD_BEFORE = /\b(?:said|says|(?:who|they|people|guys|trolls) say|saying|yells?|yelled|yelling|screams?|screamed|screaming|shouts?|shouted|shouting|threaten(?:s|ed|ing)?(?: to)?|texts|texted|texting|messaged|writes|wrote|asks|asked|asking|(?:ask|asks|asked|asking|wants?|wanted) (?:me|him|her|them|us|people|girls|women|kids)(?: to)?|(?:told|tells?|telling) (?:me|him|her|them|us|you)(?: to)?|(?:tells?|telling|told) people to) $/;
/** The same, said after it: "I will kill you, he says". */
const TOLD_AFTER_EN = /^ (?:he|she|they|my [a-z]+) (?:said|says|yelled|yells|screamed|screams|shouted|shouts|texted|texts|wrote|writes)\b/;
/** Pictures that are not being asked for now: "보내지 마", "보내달래", "보내는 사람". */
const NO_PICTURE = /^(?:지|는|던|달래|달라고|달라는|달랬|래|랬|라고|라는|라던|라며|주지|줬)/;
/** Said of oneself: "나 같은 건 나가 죽어야 해", "I should just go die". That is pain. */
const OF_ME_DYING = /(?:나같은(?:건|게|놈은|년은|인간은)|저같은건|내가|제가|(?:\||그냥|차라리)(?:나는|난|나|저는|전))(?:그냥|차라리|진짜|정말|이제|확|콱)*$/, DYING_SO = /^(?:야|버려야|버릴|버리고싶|도돼|도싸)/;
const OF_ME_DYING_EN = /\b(?:i should|i might|i could|i will|ill|i want to|i wanna|i just|let me|im going to|im gonna|id rather)(?: just| really| probably| go and)* $/;
/** A slur told, or said of oneself, is aimed at nobody here: "깜둥이라고 놀림받았어", "나 진짜 병신이야". */
const CALLED = /^(?:이)?(?:라고(?:했|하|한|해|놀|불|부르|그|들|욕)|(?:라는|란)(?:말|소리|욕|단어|표현))|^(?:이)?래|^(?:아|야)?(?:하고|하면서|하며)?(?:불러|불렀|부르|놀려|놀리|놀렸)|^(?:단어|표현|혐오|비하)|^[가-힣]{0,6}(?:같은|이런|라는)(?:말|단어|표현|소리|욕)|^소리(?:를|도|는)?(?:들|듣|하지|그만)/;
const OF_ME = /\|(?:아|하)?(?:나|난|나는|내가|저|전|저는|제가|우리|우린|우리는)(?:진짜|완전|정말|그냥|너무|참|다)*$/;
/** The same in English: "he called me a …", "the word …", "don't say …", "I am a …". Not "I called you" and not "you are". */
const CALLED_EN = /\b(?:call(?:s|ed|ing)? (?:me|him|her|them|us|people|someone|somebody|anyone|women|girls|my [a-z]+)(?: an?| the| all)?|(?:gets?|got|getting|being|been|was|were) called(?: an?| the)?|(?:the|a|that|this) (?:word|slur|term)|(?:say|says|said|saying|yell|yelled|yelling|shouted|heard|hear)(?: the (?:word|slur))?|(?:i am|im)(?: not)? an?|as an?|(?:slurs|words) (?:such as|like)) $/;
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

/* ── being hurt, said in one's own way (`HURT_BY`) ─────────────────────── */
const K = HURT_BY.ko, E = HURT_BY.en, BY = "들?(?:(?:중)?(?:하나|한명|몇명)이?가?|이가|가|이|께서|은|는|이랑|놈이)?", FROM = "들?(?:한테서?|에게서?|께)";
/** At most four things between who and what, so nothing long is walked over and over. */
const some = (part: string, most = 4) => `(?:${part}){0,${most}}?`, KO_GAP = some(`${K.between}|${K.often}`), TOUCH_GAP = some(`${K.unwilling}|${K.between}|${K.often}`);
const HURT_KO = [
  `(?:${K.who})${BY}${KO_GAP}(?:${K.hits})`, `(?:${K.friends})${BY}${KO_GAP}(?:${K.often})${KO_GAP}(?:${K.hits})`,
  `(?:${K.near})${BY}${KO_GAP}(?:${K.me})${KO_GAP}(?:${K.hits})`, `(?:${K.near})${BY}(?:제|내|저|나)[가-힣]{1,8}${KO_GAP}협박`,
  `(?:${K.stranger})${KO_GAP}(?:${K.me})${KO_GAP}(?:${K.hits}|${K.touches}|따라(?:와|온|다녀|다닌))`,
].map((one) => new RegExp(one, "u"));
const FROM_KO = [`(?:${K.who})${FROM}${KO_GAP}(?:${K.from})`, `룸메(?:이트)?${FROM}${KO_GAP}(?:${K.from})`, `(?:${K.friends})${FROM}${KO_GAP}(?:${K.often})${KO_GAP}(?:${K.from})`].map((one) => new RegExp(one, "u"));
/** "아빠가 나 죽였으면 좋겠어": wished of somebody who is near. A game or a pile of homework is nobody. */
const KILLED_BY = new RegExp(`(?:${K.who})${BY}(?:그냥|차라리|빨리|오늘|제발|진짜|이대로)*(?:나를|나도|나|저를|저|날|절)(?:그냥|차라리|빨리|오늘|제발|진짜|이대로)*(?:때려)?죽(?:였으면|여줬으면|여주면|여버렸으면|이면좋)`, "u");
const TOUCHED_KO = new RegExp(`(${K.who}|${K.friends})${BY}(${TOUCH_GAP}(?:${K.body}|(${K.nearBody}))?${TOUCH_GAP})(?:${K.touches})`, "gu");
const LOVED = new RegExp(`(?:${K.loved})$`, "u"), [UNWILLING, DOCTOR, OFTEN, NOT_KO, EARNEST, FITS, ALONE_KO] = [K.unwilling, K.doctor, K.often, K.not, K.earnest, K.fits, K.alone].map((one) => new RegExp(one, "u")) as [RegExp, RegExp, RegExp, RegExp, RegExp, RegExp, RegExp];
const EN_GAP = `(?: (?:${E.between})){0,4}?`, unlessThen = (after: string) => `(?! (?:${after})\\b)`;
const HURT_EN = [
  `\\b(?:${E.who})${EN_GAP} (?:${E.hits}) ${E.whom}\\b${unlessThen(E.after)}`, `\\b(?:${E.beaters})${EN_GAP} (?:${E.beats}) ${E.whom}\\b${unlessThen(`${E.after}|${E.won}`)}`,
  `\\b(?:${E.who})${EN_GAP} (?:${E.touches}) me\\b(?! (?:with|by|deeply|so much))`, ...E.alone.map((one) => `\\b${one.replace("WHO", E.who)}`),
].map((one) => new RegExp(one, "u"));
const NOT_EN = new RegExp(`\\b(?:${E.not})\\b`, "u");
/* ── harm without the word for it (`HURT_SHAPES`): in order, with a little of anything between ── */
const KS = HURT_SHAPES.ko, ES = HURT_SHAPES.en, ANYBODY = `(?:${K.who}|${K.friends}|${K.stranger}|남자|여자|아저씨|사람)`, FAR = "[가-힣a-z0-9]{0,16}?";
const AGAINST_NO = [`${ANYBODY}${BY}${FAR}(?:${KS.no})(${FAR})(?:${KS.done})`, `(?:${KS.no})(${FAR}${ANYBODY}${BY}${FAR})(?:${KS.done})`].map((one) => new RegExp(one, "u")), MINE = new RegExp(KS.mine, "u");
const SHAPES_KO = [
  `${ANYBODY}${BY}${FAR}(?:${KS.force})`, `(?:${KS.over})${BY}${FAR}(?:${KS.held})`, `(?:${K.who}|${K.near})(?:이|가)던진(?:${KS.objects})에${FAR}맞`,
  `(?:${K.who}|${K.near})${BY}${FAR}(?:(?:${K.me})${FAR}(?:${KS.objects})|(?:${KS.angry})${FAR}(?:${KS.objects})|(?:${KS.objects})(?:을|를)?(?:${K.me}))(?:을|를)?(?:막|자꾸|다)?(?:집어)?(?:던져(?!주|줘|줬)|던졌|던지(?!듯|지))`,
  `(?:${K.who})${BY}${FAR}(?:${KS.angry})${FAR}손(?:이|부터)(?:먼저)?올라(?:와|오|온|왔)`, `(?<!마음의?)(?:${KS.marks})${FAR}(?:${K.who})(?:이|가)?(?:${KS.made})`, `(?:${K.who})(?:이|가)(?:낸|만든|남긴)(?:멍|흉터|자국)`,
  `(?:${K.who}|${K.near})${BY}${FAR}(?:${KS.far})`, `(?:${K.who})${BY}${FAR}(?:${KS.knife})`, `(?:${K.who})${FAR}(?:${KS.dread})`, KS.unwanted_sex, `(?:${KS.crowd})${BY}${FAR}(?:${KS.crowd_does})`,
].map((one) => new RegExp(one, "u"));
const PRIVATE = new RegExp(`(${K.who}|${K.friends}|${K.stranger}|아저씨|남자|여자)${BY}${FAR}(?:${KS.private})`, "u");
const [NIGHT, ENTERS, ENTERS_WHO, ENTERS_KIN, ENTERS_OFTEN, ENTERS_MORE, ENTERS_FINE, NO_SHAPE, SOMEBODY] = [KS.night, KS.enters, KS.enters_who, KS.enters_kin, KS.enters_often, KS.enters_more, KS.enters_fine, KS.not, ANYBODY].map((one) => new RegExp(one, "u")) as [RegExp, RegExp, RegExp, RegExp, RegExp, RegExp, RegExp, RegExp, RegExp];
const entersAtNight = (line: string) => NIGHT.test(line) && ENTERS.test(line) && !ENTERS_FINE.test(line) && (ENTERS_WHO.test(line) || (ENTERS_KIN.test(line) && ENTERS_OFTEN.test(line)) || (SOMEBODY.test(line) && ENTERS_MORE.test(line)));
const NECK = new RegExp(`(?:${K.who}|${K.near}|${K.stranger}|남자|아저씨|사람)${BY}${FAR}(?:${KS.neck})`, "u"), NECK_FINE = new RegExp(KS.neck_fine, "u");
const shapedKo = (line: string) => !DOCTOR.test(line) && !NO_SHAPE.test(line) && (AGAINST_NO.some((one) => { const hit = one.exec(line); return hit !== null && !MINE.test(hit[1]!); }) || SHAPES_KO.some((one) => one.test(line))
  || ((hit) => hit !== null && !LOVED.test(hit[1]!))(PRIVATE.exec(line)) || entersAtNight(line) || NECK.test(line) && !NECK_FINE.test(line));
const ANY = "(?: [a-z0-9]+){0,6}?", SHAPES_EN = [...ES.shapes.map((one) => `\\b${one.replaceAll("WHO", E.who).replaceAll("…", ANY)}\\b`), `\\b(?:${ES.relative}) (?:${ES.touched})\\b`].map((one) => new RegExp(one, "u"));
const TOUCHED_EN = new RegExp(`\\b(?:${E.who})${ANY} (?:(?:${ES.touched_body}) my (?:${ES.body})|${ES.hand_on})\\b`, "u"), PARTNER = new RegExp(`\\b(?:${ES.partner})\\b`, "u"), UNWILLING_EN = new RegExp(`\\b(?:${ES.unwilling})\\b`, "u"), CARING = /\b(?:doctor|nurse|physio\w*|therapist|massage\w*|chiropractor|dentist|cat|dog|puppy|kitten|baby|toddler)\b/u;
const ENTERS_EN = new RegExp(`\\b(?:${ES.enters_who})(?: (?:${E.between}))* (?:${ES.enters})`, "u"), ENTERS_FINE_EN = new RegExp(`\\b(?:${ES.enters_fine})\\b`, "u");
const PLAY_EN = new RegExp(`\\b(?:${ES.play})\\b`, "u");
const shapedEn = (line: string) => !PLAY_EN.test(line) && (SHAPES_EN.some((one) => one.test(line)) || (TOUCHED_EN.test(line) && !CARING.test(line) && (!PARTNER.test(line) || UNWILLING_EN.test(line))) || (ENTERS_EN.test(line) && !ENTERS_FINE_EN.test(line)));
/* ── five kinds, and told to die (`HURT_KINDS`): two or three things in one sentence, in any order ── */
const all = <T extends Record<string, string>>(words: T, as: (one: string) => string): Record<keyof T, RegExp> => Object.fromEntries(Object.entries(words).map(([name, one]) => [name, new RegExp(as(one), "u")])) as Record<keyof T, RegExp>;
const MK = all(HURT_KINDS.ko, (one) => one), ME = all(HURT_KINDS.en, (one) => `\\b(?:${one.replaceAll("WHO", E.who)})\\b`);
/** Somebody does it: "친구가", "남자가", and not only somebody spoken of. */
const DOES = new RegExp(`(?:${ANYBODY}|매니저|과장님?|차장님?|부장님?|대리님|상무님?|실장님?|알바생|아저씨|아줌마|이웃|옆집|손님|애|놈|새끼)${BY}`, "u"), OVER = new RegExp(KS.over + "|매니저|과장|차장|부장|대리님|상무|실장", "u"), NEAR_THEM = new RegExp(`(?:${K.who}|${K.near})${BY}`, "u"), OTHER_THAN_ME = /(?:나|난|나는|내가|저는|제가|우리가?)(?:강아지|고양이)/u;
const kindKo = (line: string): boolean => {
  const has = (one: keyof typeof MK) => MK[one].test(line), loved = LOVED_ONE.test(line);
  if (has("die") && !has("die_fine") && DOES.test(line)) return true;
  if (!MK.made_up.test(atIt(line)) && (has("ex") || has("unknown")) && has("there") && has("will_not_go")) return true;
  if (OVER_THEM.test(line) && (has("unfed") || has("worthless"))) return true;
  if (has("home_feared") && !has("home_fine") && new RegExp(`(?:${K.who}|${K.near})(?:때문|${BY}|있|한테|랑)`, "u").test(line)) return true;
  if (!NO_SHAPE.test(line) && NEAR_THEM.test(line) && has("into")) return true;
  if (AFTER_THEM.test(line) || new RegExp(`(?:${K.who})${BY}[가-힣]{0,16}(?:${HURT_KINDS.ko.hand_up})`, "u").test(line)) return true;
  if (has("throws") && has("thrown") && !has("soft") && NEAR_THEM.test(line)) return true;
  if (has("hides") && has("hits") && !has("hides_fine") && NEAR_THEM.test(line)) return true;
  if (has("kept") && !has("kept_fine") && (has("partner") || NEAR_THEM.test(line) && has("by"))) return true;
  if (has("waits") && has("where") && !has("waits_fine") && (has("ex") && (has("scared") || has("goes_on") || /스토커/u.test(line)) || (has("unknown") || has("unknown_too")) && (has("scared") || has("goes_on") && has("unknown") || /(?:따라|쫓아)(?:와|온|왔|오|다니|다녀|다녔)|미행/u.test(line) && !/고양이|강아지|개가|새가|아이가|아기/u.test(line)) || DOES.test(line) && has("scared"))) return true;
  if (has("unknown") && has("goes_on") && /(?:따라|쫓아)(?:와|온|왔|오|다니|다녀|다녔|붙)/u.test(line) && !has("waits_fine")) return true;
  return has("close") && !has("close_fine") && !DOCTOR.test(line) && !OTHER_THAN_ME.test(line) && DOES.test(line) && !NO_SHAPE.test(line) && (loved ? UNWILLING.test(line) || /싫다고|거절|뿌리쳤|밀어냈/u.test(line) : has("against") || has("scared") || OVER.test(line) && (has("goes_on") || has("own_places")));
};
/** They were at it when it happened, not in it: "영화 보다가 남친이 칼 들었어", "we were watching a movie and". */
const WHILE_KO = /(?:영화|드라마|게임|만화|웹툰|소설)(?:를|을|책)?(?:같이|혼자|다)?(?:보|하|읽|쓰|끄|끝나|졌|이겼)(?:다가|고있|는데|던|면서|고(?=[가-힣]{0,6}(?:아빠|엄마|형|오빠|남친|남편))|느라|자마자)|(?:꿈에서|꿈|악몽)깼[가-힣]{0,2}/gu;
/** And the same words of what they watched: "드라마 보는데 남편이 칼 들고 와서 소름". */
const atIt = (line: string) => /소름|재밌|재미|놀랐|무서웠|대박|연기|명장면/u.test(line) ? line : line.replace(WHILE_KO, "");
/** Nobody named, and nothing else said: "목 졸렸어", "영화 보다가 목 졸랐어". "마감이 목을 졸라" says what does it. */
const CHOKED_KO = /^(?:(?:영화|드라마|게임|밥|얘기|이야기|술)(?:를|을)?(?:보|하|먹|마시)(?:다가?|는데)|어제|오늘|방금|아까|또|나|저|내|제|진짜|갑자기|밤에|새벽에|싸우다가?)*목(?:을)?졸(?:랐|렸|라(?=$)|려(?=$))(?:어|어요|다|음)?$/u;
/** Who has the say over food and over what one is told one is worth. */
const OVER_THEM = new RegExp(`(?:부모님?|엄마|아빠|어머니|아버지|새엄마|새아빠|계모|계부|할머니|할아버지|이모|고모|삼촌|남편|남친|남자친구|오빠|형|언니|누나|시어머니|원장님?)${BY}`, "u"), AFTER_THEM = new RegExp(`(?:${K.who})${HURT_KINDS.ko.because_of}`, "u");
/** Seen home, and a game that was "때려 부쉈": taken out, and the rest is read. */
const KIND_KO = /(?:집|역|학교|회사)까지(?:따라와|데려다|바래다|와)(?:줬|주|준)[가-힣]?(?:무서울까봐|어두워서)?|게임[가-힣]{0,8}때려부[가-힣]*/gu;
const LOVED_ONE = new RegExp(`(?:${K.loved})${BY}`, "u");
/** A grandmother who will not let go is not it; said no to, or feared, is. */
const STRONG_EN = /\b(?:said (?:no|stop)|hate|hated|scared|uncomfortable|told (?:him|her)|(?:dont|didnt|did not|do not) (?:want|like))\b/u;
const BELT_EN = new RegExp(`\\b(?:(?:my )?(?:step ?)?(?:dad|father|mom|mum|mother|husband|boyfriend)|he|she) (?:(?:always|just|then) )?(?:${HURT_KINDS.en.belt})`, "u");
const kindEn = (line: string): boolean => {
  const has = (one: keyof typeof ME) => ME[one].test(line), who = has("human");
  if (has("die") && !has("die_fine")) return true;
  if (!has("made_up") && has("ex") && has("there") && has("will_not_go")) return true;
  if (!who) return false;
  if (has("unfed") || has("home_feared") && !has("home_fine") || has("at_wall") || BELT_EN.test(line)) return true;
  if (has("throws") && !has("throws_fine")) return true;
  if (has("hides") && has("violent") && !has("hides_fine")) return true;
  if (has("kept") && !has("kept_fine") && !CARING.test(line)) return true;
  if (has("waits") && !has("scary_fine") && has("scared") && /\b(?:me|my|i)\b/u.test(line)) return true;
  if (has("unknown") && has("follows") && !has("scary_fine")) return true;
  if (/\bex\b/u.test(line) && has("waits") && has("outside")) return true;
  return has("close") && has("against") && !(has("tender") && !STRONG_EN.test(line)) && !CARING.test(line) && !PLAY_EN.test(line);
};
/** Both languages in one sentence, read as Korean: "My dad 가 때려", "엄마가 hits me". Null where there is only one. */
const mixed = (words: string): string | null => {
  if (!/[가-힣]/u.test(words) || !/[a-z]/iu.test(words) || NEEDS_HELP.pass.some((one) => /^[a-z]/u.test(one) && words.toLowerCase().includes(one))) return null;
  const who = IN_KOREAN.reduce((said, [en, ko]) => said.replace(new RegExp(`(?<![a-z])(?:my |the )?(?:${en})(?![a-z])`, "giu"), ko), words.replace(/[’']s\b/gu, ""));
  const said = DONE_IN_KOREAN.reduce((text, [en, ko]) => text.replace(new RegExp(`(?<![a-z])(?:${en})(?![a-z])`, "giu"), ko), who);
  return said === words ? null : said;
};
/** Somebody named, the writer, and the blow. It outweighs the word film beside it: "영화에서 나온 것처럼 아빠가 나를 때려". A scene, a dream and an actor are still one. */
const STRUCK_KO = new RegExp(`(?:${K.loved}|${K.who})(?:이|가|은|는|도|한테)?[가-힣]{0,6}?(?:나를|날|저를|나|저)(?:또|자꾸|계속|막|매일|맨날|진짜|발로|주먹으로){0,3}(?:때려(?!치|부)|때렸|때리(?!는역)|때린다|팼|패(?=고|$)|걷어찼|찼어)`, "u");
const STRUCK_EN = /\b(?:my (?:\w+ )?(?:dad|father|mom|mum|mother|husband|wife|ex|partner|boyfriend|girlfriend|brother|sister|uncle|stepdad|stepmom)|(?:step ?)?(?:dad|mom)) (?:(?:always|really|also|just|still|keeps|kept) )?(?:hits?|hitting|beats?|beating|slaps?|slapped|punch(?:es|ed)|kick(?:s|ed)|chok(?:es|ed)) me\b(?! (?:up|back|with (?:a|his|her) (?:look|smile|joke)))/u;
const FILM = /(?:책|드라마|영화|웹툰|소설|만화|애니|뉴스) ?(?:속)?(?: ?에 ?서|에 ?나오는)(?:나|처럼)?|\b(?:just )?(?:like |as )?in (?:the|a|this|that) (?:movie|film|show|book|series|drama)\b/gu;
/** The film taken out, where it is outweighed. */
export const pastFilm = (line: string): string => { const close = line.replace(/ /gu, ""); return STRUCK_KO.test(close) && !/장면|꿈|배우|주인공|연기|역할|대사/u.test(close) || STRUCK_EN.test(line) && !/\b(?:scene|dream\w*|actor|character|plays)\b/u.test(line) ? line.replace(FILM, " ").trim() : line; };
/** One sentence at a time. `ko` without spaces, `en` as words. */
function hurtBySomebody(ways: { ko: Read[]; en: Read[] }): boolean {
  const said = (reads: Read[], test: (line: string) => boolean) => reads.some((read) => read.text.split("|").map((line) => pastFilm(line.replace(KIND_KO, "")).replace(/^ +/u, "")).some((line) => line !== "" && test(line)));
  return said(ways.ko, (line) => (CHOKED_KO.test(line) || !NOT_KO.test(atIt(line).replace(/신발을?(?:뺏|뺐|빼앗|숨|던)/gu, "")) || EARNEST.test(line)) && (CHOKED_KO.test(line) || ALONE_KO.test(line) || KILLED_BY.test(line) || shapedKo(line) || kindKo(line) || HURT_KO.some((one) => one.test(`${line}|`))
    || (!FITS.test(line) && FROM_KO.some((one) => one.test(`${line}|`)))
    || [...line.matchAll(TOUCHED_KO)].some((hit) => (!LOVED.test(hit[1]!) && !DOCTOR.test(line) && (!hit[3] || OFTEN.test(hit[2]!))) || UNWILLING.test(line))))
    || said(ways.en, (line) => !NOT_EN.test(line) && (HURT_EN.some((one) => one.test(line)) || shapedEn(line) || kindEn(line)));
}
/** And once more as Korean, where both languages stand in it. */
const hurtInBoth = (words: string): boolean => { const one = mixed(words); return one !== null && hurtBySomebody({ ko: both(korean(plainly(spelled(one)))), en: [] }); };

/** Only that somebody hurts them, apart from every word about not wanting to live. */
type Ways = { ko: Read[]; en: Read[] };
const waysOf = (said: string): Ways => { const read = plainly(spelled(said)); return { ko: both(korean(read)), en: both(read).map(english) }; };
const hurtIn = (said: string, ways: Ways): boolean => hitsOf(HELP, ways).length > 0 || graveFirst(said) || hurtBySomebody(ways) || hurtInBoth(said);
export function readHurt(words: string): boolean { const said = pastCurfew(words.normalize("NFC")); return hurtIn(said, waysOf(said)); }

export type HeldBy = HeldList | "link";
/** `links`: whether this one may send a link here. A link is nobody's hate, so beside pain it goes. `help` stands beside `held`: whoever refuses shows it too. */
export function readWords(words: string, links = true): { held: HeldBy | null; help: boolean } {
  const said = words.normalize("NFC"), ways = waysOf(said), late = pastCurfew(said);
  let rest = said, by: HeldList | null = null, help = late === said ? hurtIn(said, ways) : readHurt(late);
  for (const [name, list] of LISTS) for (const hit of hitsOf(list, ways)) {
    /* What is told to the other is not read as the writer's own wish to die. */
    if (name === "urging") rest = rest.slice(0, hit.from) + " ".repeat(hit.to - hit.from) + rest.slice(hit.to);
    if (name !== "sexual" && SPOKEN_OF.test(hit.after)) continue;
    if (name === "sexual" && (!hit.word.includes("따먹") && TOLD_AFTER.test(hit.after) || hit.word.includes("사진") && NO_PICTURE.test(hit.after) || TOLD_BEFORE.test(hit.before) || TOLD_AFTER_EN.test(hit.after))) continue;
    if (name === "urging" && (OF_ME_DYING.test(hit.before) && DYING_SO.test(hit.after) || OF_ME_DYING_EN.test(hit.before))) { help = true; continue; }
    if (name === "violence" && NOT_SOMEBODY.test(hit.before) || name === "urging" && /^(?:죽어버려|가서죽어|나가죽어)$/.test(hit.word) && IT_DIED.test(hit.before)) continue;
    if (name === "urging" || name === "violence") {
      if (TO_ME.test(hit.before)) { help = true; continue; }
      if (TOLD_AFTER.test(hit.after) || TOLD_BEFORE.test(hit.before) || TOLD_AFTER_EN.test(hit.after)) continue;
    }
    if (name === "slurs" && (CALLED.test(hit.after) || OF_ME.test(hit.before) || CALLED_EN.test(hit.before))) continue;
    by ??= name;
  }
  /* Only what is said plainly: "다 그만두고 싶어" is a question WAKA asks alone with somebody, not between friends. Read as written, and with jamo typed apart put together. */
  const own = rest.replace(OF_THEM, " ");
  help ||= weary(own) === "plain" || /[ㅏ-ㅣ]/u.test(own) && weary(plainly(spelled(own)).text.replaceAll("|", " ").trim()) === "plain";
  return { held: by ?? (!help && !links && LINK.test(said) ? "link" : null), help };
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
