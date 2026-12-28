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
const OFFER = /(?:면|건|게|는 거|는 것) ?(?:어때|어떨까)요?$|(?:을|ㄹ|할|볼|일|될|갈|줄)까요?$|(?:해|가|어|아|여|와|봐) ?(?:봐요|보세요|볼래요)$|래요$|세요$/u;
const OFFER_EN = /^(?:what if|how about|why not|try|could you|want to|let'?s)\b/iu;
export function asksOrOffers(line: string): boolean {
  const last = line.normalize('NFC').replace(/["”’'」』)\s]+$/gu, '').split(/(?<=[.!?？。…])\s+/u).at(-1)?.trim() ?? '';
  if (/[?？]$/u.test(last)) return true;
  const bare = last.replace(/[.!…。]+$/u, '');
  return OFFER.test(bare) || OFFER_EN.test(bare);
}
