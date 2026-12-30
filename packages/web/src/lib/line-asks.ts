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
const OFFER_EN = /^(?:what if|how about|why not|try(?! as (?:i|you|we|he|she|they)\b)|could you|want to|let'?s)\b/iu;
export function asksOrOffers(line: string): boolean {
  const last = line.normalize('NFC').replace(/["”’'」』)\s]+$/gu, '').split(/(?<=[.!?？。…])\s+/u).at(-1)?.trim() ?? '';
  if (/[?？]$/u.test(last)) return true;
  const bare = last.replace(/[.!…。]+$/u, '');
  return (OFFER.test(bare) && !LOOKS.test(bare)) || OFFER_EN.test(bare);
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
export const lineKind = (line: string): 'says' | 'asks' | 'offers' => {
  if (!asksOrOffers(line)) return 'says';
  return ASKS.test(line.normalize('NFC').replace(/["”’'」』)\s.!…。]+$/gu, '')) ? 'asks' : 'offers';
};
