/**
 * ═══ THEIR LAST WORDS, SAID BACK AT ONCE (2026-12-29) ═══════════════════════
 *
 * Found by walking a new person's first minute: they wrote a line, pressed
 * Save, and for nine seconds WAKA said "저장했어요"; with no thought it then
 * asked for another. Nothing on the screen showed that anybody had read it.
 *
 * WHY A RULE AND NOT A MODEL: it has to be there the moment the words land. So
 * it is precise first. A line that would read strangely is not quoted and WAKA
 * says it heard; that costs nothing, and one wrong quote costs the first minute.
 *
 *   whole     a short last sentence is quoted as it is
 *   the end   of a longer one the end is quoted, whole words, never opening on a
 *             word that hangs on the one before it, with the sentence it is from
 *             (`line`) lit above WAKA
 *   heard     a name, a number, a list, a code, something with no words of its own
 *   quiet     words of pain, and swearing (`hard-words`): never said back, and
 *             nothing is asked of them or offered over them
 *
 * FOR THE FIRST THREE INSPIRATIONS (`FIRST_FEW`), and then never. It is not a
 * thought: the founder, 2026-12-14, "instead of rereading what I say maybe it
 * should kind of process it". It answers one doubt, did it hear me, which is
 * gone by the third time; and from the fourth there is something to compare.
 */
import { isHard } from './hard-words';

export const FIRST_FEW = 3;

export type LastWords =
  | { kind: 'said'; /** What the bubble quotes. */ said: string; /** The sentence it is the end of, when it is not the whole of it. */ line: string | null; /** That sentence, or what was said: for another day. */ whole: string }
  | { kind: 'heard' | 'quiet' | 'none' };

const KO = /[가-힣]/u;
/* Lengths in letters: what stands on one or two lines of the bubble at 320. */
const SIZE = { ko: { whole: 24, least: 7, most: 18, stretch: 23, two: 38, line: 50 }, en: { whole: 46, least: 20, most: 38, stretch: 46, two: 76, line: 88 } };

