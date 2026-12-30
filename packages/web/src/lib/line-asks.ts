/**
 * WHETHER A LINE ASKS OR OFFERS, OR STATES (founder, 2026-12-28: "top of mind는
 * 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런 thought provoking
 * questions and claims").
 *
 * The first thing home says is what is on the person's mind, stated; what
 * makes them think comes after it. Both the API, choosing which line leads,
 * and home, choosing which line is called their top of mind, ask this one
 * function. It reads how the line ends: "maybe" states, "what if" does not.
 */
const OFFER = /(?:면|건|게|는 거|는 것) ?(?:어때|어떨까)요?$|(?:을|ㄹ|할|볼|일|될|갈|줄)까요?$|(?:해|가|어|아|여|와|봐|[려켜겨쳐져펴춰둬줘꿔눠워써꺼떠러놔]|[골올발잘]라|[꺼보]내) ?(?:봐요|보세요|볼래요)$|래요$|세요$/u;
/* "차려 봐요", "골라 보세요": the verb and its ending in one syllable, which passed as a statement (2026-12-29).
   "영화 봐요" and "거기에서 봐요" say what someone does. */
/* "…을 (먼저) 보세요" says what someone looks at; "해 보세요" offers. "Try as you might" tries nothing. */
const LOOKS = /[을를] (?:(?:먼저|늘|항상|자주|오래|더|꼭) )*보세요$/u;
/* "…라서인가 봐요", "…쪽이 궁금한가 봐요" wonder: a word that ends in ㄴ, and "가" on it. "언젠가 봐요" does not. It had only four of
   those endings, so a Korean guess that ended in "맞나요?" was answered in the chat and the same one in English was not (2026-12-30). */
