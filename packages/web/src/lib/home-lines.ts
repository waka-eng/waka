/**
 * ═══ WHAT HOME SAYS FIRST, AND WHAT COMES AFTER (founder, 2026-12-28) ═════
 *
 * "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런
 * thought provoking questions and claims 있으면 좋을 듯." The first line is what
 * has been on their mind, stated. What asks or suggests goes behind it, one to
 * a bubble. Told apart HERE AND NOWHERE ELSE, by how the line ends, until the
 * server says which is which: then `asksThem` reads that.
 */
import type { Entry } from './data';
import { sameWords } from './same-words';

/** How many of the lines behind it get a dot of their own. */
const BEHIND = 2;

/** The line puts a question, or suggests something to do: not a statement of what is on their mind. */
export function asksThem(line: string): boolean {
  const said = line.trim().replace(/["'”’」』)\]\s]+$/u, '');
  if (/[?？]$/u.test(said)) return true;
  const last = said.replace(/[.!。…]+$/u, '').split(/(?<=[.!?。])\s+/u).at(-1)!;
  return /(?:어때요?|어떨까요?|(?:을|ㄹ|할|볼|갈|될|일)까요?|(?:보|하|가|두|쓰|으)세요|봐요|보자|하자)$/u.test(last)
    || /^(?:what if|how about|why not|try|maybe try|consider|let['’]s)\b/iu.test(last);
}

/** `first`: the top of mind when one is stated, else the first line there is.
    `behind`: the others, in the reading's own order. */
export function homeLines(entries: readonly Entry[] | null): { first: Entry | null; behind: Entry[] } {
  const order = [...(entries ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder);
  const first = order.find(row => !asksThem(row.body)) ?? order[0] ?? null;
  const behind: Entry[] = [];
  for (const row of order) if (row !== first && behind.length < BEHIND && ![first!, ...behind].some(one => sameWords(one.body, row.body))) behind.push(row);
  return { first, behind };
}
