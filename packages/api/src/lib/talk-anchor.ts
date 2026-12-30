/**
 * WHERE IN THE TALK A CARD CAME FROM.
 *
 * A card names the words it was made from. A transcript is speech written down
 * by a machine: "음", "you know", a word said twice, 오픈 에이아이 in two pieces.
 * Whoever copies such a line tidies it without noticing, and a letter-for-letter
 * search then calls a true card made up (probed 2026-12-30: four of five
 * ordinary copies were thrown away). So the words are looked for three ways,
 * strictest first: as they are whatever the spacing, without what fills a
 * pause, and with a few letters different. A NUMBER or a "not" is never what
 * may differ.
 *
 * What comes back is a place in the talk, never the model's version of it: the
 * line shown to the admin is always cut from the talk itself.
 */
import type { ExtractionPassage } from './model-provider.js';
import { mostlyKorean } from './talk-passage.js';

export interface FoundWords {
  passage: ExtractionPassage;
  /** Where the words stand in `passage.text`. */
  start: number;
  end: number;
  exact: boolean;
}

/** Letters and digits only, each remembering where it stood. */
interface Bare { text: string; from: number[] }

function bare(text: string): Bare {
  let out = '';
  const from: number[] = [];
  let index = 0;
  for (const char of text) {
    for (const letter of char.normalize('NFKC').toLowerCase()) {
      if (/[\p{Letter}\p{Number}]/u.test(letter)) {
        out += letter;
        for (let unit = 0; unit < letter.length; unit++) from.push(index);
      }
    }
    index += char.length;
  }
  return { text: out, from };
}

/** Words said to fill a pause. Left out of both sides before comparing. */
const FILLER = /(?<![\p{L}\p{N}])(?:um+|uh+|er+m*|hmm+|you know|i mean|음+|어+|아+|그+|뭐|막|이제|약간)(?![\p{L}\p{N}])/giu;
/** Fillers and words said twice (up to three together) become spaces, so every other letter keeps its place. */
function withoutFiller(text: string): string {
  const blank = (match: string) => ' '.repeat(match.length);
  return text
    .replace(FILLER, blank)
    .replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}']+(?: [\p{L}\p{N}']+){0,2})(?=[\s,]+\1(?![\p{L}\p{N}]))/giu, blank);
}

/** The most a copy may differ, as a share of its letters. */
const MOST_DIFFERENT = 0.15;
/** Under this many letters a near match says too little. */
const NEAR_MIN_LETTERS = 14;

/** The stretch of `hay` closest to `needle`, when it is within `most` letters of it. */
function nearest(needle: string, hay: string, most: number): { start: number; end: number; off: number } | null {
  let costs = Array.from({ length: needle.length + 1 }, (_, i) => i);
  let starts = Array.from({ length: needle.length + 1 }, () => 0);
  let best: { start: number; end: number; off: number } | null = null;
  for (let j = 1; j <= hay.length; j++) {
    const nextCosts = [0];
    const nextStarts = [j];
    for (let i = 1; i <= needle.length; i++) {
      const same = costs[i - 1]! + (needle[i - 1] === hay[j - 1] ? 0 : 1);
      const extra = costs[i]! + 1;
      const missing = nextCosts[i - 1]! + 1;
      const least = Math.min(same, extra, missing);
      nextCosts.push(least);
      nextStarts.push(least === same ? starts[i - 1]! : least === extra ? starts[i]! : nextStarts[i - 1]!);
    }
    costs = nextCosts;
    starts = nextStarts;
    const off = costs[needle.length]!;
    if (off <= most && (!best || off < best.off)) best = { start: starts[needle.length]!, end: j, off };
  }
  return best;
}

/** What a near match may never change: its numbers, and how often it says no. */
const mustAgree = (text: string) => {
  const plain = text.normalize('NFKC').toLowerCase();
  return `${(plain.match(/\d+/g) ?? []).join(' ')}|${(plain.match(/\b(?:not|no|never|without)\b|n['’]t\b|않|없|못|(?<!\p{L})안(?!\p{L})/gu) ?? []).length}`;
};

const pairsOf = (text: string) => Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2));

/** Each passage, and each join between two that are one person's words cut in two. */
function stretches(passages: readonly ExtractionPassage[]): ExtractionPassage[] {
  const joins = passages.flatMap((passage, index) => {
    const next = passages[index + 1];
    return next && next.speaker === passage.speaker && next.voice === passage.voice
      ? [{ ...passage, text: `${passage.text} ${next.text}` }]
      : [];
  });
  return [...passages, ...joins];
}

