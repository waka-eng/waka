/**
 * WHAT ONE MESSAGE OF THEIRS DOES IN A TALK, read from its words alone. Pure. The writer
 * of a reply asks it (`api/lib/conversation-turn.ts`, where it was written), and home asks
 * it for what they chose to do today (`tried-today`): one rule, not two.
 */

/** ends: they are leaving · no: they disagree · short: a nod, a shrug or a few words · asks · says */
export type TurnMove = 'ends' | 'no' | 'short' | 'asks' | 'says';

const LEAD = '(?:ok(?:ay)?|alright|cool|great|yep|yeah|well|anyway|right|ㅇㅋ|오케이?|응|ㅇㅇ?|몰라|어|네|넵|그래|좋아|알겠어|알았어|아|이제|나|난|먼저|오늘은?|일단|그럼|그냥|걍|just|ㅋ+|ㅎ+)';
/* The whole message is the goodbye; "학교 그만둘까" and "과제 됐어" are not one. */
const ENDS = new RegExp(`^(?:${LEAD}[\\s,.!~]*){0,3}(?:(?:`
  + "(?:thanks|thank you|thx|ty)(?: so much| a lot)?(?:[\\s,.!]+(?:waka|night|good ?night|bye))?"
  + "|(?:have a )?good ?night|night(?: night)?|bye(?: bye)?|goodbye|see (?:you|ya)(?: later| tomorrow)?|ttyl|talk (?:later|soon|tomorrow)"
  + "|(?:i(?:'|’)?(?:m| am) |i )?(?:gotta|got to|have to|need to|should) (?:go|run|sleep)|(?:i(?:'|’)?m |i am )?(?:off to bed|going to (?:bed|sleep)|heading (?:off|out)|done(?: for (?:now|today|tonight))?)"
  + "|that(?:'|’)?s (?:all|it|enough)(?: for (?:now|today|tonight))?|enough for (?:now|today|tonight)|let(?:'|’)?s stop(?: here)?"
  + "|(?:잘래|잘게|자야겠다|자야지|자러 ?(?:갈게|간다|가야겠다)|잘 ?자|굿밤|굿나잇|바이(?:바이)?|ㅂㅂ|ㅂ2|안녕히.*|이만(?: (?:갈게|가 ?볼게|잘게|잘래|할게|줄여?))?|(?:오늘은 )?여기까지.*|그만(?:하자|할래|할게|해)|됐어|됐다|나갈게|끊을게|갈게|가 ?볼게|가야 ?(?:돼|해|겠다)|나중에 (?:봐|보자|얘기해|다시 ?.*|올게)|(?:다음에|내일|또) (?:봐|보자|올게|얘기해)|(?:정말 |진짜 )?(?:고마워|고맙다|ㄱㅅ|감사)(?:요|해|해요|합니다)?)(?:요)?"
  + ')[\\s,.!~]*){1,3}[\\s.!~ㅋㅎㅠ♥️👋🙏😊]*$', 'iu');
/* "아니 근데 진짜 …" starts a story; it is not a no. */
const NO = /^(?:음+|아+|흠+|well|hmm+|um+)?[\s,.]*(?:아니(?!면|\s*(?:근데|진짜|왜|뭐|그냥|어떻게|어제|오늘))(?:야|요|에요|라고|라니까|거든|지|네|다)?|아뇨|노+|ㄴㄴ|틀렸|그(?:건|게|거|런 건|런 거) 아(?:니(?:야|고|지|거든|에요|라)?|닌데|냐)|그런 뜻 아|별로(?:야|인데|다)?(?! 안)|no(?! idea| clue| one| more)|nope|nah|not (?:really|true|quite)|wrong|i (?:don(?:'|’)?t (?:think so|agree)|disagree))(?=[\s,.!~?…]|ㅋ|ㅎ|ㅠ|$)/iu;
/* Read on a short message only, and no word in it repeats inside the repeat: a long "응응응…" costs nothing. */
const NOD = /^[\s,.!~…ㅋㅎㅠㅜ]*(?:(?:응|어|네|넵|예|웅|음|흠|아|오|헐|와|ㅇㅇ|ㅇㅋ|ㄹㅇ|맞아|맞네|맞는 ?말|그런가|그렇네|그렇지|그러네|그러게|그럴 ?수도|그럴지도|글쎄|몰라|모르겠어|모르겠다|잘 ?모르겠어|좋아|좋네|좋다|신기하네|진짜|인정|아마|y(?:es|eah|ep|up)|ok(?:ay)?|true|sure|right|maybe|huh|hmm?m?|lol|haha|idk|i don(?:'|’)?t know|no idea|not sure|love (?:that|it)|fair(?: enough)?|i guess|kind of|interesting|cool|nice|wo+w|oh)(?:요|다)?[\s,.!~…ㅋㅎㅠㅜ]*)*$/iu;
const ASKS_KO = /^왜요?$|(?:^|\s)(?:뭐(?=\s*\S)|뭘|뭔|왜|어떻게|언제|어디|누구|누가|얼마|몇|어느|무슨|어떤)[^.!]*(?:지|까|야|냐|어|아|해|돼|나|가|요)$|(?:까|을까|ㄹ까|까요|나요|냐)$/u;
const ASKS_EN = /^(?:what|which|how|why|where|when|who|should|could|can|do|does|did|is|are|would|will)\b/iu;
/** As many letters as this, or fewer, and it is a few words rather than a thought. */
const SHORT = { hangul: 8, words: 3 } as const;

/** What the person did with their latest message. */
export function turnMove(latest: string): TurnMove {
  const text = latest.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  /* NFKC turns a lone ㅋ into a conjoining letter; the lists are read on both spellings. */
  const raw = latest.replace(/\s+/gu, ' ').trim();
  if (text.length <= 40 && (ENDS.test(raw) || ENDS.test(text))) return 'ends';
  if (text.length <= 40 && NOD.test(raw)) return 'short';
  if (NO.test(raw.slice(0, 40))) return 'no';
  if (/[?？]\s*$/u.test(raw) || ASKS_KO.test(raw.slice(-120).replace(/[.!~ㅋㅎㅠㅜ\s]+$/u, '')) || ASKS_EN.test(raw) && !/[.!]$/u.test(raw)) return 'asks';
  const hangul = raw.match(/[가-힣ㄱ-ㅎ]/gu)?.length ?? 0, words = raw.match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;
  return hangul ? hangul <= SHORT.hangul ? 'short' : 'says' : words <= SHORT.words ? 'short' : 'says';
}
/** A nod and nothing else. */
export const isNod = (text: string): boolean => NOD.test(text.replace(/\s+/gu, ' ').trim());
