/**
 * ═══ WHAT A TYPED SEARCH LOOKS FOR (2026-12-29) ═══════════════════════════
 * A search was one unbroken string, so "실이 삐뚤어진 책" missed "실이 살짝
 * 삐뚤어진 책이 제일 먼저 팔렸다" and "가게 언제" missed "가게를 언제 열까":
 * Korean carries its grammar on the end of the word and lets the order move.
 * Each word is looked for on its own now and all of them must be there. The
 * phrase exactly as typed is still looked for, and comes first.
 *
 * A Korean word is looked for without the particle on its end ("가게를" →
 * "가게"), never down to one syllable, which would be in everything. The
 * shorter form is inside the longer, so nothing typed is lost by it.
 */
export const FIND_WORDS = 8;

const PARTICLE = /^([가-힣]{2,}?)(?:에서는|에서도|에서의|으로는|으로도|에게는|이라고|이랑|에서|에게|한테|까지|부터|처럼|보다|하고|으로|에는|에도|은|는|이|가|을|를|에|의|도|로|와|과|랑|만)$/u;
/** Marks at a word's edge that are about the sentence, never "%" or "#", which may be what is looked for. */
const EDGES = /^[.,!?;:'"“”‘’()[\]…]+|[.,!?;:'"“”‘’()[\]…]+$/gu;

/** The words of a search, each to be found on its own; [] when it has none but its marks. */
export function findWords(query: string): string[] {
  const words = query.split(/\s+/u).map(word => word.replace(EDGES, '')).filter(Boolean)
    .map(word => PARTICLE.exec(word)?.[1] ?? word);
  return [...new Set(words)].slice(0, FIND_WORDS);
}

/**
 * Escape the pattern's own wildcards so a member searching for "50%" is not
 * handed everything. `!` as the escape character keeps the SQL literal free of
 * backslashes.
 */
export function likeText(query: string): string {
  return `%${query.replace(/[!%_]/g, (char) => `!${char}`)}%`;
}

/** The part of a longer text where the search is: from a little before the first of it. */
export function whereFound(text: string, query: string, length = 160): string | null {
  const flat = text.replace(/\s+/gu, ' ').trim(), low = flat.toLowerCase();
  const at = [query.trim().replace(/\s+/gu, ' '), ...findWords(query)].map(word => low.indexOf(word.toLowerCase())).find(found => found >= 0);
  if (at === undefined) return null;
  const near = Math.max(0, at - 24), start = near === 0 ? 0 : (flat.indexOf(' ', near) + 1 || near);
  const from = start > at ? near : start;
  return `${from ? '…' : ''}${flat.slice(from, from + length)}${flat.length > from + length ? '…' : ''}`;
}
