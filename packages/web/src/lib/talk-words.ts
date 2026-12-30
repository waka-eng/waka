/**
 * WHAT WAS SAID, IN PIECES SMALL ENOUGH TO PRESS (goal `broadcast-lists`,
 * "Lines from a talk"). A transcript's line may be four words or a paragraph:
 * each sentence becomes its own piece, and one with no end in sight is cut at
 * a space. Pieces chosen side by side are one quote.
 */
const PIECE_CHARS = 300;
/** The most one shared line holds. */
const QUOTE_CHARS = 2000;

export function piecesOf(lines: readonly string[]): string[] {
  return lines.flatMap((line) => line.trim().split(/(?<=[.?!…。][”"’')]?)\s+/u)).flatMap((sentence) => {
    const pieces: string[] = [];
    let rest = sentence.trim();
    while (rest.length > PIECE_CHARS) {
      const space = rest.lastIndexOf(" ", PIECE_CHARS), end = space > 0 ? space : [...rest].slice(0, PIECE_CHARS / 2).join("").length;
      pieces.push(rest.slice(0, end).trim());
      rest = rest.slice(end).trim();
    }
    return rest ? [...pieces, rest] : pieces;
  });
}

export function quotesFrom(pieces: readonly string[], chosen: ReadonlySet<number>): string[] {
  const quotes: string[] = [];
  let last = -2;
  for (const at of [...chosen].sort((a, b) => a - b)) {
    const joined = at === last + 1 ? `${quotes.at(-1)} ${pieces[at]}` : "";
    if (joined && joined.length <= QUOTE_CHARS) quotes[quotes.length - 1] = joined;
    else quotes.push(pieces[at]!);
    last = at;
  }
  return quotes;
}

/* ═══ THE PIECES A STUDENT PRESSES ═══ */

const oneSpace = (words: string) => words.replace(/\s+/gu, " ").trim();
/** A clause ends with this word, or begins with the next. */
const ENDS = /[,;:.!?…](?:[”"’'])?$|(?:고|며|면|서|니까|는데|은데|던데|지만|도록|다가|거나|려고|보다|에는|때는?)$/u;
const BEGINS = /^(?:but|and|so|because|when|if|that|who|which|while|until|than|to)$/iu;
const SHORTEST = 5;

/** A line in two or three pieces, broken where a clause ends; whole where none does, or the line is short. Made here, and the organizer moves it. */
export function phrasesOf(line: string): string[] {
  const text = oneSpace(line), wanted = text.length <= 14 ? 1 : text.length <= 34 ? 2 : 3;
  const words = text.split(" ");
  const breaks: number[] = [];
  let at = 0;
  words.forEach((word, index) => {
    if (index > 0 && (ENDS.test(words[index - 1]!) || BEGINS.test(word))) breaks.push(at);
    at += word.length + 1;
  });
  const chosen: number[] = [];
  for (let part = 1; part < wanted; part += 1) {
    const ideal = (text.length * part) / wanted;
    const near = breaks.filter((one) => [0, text.length + 1, ...chosen].every((other) => Math.abs(one - other) > SHORTEST) && Math.abs(one - ideal) <= text.length / wanted)
      .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0];
    if (near !== undefined) chosen.push(near);
  }
  const cuts = [0, ...chosen.sort((a, b) => a - b), text.length + 1];
  return cuts.slice(1).map((end, index) => text.slice(cuts[index], end - 1));
}

/** The pieces after the line was edited: a word put right keeps every break; more than that, and they are made again. */
export function phrasesAfter(phrases: readonly string[] | undefined, line: string): string[] {
  const text = oneSpace(line);
  if (!phrases) return phrasesOf(text);
  if (phrases.join(" ") === text) return [...phrases];
  const words = text.split(" "), counts = phrases.map((phrase) => phrase.split(" ").length);
  if (counts.reduce((sum, count) => sum + count, 0) !== words.length) return phrasesOf(text);
  let from = 0;
  return counts.map((count) => words.slice(from, (from += count)).join(" "));
}

/** Whether a line is in Korean: letters of it more than of anything else. */
export const inKorean = (text: string) => (text.match(/\p{Script=Hangul}/gu) ?? []).length * 2 > (text.match(/\p{Letter}/gu) ?? []).length;
