/**
 * WHICH WORDS OF AN INSPIRATION STAND IN A PICTURE (founder, 2026-12-29: "i
 * want to help user 꾸며 their image to insert actual phases from their
 * inspirations").
 *
 * Always an exact run of what is saved, whole sentences, never cut short. Null
 * when nothing in it can stand alone: then it is not offered.
 *
 * SOMEBODY ELSE'S WORDS GO WITH THEIR NAME OR NOT AT ALL. A quotation that says
 * whose it is brings the name; one that does not is left out, since the picture
 * would hand it round as the person's own.
 */
import { besideAddress } from './inspiration-preview';

export interface Phrase { text: string; /** Whose words, where they are not the person's. */ source?: string }

/** About four lines in the picture. A Latin letter takes half the place of a Korean one. */
const LONGEST = 60;
export const wordsLength = (text: string) => [...text].reduce((sum, letter) => sum + (/[\u0000-\u024f]/.test(letter) ? 0.55 : 1), 0);
const END = /[.!?。…]+["'”’」』)]*(?=\s|$)|\n+/gu;
/** An opening word that leans on what came before it cannot begin a phrase. */
const LEANS = /^(그래서|그런데|근데|그리고|하지만|그러나|그러니까|그래도|그러면|왜냐하면|또|이건|그건|그게|이게|그때|and|but|so|because|then|which|that|it|this|or)(?=[\s,])/iu;
/** The join of two halves of a sentence: the second half ends as a sentence does. */
const JOIN = /(?<=[가-힣](?:지만|는데|은데|니까|어서|아서|고|며|면))\s+|(?<=,)\s+/gu;
const ADDRESS = /(?:https?:\/\/|\bwww\.)\S+/iu;
const QUOTED = /["“「『«][^"“”「」『』«»]{2,}["”」』»]/gu;
const NAMED = /^\s*[—–―-]+\s*((?:\p{L}\.\s*)*[^\n.,!?]{2,40})(?=[\n.,!?]|$)/u;
/** "…" and under it, or after its last word, "— a name". */
const SIGNED = /(?:\n\s*[—–―-]+|(?<=[.!?。…"”])\s+[—–―]+)\s*([^\n.!?—–―]{2,40})\s*$/u;
/** Laughing or crying is not yet a line. */
const SAYS = /(?![ㅋㅎㅠㅜ])\p{L}/gu;

function sentences(text: string): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  const take = (end: number) => {
    let [a, b] = [from, end];
    while (a < b && /\s/.test(text[a]!)) a += 1;
    while (b > a && /\s/.test(text[b - 1]!)) b -= 1;
    if (b > a) out.push([a, b]);
  };
  for (const end of text.matchAll(END)) { take(end.index + (end[0].startsWith('\n') ? 0 : end[0].length)); from = end.index + end[0].length; }
  take(text.length);
  return out;
}

const fits = (text: string) => wordsLength(text) <= LONGEST;
const says = (text: string) => (text.match(SAYS)?.length ?? 0) >= 2;
/** More than half of it stands in quotation marks. */
const borrowed = (text: string) => [...text.matchAll(QUOTED)].reduce((sum, quote) => sum + quote[0].length, 0) > text.length / 2;

export function phraseOf(saved: string, /** What the thought in the bubble quoted from it. */ quote?: string | null): Phrase | null {
  let text = besideAddress(saved).trim(), source: string | undefined;
  const signed = SIGNED.exec(text);
  if (signed) { source = signed[1]!.trim(); text = text.slice(0, signed.index).trim(); }
  else for (const words of text.matchAll(QUOTED)) {
    const name = NAMED.exec(text.slice(words.index + words[0].length));
    if (name && fits(words[0])) return { text: words[0], source: name[1]!.trim() };
  }
  const run = (a: number, b: number): Phrase | null => {
    const words = text.slice(a, b);
    return fits(words) && says(words) && !ADDRESS.test(words) && !/^[—–―-]/.test(words) && (source || !borrowed(words)) ? { text: words, ...(source ? { source } : {}) } : null;
  };
  const all = sentences(text);
  if (!all.length) return null;
  if (all.length <= 2) { const whole = run(all[0]![0], all.at(-1)![1]); if (whole) return whole; }
  /* Where the thought touches it first; then what leans on nothing; then in order. */
  const at = quote ? text.indexOf(quote) : -1, near = ([a, b]: [number, number]) => (at < 0 ? 0 : Math.max(0, Math.min(b, at + quote!.length) - Math.max(a, at)));
  const order = all.map((place, index) => ({ place, index, near: near(place), leans: LEANS.test(text.slice(...place)) })).sort((a, b) => b.near - a.near || Number(a.leans) - Number(b.leans) || a.index - b.index);
  for (const { place: [a, b], index, leans } of order) {
    if (leans) {
      /* It needs the one before it, or it is no phrase. */
      const before = all[index - 1], both = before && !LEANS.test(text.slice(...before)) ? run(before[0], b) : null;
      if (both) return both;
      continue;
    }
    const one = run(a, b);
    if (one) return one;
    /* One long sentence: from a join on, where that half stands as a sentence does. */
    for (const join of text.slice(a, b).matchAll(JOIN)) {
      const from = a + join.index + join[0].length, half = LEANS.test(text.slice(from, b)) || wordsLength(text.slice(from, b)) < 8 ? null : run(from, b);
      if (half) return half;
    }
  }
  return null;
}