const EMOJI = /[\p{Extended_Pictographic}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}\u{1f1e6}-\u{1f1ff}]/gu;
/** Letters alone, without laughter, tears or marks. */
const bare = (words: string) => words.replace(EMOJI, '').replace(/[ㄱ-ㅎㅏ-ㅣ]+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const lastOf = (words: string) => bare(words).split(' ').at(-1) ?? '';

/* Between two people, and nobody else's to say. */
const PRIVATE = /키스|뽀뽀|섹스|야동|스킨십|벗은|\b(?:sex\w*|kiss\w*|naked|nudes?|horny|porn\w*)\b/iu;
/* A secret, a number to call, an address, a machine's words. */
const NOT_SAID = /\S+@\S+\.\S+|\d{2,4}[-. ]\d{3,4}[-. ]\d{3,4}|(?:^|[^\d])(?!(?:19|20)\d{2}(?!\d))\d[\d,]{3,}|비밀번호|비번|암호|계좌|카드 ?번호|주민|인증 ?번호|\b(?:password|passcode|pin|otp|iban)\b|[{}<>\\=|`_]|\*\*/iu;
/* Three syllables beginning as a name does, and not ending as a sentence does. */
const NAME = /^(?:[김이박최정강조윤장임한오서신권황안송류전홍]|남궁|선우)[가-힣]{2}(?:이|님|씨|아|야)?$/u;
const ENDS_A_SENTENCE = /(?:[다요죠네까냐래음임함됨듯걸데돼봐줘라자]|해|했어|았어|었어|였어|있어|없어|싶어|같아|좋아|거야|구나|는지|을지|는가|던가)$/u;
/* Left hanging: the sentence goes on somewhere it is not. */
const HANGS_KO = /(?:[가-힣](?:은|는|을|를|의|에게|한테|에서|으로|이랑|하고|보다)|그리고|그런데|근데|그래서|하지만|아니면)$/u;
const NOUN_KO = /(?:노을|마을|가을|회의|강의|주의|동의|정의|하늘|오늘|그늘|마늘|바늘|비늘)$/u;
const HANGS_EN = /^(?:and|but|or|so|because|the|a|an|to|of|in|on|at|for|with|from|by|is|are|was|were|my|your|his|her|their|our|which|if|when|as|than|i|we|not|very|really)$/iu;
/* A quotation that opens on a word and at once goes on to what it hangs by. */
const JOINS_EN = /^(?:and|but|because|that|who|which|or|so|if|when|while)$/iu, HANGS_BY_EN = /^(?:with|in|on|at|of|for|from|about|to|into|by|is|was|are|were)$/iu;
/* Words that hang on the one before them: a quotation cannot open on one. */
const LEANS_KO = /^(?:것|거|게|건|걸|거야|것도|것이|것은|것을|것만|것처럼|거라고|거라|거예요|수|줄|적|적이|때|때는|때가|때의|때문|때문에|만큼|만|뿐|데|데서|채|채로|척|듯|듯이|듯한|지|중|중에|동안|동안에|전에|후에|뒤에|다음|대로|정도|정도로|정도는|밖에|같다|같은|같아|같았다|같음|같이|있는|있다|있었다|있어|있음|없는|없다|없었다|없어|없음|않는|않은|않다|않다고|않았다|않아|않게|못|못하고|못했다|말고|말|말아야|싶다|싶은|싶었다|싶어|싶어서|보니|보면|봤다|봤는데|버렸다|버린|버려서|되는|된다|됐다|한다|하는|했다|했는데|아니라|아닌|아니다|아니었다|아니었음|이라고|라고|라는|이라는|이었다|였다|먼저|더|덜|제일|가장|개|명|번|번째|시|시에|시간|분|원|살|년|월|일|주|곳|곳이|분이|쪽|쪽이|위에|위로|아래|안에|앞에|옆에|사이|수도|수가|수는|수밖에|놓고|놓은|두고|둔|[가-힣]+(?:는데|은데|던데|지만|니까|면서|다가))$/u;
/* Said of anything: an end made of these alone says nothing of theirs. */
const LIGHT_KO = /^(?:것|거|게|건|걸|수|수도|있다|있었다|있겠다|있겠다는|있다는|없다|같다|같음|같았다|같아|생각이|생각을|생각도|느낌이|들었다|든다|들어|했다|한다|이다|이었다|아니었음|아님|아니다|그런|이런|저런|그럴|이럴|그랬다|그렇다|그게|이게|그냥|좀|정말|진짜|더|그건|이건|뭔가|왠지|주셨다|주신다|줬다|준다|주었다|왔다|온다|갔다|간다|놨다|봤다|됐다|된다)$/u;
const LIGHT_EN = /^(?:it|is|was|be|been|a|an|the|of|to|in|on|at|for|with|and|or|so|too|that|this|these|those|thing|things|something|anything|everything|stuff|like|really|very|just|kind|sort|i|you|we|he|she|they|do|does|did|not|though|anyway|guess|think|thing|lol|all)$/iu;
const NOT_KO = /^(?:안|못|잘|더|덜|제일|가장|한|두|세|네|몇|그|이|저|이런|그런|저런|어떤|아무|왜|꼭|막|또|다|참|매우|너무|아주|정말|진짜|별로|절대|전혀|결코|거의|겨우|아직|이미|여기|저기|거기|\d+)$/u;
/** A word that says which one the next word is (끝낸 날, 조용한 사람): the two are never parted.
    The topic's 은 and 는 look the same and are left whole too. */
const tellsWhich = (word: string) => { const last = word.at(-1)!, end = KO.test(last) ? (last.charCodeAt(0) - 0xac00) % 28 : 0; return end === 4 && last !== '만' || end === 8 && !/[을걸일들말날길물]/u.test(last); };
/* 문을 두드리고: what was done, without what it was done to, is the second choice. */
const DONE_TO = /[을를걸]$/u;
/* 등을, 눈이: a word this short is nearly always one half of a longer name. */
const ONE_KO = /^(?![나너내네비]|누가|제가)[가-힣](?:이|가|을|를|은|는|도|에|의|로)$/u;
/* 듣는 게, 찍은 걸: what was heard, what was taken, is the word before. */
const THING_KO = /^(?:게|걸|건|것|거|것이|것을|것은)$/u;
const LEANS_EN = /^(?:of|to|than|that|which|who|whom|whose|and|or|but|nor|so|as|is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|should|may|might|must|not|it|its|him|them|us|me|for|with|from|by|at|in|on|into|onto|up|down|out|off|over|about|through|around|away|back|again|too|either|s|t|because|if|then|there|enough|own|else|ever)$/iu;
const NOT_EN = /^(?:not|never|no|nor|neither|hardly|barely|without|n['’]t|\w+n['’]t|cannot|i|you|we|they|he|she|what|how|why|stop|stopped|nobody|nothing|than|only|even|just|be|been|being|is|are|was|were|the|a|an|my|your|his|her|their|our|its|this|that|these|those|every|each|very|really|so|too|more|most|less|least|some|any|all|both|half|to|of|\d+)$/iu;

/** Their own lines: no addresses, no tags, no lines somebody else wrote. */
function ownLines(text: string): string[] {
  return text.normalize('NFC').replace(/\r/g, '').split('\n').map(row => row
    .replace(/(?:https?:\/\/|www\.)\S+/giu, ' ').replace(/(?:^|\s)[#@][\p{L}\p{N}_]+/gu, ' ').replace(/\ufffc/gu, ' ').replace(/\s+/gu, ' ').trim())
    .filter(row => row && !/^>/u.test(row) && !/^[-–—~]+\s*\S.{0,30}$/u.test(row) && bare(row));
}
/** Several things, or several people talking: no line of it is the last word. */
const isList = (text: string) => (text.match(/^\s*[\p{L}\p{N} ]{1,12}\s*:\s*\S/gmu)?.length ?? 0) > 1 || (text.match(/^\s*(?:[-*•·▪✓☐☑]|\[.?\]|\d{1,2}[.)])\s*\S/gmu)?.length ?? 0) > 1;

const contents = (words: string) => bare(words).split(' ').filter(word => word && !(KO.test(word) ? LIGHT_KO : LIGHT_EN).test(word)).length;

/** The last sentence of a line; one too small to stand alone brings the one before it. */
function lastSentence(row: string, least: number): string {
  const parts: string[] = [];
  for (const part of row.replace(/([.!?…。？！]["'”’」)]*)\s+/gu, '$1\n').split('\n')) {
    if (parts.length && /(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|vs|etc|No|[A-Z]|e\.g|i\.e)\.$/u.test(parts.at(-1)!)) parts[parts.length - 1] += ` ${part}`;
    else parts.push(part);
  }
  let said = parts.pop() ?? '';
  while (parts.length && (bare(said).length < least || contents(said) === 0)) said = `${parts.pop()} ${said}`;
  return said;
}

/** Marks that would open or close on nothing inside our own quotation. */
const tidy = (words: string) => words.replace(/^["“「『]([^"“”「」『』]+)["”」』]([.!?]?)$/u, '$1$2').replace(/["“「『]([^"“”「」『』]+)["”」』]/gu, '‘$1’').replace(/["“”„「」『』]/gu, '').replace(/([ㅋㅎㅠㅜ])\1{3,}/gu, '$1$1$1').replace(/^[\s,.·:;)\]]+|[\s,.·:;([]+$/gu, '').trim();

/** The end of a sentence, by whole words, with something of theirs in it where there is;
    null when no end of it stands by itself. */
function theEnd(words: string[], ko: boolean): string | null {
  let dull: string | null = null;
  const size = SIZE[ko ? 'ko' : 'en'], leans = ko ? LEANS_KO : LEANS_EN, ties = ko ? NOT_KO : NOT_EN;
  for (let at = words.length - 1; at > 0; at -= 1) {
    const said = words.slice(at).join(' '), length = bare(said).length;
    if (length > size.stretch) break;
    /* after a comma or a colon a new breath begins: that is where a quotation opens best */
    const breath = /[,;:]$/u.test(words[at - 1]!) || /^(?:누가|누구|왜|언제|어디|뭐가|뭘|무엇)/u.test(words[at]!), opens = bare(words[at]!), before = bare(words[at - 1]!);
    if (length < (breath ? size.least * 0.7 : size.least) || words.length - at < 2 || at < 2 && !breath) continue;
    if (!breath && (leans.test(opens) || ko && ONE_KO.test(opens) || ties.test(before) || (ko ? tellsWhich(before) || tellsWhich(opens) && THING_KO.test(bare(words[at + 1]!))
      : JOINS_EN.test(bare(words[at + 1]!)) || JOINS_EN.test(bare(words[at + 2] ?? '')) || HANGS_BY_EN.test(bare(words[at + 1]!)))) || /[)\]]/u.test(said) && !/[([]/u.test(said) || said.includes('’') && !said.includes('‘') && /’(?![a-z])/iu.test(said)) continue;
    if (contents(said) >= 2 && (breath || !DONE_TO.test(before))) return said;
    dull = said;
  }
  return dull;
}

export function lastWords(text: string): LastWords {
  if (isHard(text)) return { kind: 'quiet' };
  const rows = ownLines(text), row = rows.at(-1);
  if (!row) return { kind: text.replace(/(?:https?:\/\/|www\.)\S+/giu, '').replace(/\ufffc/gu, '').trim() ? 'heard' : 'none' };
  const ko = KO.test(row), size = SIZE[ko ? 'ko' : 'en'];
  if (isList(text) || !ko && !/[a-z]/iu.test(row)) return { kind: 'heard' };
  const line = tidy(lastSentence(row, ko ? 5 : 9)), words = line.split(' '), last = lastOf(line), first = words.findIndex(word => bare(word));
  const names = ko ? words.filter(word => NAME.test(bare(word)) && !ENDS_A_SENTENCE.test(bare(word))) : words.filter(word => /^\p{Lu}/u.test(word));
  const ends = /[?!？！]$/u.test(line) || ko && ENDS_A_SENTENCE.test(last);
  if (first < 0 || NOT_SAID.test(line) || PRIVATE.test(text) || /\d/u.test(last) || (ko ? HANGS_KO.test(last) && !NOUN_KO.test(last) && !ENDS_A_SENTENCE.test(last) : !/[?？]$/u.test(line) && HANGS_EN.test(last))) return { kind: 'heard' };
  if (names.length === words.length || ko && names.includes(words.at(-1)!) || !ko && words.slice(1).slice(-2).filter(word => names.includes(word)).length === 2) return { kind: 'heard' };
  /* One or two words are a label more often than a line. */
  if (words.length < (ko ? ends ? 2 : 3 : ends ? 2 : 3)) return { kind: 'heard' };
  const long = bare(line).length;
  if (long <= size.whole) return { kind: 'said', said: line, line: null, whole: line };
  const end = theEnd(words, ko);
  if (!end) return long <= size.two ? { kind: 'said', said: line, line: null, whole: line } : { kind: 'heard' };
  let from = line;
  for (let at = 1; from.length > size.line && at < words.length; at += 1) from = `…${words.slice(at).join(' ')}`;
  return { kind: 'said', said: `…${end}`, line: from, whole: from };
}