const WONDER = /(?<!언젠|어딘|누군)(?<=([가-힣]))가 봐요$/u;
const wonders = (bare: string) => { const on = WONDER.exec(bare)?.[1]; return on !== undefined && (on.codePointAt(0)! - 0xac00) % 28 === 4; };
const OFFER_EN = /^(?:what if|how about|why not|try(?! as (?:i|you|we|he|she|they)\b)|could you|want to|let'?s)\b/iu;
export function asksOrOffers(line: string): boolean {
  const last = line.normalize('NFC').replace(/["”’'」』)\s]+$/gu, '').split(/(?<=[.!?？。…])\s+/u).at(-1)?.trim() ?? '';
  if (/[?？]$/u.test(last)) return true;
  const bare = last.replace(/[.!…。]+$/u, '');
  return (OFFER.test(bare) && !LOOKS.test(bare) && !wonders(bare)) || OFFER_EN.test(bare);
}

/** AN EARLY GUESS MAY END IN A CHECK ("…. Am I close?", "…, 맞아요?"). What it
 * says is still a claim, so its row opens where it came from, where "Not
 * quite" is; only a guess that really asks is answered in the chat. */
const CHECK = /(?:[,.]\s*|\s+)(?:am i close|am i right|is that (?:right|close|it)|does that (?:fit|sound right)|right|맞(?:아요|나요|죠|을까요|지)|가까워요|가까운가요|그렇죠)\s*[?？]\s*$/iu;
export function guessAsks(line: string): boolean {
  const claim = line.replace(CHECK, '').trim();
  return !claim || asksOrOffers(claim);
}

/** What a line behind the first is called: only what its own ending proves. "해 보세요" offers; what ends in a question asks. */
const ASKS = /[?？]$|(?:까|나|가|어때)요?$/u;
/** "그 노래를 먼저 들려주면 어때요?" holds something out to do; there is nothing in it to answer. */
const HELD_OUT = /(?:면|건|게|는 거|는 것) ?(?:어때|어떨까)요?\s*[?？]?$|^(?:how about|why not|want to|let['’]?s)\b/iu;
/* A claim that ends in a check is a claim (2026-12-30): "That is me" and "No" answer "Am I close?". Called a question, it had
   no faces, and as a claim no Answer: nothing to say back to it at all. */
export const lineKind = (said: string): 'says' | 'asks' | 'offers' => {
  const line = said.replace(CHECK, '').trim() || said;
  if (!asksOrOffers(line)) return 'says';
  if (HELD_OUT.test(line.normalize('NFC').replace(/["”’'」』)\s.!…。]+$/gu, '').split(/(?<=[.!?？。…])\s+/u).at(-1) ?? '')) return 'offers';
  return ASKS.test(line.normalize('NFC').replace(/["”’'」』)\s.!…。]+$/gu, '')) ? 'asks' : 'offers';
};
/** WHETHER A LINE GIVES THEM SOMETHING TO DO ("오늘 저녁 8시에 알람 하나만 맞춰요."). Korean says it as it says what
 * somebody does, so what tells them apart is a time or a smallness beside the verb. Read only for the days after they
 * said that they do not want to live (`still-days`), where a statement taken for a task costs one day of not being said. */
const SMALL_OR_SOON = /(?:^|\s)(?:오늘|지금|이따|내일|이번 ?주|일단|먼저|우선|잠깐|바로|당장|이제)(?=[\s은부까안에]|만|$)|하나(?:만|씩|라도)|한 ?(?:번|줄|곳|명|가지|개|잔|바퀴)(?:만|씩|이라도)?(?=\s)|\d+ ?(?:분|시|초)|조금만|잠시만/u;
const HABIT = /(?:^|\s)(?:늘|자주|항상|언제나|매번|계속|여전히|[가-힣]*마다|[가-힣]*하는 사람[가-힣]*)(?=\s)/u;
const STATES_KO = /(?:있|없|싶|같|많|좋|싫|[았었였했왔갔됐났췄졌셨겠]|(?:이|가|은|는) 보)(?:어|아|여)?요$|(?:네|군|거든|더라고|잖아|는데|이에|예|나 봐|가 봐)요$/u;
const TOLD_KO = /(?:야|면) ?(?:해|돼|되)요$|(?:하|보|가|두|쓰|[가-힣])(?:자|십시오|라)$|(?:해|봐|가|둬|써|골라|적어)$|(?:하기|보기|쓰기|두기|고르기|끄기|쉬기|가기)$|(?:골라|적어|맞춰|꺼|비워|정해|닫아|내려놔|미뤄|지워|눌러|누워|마셔|일어나)(?: ?(?:둬|두고|놔|줘|봐))?요$|[가-힣]어 ?(?:둬|놔)요$|마(?:요|세요)$/u;
const TOLD_EN = /^(?:(?:please|just|now|then|today|tonight|tomorrow|first|this (?:week|morning|evening)|for (?:today|tonight|now))[, ]+)*(?:set|pick|choose|write|take|call|text|send|turn|put|go|walk|leave|close|open|make|start|stop|finish|clear|block|say|tell|ask|give|keep|do|drink|eat|sleep|rest|read|find|list|cut|delete|spend|plan|book|reply|remember|don['’]?t|let|try|get|move|clean|breathe|step|save|use|look|hold|bring|add|name|note|share|begin|build|protect|be)\b(?! (?:is|are|was|were)\b)|\byou (?:should|need to|have to|must|ought to|could(?! (?:never|not)\b))\b|^(?:it['’]?s )?time to\b/iu;
export function tellsToDo(line: string): boolean {
  const parts = line.normalize('NFC').replace(/["”’'」』)]+/gu, '').split(/(?<=[.!?？。…])\s+/u).map(part => part.replace(/[\s.!…。]+$/u, '').trim()).filter(Boolean);
  return parts.some(part => TOLD_EN.test(part) || TOLD_KO.test(part) || /요$/u.test(part) && !HABIT.test(part) && SMALL_OR_SOON.test(part) && !STATES_KO.test(part));
}

/**
 * WHETHER SOMETHING THEY SAVED IS A THING TO DO, so that "해 봤어요?" can be asked of it (founder, 2026-12-30: "the reactions
 * should change depending on the thing"). Only where the words themselves say so, at the end of a sentence: a wish to
 * do it, or that they will. A thing they saw, a line of somebody else's, a hope that something were so
 * ("…있으면 좋겠다") and "보고 싶다" (to see, or to miss) are not.
 * Unsure is no: a memo has answers of its own.
 */
const MEANT_KO = /(?:^|\s)(?:가|와|해|[가-힣]*[어여려아해]) 보고 ?싶(?:다|어|어요|네|네요|습니다)$|(?:^|\s)(?!(?:보고|울고|죽고|잊고|되고|알고|살고|있고|남고|닮고|사라지고|없어지고|끝내고) ?싶)[가-힣]+고 ?싶(?:다|어|어요|네|네요|습니다)$|(?:해|가|써|먹어|만들어|찾아|배워|읽어) ?(?:볼까|봐야지|봐야겠다|보자)$|(?:하자|해야지|해야겠다|가야지|가야겠다)$|\S\s+(?:[가-힣]*하|해 ?보|가 ?보|찾아가|쓰|읽|만들|배우|가)기$/u;
const MEANT_EN = /^(?:(?:someday|one day|maybe|today|tomorrow|this week)[, ]+)?(?:i (?:really )?(?:want|would (?:like|love)|need|plan|have) to|i['’]d (?:like|love) to|i['’]m going to|i (?:will|should)|let['’]?s|we (?:could|should)) (?!(?:be|know|remember|forget|cry|die|disappear|miss)\b)/iu;
export function meansToDo(saved: string): boolean {
  const parts = saved.normalize('NFC').split(/\n+|(?<=[.!?？。…])\s+/u).map(part => part.replace(/[\s.!?？。…"”’'」』)]+$/u, '').trim()).filter(Boolean);
  return parts.some(part => MEANT_KO.test(part) || MEANT_EN.test(part));
}