/** The talk, made ready to be searched once for every card. */
export function talkToSearch(passages: readonly ExtractionPassage[]) {
  const all = stretches(passages).map((passage, order) => {
    const tidied = bare(withoutFiller(passage.text));
    return { passage, order, asSaid: bare(passage.text), tidied, pairs: new Set(pairsOf(tidied.text)) };
  });

  /** The model miscounts passages, so the whole talk is searched, nearest first; a join only after every whole passage. */
  return function find(words: string, at: number): FoundWords | null {
    const asCopied = bare(words).text;
    if (asCopied.length < 8) return null;
    /* Three words of Latin, or eight letters of Korean, where a word packs more. */
    if (words.trim().split(/\s+/).length < 3 && !mostlyKorean(words)) return null;

    const near = [...all].sort((a, b) =>
      Number(a.order >= passages.length) - Number(b.order >= passages.length)
      || Math.abs(a.passage.at - at) - Math.abs(b.passage.at - at));
    const place = (row: (typeof all)[number], text: Bare, start: number, end: number, exact: boolean): FoundWords =>
      ({ passage: row.passage, start: text.from[start]!, end: text.from[end - 1]! + 1, exact });

    for (const row of near) {
      const start = row.asSaid.text.indexOf(asCopied);
      if (start >= 0) return place(row, row.asSaid, start, start + asCopied.length, true);
    }
    const tidied = bare(withoutFiller(words)).text;
    if (tidied.length < NEAR_MIN_LETTERS) return null;
    for (const row of near) {
      const start = row.tidied.text.indexOf(tidied);
      if (start >= 0) return place(row, row.tidied, start, start + tidied.length, false);
    }
    const most = Math.floor(tidied.length * MOST_DIFFERENT);
    const pairs = pairsOf(tidied);
    let best: { found: FoundWords; off: number } | null = null;
    for (const row of near) {
      /* One letter changed breaks at most two pairs: a passage missing more cannot hold it, and is not measured. */
      if (pairs.filter((pair) => !row.pairs.has(pair)).length > most * 2) continue;
      const hit = nearest(tidied, row.tidied.text, most);
      if (!hit || hit.end <= hit.start || (best && hit.off >= best.off)) continue;
      const found = place(row, row.tidied, hit.start, hit.end, false);
      if (mustAgree(row.passage.text.slice(found.start, found.end)) !== mustAgree(words)) continue;
      best = { found, off: hit.off };
    }
    return best?.found ?? null;
  };
}

const QUOTE_MAX = 400;
/** A full stop ends a sentence before a space or a Korean letter, never inside 3.5 or an address. */
const SENTENCE_END = /[.?!。？！]+["'”’)\]]*(?=\s|$|\p{Script=Hangul})|\n+/gu;

/** The words that carry a sentence. A Korean word is known by its first two letters; what follows is mostly grammar. */
const carrying = (text: string) => new Set((text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  .flatMap((word) => (/\p{Script=Hangul}/u.test(word) ? (word.length >= 2 ? [word.slice(0, 2)] : []) : word.length >= 4 ? [word.slice(0, 6)] : [])));

/**
 * The sentences the found words stand in, as they were said. A card often tells
 * what took three sentences, so its neighbours come too, while the card says
 * two of their words and the whole stays short enough to read beside it.
 */
export function sentencesAround({ passage, start, end }: FoundWords, body = ''): string {
  const { text } = passage;
  const ends = [...text.matchAll(SENTENCE_END)].map((mark) => mark.index + mark[0].length);
  const cuts = [...new Set([0, ...ends, text.length])];
  let from = cuts.filter((cut) => cut <= start).length - 1;
  let to = cuts.findIndex((cut) => cut >= end);
  const said = carrying(body);
  const told = (index: number) => [...carrying(text.slice(cuts[index]!, cuts[index + 1]!))].filter((word) => said.has(word)).length >= 2;
  const fits = (first: number, last: number) => text.slice(cuts[first]!, cuts[last]!).trim().length <= QUOTE_MAX;
  /* One sentence in between that the card leaves out does not end it. */
  for (const step of [1, 2, 1, 2]) {
    if (to + step < cuts.length && told(to + step - 1) && fits(from, to + step)) to += step;
    if (from - step >= 0 && told(from - step) && fits(from - step, to)) from -= step;
  }
  const quote = text.slice(cuts[from]!, cuts[to]!).trim();
  if (quote.length <= QUOTE_MAX) return quote;
  /* Speech written down without a full stop: a stretch that holds the words. */
  const last = cuts[to]!;
  const first = Math.max(cuts[from]!, Math.min(start - 40, last - QUOTE_MAX));
  return `${first > cuts[from]! ? '…' : ''}${text.slice(first, first + QUOTE_MAX).trim()}${first + QUOTE_MAX < last ? '…' : ''}`;
}
